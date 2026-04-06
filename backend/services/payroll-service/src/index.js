// Must be first — initializes OpenTelemetry before any other import
require('../../../shared/src/utils/tracing')('payroll-service');

const express = require('express');
const { Queue, Worker } = require('bullmq');
const Redis = require('ioredis');
const axios = require('axios');
const dotenv = require('dotenv');
const { v4: uuidv4 } = require('uuid');
const jwt = require('jsonwebtoken');
const client = require('prom-client');

dotenv.config();

const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-nova-pay-key-123';

const PayrollJob = require('./models/PayrollJob');
const { logger } = require('../../../shared/src/utils/logger');
const { connectDB } = require('../../../shared/src/utils/db');
const idempotencyMiddleware = require('../../../shared/src/middleware/idempotency');
const authMiddleware = require('../../../shared/src/middleware/auth');

const app = express();
app.use(express.json());

const PORT = 4004;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://mongodb:27017/novapay_payroll';
const REDIS_URL = process.env.REDIS_URL || 'redis://redis:6379';
const TRANSACTION_SERVICE_URL = process.env.TRANSACTION_SERVICE_URL || 'http://transaction-service:4000';

// ---- Prometheus Metrics ----
const register = new client.Registry();
client.collectDefaultMetrics({ register });

const payrollJobCounter = new client.Counter({
  name: 'novapay_payroll_jobs_total',
  help: 'Total payroll jobs dispatched',
  labelNames: ['status'],
  registers: [register],
});
const payrollDisbursementCounter = new client.Counter({
  name: 'novapay_payroll_disbursements_total',
  help: 'Total individual employee disbursements',
  labelNames: ['status'],
  registers: [register],
});

app.get('/metrics', async (req, res) => {
  res.setHeader('Content-Type', register.contentType);
  res.send(await register.metrics());
});

const redisConnection = new Redis(REDIS_URL, { maxRetriesPerRequest: null });

/**
 * Per-Employer Queue Strategy
 *
 * Problem: BullMQ OSS does not natively support per-group concurrency.
 * Solution: Use one queue per employerId. Each queue gets its own Worker with
 * concurrency=1, guaranteeing that a single employer's 14,000 payouts are
 * processed sequentially (no parallel debits from the same source account).
 *
 * Why better than DB-level locking:
 *  - Optimistic locking → thousands of retry loops under load, CPU spike
 *  - Pessimistic locking → lock contention + connection pool exhaustion
 *  - Per-employer queue → zero contention: only one writer per account at a time
 */
const employerWorkers = new Map(); // employerId → Worker instance

function getOrCreateEmployerQueue(employerId) {
  const queueName = `payroll-${employerId}`;

  if (!employerWorkers.has(employerId)) {
    const queue = new Queue(queueName, { connection: redisConnection });

    const worker = new Worker(queueName, async (job) => {
      await processPayrollJob(job.data);
    }, {
      connection: new Redis(REDIS_URL, { maxRetriesPerRequest: null }),
      concurrency: 1, // CRITICAL: exactly 1 concurrent payout per employer account
    });

    worker.on('failed', (job, err) => {
      logger.error({ jobId: job?.data?.jobId, employerId }, 'Payroll worker job failed', err.message);
      payrollJobCounter.inc({ status: 'FAILED' });
    });

    employerWorkers.set(employerId, { queue, worker });
    logger.info({ employerId, queueName }, 'Created per-employer payroll queue (concurrency=1)');
  }

  return employerWorkers.get(employerId).queue;
}

/**
 * Core payroll processing logic.
 * Uses checkpoint pattern: processedCount is persisted after each employee.
 * On crash + restart, we resume from processedCount — no employee is paid twice
 * because each payout uses a deterministic idempotency key: payroll-{jobId}-{empId}.
 */
async function processPayrollJob({ jobId, employerId, employees }) {
  logger.info({ jobId, employerId }, 'Starting payroll job');
  await PayrollJob.findOneAndUpdate({ jobId }, { status: 'PROCESSING' });

  // Load current checkpoint from DB (supports crash-resume)
  const existingJob = await PayrollJob.findOne({ jobId });
  const startFrom = existingJob?.processedCount || 0;

  const results = existingJob?.results || [];
  let processedCount = startFrom;

  // Resume from checkpoint — skip already-processed employees
  const remaining = employees.slice(startFrom);
  logger.info({ jobId, startFrom, remaining: remaining.length }, 'Resuming payroll from checkpoint');

  for (const emp of remaining) {
    try {
      const token = jwt.sign({ userId: 'system-payroll' }, JWT_SECRET, { expiresIn: '5m' });

      const txRes = await axios.post(`${TRANSACTION_SERVICE_URL}/transfers`, {
        senderId: employerId,
        receiverId: emp.id,
        amount: emp.amount,
        currency: 'USD',
      }, {
        headers: {
          // Deterministic key: same job + same employee always produces the same key
          // → idempotency guarantee even after crash + retry
          'Idempotency-Key': `payroll-${jobId}-${emp.id}`,
          'Authorization': `Bearer ${token}`,
        },
      });

      results.push({ id: emp.id, status: 'SUCCESS', transactionId: txRes.data.transactionId });
      payrollDisbursementCounter.inc({ status: 'SUCCESS' });
    } catch (error) {
      results.push({
        id: emp.id,
        status: 'FAILED',
        error: error.response ? error.response.data.error : error.message,
      });
      payrollDisbursementCounter.inc({ status: 'FAILED' });
    }

    processedCount++;
    // Checkpoint: persist progress after every employee
    await PayrollJob.findOneAndUpdate({ jobId }, { processedCount, results });
  }

  const overallStatus = results.some(r => r.status === 'FAILED') ? 'COMPLETED_WITH_ERRORS' : 'COMPLETED';
  await PayrollJob.findOneAndUpdate({ jobId }, { status: overallStatus });
  payrollJobCounter.inc({ status: overallStatus });

  logger.info({ jobId, processedCount, overallStatus }, 'Payroll job finished');
}

/**
 * 10. Create Payroll Job
 * POST /payroll
 */
app.post('/payroll', authMiddleware, idempotencyMiddleware, async (req, res) => {
  const { employerId, employees } = req.body;
  if (!employerId || !Array.isArray(employees) || employees.length === 0) {
    return res.status(400).json({ error: 'employerId and employees[] are required' });
  }

  const jobId = uuidv4();
  const totalAmount = employees.reduce((sum, e) => sum + e.amount, 0);
  const employeeCount = employees.length;

  try {
    await PayrollJob.create({ jobId, employerId, totalAmount, employeeCount });

    // Route job to this employer's dedicated queue (concurrency=1 per employer)
    const queue = getOrCreateEmployerQueue(employerId);
    await queue.add('process-payroll', { jobId, employerId, employees }, {
      jobId,          // BullMQ deduplication by jobId
      removeOnComplete: true,
      removeOnFail: false,
    });

    res.status(202).json({ jobId, status: 'ACCEPTED', employeeCount, totalAmount });
  } catch (error) {
    logger.error('Failed to accept payroll job', error);
    res.status(500).json({ error: 'Internal error' });
  }
});

/**
 * 11. Get Job Status
 * GET /payroll/:id/status
 */
app.get('/payroll/:id/status', authMiddleware, async (req, res) => {
  try {
    const job = await PayrollJob.findOne({ jobId: req.params.id });
    if (!job) return res.status(404).json({ error: 'Job not found' });
    res.json(job);
  } catch (error) {
    res.status(500).json({ error: 'Internal error' });
  }
});

async function start() {
  await connectDB(MONGODB_URI);
  app.listen(PORT, () => {
    logger.info(`Payroll Service running on port ${PORT}`);
  });
}

start();
