import { useState, useEffect } from 'react';
import { createTransfer, getTransfer, createInternationalTransfer, getAccounts } from '../api';
import { useAuth } from '../AuthContext';
import { v4 as uuidv4 } from 'uuid';
import { ArrowLeftRight, Globe, Search, CheckCircle2, XCircle } from 'lucide-react';

export default function Transfers() {
  const { user } = useAuth();
  const [tab, setTab] = useState('local');
  const [usersList, setUsersList] = useState([]);

  useEffect(() => {
    getAccounts().then(res => setUsersList(res.data)).catch(console.error);
  }, []);

  // Local transfer state
  const [local, setLocal] = useState({ senderId: user?.userId || '', receiverId: '', amount: '', currency: 'USD' });
  const [localLoading, setLocalLoading] = useState(false);
  const [localResult, setLocalResult] = useState(null);
  const [localError, setLocalError] = useState('');

  // International transfer state
  const [intl, setIntl] = useState({ senderId: user?.userId || '', receiverId: '', quoteId: '' });
  const [intlLoading, setIntlLoading] = useState(false);
  const [intlResult, setIntlResult] = useState(null);
  const [intlError, setIntlError] = useState('');

  // Get transfer state
  const [txId, setTxId] = useState('');
  const [txLoading, setTxLoading] = useState(false);
  const [txResult, setTxResult] = useState(null);
  const [txError, setTxError] = useState('');

  const handleLocalTransfer = async (e) => {
    e.preventDefault();
    setLocalLoading(true);
    setLocalResult(null);
    setLocalError('');
    try {
      const res = await createTransfer(local.senderId, local.receiverId, parseFloat(local.amount), local.currency, uuidv4());
      setLocalResult(res.data);
    } catch (err) {
      setLocalError(err.response?.data?.details || err.response?.data?.error || 'Transfer failed');
    } finally {
      setLocalLoading(false);
    }
  };

  const handleIntlTransfer = async (e) => {
    e.preventDefault();
    setIntlLoading(true);
    setIntlResult(null);
    setIntlError('');
    try {
      const res = await createInternationalTransfer(intl.senderId, intl.receiverId, intl.quoteId, uuidv4());
      setIntlResult(res.data);
    } catch (err) {
      setIntlError(err.response?.data?.details || err.response?.data?.error || 'International transfer failed');
    } finally {
      setIntlLoading(false);
    }
  };

  const handleGetTransfer = async (e) => {
    e.preventDefault();
    setTxLoading(true);
    setTxResult(null);
    setTxError('');
    try {
      const res = await getTransfer(txId);
      setTxResult(res.data);
    } catch (err) {
      setTxError(err.response?.data?.error || 'Transfer not found');
    } finally {
      setTxLoading(false);
    }
  };

  const currencies = ['USD', 'EUR', 'GBP', 'AUD', 'CAD', 'JPY'];

  const statusBadge = (status) => {
    const map = { COMPLETED: 'badge-success', PENDING: 'badge-warn', FAILED: 'badge-error' };
    return <span className={`badge ${map[status] || 'badge-neutral'}`}>{status}</span>;
  };

  return (
    <div className="fade-in">
      <div className="page-header">
        <h2>💸 Transfers</h2>
        <p>Send local & cross-currency payments with idempotency protection</p>
      </div>

      <datalist id="user-list">
        {usersList.map((u, i) => <option key={i} value={u.userId} />)}
      </datalist>

      <div className="tabs">
        <button className={`tab ${tab === 'local' ? 'active' : ''}`} onClick={() => setTab('local')}>Local Transfer</button>
        <button className={`tab ${tab === 'intl' ? 'active' : ''}`} onClick={() => setTab('intl')}>International</button>
        <button className={`tab ${tab === 'lookup' ? 'active' : ''}`} onClick={() => setTab('lookup')}>Lookup</button>
      </div>

      {tab === 'local' && (
        <div className="card slide-up">
          <div className="section-header mb-4">
            <div className="section-title"><ArrowLeftRight size={16} style={{ display: 'inline', marginRight: '8px' }} />Local Transfer</div>
            <span className="badge badge-purple">Idempotent</span>
          </div>
          <form onSubmit={handleLocalTransfer}>
            <div className="form-grid" style={{ marginBottom: '16px' }}>
              <div className="form-group">
                <label>Sender ID</label>
                <input className="form-control" id="local-sender-id" list="user-list" value={local.senderId} onChange={e => setLocal({ ...local, senderId: e.target.value })} placeholder="Sender User ID" required />
              </div>
              <div className="form-group">
                <label>Receiver ID</label>
                <input className="form-control" id="local-receiver-id" list="user-list" value={local.receiverId} onChange={e => setLocal({ ...local, receiverId: e.target.value })} placeholder="Receiver User ID" required />
              </div>
              <div className="form-group">
                <label>Amount</label>
                <input className="form-control" id="local-amount" type="number" min="0.01" step="0.01" value={local.amount} onChange={e => setLocal({ ...local, amount: e.target.value })} placeholder="100.00" required />
              </div>
              <div className="form-group">
                <label>Currency</label>
                <select className="form-control" id="local-currency" value={local.currency} onChange={e => setLocal({ ...local, currency: e.target.value })}>
                  {currencies.map(c => <option key={c}>{c}</option>)}
                </select>
              </div>
            </div>
            <button className="btn btn-primary" id="send-local-transfer-btn" type="submit" disabled={localLoading}>
              {localLoading ? <><span className="spinner" />Processing...</> : <><ArrowLeftRight size={14} />Send Transfer</>}
            </button>
          </form>

          {localError && <div className="alert alert-error mt-4"><XCircle size={16} />{localError}</div>}
          {localResult && (
            <div className="result-panel">
              <div className="alert alert-success mt-4"><CheckCircle2 size={16} />Transfer {localResult.status}!</div>
              <div className="card mt-4" style={{ background: 'rgba(16,185,129,0.06)', borderColor: 'rgba(16,185,129,0.2)' }}>
                <div className="info-row"><span className="info-label">Transaction ID</span><span className="info-value font-mono text-sm truncate">{localResult.transactionId}</span></div>
                <div className="info-row"><span className="info-label">Status</span>{statusBadge(localResult.status)}</div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'intl' && (
        <div className="card slide-up">
          <div className="section-header mb-4">
            <div className="section-title"><Globe size={16} style={{ display: 'inline', marginRight: '8px' }} />International Transfer</div>
            <span className="badge badge-info">FX Quote Required</span>
          </div>
          <div className="alert alert-info mb-4" style={{ marginBottom: '16px' }}>
            ℹ️ First create an FX Quote in the FX Exchange section, then paste the Quote ID below.
          </div>
          <form onSubmit={handleIntlTransfer}>
            <div className="form-grid" style={{ marginBottom: '16px' }}>
              <div className="form-group">
                <label>Sender ID</label>
                <input className="form-control" id="intl-sender-id" list="user-list" value={intl.senderId} onChange={e => setIntl({ ...intl, senderId: e.target.value })} placeholder="Sender User ID" required />
              </div>
              <div className="form-group">
                <label>Receiver ID</label>
                <input className="form-control" id="intl-receiver-id" list="user-list" value={intl.receiverId} onChange={e => setIntl({ ...intl, receiverId: e.target.value })} placeholder="Receiver User ID" required />
              </div>
              <div className="form-group col-span-2">
                <label>FX Quote ID</label>
                <input className="form-control" id="intl-quote-id" value={intl.quoteId} onChange={e => setIntl({ ...intl, quoteId: e.target.value })} placeholder="paste-quote-uuid-here" required />
              </div>
            </div>
            <button className="btn btn-success" id="send-intl-transfer-btn" type="submit" disabled={intlLoading}>
              {intlLoading ? <><span className="spinner" />Processing...</> : <><Globe size={14} />Send International</>}
            </button>
          </form>

          {intlError && <div className="alert alert-error mt-4"><XCircle size={16} />{typeof intlError === 'object' ? JSON.stringify(intlError) : intlError}</div>}
          {intlResult && (
            <div className="result-panel">
              <div className="alert alert-success mt-4"><CheckCircle2 size={16} />International Transfer {intlResult.status}!</div>
              <div className="card mt-4" style={{ background: 'rgba(16,185,129,0.06)', borderColor: 'rgba(16,185,129,0.2)' }}>
                <div className="info-row"><span className="info-label">Transaction ID</span><span className="info-value font-mono text-sm">{intlResult.transactionId}</span></div>
                <div className="info-row"><span className="info-label">Exchange Rate</span><span className="info-value">{intlResult.rate}</span></div>
                <div className="info-row"><span className="info-label">Status</span>{statusBadge(intlResult.status)}</div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'lookup' && (
        <div className="card slide-up">
          <div className="section-header mb-4">
            <div className="section-title"><Search size={16} style={{ display: 'inline', marginRight: '8px' }} />Lookup Transaction</div>
          </div>
          <form onSubmit={handleGetTransfer}>
            <div className="form-grid" style={{ marginBottom: '16px' }}>
              <div className="form-group">
                <label>Transaction ID</label>
                <input className="form-control" id="tx-lookup-id" value={txId} onChange={e => setTxId(e.target.value)} placeholder="UUID transaction ID" required />
              </div>
            </div>
            <button className="btn btn-secondary" id="lookup-tx-btn" type="submit" disabled={txLoading}>
              {txLoading ? <><span className="spinner" />Looking up...</> : <><Search size={14} />Lookup</>}
            </button>
          </form>

          {txError && <div className="alert alert-error mt-4">{txError}</div>}
          {txResult && (
            <div className="result-panel">
              <div className="card mt-4">
                <div className="info-row"><span className="info-label">Transaction ID</span><span className="info-value font-mono text-sm">{txResult.transactionId}</span></div>
                <div className="info-row"><span className="info-label">Sender</span><span className="info-value">{txResult.senderId}</span></div>
                <div className="info-row"><span className="info-label">Receiver</span><span className="info-value">{txResult.receiverId}</span></div>
                <div className="info-row"><span className="info-label">Amount</span><span className="info-value">{txResult.amount} {txResult.currency}</span></div>
                <div className="info-row"><span className="info-label">Type</span><span className="info-value">{txResult.type || 'LOCAL'}</span></div>
                <div className="info-row"><span className="info-label">Status</span>{statusBadge(txResult.status)}</div>
                <div className="info-row"><span className="info-label">Created</span><span className="info-value text-sm">{new Date(txResult.createdAt).toLocaleString()}</span></div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
