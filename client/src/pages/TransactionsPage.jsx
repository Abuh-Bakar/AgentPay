import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, ArrowLeftRight, ExternalLink, Filter } from 'lucide-react';
import { paymentsApi, agentsApi } from '../services/api.js';
import { EmptyState, StatusBadge, formatAmount, formatDate, shortHash, explorerTxUrl } from '../components/UI.jsx';

export default function TransactionsPage() {
  const [transactions, setTransactions] = useState([]);
  const [agents, setAgents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ status: '', agentId: '', q: '' });

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [txRes, agentRes] = await Promise.all([
          paymentsApi.history({ limit: 100 }),
          agentsApi.list().catch(() => ({ data: [] }))
        ]);
        if (!mounted) return;
        setTransactions(txRes.data.transactions || []);
        setAgents(agentRes.data || []);
      } catch (err) {
        if (mounted) setError(err.response?.data?.error || 'Failed to load transactions.');
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, []);

  const filtered = transactions.filter((t) => {
    if (filters.status && t.status !== filters.status) return false;
    if (filters.agentId && (t.agentId?._id || t.agentId) !== filters.agentId) return false;
    const q = filters.q.trim().toLowerCase();
    if (q) {
      const hay = [t.paymentReference, t.transactionHash, t.serviceId?.name, t.agentId?.name, t.status].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Transactions</h2>
          <p>Every payment attempt, with on-chain hashes for settled Stellar transactions.</p>
        </div>
      </div>

      {error && <div className="error-banner">{error}</div>}

      <div className="filters-bar">
        <div className="search-input-wrap">
          <Search size={16} className="search-icon" />
          <input className="input" placeholder="Search by reference, hash, service…" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
        </div>
        <div className="filter-group">
          <select className="select" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
            <option value="">All statuses</option>
            <option value="completed">Completed</option>
            <option value="awaiting_approval">Awaiting approval</option>
            <option value="pending">Pending</option>
            <option value="processing">Processing</option>
            <option value="failed">Failed</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
        <div className="filter-group">
          <select className="select" value={filters.agentId} onChange={(e) => setFilters({ ...filters, agentId: e.target.value })}>
            <option value="">All agents</option>
            {agents.map((a) => <option key={a._id} value={a._id}>{a.name}</option>)}
          </select>
        </div>
      </div>

      <div className="card">
        {loading ? (
          <div className="page-loading" style={{ minHeight: 220 }}><div className="spinner" /><p>Loading transactions…</p></div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={ArrowLeftRight}
            title="No transactions found"
            description={transactions.length === 0 ? 'When an agent pays for a service, the record will appear here.' : 'Try adjusting your filters.'}
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Agent</th>
                  <th>Service</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Stellar tx</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((t) => (
                  <tr key={t._id}>
                    <td>
                      <Link className="table-link" to={`/app/transactions/${t._id}`}>{t.paymentReference || shortHash(t._id)}</Link>
                    </td>
                    <td className="table-muted">{t.agentId?.name || '—'}</td>
                    <td>{t.serviceId?.name || '—'}</td>
                    <td className="table-amount">{formatAmount(t.amount, t.currency)}</td>
                    <td><StatusBadge status={t.status} /></td>
                    <td>
                      {t.transactionHash ? (
                        <a className="table-link mono" href={explorerTxUrl(t.transactionHash)} target="_blank" rel="noreferrer">
                          {shortHash(t.transactionHash)} <ExternalLink size={12} style={{ display: 'inline', verticalAlign: 'middle' }} />
                        </a>
                      ) : <span className="table-muted">—</span>}
                    </td>
                    <td className="table-muted">{formatDate(t.createdAt)}</td>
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
