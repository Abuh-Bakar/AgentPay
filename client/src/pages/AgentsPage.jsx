import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, Plus, Play, Pencil, Trash2, Search, Pause, Activity } from 'lucide-react';
import { agentsApi } from '../services/api.js';
import { StatusBadge, EmptyState, Modal, formatAmount } from '../components/UI.jsx';

const emptyForm = {
  name: '',
  description: '',
  defaultTask: '',
  spendingLimit: '1',
  perTransactionLimit: '0.5',
  requiresApprovalAbove: '0.1',
  currency: 'USDC'
};

export default function AgentsPage() {
  const [agents, setAgents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const load = async () => {
    try {
      setLoading(true);
      const res = await agentsApi.list();
      setAgents(res.data);
      setError('');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load agents.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const filtered = agents.filter((a) => {
    const q = query.toLowerCase().trim();
    if (!q) return true;
    return [a.name, a.description, a.defaultTask].some((v) => (v || '').toLowerCase().includes(q));
  });

  const handleCreate = async (e) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      const payload = {
        ...form,
        spendingLimit: Number(form.spendingLimit),
        perTransactionLimit: Number(form.perTransactionLimit),
        requiresApprovalAbove: Number(form.requiresApprovalAbove)
      };
      await agentsApi.create(payload);
      setShowCreate(false);
      setForm(emptyForm);
      await load();
    } catch (err) {
      setFormError(err.response?.data?.error || 'Failed to create agent.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (agent) => {
    if (!window.confirm(`Delete "${agent.name}"? This cannot be undone.`)) return;
    try {
      await agentsApi.remove(agent._id);
      setAgents((prev) => prev.filter((a) => a._id !== agent._id));
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to delete agent.');
    }
  };

  const handleToggle = async (agent) => {
    try {
      const next = agent.status === 'active' ? 'inactive' : 'active';
      const res = await agentsApi.update(agent._id, { status: next });
      setAgents((prev) => prev.map((a) => (a._id === agent._id ? res.data : a)));
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to update agent.');
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>My agents</h2>
          <p>Create and manage AI agents that can purchase services within your spending rules.</p>
        </div>
        <div className="page-header-actions">
          <button className="btn btn-primary" onClick={() => setShowCreate(true)}>
            <Plus size={16} /> Create agent
          </button>
        </div>
      </div>

      {error && <div className="error-banner">{error}</div>}

      <div className="filters-bar">
        <div className="search-input-wrap">
          <Search size={16} className="search-icon" />
          <input
            className="input"
            placeholder="Search agents…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      {loading ? (
        <div className="page-loading" style={{ minHeight: 260 }}><div className="spinner" /><p>Loading agents…</p></div>
      ) : filtered.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Bot}
            title={agents.length === 0 ? 'No agents yet' : 'No matching agents'}
            description={
              agents.length === 0
                ? 'Create your first AI agent, give it a task and a spending limit, and let it purchase services on your behalf.'
                : 'Try a different search.'
            }
            action={agents.length === 0 ? <button className="btn btn-primary" onClick={() => setShowCreate(true)}><Plus size={16} /> Create agent</button> : null}
          />
        </div>
      ) : (
        <div className="agents-grid">
          {filtered.map((agent) => {
            const spent = Number(agent.spentAmount || 0);
            const limit = Number(agent.spendingLimit || 0);
            const pct = limit > 0 ? Math.min(100, (spent / limit) * 100) : 0;
            const fillClass = pct >= 90 ? 'danger' : pct >= 70 ? 'warning' : '';
            return (
              <div className="agent-card" key={agent._id}>
                <div className="agent-card-top">
                  <div className="agent-card-icon"><Bot size={22} /></div>
                  <StatusBadge status={agent.status} />
                </div>
                <h3 className="agent-card-name">{agent.name}</h3>
                <p className="agent-card-desc">{agent.description || 'No description provided.'}</p>

                <div className="agent-meta">
                  <div className="agent-meta-row">
                    <span>Spent / limit</span>
                    <strong>{formatAmount(spent, agent.currency)} / {formatAmount(limit, agent.currency)}</strong>
                  </div>
                  <div className="progress-track">
                    <div className={`progress-fill ${fillClass}`} style={{ width: `${pct}%` }} />
                  </div>
                  <div className="agent-meta-row">
                    <span>Per-transaction cap</span>
                    <strong>{formatAmount(agent.perTransactionLimit, agent.currency)}</strong>
                  </div>
                  <div className="agent-meta-row">
                    <span>Approval above</span>
                    <strong>{formatAmount(agent.requiresApprovalAbove, agent.currency)}</strong>
                  </div>
                </div>

                <div className="agent-card-actions">
                  <Link to={`/app/agents/${agent._id}`} className="btn btn-primary btn-sm">
                    <Play size={14} /> Open
                  </Link>
                  <button className="btn btn-secondary btn-sm" onClick={() => handleToggle(agent)} title={agent.status === 'active' ? 'Pause agent' : 'Activate agent'}>
                    {agent.status === 'active' ? <Pause size={14} /> : <Activity size={14} />}
                    {agent.status === 'active' ? 'Pause' : 'Activate'}
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => handleDelete(agent)} aria-label="Delete agent" title="Delete">
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showCreate && (
        <Modal
          title="Create a new agent"
          onClose={() => { setShowCreate(false); setFormError(''); }}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setShowCreate(false)} disabled={saving}>Cancel</button>
              <button className="btn btn-primary" onClick={handleCreate} disabled={saving}>{saving ? 'Creating…' : 'Create agent'}</button>
            </>
          }
        >
          {formError && <div className="error-banner">{formError}</div>}
          <form onSubmit={handleCreate}>
            <div className="form-group">
              <label className="form-label" htmlFor="agent-name">Agent name</label>
              <input id="agent-name" className="input" placeholder="e.g. WeatherAgent" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required maxLength={80} />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="agent-desc">Description</label>
              <textarea id="agent-desc" className="textarea" placeholder="What this agent is responsible for…" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={500} />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="agent-task">Default task instruction</label>
              <textarea id="agent-task" className="textarea" placeholder="e.g. Find the current weather in Lagos and purchase the weather report." value={form.defaultTask} onChange={(e) => setForm({ ...form, defaultTask: e.target.value })} maxLength={500} />
              <span className="form-hint">The agent will use this when you run it without a custom prompt.</span>
            </div>
            <div className="input-row">
              <div className="form-group">
                <label className="form-label" htmlFor="limit">Total spending limit (USDC)</label>
                <input id="limit" className="input" type="number" min="0" step="0.01" value={form.spendingLimit} onChange={(e) => setForm({ ...form, spendingLimit: e.target.value })} required />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="per-tx">Per-transaction limit (USDC)</label>
                <input id="per-tx" className="input" type="number" min="0" step="0.01" value={form.perTransactionLimit} onChange={(e) => setForm({ ...form, perTransactionLimit: e.target.value })} required />
              </div>
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" htmlFor="approval">Require human approval above (USDC)</label>
              <input id="approval" className="input" type="number" min="0" step="0.01" value={form.requiresApprovalAbove} onChange={(e) => setForm({ ...form, requiresApprovalAbove: e.target.value })} required />
              <span className="form-hint">Payments above this amount will pause for your explicit approval. Set to 0 to never require approval.</span>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
