import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ExternalLink, RefreshCw, CheckCircle2, XCircle, Clock } from 'lucide-react';
import { paymentsApi } from '../services/api.js';
import { StatusBadge, formatAmount, formatDate, shortHash, explorerTxUrl } from '../components/UI.jsx';

export default function TransactionDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [tx, setTx] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState(null);

  const load = async () => {
    try {
      setLoading(true);
      const res = await paymentsApi.get(id);
      setTx(res.data);
      setError('');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load transaction.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [id]);

  const handleVerify = async () => {
    setVerifying(true);
    setVerifyResult(null);
    try {
      const res = await paymentsApi.verify(id);
      setVerifyResult(res.data);
      // Refresh tx to pick up verified flag
      const refreshed = await paymentsApi.get(id);
      setTx(refreshed.data);
    } catch (err) {
      setVerifyResult({ verified: false, reason: err.response?.data?.error || 'Verification failed.' });
    } finally {
      setVerifying(false);
    }
  };

  if (loading) return <div className="page-loading" style={{ minHeight: 300 }}><div className="spinner" /><p>Loading transaction…</p></div>;
  if (error) return <div className="error-banner">{error}</div>;
  if (!tx) return <div className="error-banner">Transaction not found.</div>;

  return (
    <div>
      <div className="page-header">
        <div>
          <button className="btn btn-ghost btn-sm" onClick={() => navigate('/app/transactions')} style={{ paddingLeft: 0, marginBottom: 8 }}>
            <ArrowLeft size={15} /> Back to transactions
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <h2 style={{ marginBottom: 0 }}>{tx.paymentReference || 'Transaction'}</h2>
            <StatusBadge status={tx.status} />
          </div>
          <p style={{ marginTop: 6 }}>Full payment record, execution log, and on-chain verification.</p>
        </div>
        <div className="page-header-actions">
          {tx.transactionHash && (
            <button className="btn btn-secondary" onClick={handleVerify} disabled={verifying}>
              <RefreshCw size={15} /> {verifying ? 'Verifying…' : 'Verify on-chain'}
            </button>
          )}
        </div>
      </div>

      {verifyResult && (
        <div className={verifyResult.verified ? 'success-banner' : 'error-banner'} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          {verifyResult.verified ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
          <div>
            <strong>{verifyResult.verified ? 'Verified on Stellar testnet' : 'Verification failed'}</strong>
            <div style={{ marginTop: 4, fontSize: 13 }}>
              {verifyResult.verified
                ? `Hash ${shortHash(verifyResult.transactionHash)} confirmed on ledger ${verifyResult.ledger || '—'}.`
                : verifyResult.reason || 'Could not confirm this transaction on Horizon.'}
            </div>
          </div>
        </div>
      )}

      <div className="detail-grid">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="detail-panel">
            <p className="detail-section-title">Payment details</p>
            <div className="detail-list">
              <Row label="Reference" value={<span className="mono">{tx.paymentReference}</span>} />
              <Row label="Status" value={<StatusBadge status={tx.status} />} />
              <Row label="Amount" value={formatAmount(tx.amount, tx.currency)} />
              <Row label="Currency" value={tx.currency} />
              <Row label="Network" value={tx.network} />
              <Row label="Agent" value={tx.agentId?.name ? <Link className="table-link" to={`/app/agents/${tx.agentId._id || tx.agentId}`}>{tx.agentId.name}</Link> : '—'} />
              <Row label="Service" value={tx.serviceId?.name || '—'} />
              <Row label="Created" value={formatDate(tx.createdAt)} />
              <Row label="Verified" value={tx.verified ? `Yes (${formatDate(tx.verifiedAt)})` : 'Not yet'} />
              {tx.failureReason && <Row label="Failure reason" value={<span style={{ color: '#fca5a5' }}>{tx.failureReason}</span>} />}
            </div>
          </div>

          <div className="detail-panel">
            <p className="detail-section-title">On-chain settlement</p>
            <div className="detail-list">
              <Row label="Transaction hash" value={tx.transactionHash ? <span className="mono" style={{ fontSize: 12, wordBreak: 'break-all' }}>{tx.transactionHash}</span> : '—'} />
              <Row label="Ledger" value={tx.ledger || '—'} />
              <Row label="Explorer" value={tx.transactionHash ? <a className="table-link" href={explorerTxUrl(tx.transactionHash)} target="_blank" rel="noreferrer">Open in Stellar Expert <ExternalLink size={12} style={{ display: 'inline', verticalAlign: 'middle' }} /></a> : '—'} />
            </div>
            {!tx.transactionHash && (
              <p style={{ marginTop: 16, fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.7 }}>
                No on-chain hash was recorded. This usually means the payment did not settle (policy denial, approval pending/rejected, or pre-settlement failure).
              </p>
            )}
          </div>

          {tx.serviceData && (
            <div className="detail-panel">
              <p className="detail-section-title">Delivered service response</p>
              <pre className="json-block" style={{ marginTop: 0 }}>{JSON.stringify(tx.serviceData, null, 2)}</pre>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="detail-panel">
            <p className="detail-section-title">Execution log</p>
            {(!tx.executionLog || tx.executionLog.length === 0) ? (
              <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>No execution steps recorded.</p>
            ) : (
              <div className="run-steps">
                {tx.executionLog.map((step, i) => (
                  <div className="run-step" key={i}>
                    <span className={`run-step-icon ${step.status || 'ok'}`}>
                      {step.status === 'error' ? '!' : step.status === 'pending' ? '…' : step.status === 'warn' ? '!' : '✓'}
                    </span>
                    <div className="run-step-text">
                      <strong style={{ color: '#e6ebf5' }}>{(step.step || '').replace(/_/g, ' ')}</strong>
                      <span> — {step.message}</span>
                      {step.timestamp && <div style={{ color: 'var(--text-dim)', fontSize: 11, marginTop: 4 }}>{formatDate(step.timestamp)}</div>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {tx.x402Challenge && (
            <div className="detail-panel">
              <p className="detail-section-title">x402 payment challenge</p>
              <pre className="json-block" style={{ marginTop: 0 }}>{JSON.stringify(tx.x402Challenge, null, 2)}</pre>
            </div>
          )}

          {tx.requestParams && Object.keys(tx.requestParams).length > 0 && (
            <div className="detail-panel">
              <p className="detail-section-title">Request parameters</p>
              <pre className="json-block" style={{ marginTop: 0 }}>{JSON.stringify(tx.requestParams, null, 2)}</pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Row({ label, value }) {
  return (
    <div className="detail-row">
      <span className="detail-row-label">{label}</span>
      <span className="detail-row-value">{value}</span>
    </div>
  );
}
