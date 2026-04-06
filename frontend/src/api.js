import axios from 'axios';

const BASE_URL = '';

const api = axios.create({ baseURL: BASE_URL });

// Attach JWT token to every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Auth
export const register = (username, password) =>
  api.post('/accounts/auth/register', { username, password });

export const login = (username, password) =>
  api.post('/accounts/auth/login', { username, password });

// Accounts
export const createAccount = (userId, currency, initialBalance, idempotencyKey) =>
  api.post('/accounts', { userId, currency, initialBalance }, {
    headers: { 'Idempotency-Key': idempotencyKey }
  });

export const getBalance = (userId) =>
  api.get(`/accounts/${userId}/balance`);

export const addBalance = (userId, amount) =>
  api.post(`/accounts/${userId}/update-balance`, { amount, type: 'CREDIT' });

export const getAccounts = () =>
  api.get('/accounts');

// Transfers
export const createTransfer = (senderId, receiverId, amount, currency, idempotencyKey) =>
  api.post('/transfers', { senderId, receiverId, amount, currency }, {
    headers: { 'Idempotency-Key': idempotencyKey }
  });

export const getTransfer = (id) =>
  api.get(`/transfers/${id}`);

// International Transfer
export const createInternationalTransfer = (senderId, receiverId, quoteId, idempotencyKey) =>
  api.post('/transfers/international', { senderId, receiverId, quoteId }, {
    headers: { 'Idempotency-Key': idempotencyKey }
  });

// FX
export const createFXQuote = (fromCurrency, toCurrency, amount, idempotencyKey) =>
  api.post('/fx/quote', { fromCurrency, toCurrency, amount }, {
    headers: { 'Idempotency-Key': idempotencyKey }
  });

export const getFXQuote = (id) =>
  api.get(`/fx/quote/${id}`);

// Ledger
export const getLedger = (transactionId) =>
  api.get(`/ledger/${transactionId}`);

export const verifyLedgerAudit = () =>
  api.get('/ledger/audit/verify');

export const getLedgerBalance = (accountId) =>
  api.get(`/ledger/balance/${accountId}`);

// Payroll
export const createPayroll = (employerId, employees, idempotencyKey) =>
  api.post('/payroll', { employerId, employees }, {
    headers: { 'Idempotency-Key': idempotencyKey }
  });

export const getPayrollStatus = (id) =>
  api.get(`/payroll/${id}/status`);

// Admin / Operations
export const getSystemHealth = () =>
  api.get('/admin/health');

export const getSystemStats = () =>
  api.get('/admin/stats');

export const adminVerifyLedger = () =>
  api.get('/admin/ledger/verify');

export const getFxProviderStatus = () =>
  api.get('/admin/fx/provider-status');

export default api;
