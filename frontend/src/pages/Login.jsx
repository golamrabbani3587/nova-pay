import { useState } from 'react';
import { login, register } from '../api';
import { useAuth } from '../AuthContext';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader } from 'lucide-react';

export default function Login() {
  const [tab, setTab] = useState('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [alert, setAlert] = useState(null);
  const { loginUser } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setAlert(null);
    try {
      if (tab === 'login') {
        const res = await login(username, password);
        loginUser(res.data);
        navigate('/');
      } else {
        await register(username, password);
        setAlert({ type: 'success', msg: 'Registered! Please log in.' });
        setTab('login');
      }
    } catch (err) {
      setAlert({ type: 'error', msg: err.response?.data?.error || 'Something went wrong' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-card">
        <div className="auth-logo">
          <h1>⚡ NovaPay</h1>
          <p>Financial Microservices Platform</p>
        </div>

        <div className="auth-tabs">
          <button className={`auth-tab ${tab === 'login' ? 'active' : ''}`} onClick={() => { setTab('login'); setAlert(null); }}>
            Sign In
          </button>
          <button className={`auth-tab ${tab === 'register' ? 'active' : ''}`} onClick={() => { setTab('register'); setAlert(null); }}>
            Register
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-group mb-4">
            <label htmlFor="username">Username</label>
            <input
              id="username"
              className="form-control"
              type="text"
              placeholder="Enter username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoFocus
            />
          </div>
          <div className="form-group mb-4">
            <label htmlFor="password">Password</label>
            <div style={{ position: 'relative' }}>
              <input
                id="password"
                className="form-control"
                type={showPwd ? 'text' : 'password'}
                placeholder="Enter password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                style={{ paddingRight: '42px' }}
              />
              <button
                type="button"
                onClick={() => setShowPwd(!showPwd)}
                style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
              >
                {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {alert && (
            <div className={`alert alert-${alert.type === 'error' ? 'error' : 'success'} mb-4`}>
              {alert.msg}
            </div>
          )}

          <button className="btn btn-primary w-full" type="submit" disabled={loading} style={{ marginTop: '8px' }}>
            {loading ? <><span className="spinner" /> Processing...</> : (tab === 'login' ? 'Sign In' : 'Create Account')}
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: '20px' }}>
          <p className="text-xs text-muted">Protected by JWT · Powered by NovaPay</p>
        </div>
      </div>
    </div>
  );
}
