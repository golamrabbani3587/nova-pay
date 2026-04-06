// Must be first — initializes OpenTelemetry before any other import
require('../../../shared/src/utils/tracing')('account-service');

const express = require('express');
const dotenv = require('dotenv');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const client = require('prom-client');

dotenv.config();

const Account = require('./models/Account');
const User = require('./models/User');
const { logger } = require('../../../shared/src/utils/logger');
const { connectDB, runInTransaction } = require('../../../shared/src/utils/db');
const idempotencyMiddleware = require('../../../shared/src/middleware/idempotency');
const authMiddleware = require('../../../shared/src/middleware/auth');
const { encrypt, decrypt } = require('../../../shared/src/utils/encryption');

const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-nova-pay-key-123';

const app = express();
app.use(express.json());

const PORT = 4002;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://mongodb:27017/novapay_accounts';

// ---- Prometheus Metrics ----
const register = new client.Registry();
client.collectDefaultMetrics({ register });

const accountsCreated = new client.Counter({
  name: 'novapay_accounts_created_total',
  help: 'Total accounts created',
  registers: [register],
});
const balanceUpdateCounter = new client.Counter({
  name: 'novapay_balance_updates_total',
  help: 'Total balance update operations',
  labelNames: ['type'],
  registers: [register],
});

app.get('/metrics', async (req, res) => {
  res.setHeader('Content-Type', register.contentType);
  res.send(await register.metrics());
});

/**
 * Auth Endpoints
 */
app.post('/accounts/auth/register', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Missing username or password' });

  try {
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({ username, passwordHash });
    res.status(201).json({ message: 'User registered successfully', userId: user.username });
  } catch (error) {
    logger.error(error, 'Registration error');
    if (error.code === 11000) return res.status(409).json({ error: 'Username already exists' });
    res.status(500).json({ error: 'Registration failed' });
  }
});

app.post('/accounts/auth/login', async (req, res) => {
  const { username, password } = req.body;
  try {
    const user = await User.findOne({ username });
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) return res.status(401).json({ error: 'Invalid credentials' });

    const token = jwt.sign({ userId: user.username }, JWT_SECRET, { expiresIn: '1h' });
    res.json({ token, userId: user.username });
  } catch (error) {
    logger.error(error, 'Login error');
    res.status(500).json({ error: 'Login failed' });
  }
});

/**
 * 8. Create Account
 * POST /accounts
 */
app.post('/accounts', authMiddleware, idempotencyMiddleware, async (req, res) => {
  const { userId, currency, initialBalance } = req.body;

  try {
    // Envelope-encrypt any PII before persisting
    const encryptedPersonalData = req.body.personalData
      ? encrypt(String(req.body.personalData))
      : undefined;

    const account = await Account.create({
      userId: String(userId),
      currency,
      balance: initialBalance || 0,
      ...(encryptedPersonalData && { personalData: encryptedPersonalData }),
    });

    accountsCreated.inc();
    res.status(201).json({ userId: account.userId, currency: account.currency, balance: account.balance, status: account.status });
  } catch (error) {
    logger.error('Failed to create account:', error);
    if (error.code === 11000) return res.status(409).json({ error: 'User already has an account' });
    res.status(500).json({ error: 'Failed to create account', message: error.message });
  }
});

/**
 * 9. Get Balance
 * GET /accounts/:userId/balance
 */
app.get('/accounts/:userId/balance', authMiddleware, async (req, res) => {
  try {
    const account = await Account.findOne({ userId: req.params.userId });
    if (!account) return res.status(404).json({ error: 'Account not found' });
    res.json({ userId: account.userId, balance: account.balance, currency: account.currency });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch balance' });
  }
});

/**
 * GET /accounts — list all user IDs (for dropdowns)
 */
app.get('/accounts', authMiddleware, async (req, res) => {
  try {
    const accounts = await Account.find({}, 'userId currency balance status');
    res.json(accounts);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch accounts' });
  }
});

/**
 * Internal: Update Balance (service-to-service only)
 * POST /accounts/:userId/update-balance
 */
app.post('/accounts/:userId/update-balance', async (req, res) => {
  const { amount, type } = req.body;

  try {
    await runInTransaction(async (session) => {
      const account = await Account.findOne({ userId: req.params.userId }).session(session);
      if (!account) throw new Error('Account not found');

      const multiplier = type === 'DEBIT' ? -1 : 1;
      account.balance += amount * multiplier;

      if (account.balance < 0) throw new Error('Insufficient funds');

      await account.save({ session });
      return account;
    });

    balanceUpdateCounter.inc({ type });
    res.json({ status: 'SUCCESS' });
  } catch (error) {
    logger.error('Failed to update balance', error);
    res.status(400).json({ error: error.message });
  }
});

async function start() {
  await connectDB(MONGODB_URI);
  app.listen(PORT, () => {
    logger.info(`Account Service running on port ${PORT}`);
  });
}

start();
