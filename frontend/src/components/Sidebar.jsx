import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import {
  LayoutDashboard, ArrowLeftRight, Wallet, TrendingUp,
  BookOpen, Users, LogOut, Activity, ShieldCheck
} from 'lucide-react';

const navItems = [
  { label: 'Overview', icon: LayoutDashboard, to: '/' },
  { label: 'Accounts', icon: Wallet, to: '/accounts' },
  { label: 'Transfers', icon: ArrowLeftRight, to: '/transfers' },
  { label: 'FX Exchange', icon: TrendingUp, to: '/fx' },
  { label: 'Ledger', icon: BookOpen, to: '/ledger' },
  { label: 'Payroll', icon: Users, to: '/payroll' },
  { label: 'Metrics', icon: Activity, to: '/metrics' },
  { label: 'Admin Panel', icon: ShieldCheck, to: '/admin' },
];

export default function Sidebar() {
  const { user, logoutUser } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logoutUser();
    navigate('/login');
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-logo">
        <h1>⚡ NovaPay</h1>
        <span>Financial Microservices Platform</span>
      </div>

      <nav className="sidebar-nav">
        <div className="nav-section-label">Navigation</div>
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
          >
            <item.icon className="icon" size={18} />
            {item.label}
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-footer">
        <div className="user-chip">
          <div className="user-avatar">
            {user?.userId?.[0]?.toUpperCase() || 'U'}
          </div>
          <div className="user-chip-info">
            <div className="user-chip-name">{user?.userId || 'User'}</div>
            <div className="user-chip-role">Authenticated</div>
          </div>
          <button className="logout-btn" onClick={handleLogout} title="Logout">
            <LogOut size={15} />
          </button>
        </div>
      </div>
    </aside>
  );
}
