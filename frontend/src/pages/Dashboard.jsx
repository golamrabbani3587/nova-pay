import { useAuth } from '../AuthContext';
import { Wallet, ArrowLeftRight, TrendingUp, BookOpen, Users, Zap, Activity, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';

const features = [
  { icon: Wallet, label: 'Accounts', desc: 'Create & manage multi-currency accounts', to: '/accounts', color: 'purple' },
  { icon: ArrowLeftRight, label: 'Transfers', desc: 'Instant local & international payments', to: '/transfers', color: 'cyan' },
  { icon: TrendingUp, label: 'FX Exchange', desc: 'Locked FX rates with 60s TTL quotes', to: '/fx', color: 'green' },
  { icon: BookOpen, label: 'Ledger', desc: 'Double-entry ledger audit trail', to: '/ledger', color: 'amber' },
  { icon: Users, label: 'Payroll', desc: 'Async payroll queue via BullMQ + Redis', to: '/payroll', color: 'purple' },
  { icon: Activity, label: 'Metrics', desc: 'Prometheus & Grafana observability', to: '/metrics', color: 'cyan' },
];

const microservices = [
  { name: 'transaction-service', port: 4000, color: 'purple', status: 'ONLINE' },
  { name: 'ledger-service', port: 4001, color: 'cyan', status: 'ONLINE' },
  { name: 'account-service', port: 4002, color: 'green', status: 'ONLINE' },
  { name: 'fx-service', port: 4003, color: 'amber', status: 'ONLINE' },
  { name: 'payroll-service', port: 4004, color: 'purple', status: 'ONLINE' },
  { name: 'admin-service', port: 4005, color: 'cyan', status: 'ONLINE' },
];

export default function Dashboard() {
  const { user } = useAuth();

  return (
    <div className="fade-in">
      {/* Hero */}
      <div className="card mb-6" style={{
        background: 'linear-gradient(135deg, rgba(139,92,246,0.15) 0%, rgba(6,182,212,0.08) 50%, rgba(16,185,129,0.06) 100%)',
        border: '1px solid rgba(139,92,246,0.25)',
        padding: '32px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '12px' }}>
          <div style={{ fontSize: '40px' }}>⚡</div>
          <div>
            <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '28px', fontWeight: 800, background: 'linear-gradient(135deg, #c4b5fd, #67e8f9)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', backgroundClip: 'text', letterSpacing: '-0.5px' }}>
              Welcome back, {user?.userId}
            </h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '14px', marginTop: '4px' }}>
              NovaPay is running. All microservices operational via NGINX gateway on <span className="tag">:80</span>
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginTop: '8px' }}>
          <span className="badge badge-success">● Gateway Active</span>
          <span className="badge badge-info">JWT Auth Enabled</span>
          <span className="badge badge-purple">Idempotency Protected</span>
          <span className="badge badge-warn">Redis Queue Active</span>
        </div>
      </div>

      {/* Stats */}
      <div className="stat-grid">
        {[
          { icon: '⚡', label: 'Microservices', value: '6', color: 'purple', change: '100% Online' },
          { icon: '🔀', label: 'API Endpoints', value: '11', color: 'cyan', change: 'All Routed' },
          { icon: '🛡️', label: 'Auth Method', value: 'JWT', color: 'green', change: '1h Expiry' },
          { icon: '📊', label: 'Ledger Type', value: '2-Entry', color: 'amber', change: 'Double-entry' },
          { icon: '⏱️', label: 'FX Quote TTL', value: '60s', color: 'purple', change: 'Rate Locked' },
        ].map((s) => (
          <div className="stat-card" key={s.label}>
            <div className={`stat-icon ${s.color}`}>{s.icon}</div>
            <div className="stat-value">{s.value}</div>
            <div className="stat-label">{s.label}</div>
            <div className="stat-change up">{s.change}</div>
          </div>
        ))}
      </div>

      <div className="grid-2" style={{ gap: '20px' }}>
        {/* Feature Cards */}
        <div className="card">
          <div className="section-header mb-4">
            <div className="section-title">🧩 Platform Features</div>
          </div>
          <div style={{ display: 'grid', grid: 'auto / 1fr 1fr', gap: '12px' }}>
            {features.map((f) => (
              <Link
                key={f.to}
                to={f.to}
                style={{ textDecoration: 'none' }}
              >
                <div style={{
                  padding: '14px',
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  transition: 'var(--transition)',
                  cursor: 'pointer',
                }}
                  onMouseEnter={e => e.currentTarget.style.borderColor = 'rgba(139,92,246,0.4)'}
                  onMouseLeave={e => e.currentTarget.style.borderColor = 'var(--border)'}
                >
                  <f.icon size={20} style={{ color: f.color === 'cyan' ? '#22d3ee' : f.color === 'green' ? '#34d399' : f.color === 'amber' ? '#fbbf24' : '#a78bfa', marginBottom: '8px' }} />
                  <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '3px' }}>{f.label}</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{f.desc}</div>
                </div>
              </Link>
            ))}
          </div>
        </div>

        {/* Architecture */}
        <div className="card">
          <div className="section-header mb-4">
            <div className="section-title">🏗️ Architecture</div>
            <span className="badge badge-success">● All Online</span>
          </div>
          {microservices.map((svc) => (
            <div key={svc.name} style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '10px 12px', background: 'var(--bg-card)',
              border: '1px solid var(--border)', borderRadius: '8px', marginBottom: '8px',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{
                  width: '8px', height: '8px', borderRadius: '50%',
                  background: svc.color === 'cyan' ? '#22d3ee' : svc.color === 'green' ? '#34d399' : svc.color === 'amber' ? '#fbbf24' : '#a78bfa',
                  boxShadow: `0 0 6px currentColor`,
                  animation: 'pulse 2s infinite',
                }} />
                <span style={{ fontSize: '13px', fontFamily: 'monospace', color: 'var(--text-primary)' }}>{svc.name}</span>
              </div>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <span className="tag">:{svc.port}</span>
                <span className="badge badge-success" style={{ fontSize: '10px' }}>ONLINE</span>
              </div>
            </div>
          ))}
          <div style={{ marginTop: '12px', padding: '10px 12px', background: 'rgba(139,92,246,0.08)', borderRadius: '8px', border: '1px solid rgba(139,92,246,0.2)' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px' }}>API Gateway</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ShieldCheck size={14} style={{ color: '#a78bfa' }} />
              <span style={{ fontSize: '13px', fontWeight: 600, color: '#c4b5fd' }}>NGINX → localhost:80</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
