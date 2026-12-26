import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Zap, Mail, Lock, ArrowRight, Bot, Shield, Activity } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(form);
      navigate('/app');
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to sign in. Check your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-side">
        <div className="auth-side-grid" aria-hidden="true" />
        <Link to="/" className="auth-brand">
          <div className="auth-brand-mark"><Zap size={22} /></div>
          <span className="auth-brand-name">AgentPay</span>
        </Link>

        <div className="auth-hero">
          <p className="auth-eyebrow"><span className="dot dot-live" /> Stellar Testnet</p>
          <h1>Your agents.<br /><span className="highlight">Your rules.</span></h1>
          <p>Sign in to manage AI agents that can discover services and pay on-chain &mdash; within the limits you set.</p>
        </div>

        <div className="auth-features">
          <div className="auth-feature">
            <div className="auth-feature-icon"><Bot size={18} /></div>
            <div><strong>Autonomous agents</strong><span>Task-driven service discovery and purchasing.</span></div>
          </div>
          <div className="auth-feature">
            <div className="auth-feature-icon"><Shield size={18} /></div>
            <div><strong>Enforced spending limits</strong><span>Server-side policy checks on every payment.</span></div>
          </div>
          <div className="auth-feature">
            <div className="auth-feature-icon"><Activity size={18} /></div>
            <div><strong>Verifiable settlement</strong><span>Every transaction confirmed on Stellar.</span></div>
          </div>
        </div>
      </div>

      <div className="auth-main">
        <div className="auth-card">
          <div className="auth-card-header">
            <p className="auth-eyebrow" style={{ marginBottom: 16 }}>Welcome back</p>
            <h2>Sign in to AgentPay</h2>
            <p>Manage your agents, wallet, and transactions.</p>
          </div>

          {error && <div className="error-banner">{error}</div>}

          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label className="form-label" htmlFor="email">Email address</label>
              <div className="input-with-icon">
                <Mail size={18} className="input-icon" />
                <input
                  id="email"
                  className="input"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  required
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="password">Password</label>
              <div className="input-with-icon">
                <Lock size={18} className="input-icon" />
                <input
                  id="password"
                  className="input"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  required
                />
              </div>
            </div>

            <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
              {submitting ? 'Signing in…' : 'Sign in'}
              {!submitting && <ArrowRight size={16} />}
            </button>
          </form>

          <p className="auth-footer">
            Don&apos;t have an account? <Link to="/register">Create one</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
