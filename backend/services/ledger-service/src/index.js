// Must be first — initializes OpenTelemetry before any other import
require('../../../shared/src/utils/tracing')('ledger-service');

const express = require('express');
const crypto = require('crypto');
const dotenv = require('dotenv');
const { v4: uuidv4 } = require('uuid');
const client = require('prom-client');

dotenv.config();

const LedgerEntry = require('./models/LedgerEntry');
const { logger } = require('../../../shared/src/utils/logger');
const { connectDB, runInTransaction } = require('../../../shared/src/utils/db');
const idempotencyMiddleware = require('../../../shared/src/middleware/idempotency');
const authMiddleware = require('../../../shared/src/middleware/auth');

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 4001;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://mongodb:27017/novapay_ledger';

// ---- Prometheus Metrics ----
const register = new client.Registry();
client.collectDefaultMetrics({ register });

/**
 * CRITICAL METRIC — alert fires when this is ever > 0.
 * A nonzero count means money has been created or destroyed inside the system.
 */
const invariantViolationCounter = new client.Counter({
  name: 'novapay_ledger_invariant_violations_total',
  help: 'Number of double-entry ledger invariant violations detected (debit ≠ credit). MUST be zero.',
  registers: [register],
});

const entriesRecordedCounter = new client.Counter({
  name: 'novapay_ledger_entries_total',
  help: 'Total ledger entries written',
  registers: [register],
});

const auditVerifyCounter = new client.Counter({
  name: 'novapay_ledger_audit_runs_total',
  help: 'Total hash-chain audit verifications run',
  labelNames: ['result'],
  registers: [register],
});

app.get('/metrics', async (req, res) => {
  res.setHeader('Content-Type', register.contentType);
  res.send(await register.metrics());
});

/**
 * Compute a SHA-256 hash for a ledger entry based on its content + previousHash.
 * Forms an audit chain — tampering any entry invalidates all subsequent hashes.
 */
function computeEntryHash(previousHash, entry) {
  const payload = `${previousHash}:${entry.transactionId}:${entry.accountId}:${entry.amount}:${entry.type}:${entry.currency}`;
  return crypto.createHash('sha256').update(payload).digest('hex');
}

/**
 * 6. Create Ledger Entries
 * POST /ledger/entries
 */
app.post('/ledger/entries', idempotencyMiddleware, async (req, res) => {
  const { transactionId, entries } = req.body;

  if (!transactionId || !Array.isArray(entries) || entries.length < 2) {
    return res.status(400).json({ error: 'Invalid ledger entries format' });
  }

  // --- Double-Entry Verification (CRITICAL INVARIANT) ---
  // Group entries by currency — within each currency debits must equal credits.
  const byCurrency = {};
  for (const entry of entries) {
    if (!byCurrency[entry.currency]) byCurrency[entry.currency] = { debit: 0, credit: 0 };
    if (entry.type === 'DEBIT')  byCurrency[entry.currency].debit  += entry.amount;
    if (entry.type === 'CREDIT') byCurrency[entry.currency].credit += entry.amount;
  }

  for (const [ccy, { debit, credit }] of Object.entries(byCurrency)) {
    if (Math.abs(debit - credit) > 0.0001) {
      // *** Emit Prometheus counter — alert fires immediately ***
      invariantViolationCounter.inc();
      logger.error({ transactionId, currency: ccy, debit, credit }, 'LEDGER_INVARIANT_VIOLATION');
      return res.status(400).json({
        error: 'Ledger Imbalance',
        message: `Debits (${debit}) ≠ Credits (${credit}) for currency ${ccy}. Invariant violation.`,
        currency: ccy,
      });
    }
  }

  try {
    await runInTransaction(async (session) => {
      // Get the latest entry for hash chain
      const lastEntry = await LedgerEntry.findOne({ sequenceNumber: { $exists: true } }, {}, { sort: { sequenceNumber: -1 }, session });
      let previousHash  = lastEntry ? lastEntry.hash : '0000000000000000';
      let sequenceNumber = (lastEntry && typeof lastEntry.sequenceNumber === 'number') ? lastEntry.sequenceNumber + 1 : 1;

      const documentsToInsert = entries.map((e) => {
        const hash = computeEntryHash(previousHash, { ...e, transactionId });
        const doc = {
          ...e,
          transactionId,
          hash,
          previousHash,
          sequenceNumber,
          lockedRate: e.lockedRate ?? null,  // Records exact locked FX rate for cross-currency entries
        };
        previousHash = hash;
        sequenceNumber += 1;
        return doc;
      });

      await LedgerEntry.insertMany(documentsToInsert, { session });
      entriesRecordedCounter.inc(documentsToInsert.length);
    });

    logger.info({ transactionId, count: entries.length }, 'Ledger entries recorded');
    res.status(201).json({ status: 'SUCCESS', transactionId });
  } catch (error) {
    logger.error(error, 'Failed to record ledger entries');
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

/**
 * 7. Get Ledger Entries by Transaction
 * GET /ledger/:transactionId
 */
app.get('/ledger/:transactionId', authMiddleware, async (req, res) => {
  try {
    const entries = await LedgerEntry.find({ transactionId: req.params.transactionId }).sort({ sequenceNumber: 1 });
    res.json(entries);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch ledger' });
  }
});

/**
 * Audit: Verify the entire hash chain integrity
 * GET /ledger/audit/verify
 * Detects any tampering by recomputing the full SHA-256 chain.
 */
app.get('/ledger/audit/verify', authMiddleware, async (req, res) => {
  try {
    const entries = await LedgerEntry.find({}).sort({ sequenceNumber: 1 });

    if (entries.length === 0) {
      return res.json({ valid: true, message: 'No entries found.' });
    }

    let expectedPreviousHash = '0000000000000000';
    let violated = false;
    let violatingSequence = null;

    for (const entry of entries) {
      const recomputedHash = computeEntryHash(entry.previousHash, entry);

      if (entry.previousHash !== expectedPreviousHash || entry.hash !== recomputedHash) {
        violated = true;
        violatingSequence = entry.sequenceNumber;
        break;
      }

      expectedPreviousHash = entry.hash;
    }

    if (violated) {
      invariantViolationCounter.inc(); // Tamper = integrity violation
      auditVerifyCounter.inc({ result: 'tamper_detected' });
      logger.error({ violatingSequence }, 'AUDIT_HASH_CHAIN_VIOLATION');
      return res.status(200).json({
        valid: false,
        message: `Hash chain broken at sequence ${violatingSequence}. Possible tampering detected!`,
        violatingSequence,
      });
    }

    auditVerifyCounter.inc({ result: 'ok' });
    res.json({ valid: true, message: 'Ledger hash chain intact. No tampering detected.', entriesChecked: entries.length });
  } catch (error) {
    logger.error('Audit verification failed', error);
    res.status(500).json({ error: 'Audit verification failed' });
  }
});

/**
 * GET /ledger/balance/:accountId
 * Compute account balance directly from ledger (source of truth reconciliation).
 */
app.get('/ledger/balance/:accountId', authMiddleware, async (req, res) => {
  try {
    const entries = await LedgerEntry.find({ accountId: req.params.accountId });
    const balance = entries.reduce((sum, e) => {
      return sum + (e.type === 'CREDIT' ? e.amount : -e.amount);
    }, 0);
    res.json({ accountId: req.params.accountId, ledgerBalance: Number(balance.toFixed(8)) });
  } catch (error) {
    res.status(500).json({ error: 'Failed to compute ledger balance' });
  }
});

async function start() {
  await connectDB(MONGODB_URI);
  app.listen(PORT, () => {
    logger.info(`Ledger Service running on port ${PORT}`);
  });
}

start();
