import { useState, useEffect } from 'react';
import { Activity, RefreshCw } from 'lucide-react';

export default function Metrics() {
  const [metrics, setMetrics] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lastFetched, setLastFetched] = useState(null);

  const fetchMetrics = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/metrics');
      const text = await res.text();
      setMetrics(text);
      setLastFetched(new Date());
    } catch (err) {
      setError('Cannot reach /metrics endpoint. Ensure backend is running on port 80.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMetrics();
  }, []);

  // Parse Prometheus text to JSON-ish display
  const lines = metrics.split('\n').filter(l => l.trim());
  const comments = lines.filter(l => l.startsWith('#'));
  const values = lines.filter(l => !l.startsWith('#') && l.trim());

  return (
    <div className="fade-in">
      <div className="page-header">
        <h2>📊 Metrics & Monitoring</h2>
        <p>Prometheus metrics exposed by the admin service</p>
      </div>

      <div style={{ display: 'flex', gap: '16px', marginBottom: '20px', alignItems: 'center' }}>
        <button className="btn btn-primary btn-sm" id="refresh-metrics-btn" onClick={fetchMetrics} disabled={loading}>
          {loading ? <><span className="spinner" />Fetching...</> : <><RefreshCw size={13} />Refresh</>}
        </button>
        {lastFetched && <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Last updated: {lastFetched.toLocaleTimeString()}</span>}
      </div>

      {error && <div className="alert alert-error mb-4">{error}</div>}

      {/* Highlights */}
      {values.length > 0 && (
        <div className="stat-grid mb-6" style={{ marginBottom: '20px' }}>
          {[
            { label: 'Total Metrics', value: values.length, icon: '📈', color: 'purple' },
            { label: 'Help Entries', value: comments.filter(c => c.startsWith('# HELP')).length, icon: '📋', color: 'cyan' },
            { label: 'Type Entries', value: comments.filter(c => c.startsWith('# TYPE')).length, icon: '🏷️', color: 'green' },
            { label: 'Endpoint', value: ':80', icon: '🌐', color: 'amber' },
          ].map(s => (
            <div className="stat-card" key={s.label}>
              <div className={`stat-icon ${s.color}`}>{s.icon}</div>
              <div className="stat-value" style={{ fontSize: '22px' }}>{s.value}</div>
              <div className="stat-label">{s.label}</div>
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <div className="section-header mb-4">
          <div className="section-title"><Activity size={16} style={{ display: 'inline', marginRight: '8px' }} />Raw Prometheus Output</div>
          <span className="badge badge-success">text/plain</span>
        </div>
        {loading && !metrics ? (
          <div style={{ textAlign: 'center', padding: '40px' }}>
            <div className="spinner spinner-lg" style={{ margin: '0 auto' }} />
            <p style={{ marginTop: '16px', color: 'var(--text-muted)' }}>Fetching metrics...</p>
          </div>
        ) : (
          <div className="code-block" style={{ maxHeight: '500px', fontSize: '11px', lineHeight: '1.8' }}>
            {metrics || 'No metrics available. Is the backend running?'}
          </div>
        )}
      </div>

      {/* Parsed Table */}
      {values.length > 0 && (
        <div className="card mt-6" style={{ marginTop: '20px' }}>
          <div className="section-header mb-4">
            <div className="section-title">Parsed Metric Values</div>
          </div>
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Metric Name</th>
                  <th>Labels</th>
                  <th>Value</th>
                </tr>
              </thead>
              <tbody>
                {values.slice(0, 40).map((line, i) => {
                  const match = line.match(/^([^\s{]+)(\{[^}]*\})?\s+(.+)$/);
                  if (!match) return null;
                  return (
                    <tr key={i}>
                      <td className="font-mono text-xs" style={{ color: '#a78bfa' }}>{match[1]}</td>
                      <td className="font-mono text-xs" style={{ color: 'var(--text-muted)' }}>{match[2] || '—'}</td>
                      <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{match[3]}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {values.length > 40 && (
            <p style={{ textAlign: 'center', padding: '12px', fontSize: '12px', color: 'var(--text-muted)' }}>
              Showing 40 of {values.length} metrics. See raw output above for full list.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
