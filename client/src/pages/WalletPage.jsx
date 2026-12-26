import { useEffect, useState } from 'react';
import { ExternalLink, Copy, RefreshCw, Wallet as WalletIcon, ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { walletApi, paymentsApi } from '../services/api.js';
import { EmptyState, formatDate, shortHash } from '../components/UI.jsx';

export default function WalletPage() {
  const [wallet, setWallet] = useState(null);
  const [balances, setBalances] = useState([]);
  const [chainTx, setChainTx] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [w, b, t] = await Promise.all([
        walletApi.get(),
        walletApi.balance(),
        walletApi.transactions({ limit: 15 }).catch(() => ({ data: [] }))
      ]);
      setWallet(w.data);
      setBalances(b.data?.balances || []);
      setChainTx(t.data || []);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load wallet data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const copyAddress = async () => {
    if (!wallet?.publicKey) return;
    try {
      await navigator.clipboard.writeText(wallet.publicKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* ignore */ }
  };

  const native = balances.find((b) => b.assetCode === 'XLM');
  const usdc = balances.find((b) => b.assetCode === 'USDC');

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Wallet</h2>
          <p>The server-managed Stellar testnet wallet used to sign autonomous agent payments. Secret keys never leave the server.</p>
        </div>
        <div className="page-header-actions">
          <button className="btn btn-secondary" onClick={load} disabled={loading}>
            <RefreshCw size={15} /> Refresh
          </button>
        </div>
      </div>

      {error && <div className="error-banner">{error}</div>}

      {loading ? (
        <div className="page-loading" style={{ minHeight: 260 }}><div className="spinner" /><p>Loading wallet…</p></div>
      ) : (
        <>
          <div className="wallet-hero">
            <div className="wallet-hero-top">
              <div>
                <p className="wallet-label">Available balance (Stellar Testnet)</p>
                <div className="wallet-balance">
                  {usdc ? `${Number(usdc.balance).toLocaleString(undefined, { maximumFractionDigits: 7 })} USDC` : (native ? `${Number(native.balance).toLocaleString(undefined, { maximumFractionDigits: 7 })} XLM` : '—')}
                </div>
                <p className="wallet-balance-sub">
                  {native ? `${Number(native.balance).toLocaleString(undefined, { maximumFractionDigits: 7 })} XLM` : 'No XLM balance found'}
                  {usdc ? ` • ${Number(usdc.balance).toLocaleString(undefined, { maximumFractionDigits: 7 })} USDC` : ' • No USDC trustline/balance detected'}
                </p>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span className="badge badge-success" style={{ marginBottom: 10, display: 'inline-flex' }}>Stellar Testnet</span>
                <div style={{ fontSize: 13, color: '#b8c6dd' }}>Payment asset: <span style={{ color: '#e7ecf6' }}>{wallet?.paymentAsset || '—'}</span></div>
              </div>
            </div>

            <div className="wallet-address-box">
              <p className="wallet-address-label">Wallet public address</p>
              <p className="wallet-address">{wallet?.publicKey || 'Not configured. Set STELLAR_PAYER_SECRET_KEY in server/.env to enable autonomous signing.'}</p>
              <div className="wallet-actions">
                <button className="btn btn-secondary btn-sm" onClick={copyAddress} disabled={!wallet?.publicKey}>
                  <Copy size={14} /> {copied ? 'Copied' : 'Copy address'}
                </button>
                {wallet?.explorerUrl && (
                  <a className="btn btn-secondary btn-sm" href={wallet.explorerUrl} target="_blank" rel="noreferrer">
                    <ExternalLink size={14} /> View on Stellar Expert
                  </a>
                )}
              </div>
            </div>
          </div>

          {!wallet?.configured && (
            <div className="error-banner" style={{ marginBottom: 20 }}>
              <strong>Wallet not configured.</strong> Add a Stellar testnet secret key as <span className="mono">STELLAR_PAYER_SECRET_KEY</span> in <span className="mono">server/.env</span>. Fund the account with Friendbot (testnet) and, if using USDC, add the trustline for the configured asset.
            </div>
          )}

          <div className="content-grid-equal">
            <div className="card">
              <div className="card-header">
                <div>
                  <h3 className="card-title">Balances</h3>
                  <p className="card-subtitle">Live balances from Stellar Horizon (testnet).</p>
                </div>
              </div>
              {balances.length === 0 ? (
                <EmptyState icon={WalletIcon} title="No balances" description={wallet?.publicKey ? "This account may not be funded on testnet yet. Use Stellar Friendbot to fund it." : "Configure a wallet to see balances."} />
              ) : (
                <div className="detail-list">
                  {balances.map((b, i) => (
                    <div className="detail-row" key={i}>
                      <span className="detail-row-label" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="dot" style={{ background: b.assetCode === 'XLM' ? '#8cc5ff' : '#b0a0ff' }} />
                        {b.assetCode}
                        {b.assetIssuer && <span style={{ color: 'var(--text-dim)', fontSize: 12 }}>({shortHash(b.assetIssuer)})</span>}
                      </span>
                      <span className="detail-row-value" style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 700 }}>
                        {Number(b.balance).toLocaleString(undefined, { maximumFractionDigits: 7 })}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card">
              <div className="card-header">
                <div>
                  <h3 className="card-title">Recent on-chain payments</h3>
                  <p className="card-subtitle">Payment operations from Horizon.</p>
                </div>
              </div>
              {chainTx.length === 0 ? (
                <EmptyState icon={ArrowLeftRightIcon} title="No on-chain payments" description="Payments made by agents will appear here once settled on testnet." />
              ) : (
                <div className="activity-list">
                  {chainTx.map((p) => {
                    const outgoing = p.from === wallet?.publicKey;
                    return (
                      <div className="activity-item" key={p.id}>
                        <div style={{ marginTop: 2, color: outgoing ? '#fca5a5' : '#86efac' }}>
                          {outgoing ? <ArrowUpRight size={16} /> : <ArrowDownLeft size={16} />}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div className="activity-title">
                            {outgoing ? 'Paid' : 'Received'} {Number(p.amount).toLocaleString(undefined, { maximumFractionDigits: 7 })} {p.asset?.split(':')[0] || p.asset}
                          </div>
                          <div className="activity-meta">
                            {outgoing ? `To ${shortHash(p.to)}` : `From ${shortHash(p.from)}`} &bull; {formatDate(p.createdAt)}
                            {p.hash && <> &bull; <a className="table-link" href={p.explorerUrl || `https://stellar.expert/explorer/testnet/tx/${p.hash}`} target="_blank" rel="noreferrer">{shortHash(p.hash)}</a></>}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function ArrowLeftRightIcon(props) {
  return <WalletIcon {...props} />;
}
