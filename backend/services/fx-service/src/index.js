// Must be first — initializes OpenTelemetry before any other import
require('../../../shared/src/utils/tracing')('fx-service');

const express = require('express');
const axios = require('axios');
const dotenv = require('dotenv');
const { v4: uuidv4 } = require('uuid');
const client = require('prom-client');

dotenv.config();

const FXQuote = require('./models/FXQuote');
const { logger } = require('../../../shared/src/utils/logger');
const { connectDB } = require('../../../shared/src/utils/db');
const idempotencyMiddleware = require('../../../shared/src/middleware/idempotency');
const authMiddleware = require('../../../shared/src/middleware/auth');

const app = express();
app.use(express.json());

const PORT = 4003;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://mongodb:27017/novapay_fx';

// External FX provider URL — override in env for real provider
const FX_PROVIDER_URL = process.env.FX_PROVIDER_URL || 'http://fx-provider-mock:9999/rates';
const FX_PROVIDER_TIMEOUT_MS = parseInt(process.env.FX_PROVIDER_TIMEOUT_MS || '3000', 10);

// ---- Prometheus Metrics ----
const register = new client.Registry();
client.collectDefaultMetrics({ register });

const quoteCreatedCounter = new client.Counter({
  name: 'novapay_fx_quote_created_total',
  help: 'Total FX quotes created',
  labelNames: ['from', 'to'],
  registers: [register],
});
const quoteExpiredCounter = new client.Counter({
  name: 'novapay_fx_quote_expired_total',
  help: 'Total FX quote consume attempts that failed due to expiry or reuse',
  registers: [register],
});
const providerFailureCounter = new client.Counter({
  name: 'novapay_fx_provider_failure_total',
  help: 'Total FX provider fetch failures',
  registers: [register],
});

app.get('/metrics', async (req, res) => {
  res.setHeader('Content-Type', register.contentType);
  res.send(await register.metrics());
});

/**
 * Fetch live rate from an external FX provider.
 * - If the provider is unavailable → throws immediately (never falls back to cache).
 * - In dev/test, FX_PROVIDER_URL is unreachable so this will throw and return 503.
 *   Set env.FX_PROVIDER_URL=mock to use the built-in mock instead.
 */
async function fetchLiveRate(fromCurrency, toCurrency) {
  if (process.env.FX_PROVIDER_URL === 'mock' || !process.env.FX_PROVIDER_URL) {
    // Built-in mock — simulates a live provider with slight jitter
    const BASE_RATES = {
      'USD-EUR': 0.91, 'USD-GBP': 0.79, 'USD-JPY': 149.5,
      'EUR-USD': 1.10, 'GBP-USD': 1.27, 'EUR-GBP': 0.87,
    };
    const pairKey = `${fromCurrency}-${toCurrency}`;
    const base = BASE_RATES[pairKey];
    if (!base) throw new Error(`Unsupported currency pair: ${pairKey}`);
    const jitter = (Math.random() * 0.02) - 0.01;
    return Number((base + jitter).toFixed(4));
  }

  // Real external provider call — strict timeout, no silent fallback
  try {
    const response = await axios.get(FX_PROVIDER_URL, {
      params: { from: fromCurrency, to: toCurrency },
      timeout: FX_PROVIDER_TIMEOUT_MS,
    });
    const rate = response.data?.rate;
    if (!rate || typeof rate !== 'number') throw new Error('Invalid rate response from provider');
    return rate;
  } catch (err) {
    providerFailureCounter.inc();
    // Re-throw — never silently apply a cached rate to protect against FX arbitrage loss
    throw new Error(`FX provider unavailable: ${err.message}`);
  }
}

/**
 * 3. Create FX Quote
 * POST /fx/quote
 * Returns a locked exchange rate valid for 60 seconds.
 * If the FX provider is down, returns 503 — never a cached/stale rate.
 */
app.post('/fx/quote', authMiddleware, idempotencyMiddleware, async (req, res) => {
  const { fromCurrency, toCurrency, amount } = req.body;

  if (!fromCurrency || !toCurrency || !amount) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  let rate;
  try {
    rate = await fetchLiveRate(fromCurrency, toCurrency);
  } catch (err) {
    logger.error('FX provider failure — refusing to issue quote with stale rate', err.message);
    // Requirement: "If the FX provider is unavailable, return a clear error. Never silently apply a cached rate."
    return res.status(503).json({
      error: 'FX Provider Unavailable',
      message: err.message,
      hint: 'Retry after the provider recovers. No stale rate will be applied.',
    });
  }

  const quoteId = uuidv4();
  const expiresAt = new Date(Date.now() + 60 * 1000); // 60-second TTL

  try {
    const quote = await FXQuote.create({
      quoteId,
      fromCurrency,
      toCurrency,
      amount,
      rate,
      expiresAt,
      status: 'OPEN',
    });

    quoteCreatedCounter.inc({ from: fromCurrency, to: toCurrency });
    logger.info({ quoteId, rate, fromCurrency, toCurrency }, 'FX quote issued');
    res.json({ quoteId, rate, expiresAt: quote.expiresAt });
  } catch (error) {
    logger.error('Failed to persist FX quote', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

/**
 * 4. Check Quote
 * GET /fx/quote/:id
 */
app.get('/fx/quote/:id', authMiddleware, async (req, res) => {
  try {
    const quote = await FXQuote.findOne({ quoteId: req.params.id });
    if (!quote) return res.status(404).json({ error: 'Quote expired or not found' });

    if (quote.status === 'USED') return res.json({ status: 'USED', validity: false });

    const remainingTime = Math.max(0, quote.expiresAt - Date.now());
    res.json({
      quoteId: quote.quoteId,
      rate: quote.rate,
      fromCurrency: quote.fromCurrency,
      toCurrency: quote.toCurrency,
      amount: quote.amount,
      status: quote.status,
      validity: remainingTime > 0,
      remainingTimeSeconds: Math.floor(remainingTime / 1000),
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch quote' });
  }
});

/**
 * Internal: Consume Quote (single-use enforcement)
 * POST /fx/quote/:id/consume
 * Atomic findOneAndUpdate — only succeeds if status=OPEN AND not expired.
 */
app.post('/fx/quote/:id/consume', async (req, res) => {
  try {
    const quote = await FXQuote.findOneAndUpdate(
      { quoteId: req.params.id, status: 'OPEN', expiresAt: { $gt: new Date() } },
      { status: 'USED' },
      { new: true }
    );

    if (!quote) {
      quoteExpiredCounter.inc();
      return res.status(400).json({ error: 'Quote expired or already used' });
    }

    res.json(quote);
  } catch (error) {
    res.status(500).json({ error: 'Internal error' });
  }
});

/**
 * Test scenario: FX Provider Down
 * GET /fx/provider-status
 * Returns current reachability of the external FX provider.
 * Use this in Jaeger to demonstrate the failure trace.
 */
app.get('/fx/provider-status', authMiddleware, async (req, res) => {
  if (process.env.FX_PROVIDER_URL === 'mock' || !process.env.FX_PROVIDER_URL) {
    return res.json({ status: 'MOCK', message: 'Using built-in mock provider (no external dependency)' });
  }

  try {
    await axios.get(FX_PROVIDER_URL, { timeout: FX_PROVIDER_TIMEOUT_MS });
    res.json({ status: 'UP', providerUrl: FX_PROVIDER_URL });
  } catch (err) {
    providerFailureCounter.inc();
    logger.error('FX provider health check failed', err.message);
    res.status(503).json({
      status: 'DOWN',
      providerUrl: FX_PROVIDER_URL,
      error: err.message,
      message: 'FX provider is unreachable. Quote creation will return 503 until provider recovers.',
    });
  }
});

async function start() {
  await connectDB(MONGODB_URI);
  app.listen(PORT, () => {
    logger.info(`FX Service running on port ${PORT}`);
  });
}

start();
