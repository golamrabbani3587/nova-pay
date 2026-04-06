import { useState, useEffect, useRef } from 'react';
import { createFXQuote, getFXQuote } from '../api';
import { v4 as uuidv4 } from 'uuid';
import { TrendingUp, RefreshCw, Clock, CheckCircle2, XCircle } from 'lucide-react';

export default function FXExchange() {
  const [tab, setTab] = useState('quote');

  // Create quote state
  const [from, setFrom] = useState('USD');
  const [to, setTo] = useState('EUR');
  const [amount, setAmount] = useState('');
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteResult, setQuoteResult] = useState(null);
  const [quoteError, setQuoteError] = useState('');
  const [countdown, setCountdown] = useState(0);
  const timerRef = useRef(null);

  // Check quote state
  const [checkId, setCheckId] = useState('');
  const [checkLoading, setCheckLoading] = useState(false);
  const [checkResult, setCheckResult] = useState(null);
  const [checkError, setCheckError] = useState('');

  useEffect(() => {
    if (countdown > 0) {
      timerRef.current = setTimeout(() => setCountdown(c => c - 1), 1000);
    }
    return () => clearTimeout(timerRef.current);
  }, [countdown]);

  const currencies = ['USD', 'EUR', 'GBP', 'AUD', 'CAD', 'JPY', 'CHF', 'SGD'];

  const handleCreateQuote = async (e) => {
    e.preventDefault();
    setQuoteLoading(true);
    setQuoteResult(null);
    setQuoteError('');
    try {
      const res = await createFXQuote(from, to, parseFloat(amount), uuidv4());
      setQuoteResult(res.data);
      setCountdown(60);
    } catch (err) {
      setQuoteError(err.response?.data?.error || 'Failed to create quote');
    } finally {
      setQuoteLoading(false);
    }
  };

  const handleCheckQuote = async (e) => {
    e.preventDefault();
    setCheckLoading(true);
    setCheckResult(null);
    setCheckError('');
    try {
      const res = await getFXQuote(checkId);
      setCheckResult(res.data);
    } catch (err) {
      setCheckError(err.response?.data?.error || 'Quote not found');
    } finally {
      setCheckLoading(false);
    }
  };

  const progressPct = Math.round((countdown / 60) * 100);

  return (
    <div className="fade-in">
      <div className="page-header">
        <h2>💱 FX Exchange</h2>
        <p>Lock exchange rates with time-limited quotes (60 second TTL)</p>
      </div>

      <div className="tabs">
        <button className={`tab ${tab === 'quote' ? 'active' : ''}`} onClick={() => setTab('quote')}>Create Quote</button>
        <button className={`tab ${tab === 'check' ? 'active' : ''}`} onClick={() => setTab('check')}>Check Quote</button>
      </div>

      {tab === 'quote' && (
        <div className="card slide-up">
          <div className="section-header mb-4">
            <div className="section-title"><TrendingUp size={16} style={{ display: 'inline', marginRight: '8px' }} />Create FX Quote</div>
            <span className="badge badge-warn"><Clock size={10} />60s TTL</span>
          </div>
          <form onSubmit={handleCreateQuote}>
            <div className="form-grid" style={{ marginBottom: '16px' }}>
              <div className="form-group">
                <label>From Currency</label>
                <select className="form-control" id="fx-from" value={from} onChange={e => setFrom(e.target.value)}>
                  {currencies.map(c => <option key={c}>{c}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>To Currency</label>
                <select className="form-control" id="fx-to" value={to} onChange={e => setTo(e.target.value)}>
                  {currencies.map(c => <option key={c}>{c}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>Amount</label>
                <input className="form-control" id="fx-amount" type="number" min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} placeholder="500.00" required />
              </div>
            </div>
            <button className="btn btn-primary" id="create-fx-quote-btn" type="submit" disabled={quoteLoading}>
              {quoteLoading ? <><span className="spinner" />Locking rate...</> : <><TrendingUp size={14} />Lock Rate</>}
            </button>
          </form>

          {quoteError && <div className="alert alert-error mt-4"><XCircle size={16} />{quoteError}</div>}
          {quoteResult && (
            <div className="result-panel">
              <div className="card mt-4 glow-cyan" style={{ background: 'linear-gradient(135deg, rgba(6,182,212,0.08), rgba(139,92,246,0.05))' }}>
                <div style={{ textAlign: 'center', padding: '8px 0 16px' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '6px' }}>Locked Rate</div>
                  <div style={{ fontSize: '36px', fontWeight: 900, fontFamily: "'Space Grotesk', sans-serif", color: '#22d3ee' }}>
                    {quoteResult.rate}
                  </div>
                  <div style={{ fontSize: '14px', color: 'var(--text-secondary)', marginTop: '4px' }}>{from} → {to}</div>
                </div>

                <div style={{ marginBottom: '14px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                    <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Expires in</span>
                    <span style={{ fontSize: '12px', fontWeight: 700, color: countdown > 15 ? '#34d399' : countdown > 5 ? '#fbbf24' : '#fb7185' }}>
                      {countdown}s
                    </span>
                  </div>
                  <div className="progress-bar">
                    <div className="progress-fill" style={{ width: `${progressPct}%`, background: countdown > 15 ? 'linear-gradient(90deg, #10b981, #34d399)' : countdown > 5 ? 'linear-gradient(90deg, #f59e0b, #fbbf24)' : 'linear-gradient(90deg, #f43f5e, #fb7185)' }} />
                  </div>
                </div>

                <div className="info-row"><span className="info-label">Quote ID</span><span className="info-value font-mono text-xs truncate">{quoteResult.quoteId}</span></div>
                <div className="info-row"><span className="info-label">Converted amount</span><span className="info-value">{(parseFloat(amount) * quoteResult.rate).toFixed(4)} {to}</span></div>

                <button
                  className="btn btn-secondary btn-sm mt-4"
                  style={{ marginTop: '12px' }}
                  onClick={() => { navigator.clipboard.writeText(quoteResult.quoteId); }}
                >
                  📋 Copy Quote ID
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'check' && (
        <div className="card slide-up">
          <div className="section-header mb-4">
            <div className="section-title">Check Quote Status</div>
          </div>
          <form onSubmit={handleCheckQuote}>
            <div className="form-grid" style={{ marginBottom: '16px' }}>
              <div className="form-group">
                <label>Quote ID</label>
                <input className="form-control" id="check-quote-id" value={checkId} onChange={e => setCheckId(e.target.value)} placeholder="paste-quote-uuid-here" required />
              </div>
            </div>
            <button className="btn btn-secondary" id="check-quote-btn" type="submit" disabled={checkLoading}>
              {checkLoading ? <><span className="spinner" />Checking...</> : <>Check Status</>}
            </button>
          </form>

          {checkError && <div className="alert alert-error mt-4">{checkError}</div>}
          {checkResult && (
            <div className="result-panel">
              <div className="card mt-4">
                <div className="info-row"><span className="info-label">Quote ID</span><span className="info-value font-mono text-xs">{checkResult.quoteId}</span></div>
                <div className="info-row">
                  <span className="info-label">Status</span>
                  <span className={`badge ${checkResult.status === 'USED' ? 'badge-warn' : checkResult.validity ? 'badge-success' : 'badge-error'}`}>
                    {checkResult.status}
                  </span>
                </div>
                <div className="info-row"><span className="info-label">Valid</span><span className={`badge ${checkResult.validity ? 'badge-success' : 'badge-error'}`}>{checkResult.validity ? 'YES' : 'NO'}</span></div>
                {checkResult.remainingTimeSeconds !== undefined && (
                  <div className="info-row"><span className="info-label">Remaining</span><span className="info-value">{checkResult.remainingTimeSeconds}s</span></div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
