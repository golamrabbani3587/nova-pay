import { useState } from 'react';
import api, { createAccount, getBalance, addBalance } from '../api';
import { useAuth } from '../AuthContext';
import { Wallet, Search, PlusCircle, RefreshCw } from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';

export default function Accounts() {
  const { user } = useAuth();
  const [tab, setTab] = useState('balance');

  // Create account state
  const [userId, setUserId] = useState(user?.userId || '');
  const [currency, setCurrency] = useState('USD');
  const [initialBalance, setInitialBalance] = useState('');
  const [personalData, setPersonalData] = useState('');
  const [createLoading, setCreateLoading] = useState(false);
  const [createResult, setCreateResult] = useState(null);
  const [createError, setCreateError] = useState('');

  // Get balance state
  const [balanceUserId, setBalanceUserId] = useState(user?.userId || '');
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [balanceResult, setBalanceResult] = useState(null);
  const [balanceError, setBalanceError] = useState('');

  // Deposit state
  const [depositUserId, setDepositUserId] = useState(user?.userId || '');
  const [depositAmount, setDepositAmount] = useState('');
  const [depositLoading, setDepositLoading] = useState(false);
  const [depositResult, setDepositResult] = useState(null);
  const [depositError, setDepositError] = useState('');

  const handleCreateAccount = async (e) => {
    e.preventDefault();
    setCreateLoading(true);
    setCreateResult(null);
    setCreateError('');
    try {
      // Pass personalData to API but only if it's not empty, our new backend encrypts it.
      const payload = { userId, currency, initialBalance: parseFloat(initialBalance) || 0 };
      if (personalData) payload.personalData = personalData;

      const res = await api.post('/accounts', payload, {
        headers: { 'Idempotency-Key': uuidv4() }
      });
      setCreateResult(res.data);
      setPersonalData(''); // clear the sensitive field
    } catch (err) {
      setCreateError(err.response?.data?.error || 'Failed to create account');
    } finally {
      setCreateLoading(false);
    }
  };

  const handleGetBalance = async (e) => {
    e.preventDefault();
    setBalanceLoading(true);
    setBalanceResult(null);
    setBalanceError('');
    try {
      const res = await getBalance(balanceUserId);
      setBalanceResult(res.data);
    } catch (err) {
      setBalanceError(err.response?.data?.error || 'Account not found');
    } finally {
      setBalanceLoading(false);
    }
  };

  const handleDeposit = async (e) => {
    e.preventDefault();
    setDepositLoading(true);
    setDepositResult(null);
    setDepositError('');
    try {
      const res = await addBalance(depositUserId, parseFloat(depositAmount));
      setDepositResult(res.data);
    } catch (err) {
      setDepositError(err.response?.data?.error || 'Failed to add balance');
    } finally {
      setDepositLoading(false);
    }
  };

  const currencies = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD'];

  return (
    <div className="fade-in">
      <div className="page-header">
        <h2>🏦 Account Management</h2>
        <p>Create accounts and check balances across all users</p>
      </div>

      <div className="tabs">
        <button className={`tab ${tab === 'balance' ? 'active' : ''}`} onClick={() => setTab('balance')}>
          Check Balance
        </button>
        <button className={`tab ${tab === 'create' ? 'active' : ''}`} onClick={() => setTab('create')}>
          Create Account
        </button>
        <button className={`tab ${tab === 'deposit' ? 'active' : ''}`} onClick={() => setTab('deposit')}>
          Deposit Funds
        </button>
      </div>

      {tab === 'balance' && (
        <div className="card slide-up">
          <div className="section-header mb-4">
            <div className="section-title"><Search size={16} style={{ display: 'inline', marginRight: '8px' }} />Get Account Balance</div>
          </div>
          <form onSubmit={handleGetBalance}>
            <div className="form-grid" style={{ marginBottom: '16px' }}>
              <div className="form-group">
                <label>User ID</label>
                <input
                  className="form-control"
                  id="balance-user-id"
                  value={balanceUserId}
                  onChange={e => setBalanceUserId(e.target.value)}
                  placeholder="Enter User ID"
                  required
                />
              </div>
            </div>
            <button className="btn btn-primary" type="submit" disabled={balanceLoading} id="fetch-balance-btn">
              {balanceLoading ? <><span className="spinner" />Fetching...</> : <><Search size={14} /> Get Balance</>}
            </button>
          </form>

          {balanceError && <div className="alert alert-error mt-4">{balanceError}</div>}

          {balanceResult && (
            <div className="result-panel">
              <div className="card glow-purple mt-4" style={{ background: 'linear-gradient(135deg, rgba(139,92,246,0.1), rgba(6,182,212,0.06))' }}>
                <div style={{ textAlign: 'center', padding: '12px 0' }}>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '1px' }}>Available Balance</div>
                  <div style={{ fontSize: '42px', fontWeight: 900, fontFamily: "'Space Grotesk', sans-serif", background: 'linear-gradient(135deg, #a78bfa, #67e8f9)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', backgroundClip: 'text' }}>
                    {balanceResult.balance?.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                  <div style={{ fontSize: '18px', color: 'var(--text-secondary)', fontWeight: 600, marginTop: '4px' }}>{balanceResult.currency}</div>
                </div>
                <hr className="divider" />
                <div className="info-row">
                  <span className="info-label">User ID</span>
                  <span className="info-value font-mono">{balanceResult.userId}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'create' && (
        <div className="card slide-up">
          <div className="section-header mb-4">
            <div className="section-title"><PlusCircle size={16} style={{ display: 'inline', marginRight: '8px' }} />Create New Account</div>
          </div>
          <form onSubmit={handleCreateAccount}>
            <div className="form-grid" style={{ marginBottom: '16px' }}>
              <div className="form-group">
                <label>User ID</label>
                <input
                  className="form-control"
                  id="create-user-id"
                  value={userId}
                  onChange={e => setUserId(e.target.value)}
                  placeholder="User ID (e.g. alice)"
                  required
                />
              </div>
              <div className="form-group">
                <label>Currency</label>
                <select className="form-control" id="create-currency" value={currency} onChange={e => setCurrency(e.target.value)}>
                  {currencies.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>Initial Balance</label>
                <input
                  className="form-control"
                  id="create-balance"
                  type="number"
                  min="0"
                  step="0.01"
                  value={initialBalance}
                  onChange={e => setInitialBalance(e.target.value)}
                  placeholder="0.00"
                />
              </div>
              <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                <label>Sensitive Data (Auto-Encrypted via AES-256-GCM)</label>
                <input
                  className="form-control"
                  id="create-personal-data"
                  value={personalData}
                  onChange={e => setPersonalData(e.target.value)}
                  placeholder="e.g. SSN or National ID (Will be encrypted in Database)"
                />
              </div>
            </div>
            <button className="btn btn-primary" type="submit" disabled={createLoading} id="create-account-btn">
              {createLoading ? <><span className="spinner" />Creating...</> : <><PlusCircle size={14} /> Create Account</>}
            </button>
          </form>

          {createError && <div className="alert alert-error mt-4">{createError}</div>}
          {createResult && (
            <div className="result-panel">
              <div className="alert alert-success mt-4">✅ Account created successfully!</div>
              <div className="code-block mt-4">{JSON.stringify(createResult, null, 2)}</div>
            </div>
          )}
        </div>
      )}

      {tab === 'deposit' && (
        <div className="card slide-up">
          <div className="section-header mb-4">
            <div className="section-title"><PlusCircle size={16} style={{ display: 'inline', marginRight: '8px' }} />Add Balance</div>
          </div>
          <form onSubmit={handleDeposit}>
            <div className="form-grid" style={{ marginBottom: '16px' }}>
              <div className="form-group">
                <label>User ID</label>
                <input
                  className="form-control"
                  id="deposit-user-id"
                  value={depositUserId}
                  onChange={e => setDepositUserId(e.target.value)}
                  placeholder="Enter User ID"
                  required
                />
              </div>
              <div className="form-group">
                <label>Amount to Deposit</label>
                <input
                  className="form-control"
                  id="deposit-amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={depositAmount}
                  onChange={e => setDepositAmount(e.target.value)}
                  placeholder="0.00"
                  required
                />
              </div>
            </div>
            <button className="btn btn-success" type="submit" disabled={depositLoading} id="deposit-btn">
              {depositLoading ? <><span className="spinner" />Depositing...</> : <><PlusCircle size={14} /> Deposit Funds</>}
            </button>
          </form>

          {depositError && <div className="alert alert-error mt-4">{depositError}</div>}
          {depositResult && (
            <div className="result-panel">
              <div className="alert alert-success mt-4">✅ Successfully deposited funds!</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
