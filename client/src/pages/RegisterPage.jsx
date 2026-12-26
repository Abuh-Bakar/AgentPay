import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Zap, Mail, Lock, User, ArrowRight, Bot, Shield, Activity } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirm) {
      setError('Passwords do not match.');
      return;
    }
    if (form.password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setSubmitting(true);
    try {
      await register({ name: form.name, email: form.email, password: form.password });
      navigate('/app');
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to create account.');
    } finally {
      setSubmitting(false);
    }
  };

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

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
          <h1>Give your agents<br /><span className="highlight">a wallet.</span></h1>
          <p>Create agents, set spending limits, and let them purchase real digital services on Stellar &mdash; autonomously and safely.</p>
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
            <p className="auth-eyebrow" style={{ marginBottom: 16 }}>Get started</p>
            <h2>Create your account</h2>
            <p>Set up AgentPay in under a minute.</p>
          </div>

          {error && <div className="error-banner">{error}</div>}

          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label className="form-label" htmlFor="name">Full name</label>
              <div className="input-with-icon">
                <User size={18} className="input-icon" />
                <input id="name" className="input" type="text" placeholder="Your name" value={form.name} onChange={set('name')} required minLength={2} />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="email">Email address</label>
              <div className="input-with-icon">
                <Mail size={18} className="input-icon" />
                <input id="email" className="input" type="email" autoComplete="email" placeholder="you@example.com" value={form.email} onChange={set('email')} required />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="password">Password</label>
              <div className="input-with-icon">
                <Lock size={18} className="input-icon" />
                <input id="password" className="input" type="password" autoComplete="new-password" placeholder="At least 8 characters" value={form.password} onChange={set('password')} required minLength={8} />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="confirm">Confirm password</label>
              <div className="input-with-icon">
                <Lock size={18} className="input-icon" />
                <input id="confirm" className="input" type="password" autoComplete="new-password" placeholder="Repeat your password" value={form.confirm} onChange={set('confirm')} required minLength={8} />
              </div>
            </div>

            <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
              {submitting ? 'Creating account…' : 'Create account'}
              {!submitting && <ArrowRight size={16} />}
            </button>
          </form>

          <p className="auth-footer">
            Already have an account? <Link to="/login">Sign in</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
