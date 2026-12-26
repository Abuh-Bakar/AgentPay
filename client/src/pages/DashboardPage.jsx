import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, ArrowLeftRight, DollarSign, Wallet, Plus, ArrowRight, Activity } from 'lucide-react';
import { paymentsApi } from '../services/api.js';
import { StatCard, StatusBadge, EmptyState, formatAmount, formatDate, shortHash } from '../components/UI.jsx';

export default function DashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const res = await paymentsApi.analytics();
        if (mounted) setData(res.data);
      } catch (err) {
        if (mounted) setError(err.response?.data?.error || 'Failed to load dashboard data.');
      } finally {
        if (mounted) setLoading(false);
      }
    }
    load();
    return () => { mounted = false; };
  }, []);

  if (loading) {
    return <div className="page-loading" style={{ minHeight: 300 }}><div className="spinner" /><p>Loading dashboard…</p></div>;
  }

  if (error) {
    return <div className="error-banner">{error}</div>;
  }

  const summary = data?.summary || {};
  const recent = data?.recentTransactions || [];
  const agentPerf = (data?.agentPerformance || []).slice(0, 5);

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Overview</h2>
          <p>Monitor your agents, spending, and on-chain payment activity.</p>
        </div>
        <div className="page-header-actions">
          <Link to="/app/agents" className="btn btn-primary"><Plus size={16} /> New agent</Link>
        </div>
      </div>

      <div className="stats-grid">
        <StatCard
          label="Total agents"
          value={summary.totalAgents ?? 0}
          subtext={`${summary.activeAgents ?? 0} active`}
          icon={Bot}
          tone="purple"
        />
        <StatCard
          label="Transactions"
          value={summary.totalTransactions ?? 0}
          subtext={`${summary.completedTransactions ?? 0} completed`}
          icon={ArrowLeftRight}
          tone="blue"
        />
        <StatCard
          label="Total spent"
          value={formatAmount(summary.totalSpent || 0, 'USDC')}
          subtext="Settled on Stellar testnet"
          icon={DollarSign}
          tone="green"
        />
        <StatCard
          label="Remaining allowance"
          value={formatAmount(summary.remainingAllowance || 0, 'USDC')}
          subtext={`of ${formatAmount(summary.totalSpendingLimit || 0, 'USDC')} total limit`}
          icon={Wallet}
          tone="amber"
        />
      </div>

      <div className="content-grid">
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Recent transactions</h3>
              <p className="card-subtitle">Latest agent payment activity.</p>
            </div>
            <Link to="/app/transactions" className="btn btn-ghost btn-sm">
              View all <ArrowRight size={14} />
            </Link>
          </div>

          {recent.length === 0 ? (
            <EmptyState
              icon={ArrowLeftRight}
              title="No transactions yet"
              description="When an agent purchases a service, the transaction will appear here with its on-chain hash."
              action={<Link to="/app/agents" className="btn btn-secondary btn-sm">Create an agent</Link>}
            />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Service</th>
                    <th>Agent</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((tx) => (
                    <tr key={tx._id}>
                      <td>
                        <Link to={`/app/transactions/${tx._id}`} className="table-link">
                          {tx.serviceId?.name || 'Service'}
                        </Link>
                      </td>
                      <td className="table-muted">{tx.agentId?.name || '—'}</td>
                      <td className="table-amount">{formatAmount(tx.amount, tx.currency)}</td>
                      <td><StatusBadge status={tx.status} /></td>
                      <td className="table-muted">{formatDate(tx.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Agent activity</h3>
              <p className="card-subtitle">Spending by agent.</p>
            </div>
          </div>

          {agentPerf.length === 0 ? (
            <EmptyState
              icon={Bot}
              title="No agents yet"
              description="Create an agent to start making autonomous payments."
              action={<Link to="/app/agents" className="btn btn-secondary btn-sm">Create agent</Link>}
            />
          ) : (
            <div className="activity-list">
              {agentPerf.map((agent) => {
                const pct = agent.spendingLimit > 0 ? Math.min(100, (agent.spentAmount / agent.spendingLimit) * 100) : 0;
                return (
                  <div className="activity-item" key={agent.agentId}>
                    <div className={`activity-dot ${agent.status === 'active' ? 'ok' : 'failed'}`} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 6 }}>
                        <Link to={`/app/agents/${agent.agentId}`} className="table-link" style={{ fontSize: 14 }}>
                          {agent.name}
                        </Link>
                        <span style={{ fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                          {formatAmount(agent.spentAmount, 'USDC')}
                        </span>
                      </div>
                      <div className="progress-track" style={{ marginTop: 0 }}>
                        <div className="progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: 6 }}>
                        {agent.purchases} purchase{agent.purchases === 1 ? '' : 's'} &bull; {formatAmount(agent.remaining, 'USDC')} left
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">System status</h3>
            <p className="card-subtitle">Core components for the hackathon demo.</p>
          </div>
        </div>
        <div className="system-status-grid">
          <StatusRow label="Stellar network" value="Testnet (Horizon)" ok />
          <StatusRow label="Payment protocol" value="x402 (HTTP 402 → pay → verify → deliver)" ok />
          <StatusRow label="Spending enforcement" value="Server-side atomic reservation" ok />
          <StatusRow label="Settlement verification" value="On-chain Horizon confirmation" ok />
        </div>
      </div>
    </div>
  );
}

function StatusRow({ label, value, ok }) {
  return (
    <div className="status-row">
      <div className="status-row-left">
        <span className={`dot ${ok ? 'dot-live' : ''}`} style={!ok ? { background: 'var(--danger)' } : undefined} />
        <span className="status-row-label">{label}</span>
      </div>
      <span className="status-row-value">{value}</span>
    </div>
  );
}
