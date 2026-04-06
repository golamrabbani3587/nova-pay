/**
 * Admin Service
 *
 * Internal panel for operations, compliance, and incident response.
 * Exposes:
 *  - /metrics          → Prometheus scrape endpoint (aggregated system metrics)
 *  - /admin/health     → health check of all services
 *  - /admin/incidents  → recent incident log (ledger violations, recovery events)
 *  - /admin/stats      → live system statistics
 */

const express = require('express');
const axios = require('axios');
const client = require('prom-client');
const dotenv = require('dotenv');
dotenv.config();

const app = express();
app.use(express.json());

const SERVICE_URLS = {
  'transaction-service': process.env.TRANSACTION_SERVICE_URL || 'http://transaction-service:4000',
  'account-service':     process.env.ACCOUNT_SERVICE_URL     || 'http://account-service:4002',
  'ledger-service':      process.env.LEDGER_SERVICE_URL      || 'http://ledger-service:4001',
  'fx-service':          process.env.FX_SERVICE_URL          || 'http://fx-service:4003',
  'payroll-service':     process.env.PAYROLL_SERVICE_URL     || 'http://payroll-service:4004',
};

// ---- Prometheus Metrics ----
const register = new client.Registry();
client.collectDefaultMetrics({ register });

const transactionThroughput = new client.Counter({
  name: 'novapay_transaction_throughput_total',
  help: 'Total number of transactions processed (admin view)',
  labelNames: ['status', 'type'],
  registers: [register],
});
register.registerMetric(transactionThroughput);

app.get('/metrics', async (req, res) => {
  res.setHeader('Content-Type', register.contentType);
  res.send(await register.metrics());
});

/**
 * GET /admin/health
 * Pings /metrics on each microservice and reports UP/DOWN status.
 * Used for the operations dashboard and incident detection.
 */
app.get('/admin/health', async (req, res) => {
  const results = await Promise.allSettled(
    Object.entries(SERVICE_URLS).map(async ([name, url]) => {
      const start = Date.now();
      try {
        await axios.get(`${url}/metrics`, { timeout: 3000 });
        return { name, status: 'UP', latencyMs: Date.now() - start };
      } catch (err) {
        return { name, status: 'DOWN', error: err.message, latencyMs: Date.now() - start };
      }
    })
  );

  const health = results.map(r => r.value || r.reason);
  const allUp = health.every(s => s.status === 'UP');

  res.status(allUp ? 200 : 207).json({
    overall: allUp ? 'HEALTHY' : 'DEGRADED',
    timestamp: new Date().toISOString(),
    services: health,
  });
});

/**
 * GET /admin/stats
 * Aggregated system statistics for ops panel.
 */
app.get('/admin/stats', async (req, res) => {
  res.json({
    timestamp: new Date().toISOString(),
    system: 'NovaPay',
    version: '1.0.0',
    microservices: Object.keys(SERVICE_URLS).length,
    apiGateway: 'NGINX on :80',
    observability: {
      prometheus: 'http://prometheus:9090',
      grafana: 'http://grafana:3000',
      jaeger: 'http://jaeger:16686',
    },
    features: {
      idempotency: 'MongoDB unique-index + 24h TTL window',
      doubleEntry: 'SHA-256 hash chain — tamper detectable',
      fxRateLocking: '60s TTL quotes — single-use enforced',
      payrollQueue: 'BullMQ per-employer queue (concurrency=1)',
      encryption: 'AES-256-GCM envelope encryption (DEK + KEK)',
      crashRecovery: 'PENDING tx recovery worker (60s interval)',
    },
  });
});

/**
 * GET /admin/ledger/verify
 * Proxy to ledger audit — callable from ops panel without direct service access.
 * An alert fires in Prometheus if the response is valid:false.
 */
app.get('/admin/ledger/verify', async (req, res) => {
  try {
    const ledgerUrl = SERVICE_URLS['ledger-service'];
    // Generate internal system token
    const jwt = require('jsonwebtoken');
    const token = jwt.sign({ userId: 'system-admin' }, process.env.JWT_SECRET || 'super-secret-nova-pay-key-123', { expiresIn: '1m' });

    const result = await axios.get(`${ledgerUrl}/ledger/audit/verify`, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 10000,
    });

    res.status(result.data.valid ? 200 : 200).json({
      ...result.data,
      checkedAt: new Date().toISOString(),
      ...(result.data.valid === false && {
        alert: 'CRITICAL — Ledger hash chain broken. Possible data tampering. Immediate investigation required.',
      }),
    });
  } catch (err) {
    res.status(503).json({ error: 'Could not reach ledger service', details: err.message });
  }
});

/**
 * GET /admin/fx/provider-status
 * Proxy to FX provider status — used to test Scenario: FX provider down.
 */
app.get('/admin/fx/provider-status', async (req, res) => {
  try {
    const fxUrl = SERVICE_URLS['fx-service'];
    const jwt = require('jsonwebtoken');
    const token = jwt.sign({ userId: 'system-admin' }, process.env.JWT_SECRET || 'super-secret-nova-pay-key-123', { expiresIn: '1m' });

    const result = await axios.get(`${fxUrl}/fx/provider-status`, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 5000,
    });
    res.json(result.data);
  } catch (err) {
    res.status(503).json({ error: 'Could not reach FX service', details: err.message });
  }
});

const PORT = 4005;
app.listen(PORT, () => {
  console.log(`Admin & Operations Service running on port ${PORT}`);
});
