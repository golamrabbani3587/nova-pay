import { useState, useEffect, useCallback } from 'react';
import { getSystemHealth, getSystemStats, adminVerifyLedger, getFxProviderStatus } from '../api';
import { ShieldCheck, Activity, Zap, AlertTriangle, CheckCircle, XCircle, RefreshCw, Server } from 'lucide-react';

const STATUS_COLORS = { UP: '#34d399', DOWN: '#f87171', DEGRADED: '#fbbf24', MOCK: '#a78bfa' };

function HealthBadge({ status }) {
  const color = STATUS_COLORS[status] || '#94a3b8';
  const icon = status === 'UP' ? <CheckCircle size={13} /> : status === 'DOWN' ? <XCircle size={13} /> : <Activity size={13} />;
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: '4px',
      padding: '2px 10px', borderRadius: '999px', fontSize: '11px', fontWeight: 700,
      background: `${color}22`, color, border: `1px solid ${color}44`,
    }}>
      {icon} {status}
    </span>
  );
}

export default function Admin() {
  const [health, setHealth] = useState(null);
  const [stats, setStats] = useState(null);
  const [ledgerAudit, setLedgerAudit] = useState(null);
  const [fxStatus, setFxStatus] = useState(null);
  const [loading, setLoading] = useState(false);
  const [auditLoading, setAuditLoading] = useState(false);
  const [lastRefresh, setLastRefresh] = useState(null);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [healthRes, statsRes] = await Promise.allSettled([
        getSystemHealth(),
        getSystemStats(),
      ]);
      if (healthRes.status === 'fulfilled') setHealth(healthRes.value.data);
      if (statsRes.status === 'fulfilled') setStats(statsRes.value.data);
      setLastRefresh(new Date());
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  const runLedgerAudit = async () => {
    setAuditLoading(true);
    try {
      const res = await adminVerifyLedger();
      setLedgerAudit(res.data);
    } catch (e) {
      setLedgerAudit({ error: e.response?.data?.error || e.message });
    } finally {
      setAuditLoading(false);
    }
  };

  const checkFxProvider = async () => {
    try {
      const res = await getFxProviderStatus();
      setFxStatus(res.data);
    } catch (e) {
      setFxStatus({ status: 'DOWN', error: e.response?.data?.error || e.message });
    }
  };

  useEffect(() => {
    fetchAll();
    checkFxProvider();
  }, [fetchAll]);

  const cardStyle = {
    background: 'var(--bg-card)',
    border: '1px solid var(--border)',
    borderRadius: '14px',
    padding: '20px',
    marginBottom: '20px',
  };

  return (
    <div className="fade-in">
      {/* Header */}
      <div style={{ ...cardStyle, background: 'linear-gradient(135deg,rgba(239,68,68,.12),rgba(251,191,36,.06))', border: '1px solid rgba(239,68,68,.25)', marginBottom: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <ShieldCheck size={32} style={{ color: '#f87171' }} />
            <div>
              <h2 style={{ fontSize: '22px', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
                Operations &amp; Compliance Panel
              </h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginTop: '2px' }}>
                Internal admin panel — service health, ledger integrity, incident response
              </p>
            </div>
          </div>
          <button className="btn btn-secondary" onClick={fetchAll} disabled={loading} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh
          </button>
        </div>
        {lastRefresh && (
          <p style={{ marginTop: '8px', fontSize: '11px', color: 'var(--text-muted)' }}>
            Last refreshed: {lastRefresh.toLocaleTimeString()}
          </p>
        )}
      </div>

      {/* Service Health */}
      <div style={cardStyle}>
        <div className="section-header mb-4">
          <div className="section-title"><Server size={16} style={{ display: 'inline', marginRight: '8px' }} />Service Health</div>
          {health && <HealthBadge status={health.overall === 'HEALTHY' ? 'UP' : 'DEGRADED'} />}
        </div>

        {!health ? (
          <p style={{ color: 'var(--text-muted)', fontSize: '13px' }}>Loading health status…</p>
        ) : (
          <div style={{ display: 'grid', gap: '10px' }}>
            {health.services?.map(svc => (
              <div key={svc.name} style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '10px 14px', background: 'rgba(255,255,255,0.03)',
                border: '1px solid var(--border)', borderRadius: '9px',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: STATUS_COLORS[svc.status] || '#94a3b8', boxShadow: `0 0 6px ${STATUS_COLORS[svc.status] || '#94a3b8'}` }} />
                  <span style={{ fontFamily: 'monospace', fontSize: '13px', color: 'var(--text-primary)' }}>{svc.name}</span>
                </div>
                <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                  {svc.latencyMs !== undefined && (
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{svc.latencyMs}ms</span>
                  )}
                  <HealthBadge status={svc.status} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
        {/* Ledger Integrity Audit */}
        <div style={cardStyle}>
          <div className="section-header mb-4">
            <div className="section-title">🔗 Ledger Hash Chain Audit</div>
          </div>
          <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '14px' }}>
            Recomputes the SHA-256 hash chain across all ledger entries to detect any tampered records.
            A broken chain means money may have been silently altered.
          </p>
          <button className="btn btn-primary" onClick={runLedgerAudit} disabled={auditLoading} style={{ width: '100%', marginBottom: '14px' }}>
            {auditLoading ? 'Verifying…' : '🔍 Run Integrity Audit'}
          </button>
          {ledgerAudit && (
            <div style={{
              padding: '14px', borderRadius: '10px',
              background: ledgerAudit.valid === false ? 'rgba(239,68,68,0.1)' : ledgerAudit.error ? 'rgba(251,191,36,0.1)' : 'rgba(52,211,153,0.1)',
              border: `1px solid ${ledgerAudit.valid === false ? 'rgba(239,68,68,0.3)' : ledgerAudit.error ? 'rgba(251,191,36,0.3)' : 'rgba(52,211,153,0.3)'}`,
            }}>
              {ledgerAudit.error ? (
                <p style={{ color: '#fbbf24', fontSize: '13px', margin: 0 }}>⚠️ {ledgerAudit.error}</p>
              ) : (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                    {ledgerAudit.valid
                      ? <CheckCircle size={16} style={{ color: '#34d399' }} />
                      : <AlertTriangle size={16} style={{ color: '#f87171' }} />}
                    <span style={{ fontWeight: 700, color: ledgerAudit.valid ? '#34d399' : '#f87171', fontSize: '14px' }}>
                      {ledgerAudit.valid ? 'Chain Intact' : 'TAMPER DETECTED'}
                    </span>
                  </div>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '12px', margin: 0 }}>{ledgerAudit.message}</p>
                  {typeof ledgerAudit.entriesChecked === 'number' && (
                    <p style={{ color: 'var(--text-muted)', fontSize: '11px', marginTop: '6px' }}>
                      Entries verified: {ledgerAudit.entriesChecked}
                    </p>
                  )}
                  {ledgerAudit.alert && (
                    <p style={{ color: '#f87171', fontSize: '12px', fontWeight: 600, marginTop: '8px' }}>
                      🚨 {ledgerAudit.alert}
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* FX Provider Status */}
        <div style={cardStyle}>
          <div className="section-header mb-4">
            <div className="section-title">💱 FX Provider Status</div>
          </div>
          <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '14px' }}>
            Tests live reachability of the FX rate provider. If DOWN, new quotes return 503 — never a stale rate.
            This demonstrates the failure trace in Jaeger.
          </p>
          <button className="btn btn-secondary" onClick={checkFxProvider} style={{ width: '100%', marginBottom: '14px' }}>
            🔄 Check Provider
          </button>
          {fxStatus && (
            <div style={{
              padding: '14px', borderRadius: '10px',
              background: fxStatus.status === 'DOWN' ? 'rgba(239,68,68,0.1)' : 'rgba(52,211,153,0.1)',
              border: `1px solid ${fxStatus.status === 'DOWN' ? 'rgba(239,68,68,0.3)' : 'rgba(52,211,153,0.3)'}`,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                <HealthBadge status={fxStatus.status} />
              </div>
              <p style={{ color: 'var(--text-secondary)', fontSize: '12px', margin: 0 }}>{fxStatus.message || fxStatus.error || `Provider: ${fxStatus.providerUrl}`}</p>
              {fxStatus.status === 'DOWN' && (
                <p style={{ color: '#fbbf24', fontSize: '11px', marginTop: '6px' }}>
                  ⚠️ Quote creation will return HTTP 503 until provider recovers
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* System Stats */}
      {stats && (
        <div style={cardStyle}>
          <div className="section-header mb-4">
            <div className="section-title"><Zap size={15} style={{ display: 'inline', marginRight: '8px' }} />System Configuration</div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '10px' }}>
            {Object.entries(stats.features || {}).map(([key, value]) => (
              <div key={key} style={{ padding: '12px', background: 'rgba(139,92,246,0.06)', border: '1px solid rgba(139,92,246,0.15)', borderRadius: '8px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px', textTransform: 'capitalize' }}>
                  {key.replace(/([A-Z])/g, ' $1')}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-primary)', fontWeight: 600 }}>{value}</div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: '14px', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            {Object.entries(stats.observability || {}).map(([tool, url]) => (
              <a key={tool} href={url.replace('http://prometheus', 'http://localhost').replace('http://grafana', 'http://localhost:3001').replace('http://jaeger', 'http://localhost:16686')} target="_blank" rel="noopener noreferrer" className="btn btn-secondary" style={{ fontSize: '12px', padding: '6px 14px' }}>
                🔗 {tool}
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
