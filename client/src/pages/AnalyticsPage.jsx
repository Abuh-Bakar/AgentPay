import { useEffect, useState } from 'react';
import { BarChart3, TrendingUp, CheckCircle2, XCircle, Bot } from 'lucide-react';
import { paymentsApi } from '../services/api.js';
import { StatCard, EmptyState, formatAmount } from '../components/UI.jsx';

export default function AnalyticsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await paymentsApi.analytics();
        if (mounted) setData(res.data);
      } catch (err) {
        if (mounted) setError(err.response?.data?.error || 'Failed to load analytics.');
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, []);

  if (loading) return <div className="page-loading" style={{ minHeight: 300 }}><div className="spinner" /><p>Loading analytics…</p></div>;
  if (error) return <div className="error-banner">{error}</div>;

  const summary = data?.summary || {};
  const topServices = data?.topServices || [];
  const agentPerf = data?.agentPerformance || [];
  const daily = data?.dailyVolume || [];
  const maxDaily = Math.max(0.000001, ...daily.map((d) => d.volume));
  const maxService = Math.max(0.000001, ...topServices.map((s) => s.totalSpent));

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Analytics</h2>
          <p>Real usage and spending data from your agents and settled payments.</p>
        </div>
      </div>

      <div className="stats-grid">
        <StatCard label="Total spent" value={formatAmount(summary.totalSpent || 0, 'USDC')} subtext="Completed on-chain payments" icon={TrendingUp} tone="green" />
        <StatCard label="Transactions" value={summary.totalTransactions || 0} subtext={`${summary.completedTransactions || 0} completed, ${summary.failedTransactions || 0} failed`} icon={BarChart3} tone="blue" />
        <StatCard label="Success rate" value={`${summary.successRate || 0}%`} subtext="Completed / all transactions" icon={CheckCircle2} tone="purple" />
        <StatCard label="Awaiting approval" value={summary.awaitingApproval || 0} subtext="Human decisions pending" icon={XCircle} tone="amber" />
      </div>

      <div className="content-grid-equal">
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Spending by day</h3>
              <p className="card-subtitle">Last 14 days (completed payments only).</p>
            </div>
          </div>
          {daily.every((d) => d.volume === 0) ? (
            <EmptyState icon={BarChart3} title="No spending yet" description="Completed payments will appear here by day." />
          ) : (
            <div className="daily-chart">
              {daily.map((d) => {
                const height = Math.max(4, (d.volume / maxDaily) * 160);
                return (
                  <div className="daily-col" key={d.date} title={`${d.date}: ${formatAmount(d.volume, 'USDC')} (${d.count} tx)`}>
                    <div className="daily-bar-wrap">
                      <div className="daily-bar" style={{ height: `${height}px` }} />
                    </div>
                    <div className="daily-label">{d.date.slice(5)}</div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Top services</h3>
              <p className="card-subtitle">Where agent spend is going.</p>
            </div>
          </div>
          {topServices.length === 0 ? (
            <EmptyState icon={BarChart3} title="No service spend yet" description="Purchase a service to see spend distribution." />
          ) : (
            <div className="bar-list">
              {topServices.map((s) => (
                <div className="bar-row" key={s.serviceId}>
                  <div className="bar-row-top">
                    <span className="bar-row-label">{s.name}</span>
                    <span className="bar-row-value">{formatAmount(s.totalSpent, 'USDC')} · {s.purchases}x</span>
                  </div>
                  <div className="bar-track">
                    <div className="bar-fill" style={{ width: `${(s.totalSpent / maxService) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Agent performance</h3>
            <p className="card-subtitle">Spending, purchases, and failures per agent.</p>
          </div>
        </div>
        {agentPerf.length === 0 ? (
          <EmptyState icon={Bot} title="No agents yet" description="Create an agent to see performance metrics." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Agent</th>
                  <th>Status</th>
                  <th>Purchases</th>
                  <th>Failures</th>
                  <th>Total spent</th>
                  <th>Remaining</th>
                </tr>
              </thead>
              <tbody>
                {agentPerf.map((a) => (
                  <tr key={a.agentId}>
                    <td style={{ fontWeight: 600, color: 'var(--text)' }}>{a.name}</td>
                    <td><span className={`badge badge-${a.status === 'active' ? 'active' : 'inactive'}`}>{a.status}</span></td>
                    <td>{a.purchases}</td>
                    <td style={{ color: a.failures > 0 ? '#fca5a5' : 'var(--text-muted)' }}>{a.failures}</td>
                    <td className="table-amount">{formatAmount(a.totalSpent, 'USDC')}</td>
                    <td className="table-muted">{formatAmount(a.remaining, 'USDC')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
