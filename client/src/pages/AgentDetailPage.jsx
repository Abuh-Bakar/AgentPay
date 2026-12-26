import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Bot, Play, Save, Trash2, ExternalLink, AlertTriangle, CheckCircle2, Clock, XCircle } from 'lucide-react';
import { agentsApi, servicesApi, paymentsApi } from '../services/api.js';
import { StatusBadge, EmptyState, formatAmount, formatDate, shortHash, explorerTxUrl } from '../components/UI.jsx';

export default function AgentDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [agent, setAgent] = useState(null);
  const [services, setServices] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');

  // Run form
  const [prompt, setPrompt] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [city, setCity] = useState('Lagos');
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState('');
  const [runResult, setRunResult] = useState(null);

  const load = async () => {
    try {
      setLoading(true);
      const [agentRes, svcRes, txRes] = await Promise.all([
        agentsApi.get(id),
        servicesApi.list(),
        paymentsApi.history({ agentId: id, limit: 10 })
      ]);
      setAgent(agentRes.data);
      setServices(svcRes.data || []);
      setHistory(txRes.data.transactions || []);
      setPrompt((p) => p || agentRes.data.defaultTask || '');
      setError('');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load agent.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [id]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSaveMsg('');
    try {
      const payload = {
        name: agent.name,
        description: agent.description,
        defaultTask: agent.defaultTask,
        status: agent.status,
        spendingLimit: Number(agent.spendingLimit),
        perTransactionLimit: Number(agent.perTransactionLimit),
        requiresApprovalAbove: Number(agent.requiresApprovalAbove)
      };
      const res = await agentsApi.update(id, payload);
      setAgent(res.data);
      setSaveMsg('Agent settings saved.');
      setTimeout(() => setSaveMsg(''), 3000);
    } catch (err) {
      setSaveMsg(err.response?.data?.error || 'Failed to save.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Delete "${agent.name}"? This cannot be undone.`)) return;
    try {
      await agentsApi.remove(id);
      navigate('/app/agents');
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to delete agent.');
    }
  };

  const handleRun = async (e) => {
    e.preventDefault();
    setRunError('');
    setRunResult(null);
    setRunning(true);
    try {
      const payload = {
        prompt: prompt.trim() || undefined,
        serviceId: serviceId || undefined,
        parameters: city.trim() ? { city: city.trim() } : undefined
      };
      const res = await agentsApi.run(id, payload);
      setRunResult({ ok: true, data: res.data });
      // Refresh agent + history to reflect spend/reservation changes
      const [agentRes, txRes] = await Promise.all([
        agentsApi.get(id),
        paymentsApi.history({ agentId: id, limit: 10 })
      ]);
      setAgent(agentRes.data);
      setHistory(txRes.data.transactions || []);
    } catch (err) {
      const data = err.response?.data;
      setRunError(data?.error || err.message || 'Agent run failed.');
      if (data) setRunResult({ ok: false, data });
      // Refresh in case a pending/failed tx was recorded
      try {
        const [agentRes, txRes] = await Promise.all([
          agentsApi.get(id),
          paymentsApi.history({ agentId: id, limit: 10 })
        ]);
        setAgent(agentRes.data);
        setHistory(txRes.data.transactions || []);
      } catch { /* ignore */ }
    } finally {
      setRunning(false);
    }
  };

  if (loading) return <div className="page-loading" style={{ minHeight: 300 }}><div className="spinner" /><p>Loading agent…</p></div>;
  if (error) return <div className="error-banner">{error}</div>;
  if (!agent) return <div className="error-banner">Agent not found.</div>;

  const spent = Number(agent.spentAmount || 0);
  const limit = Number(agent.spendingLimit || 0);
  const reserved = Number(agent.reservedAmount || 0);
  const remaining = Math.max(0, limit - spent - reserved);
  const pct = limit > 0 ? Math.min(100, ((spent + reserved) / limit) * 100) : 0;
  const fillClass = pct >= 90 ? 'danger' : pct >= 70 ? 'warning' : '';

  const tx = runResult?.data?.transaction;
  const approval = runResult?.data?.approval;
  const service = runResult?.data?.service;
  const interpretation = runResult?.data?.interpretation;

  return (
    <div>
      <div className="page-header">
        <div>
          <button className="btn btn-ghost btn-sm" onClick={() => navigate('/app/agents')} style={{ paddingLeft: 0, marginBottom: 8 }}>
            <ArrowLeft size={15} /> Back to agents
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <h2 style={{ marginBottom: 0 }}>{agent.name}</h2>
            <StatusBadge status={agent.status} />
          </div>
          <p style={{ marginTop: 6 }}>{agent.description || 'No description.'}</p>
        </div>
        <div className="page-header-actions">
          <button className="btn btn-danger btn-sm" onClick={handleDelete}><Trash2 size={15} /> Delete</button>
        </div>
      </div>

      <div className="detail-grid">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Run panel */}
          <div className="run-panel">
            <div className="card-header" style={{ marginBottom: 16 }}>
              <div>
                <h3 className="card-title">Run agent</h3>
                <p className="card-subtitle">Give the agent a task. It will interpret the instruction, find a service, enforce your spending policy, and pay on Stellar testnet via x402.</p>
              </div>
            </div>

            {agent.status !== 'active' && (
              <div className="error-banner" style={{ marginBottom: 16 }}>
                This agent is inactive. Activate it before running.
              </div>
            )}

            <form onSubmit={handleRun}>
              <div className="form-group">
                <label className="form-label" htmlFor="prompt">Task instruction</label>
                <textarea
                  id="prompt"
                  className="textarea"
                  placeholder="e.g. Find the current weather in Lagos and purchase the weather report."
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  rows={3}
                />
              </div>
              <div className="input-row">
                <div className="form-group">
                  <label className="form-label" htmlFor="service">Service (optional override)</label>
                  <select id="service" className="select" value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
                    <option value="">Let agent choose from marketplace</option>
                    {services.filter(s => s.active).map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.name} — {formatAmount(s.price, s.currency)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="city">Parameter: city (for weather)</label>
                  <input id="city" className="input" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Lagos" />
                </div>
              </div>
              <button type="submit" className="btn btn-primary" disabled={running || agent.status !== 'active'}>
                {running ? <><span className="spinner spinner-sm" /> Running agent…</> : <><Play size={16} /> Run agent</>}
              </button>
            </form>

            {runError && <div className="error-banner" style={{ marginTop: 16 }}>{runError}</div>}

            {runResult && (
              <div className="run-result">
                <div className="run-result-header">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    {runResult.data?.status === 'completed' && <CheckCircle2 size={18} color="var(--success)" />}
                    {runResult.data?.status === 'awaiting_approval' && <Clock size={18} color="var(--warning)" />}
                    {(runResult.data?.status === 'failed' || !runResult.ok) && runResult.data?.status !== 'awaiting_approval' && <XCircle size={18} color="var(--danger)" />}
                    <strong style={{ fontSize: 15 }}>
                      {runResult.data?.status === 'completed' ? 'Payment settled & service delivered' :
                       runResult.data?.status === 'awaiting_approval' ? 'Awaiting human approval' :
                       'Execution did not complete'}
                    </strong>
                  </div>
                  {runResult.data?.status && <StatusBadge status={runResult.data.status} />}
                </div>

                {interpretation && (
                  <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12 }}>
                    <strong style={{ color: '#cfd8ea' }}>Agent interpretation:</strong> category <span className="mono">{interpretation.intent?.category}</span>
                    {interpretation.intent?.parameters?.city ? <> &bull; city <span className="mono">{interpretation.intent.parameters.city}</span></> : null}
                    {' '}&bull; confidence {Math.round((interpretation.intent?.confidence || 0) * 100)}%
                    <span style={{ color: 'var(--text-dim)' }}> ({interpretation.engine})</span>
                  </p>
                )}

                {service && (
                  <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12 }}>
                    <strong style={{ color: '#cfd8ea' }}>Service:</strong> {service.name} &bull; {formatAmount(service.price, service.currency)}
                  </p>
                )}

                {runResult.data?.message && (
                  <p style={{ fontSize: 13, color: '#d8c68a', marginBottom: 12 }}>{runResult.data.message}</p>
                )}

                {tx && (
                  <div className="detail-list" style={{ marginTop: 8 }}>
                    <DetailRow label="Transaction" value={<Link to={`/app/transactions/${tx._id}`} className="table-link">{tx.paymentReference || tx._id}</Link>} />
                    <DetailRow label="Amount" value={formatAmount(tx.amount, tx.currency)} />
                    <DetailRow label="Status" value={<StatusBadge status={tx.status} />} />
                    <DetailRow
                      label="Stellar tx hash"
                      value={tx.transactionHash ? (
                        <a className="table-link mono" href={explorerTxUrl(tx.transactionHash)} target="_blank" rel="noreferrer">
                          {shortHash(tx.transactionHash)} <ExternalLink size={12} style={{ display: 'inline', verticalAlign: 'middle' }} />
                        </a>
                      ) : '—'}
                    />
                    {tx.explorerUrl && (
                      <DetailRow label="Explorer" value={<a className="table-link" href={tx.explorerUrl} target="_blank" rel="noreferrer">View on Stellar Expert <ExternalLink size={12} style={{ display: 'inline', verticalAlign: 'middle' }} /></a>} />
                    )}
                  </div>
                )}

                {approval && (
                  <div style={{ marginTop: 14, padding: 14, background: 'rgba(251,191,36,0.06)', border: '1px solid rgba(251,191,36,0.18)', borderRadius: 10 }}>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                      <AlertTriangle size={18} color="#fcd34d" style={{ flexShrink: 0, marginTop: 1 }} />
                      <div>
                        <p style={{ fontSize: 14, color: '#f6e3a1', fontWeight: 600, marginBottom: 4 }}>Human approval required</p>
                        <p style={{ fontSize: 13, color: '#d8cfa8', lineHeight: 1.65 }}>
                          This payment exceeds the agent&apos;s approval threshold. No funds were moved. Review and approve it in Settings.
                        </p>
                        <Link to="/app/settings" className="btn btn-secondary btn-sm" style={{ marginTop: 10 }}>Review approval</Link>
                      </div>
                    </div>
                  </div>
                )}

                {tx?.executionLog?.length > 0 && (
                  <div style={{ marginTop: 18 }}>
                    <p className="detail-section-title" style={{ marginBottom: 10 }}>Execution log</p>
                    <div className="run-steps">
                      {tx.executionLog.map((step, i) => (
                        <div className="run-step" key={i}>
                          <span className={`run-step-icon ${step.status || 'ok'}`}>
                            {step.status === 'error' ? '!' : step.status === 'pending' ? '…' : step.status === 'warn' ? '!' : '✓'}
                          </span>
                          <div className="run-step-text">
                            <strong style={{ color: '#e6ebf5' }}>{step.step.replace(/_/g, ' ')}</strong>
                            <span> — {step.message}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {tx?.serviceData && (
                  <div style={{ marginTop: 18 }}>
                    <p className="detail-section-title" style={{ marginBottom: 10 }}>Service response (delivered after payment)</p>
                    <pre className="json-block">{JSON.stringify(tx.serviceData, null, 2)}</pre>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Transaction history */}
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Transaction history</h3>
                <p className="card-subtitle">Recent payments made by this agent.</p>
              </div>
            </div>
            {history.length === 0 ? (
              <EmptyState icon={Clock} title="No transactions yet" description="Run the agent to make its first paid service request." />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Reference</th>
                      <th>Service</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Tx hash</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((t) => (
                      <tr key={t._id}>
                        <td><Link className="table-link" to={`/app/transactions/${t._id}`}>{t.paymentReference || shortHash(t._id)}</Link></td>
                        <td className="table-muted">{t.serviceId?.name || '—'}</td>
                        <td className="table-amount">{formatAmount(t.amount, t.currency)}</td>
                        <td><StatusBadge status={t.status} /></td>
                        <td>
                          {t.transactionHash ? (
                            <a className="table-link mono" href={explorerTxUrl(t.transactionHash)} target="_blank" rel="noreferrer">{shortHash(t.transactionHash)}</a>
                          ) : <span className="table-muted">—</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Config panel */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="detail-panel">
            <p className="detail-section-title">Spending overview</p>
            <div style={{ marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 8, fontSize: 14 }}>
                <span style={{ color: 'var(--text-muted)' }}>Used (incl. reserved)</span>
                <span style={{ fontWeight: 600 }}>{formatAmount(spent + reserved, agent.currency)} / {formatAmount(limit, agent.currency)}</span>
              </div>
              <div className="progress-track">
                <div className={`progress-fill ${fillClass}`} style={{ width: `${pct}%` }} />
              </div>
            </div>
            <div className="detail-list">
              <DetailRow label="Remaining" value={formatAmount(remaining, agent.currency)} />
              <DetailRow label="Reserved (in-flight)" value={formatAmount(reserved, agent.currency)} />
              <DetailRow label="Per-tx limit" value={formatAmount(agent.perTransactionLimit, agent.currency)} />
              <DetailRow label="Approval above" value={formatAmount(agent.requiresApprovalAbove, agent.currency)} />
              <DetailRow label="Total runs" value={agent.totalRuns || 0} />
              <DetailRow label="Last run" value={formatDate(agent.lastRunAt)} />
            </div>
          </div>

          <div className="detail-panel">
            <p className="detail-section-title">Agent configuration</p>
            {saveMsg && <div className={saveMsg.includes('Failed') || saveMsg.includes('error') ? 'error-banner' : 'success-banner'} style={{ marginBottom: 14 }}>{saveMsg}</div>}
            <form onSubmit={handleSave}>
              <div className="form-group">
                <label className="form-label">Name</label>
                <input className="input" value={agent.name} onChange={(e) => setAgent({ ...agent, name: e.target.value })} required />
              </div>
              <div className="form-group">
                <label className="form-label">Description</label>
                <textarea className="textarea" value={agent.description || ''} onChange={(e) => setAgent({ ...agent, description: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">Default task</label>
                <textarea className="textarea" value={agent.defaultTask || ''} onChange={(e) => setAgent({ ...agent, defaultTask: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">Status</label>
                <select className="select" value={agent.status} onChange={(e) => setAgent({ ...agent, status: e.target.value })}>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Spending limit (USDC)</label>
                <input className="input" type="number" min="0" step="0.01" value={agent.spendingLimit} onChange={(e) => setAgent({ ...agent, spendingLimit: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">Per-transaction limit</label>
                <input className="input" type="number" min="0" step="0.01" value={agent.perTransactionLimit} onChange={(e) => setAgent({ ...agent, perTransactionLimit: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">Approval threshold</label>
                <input className="input" type="number" min="0" step="0.01" value={agent.requiresApprovalAbove} onChange={(e) => setAgent({ ...agent, requiresApprovalAbove: e.target.value })} />
                <span className="form-hint">Payments above this amount pause for human approval.</span>
              </div>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                <Save size={15} /> {saving ? 'Saving…' : 'Save changes'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

function DetailRow({ label, value }) {
  return (
    <div className="detail-row">
      <span className="detail-row-label">{label}</span>
      <span className="detail-row-value">{value}</span>
    </div>
  );
}
