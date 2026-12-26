import { useEffect, useState } from 'react';
import { Search, CloudSun, BarChart3, Globe, FileText, FlaskConical, Database, ShoppingBag } from 'lucide-react';
import { servicesApi } from '../services/api.js';
import { EmptyState, StatusBadge, formatAmount } from '../components/UI.jsx';

const categoryIcons = {
  weather: CloudSun,
  research: FlaskConical,
  currency: Globe,
  summarization: FileText,
  analysis: BarChart3,
  data: Database,
  other: ShoppingBag
};

export default function MarketplacePage() {
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await servicesApi.list();
        if (mounted) setServices(res.data || []);
      } catch (err) {
        if (mounted) setError(err.response?.data?.error || 'Failed to load marketplace.');
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, []);

  const categories = ['all', ...Array.from(new Set(services.map((s) => s.category))).sort()];

  const filtered = services.filter((s) => {
    const q = query.toLowerCase().trim();
    const matchesQuery = !q || [s.name, s.description, s.category, ...(s.tags || [])].join(' ').toLowerCase().includes(q);
    const matchesCategory = category === 'all' || s.category === category;
    return matchesQuery && matchesCategory;
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Service marketplace</h2>
          <p>Digital services your agents can discover and purchase. Services marked <span className="mono" style={{ color: '#b9caff' }}>x402</span> are protected by real on-chain payment challenges.</p>
        </div>
      </div>

      {error && <div className="error-banner">{error}</div>}

      <div className="filters-bar">
        <div className="search-input-wrap">
          <Search size={16} className="search-icon" />
          <input className="input" placeholder="Search services…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="filter-group">
          <select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
            {categories.map((c) => (
              <option key={c} value={c}>{c === 'all' ? 'All categories' : c}</option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="page-loading" style={{ minHeight: 260 }}><div className="spinner" /><p>Loading marketplace…</p></div>
      ) : filtered.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={ShoppingBag}
            title="No services found"
            description={services.length === 0 ? 'No services are available yet. Seed services are created when the server starts with a configured provider wallet.' : 'Try a different search or category.'}
          />
        </div>
      ) : (
        <div className="marketplace-grid">
          {filtered.map((service) => {
            const Icon = categoryIcons[service.category] || ShoppingBag;
            return (
              <div className="service-card" key={service._id}>
                <div className="service-card-top">
                  <div className="service-icon"><Icon size={22} /></div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    {service.isBuiltInX402 && <span className="badge badge-purple">x402 protected</span>}
                    {!service.active && <span className="badge badge-danger">inactive</span>}
                  </div>
                </div>
                <p className="service-category">{service.category}</p>
                <h3 className="service-name">{service.name}</h3>
                <p className="service-desc">{service.description}</p>
                <div className="service-footer">
                  <div>
                    <div className="service-price">
                      {formatAmount(service.price, service.currency)}
                    </div>
                    <div className="service-provider">by {service.providerName || 'Provider'}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 11, color: 'var(--text-dim)', marginBottom: 4 }}>Endpoint</div>
                    <div className="mono" style={{ fontSize: 11, color: '#9fb0c9', maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {service.endpoint}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
