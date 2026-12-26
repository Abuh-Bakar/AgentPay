import { useEffect, useState } from 'react';
import { Shield, User, Bell, CheckCircle2, XCircle, Clock } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { approvalsApi, authApi } from '../services/api.js';
import { EmptyState, StatusBadge, formatAmount, formatDate } from '../components/UI.jsx';

export default function SettingsPage() {
  const { user, refreshUser } = useAuth();
  const [approvals, setApprovals] = useState([]);
  const [loadingApprovals, setLoadingApprovals] = useState(true);
  const [profile, setProfile] = useState({ name: user?.name || '', stellarPublicKey: user?.stellarPublicKey || '' });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [msgType, setMsgType] = useState('success');

  const loadApprovals = async () => {
    setLoadingApprovals(true);
    try {
      const res = await approvalsApi.list();
      setApprovals(res.data || []);
    } catch {
      // ignore
    } finally {
      setLoadingApprovals(false);
    }
  };

  useEffect(() => { loadApprovals(); }, []);
  useEffect(() => {
    setProfile({ name: user?.name || '', stellarPublicKey: user?.stellarPublicKey || '' });
  }, [user]);

  const handleProfileSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    try {
      await authApi.updateProfile(profile);
      await refreshUser();
      setMsg('Profile updated.');
      setMsgType('success');
    } catch (err) {
      setMsg(err.response?.data?.error || 'Failed to update profile.');
      setMsgType('error');
    } finally {
      setSaving(false);
    }
  };

  const decide = async (approval, action) => {
    const note = window.prompt(action === 'approve' ? 'Approval note (optional):' : 'Rejection reason (optional):') || '';
    try {
      if (action === 'approve') await approvalsApi.approve(approval._id, note);
      else await approvalsApi.reject(approval._id, note);
      await loadApprovals();
    } catch (err) {
      alert(err.response?.data?.error || `Failed to ${action} request.`);
    }
  };

  const pending = approvals.filter((a) => a.status === 'pending');

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Settings & approvals</h2>
          <p>Manage your profile and review agent payment requests that need human approval.</p>
        </div>
      </div>

      <div className="content-grid-equal">
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Profile</h3>
              <p className="card-subtitle">Your account details.</p>
            </div>
          </div>

          {msg && <div className={msgType === 'error' ? 'error-banner' : 'success-banner'}>{msg}</div>}

          <form onSubmit={handleProfileSave}>
            <div className="form-group">
              <label className="form-label">Name</label>
              <input className="input" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} required />
            </div>
            <div className="form-group">
              <label className="form-label">Email</label>
              <input className="input" value={user?.email || ''} disabled style={{ opacity: 0.7, cursor: 'not-allowed' }} />
              <span className="form-hint">Email cannot be changed in this MVP.</span>
            </div>
            <div className="form-group">
              <label className="form-label">Your Stellar public key (optional)</label>
              <input className="input mono" value={profile.stellarPublicKey} onChange={(e) => setProfile({ ...profile, stellarPublicKey: e.target.value })} placeholder="G..." />
              <span className="form-hint">Optional reference address for your own account. AgentPay uses a server-managed testnet payer wallet for autonomous signing.</span>
            </div>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : 'Save profile'}
            </button>
          </form>
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Security notes</h3>
              <p className="card-subtitle">How AgentPay protects payments.</p>
            </div>
          </div>
          <div className="settings-section">
            <div className="security-list">
              <SecurityItem icon={Shield} title="Server-side spending enforcement" text="Per-agent limits, per-transaction caps, and approval thresholds are checked in the backend with atomic reservations — never by the AI alone." />
              <SecurityItem icon={CheckCircle2} title="Verified settlement only" text="A transaction is marked completed only after the Stellar Horizon API confirms the payment on testnet and the paid service delivers the response." />
              <SecurityItem icon={User} title="Human-in-the-loop approvals" text="When a purchase exceeds the configured threshold, the agent pauses and no funds move until you explicitly approve." />
              <SecurityItem icon={Clock} title="Idempotent execution" text="Execution requests carry idempotency keys to prevent accidental duplicate charges." />
            </div>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 20 }}>
        <div className="card-header">
          <div>
            <h3 className="card-title">Payment approvals</h3>
            <p className="card-subtitle">Payments above an agent&apos;s approval threshold appear here. Approving triggers the real Stellar testnet settlement.</p>
          </div>
          <div className="badge badge-warning">{pending.length} pending</div>
        </div>

        {loadingApprovals ? (
          <div className="page-loading" style={{ minHeight: 160 }}><div className="spinner" /><p>Loading approvals…</p></div>
        ) : approvals.length === 0 ? (
          <EmptyState icon={Bell} title="No approval requests" description="When an agent hits its approval threshold, the request will pause here for your decision." />
        ) : (
          <div>
            {approvals.map((a) => (
              <div className="approval-card" key={a._id}>
                <div className="approval-top">
                  <div>
                    <p className="approval-title">
                      {a.agentId?.name || 'Agent'} wants to pay {formatAmount(a.requestedAmount, a.currency)}
                    </p>
                    <p className="approval-meta">
                      Service: {a.serviceId?.name || '—'} {a.serviceId?.price ? `(${formatAmount(a.serviceId.price, a.currency)})` : ''}
                      <br />
                      Requested: {formatDate(a.createdAt)} {a.expiresAt ? `• Expires: ${formatDate(a.expiresAt)}` : ''}
                      {a.reason ? <><br />Reason: {a.reason}</> : null}
                    </p>
                  </div>
                  <StatusBadge status={a.status} />
                </div>
                {a.status === 'pending' && (
                  <div className="approval-actions">
                    <button className="btn btn-primary btn-sm" onClick={() => decide(a, 'approve')}>
                      <CheckCircle2 size={14} /> Approve & pay
                    </button>
                    <button className="btn btn-danger btn-sm" onClick={() => decide(a, 'reject')}>
                      <XCircle size={14} /> Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function SecurityItem({ icon: Icon, title, text }) {
  return (
    <div style={{ display: 'flex', gap: 14, padding: '14px 0', borderBottom: '1px solid var(--border-subtle)' }}>
      <div style={{ width: 34, height: 34, background: 'rgba(124,92,255,0.1)', color: '#b0a0ff', borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Icon size={17} />
      </div>
      <div>
        <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)', marginBottom: 4 }}>{title}</div>
        <div style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.7 }}>{text}</div>
      </div>
    </div>
  );
}
