import { useState } from 'react';
import { getLedger, verifyLedgerAudit } from '../api';
import { BookOpen, Search, ArrowUp, ArrowDown, ShieldCheck } from 'lucide-react';

export default function Ledger() {
  const [txId, setTxId] = useState('');
  const [loading, setLoading] = useState(false);
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState('');
  
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditResult, setAuditResult] = useState(null);

  const handleFetch = async (e) => {
    e.preventDefault();
    setLoading(true);
    setEntries(null);
    setError('');
    try {
      const res = await getLedger(txId);
      setEntries(res.data);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to fetch ledger entries');
    } finally {
      setLoading(false);
    }
  };

  const handleAudit = async () => {
    setAuditLoading(true);
    setAuditResult(null);
    try {
      const res = await verifyLedgerAudit();
      setAuditResult(res.data);
    } catch (err) {
      setAuditResult({ valid: false, message: 'Failed to complete audit check or server unavailable' });
    } finally {
      setAuditLoading(false);
    }
  };

  const totalDebit = entries?.filter(e => e.type === 'DEBIT').reduce((s, e) => s + e.amount, 0) || 0;
  const totalCredit = entries?.filter(e => e.type === 'CREDIT').reduce((s, e) => s + e.amount, 0) || 0;
  const isBalanced = Math.abs(totalDebit - totalCredit) < 0.0001;

  return (
    <div className="fade-in">
      <div className="page-header">
        <h2>📒 Ledger</h2>
        <p>Audit double-entry accounting records for any transaction</p>
      </div>

      <div className="card">
        <div className="section-header mb-4" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div className="section-title"><BookOpen size={16} style={{ display: 'inline', marginRight: '8px' }} />Fetch Ledger Entries</div>
            <span className="badge badge-purple">Double-Entry</span>
          </div>
          <button className="btn" style={{ background: 'linear-gradient(135deg, #10b981, #059669)', color: 'white' }} onClick={handleAudit} disabled={auditLoading}>
            {auditLoading ? <span className="spinner" /> : <><ShieldCheck size={14} /> Cryptographic Audit</>}
          </button>
        </div>

        {auditResult && (
          <div className={`alert mt-4 ${auditResult.valid ? 'alert-success' : 'alert-error'}`}>
             {auditResult.valid ? '✅ ' : '❌ '} {auditResult.message}
          </div>
        )}

        <form onSubmit={handleFetch} style={{ marginTop: '20px' }}>
          <div className="form-grid" style={{ marginBottom: '16px' }}>
            <div className="form-group">
              <label>Transaction ID</label>
              <input className="form-control" id="ledger-tx-id" value={txId} onChange={e => setTxId(e.target.value)} placeholder="UUID transaction ID" required />
            </div>
          </div>
          <button className="btn btn-primary" id="fetch-ledger-btn" type="submit" disabled={loading}>
            {loading ? <><span className="spinner" />Fetching...</> : <><Search size={14} />Fetch Entries</>}
          </button>
        </form>

        {error && <div className="alert alert-error mt-4">{error}</div>}

        {entries && (
          <div className="result-panel slide-up">
            {/* Summary */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px', margin: '16px 0' }}>
              <div className="stat-card" style={{ padding: '16px' }}>
                <div className="stat-icon red"><ArrowDown size={16} /></div>
                <div className="stat-value" style={{ fontSize: '20px' }}>{totalDebit.toFixed(2)}</div>
                <div className="stat-label">Total Debits</div>
              </div>
              <div className="stat-card" style={{ padding: '16px' }}>
                <div className="stat-icon green"><ArrowUp size={16} /></div>
                <div className="stat-value" style={{ fontSize: '20px' }}>{totalCredit.toFixed(2)}</div>
                <div className="stat-label">Total Credits</div>
              </div>
              <div className="stat-card" style={{ padding: '16px' }}>
                <div className={`stat-icon ${isBalanced ? 'green' : 'red'}`}>⚖️</div>
                <div className="stat-value" style={{ fontSize: '18px' }}>{isBalanced ? 'BALANCED' : 'IMBALANCED'}</div>
                <div className="stat-label">Ledger Status</div>
              </div>
            </div>

            {/* Entries Table */}
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Seq #</th>
                    <th>Type</th>
                    <th>Account ID</th>
                    <th>Amount</th>
                    <th>Currency</th>
                    <th>Transaction ID</th>
                    <th>Block Hash</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry, i) => (
                    <tr key={i}>
                      <td className="text-muted text-xs font-mono">{entry.sequenceNumber}</td>
                      <td>
                        <span className={`badge ${entry.type === 'DEBIT' ? 'badge-error' : 'badge-success'}`}>
                          {entry.type === 'DEBIT' ? <ArrowDown size={10} /> : <ArrowUp size={10} />}
                          {entry.type}
                        </span>
                      </td>
                      <td className="font-mono text-sm">{entry.accountId}</td>
                      <td style={{ fontWeight: 700, color: entry.type === 'DEBIT' ? '#fb7185' : '#34d399' }}>
                        {entry.type === 'DEBIT' ? '-' : '+'}{entry.amount?.toFixed(2)}
                      </td>
                      <td><span className="tag">{entry.currency}</span></td>
                      <td className="truncate font-mono text-xs" style={{ maxWidth: '160px', color: 'var(--text-muted)' }}>{entry.transactionId}</td>
                      <td className="truncate font-mono text-xs" style={{ maxWidth: '120px', color: '#8b5cf6' }} title={entry.hash}>{entry.hash?.substring(0, 16)}...</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {entries.length === 0 && (
              <div className="empty-state">
                <div className="empty-state-icon">📭</div>
                <h3>No entries found</h3>
                <p>No ledger entries for this transaction ID</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
