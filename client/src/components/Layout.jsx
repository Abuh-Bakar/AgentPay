import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Bot,
  Store,
  Wallet,
  ArrowLeftRight,
  BarChart3,
  Settings,
  LogOut,
  Bell,
  Menu,
  X,
  Zap
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { approvalsApi } from '../services/api.js';

const navItems = [
  { to: '/app', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/app/agents', label: 'My Agents', icon: Bot },
  { to: '/app/marketplace', label: 'Marketplace', icon: Store },
  { to: '/app/wallet', label: 'Wallet', icon: Wallet },
  { to: '/app/transactions', label: 'Transactions', icon: ArrowLeftRight },
  { to: '/app/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/app/settings', label: 'Settings', icon: Settings }
];

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pendingApprovals, setPendingApprovals] = useState(0);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const res = await approvalsApi.list({ status: 'pending' });
        if (mounted) setPendingApprovals(res.data.length || 0);
      } catch {
        // ignore badge errors
      }
    };
    load();
    const id = setInterval(load, 20000);
    return () => {
      mounted = false;
      clearInterval(id);
    };
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const pageTitle =
    navItems.find((n) => (n.end ? location.pathname === n.to : location.pathname.startsWith(n.to)))?.label ||
    'AgentPay';

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
        <div className="sidebar-top">
          <div className="brand" onClick={() => navigate('/app')} role="button" tabIndex={0}>
            <div className="brand-mark">
              <Zap size={20} />
            </div>
            <div className="brand-text">
              <span className="brand-name">AgentPay</span>
              <span className="brand-tag">Stellar Testnet</span>
            </div>
          </div>
          <button className="mobile-close" onClick={() => setMobileOpen(false)} aria-label="Close menu">
            <X size={20} />
          </button>
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              >
                <Icon size={18} />
                <span>{item.label}</span>
                {item.label === 'Settings' && pendingApprovals > 0 && (
                  <span className="nav-badge">{pendingApprovals}</span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="network-pill">
            <span className="dot dot-live" />
            <span>Stellar Testnet</span>
          </div>
          <button className="nav-item logout-btn" onClick={handleLogout}>
            <LogOut size={18} />
            <span>Log out</span>
          </button>
        </div>
      </aside>

      {mobileOpen && <button className="sidebar-overlay" onClick={() => setMobileOpen(false)} aria-label="Close menu overlay" />}

      <div className="app-main">
        <header className="topbar">
          <div className="topbar-left">
            <button className="mobile-menu-btn" onClick={() => setMobileOpen(true)} aria-label="Open menu">
              <Menu size={22} />
            </button>
            <div>
              <p className="topbar-eyebrow">Autonomous payments</p>
              <h1 className="topbar-title">{pageTitle}</h1>
            </div>
          </div>
          <div className="topbar-right">
            <div className="network-indicator" title="Connected to Stellar Testnet">
              <span className="dot dot-live" />
              <span className="network-label">Testnet</span>
            </div>
            <button className="icon-btn" onClick={() => navigate('/app/settings')} aria-label="Notifications" title="Approvals & notifications">
              <Bell size={18} />
              {pendingApprovals > 0 && <span className="icon-badge">{pendingApprovals}</span>}
            </button>
            <div className="user-chip" title={user?.email}>
              <div className="user-avatar">{(user?.name || 'U').slice(0, 1).toUpperCase()}</div>
              <div className="user-meta">
                <span className="user-name">{user?.name || 'User'}</span>
                <span className="user-email">{user?.email || ''}</span>
              </div>
            </div>
          </div>
        </header>

        <main className="page-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
