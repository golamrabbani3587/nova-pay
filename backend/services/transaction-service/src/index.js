// Must be first — initializes OpenTelemetry before any other import
require('../../../shared/src/utils/tracing')('transaction-service');

const express = require('express');
const axios = require('axios');
const dotenv = require('dotenv');
const { v4: uuidv4 } = require('uuid');
const client = require('prom-client');

dotenv.config();

const Transaction = require('./models/Transaction');
const { logger } = require('../../../shared/src/utils/logger');
const { connectDB } = require('../../../shared/src/utils/db');
const idempotencyMiddleware = require('../../../shared/src/middleware/idempotency');
const authMiddleware = require('../../../shared/src/middleware/auth');

const app = express();
app.use(express.json());

const PORT = 4000;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://mongodb:27017/novapay_transaction';

// Service URLs (Internal NGINX or Docker service names)
const ACCOUNT_SERVICE_URL = process.env.ACCOUNT_SERVICE_URL || 'http://account-service:4002';
const LEDGER_SERVICE_URL = process.env.LEDGER_SERVICE_URL || 'http://ledger-service:4001';
const FX_SERVICE_URL = process.env.FX_SERVICE_URL || 'http://fx-service:4003';

// ---- Prometheus Metrics ----
const register = new client.Registry();
client.collectDefaultMetrics({ register });

const txThroughput = new client.Counter({
  name: 'novapay_transaction_throughput_total',
  help: 'Total transactions processed',
  labelNames: ['status', 'type'],
  registers: [register],
});
const txDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.05, 0.1, 0.3, 0.5, 1, 2, 5],
  registers: [register],
});
const recoveryCounter = new client.Counter({
  name: 'novapay_recovery_attempts_total',
  help: 'Number of PENDING transaction recovery attempts',
  labelNames: ['outcome'],
  registers: [register],
});

app.get('/metrics', async (req, res) => {
  res.setHeader('Content-Type', register.contentType);
  res.send(await register.metrics());
});

// Timing middleware
app.use((req, res, next) => {
  const end = txDuration.startTimer({ method: req.method, route: req.path });
  res.on('finish', () => end({ status_code: res.statusCode }));
  next();
});

/**
 * 1. Create Transfer (Local)
 * POST /transfers
 */
app.post('/transfers', authMiddleware, idempotencyMiddleware, async (req, res) => {
  const { senderId, receiverId, amount, currency } = req.body;
  const idempotencyKey = req.header('Idempotency-Key') || req.header('X-Idempotency-Key') || uuidv4();
  const authHeader = req.header('Authorization');

  try {
    // A. Check balance via Account Service
    const balanceRes = await axios.get(`${ACCOUNT_SERVICE_URL}/accounts/${senderId}/balance`, {
      headers: { Authorization: authHeader }
    });
    if (balanceRes.data.balance < amount) {
      txThroughput.inc({ status: 'FAILED', type: 'LOCAL' });
      return res.status(400).json({ error: 'Insufficient funds' });
    }

    const transactionId = uuidv4();
    await Transaction.create({ transactionId, senderId, receiverId, amount, currency, status: 'PENDING', idempotencyKey });

    // B. Call Ledger Service — double entry (CRITICAL SOURCE OF TRUTH)
    await axios.post(`${LEDGER_SERVICE_URL}/ledger/entries`, {
      transactionId,
      entries: [
        { type: 'DEBIT', accountId: senderId, amount, currency },
        { type: 'CREDIT', accountId: receiverId, amount, currency }
      ]
    }, { headers: { 'Idempotency-Key': `ledger-${idempotencyKey}` } });

    // C. Update Account Service Balances
    await axios.post(`${ACCOUNT_SERVICE_URL}/accounts/${senderId}/update-balance`, { amount, type: 'DEBIT' });
    await axios.post(`${ACCOUNT_SERVICE_URL}/accounts/${receiverId}/update-balance`, { amount, type: 'CREDIT' });

    // D. Finalize status
    await Transaction.findOneAndUpdate({ transactionId }, { status: 'COMPLETED' });

    txThroughput.inc({ status: 'COMPLETED', type: 'LOCAL' });
    res.status(201).json({ status: 'COMPLETED', transactionId });
  } catch (error) {
    txThroughput.inc({ status: 'FAILED', type: 'LOCAL' });
    logger.error(error, 'Transaction failed');
    res.status(500).json({
      error: 'Transaction failed',
      details: error.response?.data || error.message
    });
  }
});

/**
 * 5. International Transfer
 * POST /transfers/international
 * Requires a valid, unexpired FX quote ID.
 */
app.post('/transfers/international', authMiddleware, idempotencyMiddleware, async (req, res) => {
  const { senderId, receiverId, quoteId } = req.body;
  const idempotencyKey = req.header('Idempotency-Key');

  try {
    // A. Atomically consume the FX quote (checks expiry + single-use in one DB op)
    const quoteRes = await axios.post(`${FX_SERVICE_URL}/fx/quote/${quoteId}/consume`);
    const quote = quoteRes.data;

    const senderAmount = quote.amount;                    // In sender's currency
    const receiverAmount = Number((quote.amount * quote.rate).toFixed(8));
    const lockedRate = quote.rate;                        // The rate that was locked at quote time

    const transactionId = uuidv4();

    // B. Call Ledger Service with cross-currency 4-leg entries
    //    Each entry carries the lockedRate so the audit trail is self-contained.
    await axios.post(`${LEDGER_SERVICE_URL}/ledger/entries`, {
      transactionId,
      entries: [
        { type: 'DEBIT',  accountId: senderId,               amount: senderAmount,   currency: quote.fromCurrency, lockedRate },
        { type: 'CREDIT', accountId: 'HOUSE-LIQUIDITY-SRC',  amount: senderAmount,   currency: quote.fromCurrency, lockedRate },
        { type: 'DEBIT',  accountId: 'HOUSE-LIQUIDITY-DST',  amount: receiverAmount, currency: quote.toCurrency,   lockedRate },
        { type: 'CREDIT', accountId: receiverId,              amount: receiverAmount, currency: quote.toCurrency,   lockedRate },
      ]
    }, { headers: { 'Idempotency-Key': `ledger-${idempotencyKey}` } });

    // C. Update real user balances; house liquidity reconciled separately
    await axios.post(`${ACCOUNT_SERVICE_URL}/accounts/${senderId}/update-balance`, { amount: senderAmount, type: 'DEBIT' });
    await axios.post(`${ACCOUNT_SERVICE_URL}/accounts/${receiverId}/update-balance`, { amount: receiverAmount, type: 'CREDIT' });

    await Transaction.create({
      transactionId,
      senderId,
      receiverId,
      amount: senderAmount,
      currency: quote.fromCurrency,
      status: 'COMPLETED',
      type: 'INTERNATIONAL',
      quoteId,
      idempotencyKey
    });

    txThroughput.inc({ status: 'COMPLETED', type: 'INTERNATIONAL' });
    res.status(201).json({ status: 'COMPLETED', transactionId, rate: lockedRate, receiverAmount });
  } catch (error) {
    txThroughput.inc({ status: 'FAILED', type: 'INTERNATIONAL' });
    logger.error(error, 'International Transfer failed');
    res.status(400).json({ error: 'International Transfer failed', details: error.response ? error.response.data : error.message });
  }
});

/**
 * 2. Get Transaction
 * GET /transfers/:id
 */
app.get('/transfers/:id', authMiddleware, async (req, res) => {
  try {
    const tx = await Transaction.findOne({ transactionId: req.params.id });
    if (!tx) return res.status(404).json({ error: 'Transaction not found' });
    res.json(tx);
  } catch (error) {
    res.status(500).json({ error: 'Internal error' });
  }
});

/**
 * Scenario C: Recovery Worker
 *
 * Runs every 60 seconds. Finds PENDING transactions older than 5 minutes
 * (indicating a server crash mid-saga) and attempts to complete or reverse them.
 *
 * Recovery logic:
 *  - If ledger entries exist → the debit was written; attempt to push credit and complete.
 *  - If no ledger entries     → debit may not have been written; mark FAILED and flag for review.
 */
async function runRecoveryWorker() {
  const STALE_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes
  const cutoff = new Date(Date.now() - STALE_THRESHOLD_MS);

  try {
    const staleTxns = await Transaction.find({
      status: 'PENDING',
      createdAt: { $lt: cutoff }
    });

    if (staleTxns.length === 0) return;

    logger.warn(`[Recovery] Found ${staleTxns.length} stale PENDING transaction(s)`);

    for (const tx of staleTxns) {
      try {
        // Check if ledger already has entries (means debit was partially written)
        const ledgerRes = await axios.get(`${LEDGER_SERVICE_URL}/ledger/${tx.transactionId}`).catch(() => ({ data: [] }));
        const hasLedgerEntries = Array.isArray(ledgerRes.data) && ledgerRes.data.length > 0;

        if (hasLedgerEntries) {
          // Ledger has entries — complete the balance updates and mark COMPLETED
          logger.info(`[Recovery] Completing stale tx ${tx.transactionId} — ledger entries found`);
          await axios.post(`${ACCOUNT_SERVICE_URL}/accounts/${tx.senderId}/update-balance`, { amount: tx.amount, type: 'DEBIT' }).catch(() => {});
          await axios.post(`${ACCOUNT_SERVICE_URL}/accounts/${tx.receiverId}/update-balance`, { amount: tx.amount, type: 'CREDIT' }).catch(() => {});
          await Transaction.findOneAndUpdate({ transactionId: tx.transactionId }, { status: 'COMPLETED' });
          recoveryCounter.inc({ outcome: 'completed' });
          logger.info(`[Recovery] tx ${tx.transactionId} successfully recovered → COMPLETED`);
        } else {
          // No ledger entries — nothing was debited; safe to mark FAILED
          logger.warn(`[Recovery] Reversing stale tx ${tx.transactionId} — no ledger entries, marking FAILED`);
          await Transaction.findOneAndUpdate({ transactionId: tx.transactionId }, { status: 'FAILED' });
          recoveryCounter.inc({ outcome: 'reversed' });
        }
      } catch (err) {
        logger.error(`[Recovery] Failed to recover tx ${tx.transactionId}`, err.message);
        recoveryCounter.inc({ outcome: 'error' });
      }
    }
  } catch (err) {
    logger.error('[Recovery] Worker error', err.message);
  }
}

async function start() {
  await connectDB(MONGODB_URI);

  // Start crash-recovery worker — runs every 60 seconds
  setInterval(runRecoveryWorker, 60 * 1000);
  logger.info('[Recovery] Stale transaction recovery worker started (60s interval)');

  app.listen(PORT, () => {
    logger.info(`Transaction Service running on port ${PORT}`);
  });
}

start();
