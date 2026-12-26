import {
  Keypair,
  Memo,
  Networks,
  Asset,
  Operation,
  Horizon,
  TransactionBuilder,
  BASE_FEE,
  NotFoundError
} from '@stellar/stellar-sdk';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import { toStellarAmount } from '../utils/crypto.js';

/**
 * Stellar testnet service layer.
 *
 * SECURITY MODEL:
 * - The payment wallet secret key lives ONLY in the server environment
 *   (STELLAR_PAYER_SECRET_KEY). It is never sent to the database, the AI
 *   layer, or the frontend.
 * - All signing happens here, inside this module, gated by the spending
 *   policy engine — never as part of AI execution.
 */

// Hackathon MVP is testnet-only; refuse to start against any other passphrase.
const PASSPHRASE = env.stellarNetworkPassphrase;
if (env.stellarNetwork !== 'TESTNET' || PASSPHRASE !== Networks.TESTNET) {
  throw new Error('AgentPay MVP is restricted to Stellar TESTNET. Check STELLAR_NETWORK and STELLAR_NETWORK_PASSPHRASE.');
}

const server = new Horizon.Server(env.stellarHorizonUrl, { allowHttp: false });

export function getPaymentAsset() {
  if (env.stellarPaymentAsset === 'XLM') {
    return Asset.native();
  }
  return new Asset(env.stellarUsdcAssetCode, env.stellarUsdcAssetIssuer);
}

export function getPaymentAssetLabel() {
  return env.stellarPaymentAsset === 'XLM'
    ? 'XLM (native)'
    : `${env.stellarUsdcAssetCode} (${env.stellarUsdcAssetIssuer.slice(0, 8)}…)`;
}

export function getExplorerUrl(transactionHash) {
  return `https://stellar.expert/explorer/testnet/tx/${transactionHash}`;
}

function getPayerKeypair() {
  if (!env.stellarPayerSecretKey) {
    throw new AppError(
      'Autonomous signing wallet is not configured on the server (STELLAR_PAYER_SECRET_KEY missing).',
      503,
      'WALLET_NOT_CONFIGURED'
    );
  }
  try {
    return Keypair.fromSecret(env.stellarPayerSecretKey);
  } catch {
    throw new AppError(
      'Configured payment wallet secret key is invalid.',
      500,
      'WALLET_MISCONFIGURED'
    );
  }
}

export function getPayerPublicKey() {
  if (env.stellarWalletPublicKey) return env.stellarWalletPublicKey;
  if (!env.stellarPayerSecretKey) return '';
  try {
    return Keypair.fromSecret(env.stellarPayerSecretKey).publicKey();
  } catch {
    return '';
  }
}

export async function getAccountBalances(publicKey = getPayerPublicKey()) {
  if (!publicKey) {
    return { publicKey: '', balances: [], exists: false };
  }
  try {
    const account = await server.loadAccount(publicKey);
    const balances = account.balances.map((b) => ({
      asset:
        b.asset_type === 'native'
          ? 'XLM'
          : `${b.asset_code}:${b.asset_issuer}`,
      assetCode: b.asset_type === 'native' ? 'XLM' : b.asset_code,
      assetIssuer: b.asset_type === 'native' ? '' : b.asset_issuer,
      balance: Number(b.balance),
      limit: b.limit ? Number(b.limit) : null,
      sellingLiabilities: Number(b.selling_liabilities || 0)
    }));
    return { publicKey, balances, exists: true };
  } catch (err) {
    if (err instanceof NotFoundError) {
      return { publicKey, balances: [], exists: false };
    }
    throw new AppError(
      'Unable to reach Stellar Horizon to load wallet balances.',
      502,
      'HORIZON_UNAVAILABLE'
    );
  }
}

export async function hasSufficientBalance(amount, publicKey = getPayerPublicKey()) {
  const { balances, exists } = await getAccountBalances(publicKey);
  if (!exists) return { sufficient: false, balances, reason: 'Wallet account does not exist on testnet yet — fund it with Friendbot.' };

  const isXlm = env.stellarPaymentAsset === 'XLM';
  const entry = isXlm
    ? balances.find((b) => b.assetCode === 'XLM')
    : balances.find(
        (b) =>
          b.assetCode === env.stellarUsdcAssetCode &&
          b.assetIssuer === env.stellarUsdcAssetIssuer
      );

  if (!entry) {
    return {
      sufficient: false,
      balances,
      reason: `Wallet holds no ${env.stellarPaymentAsset === 'XLM' ? 'XLM' : env.stellarUsdcAssetCode} balance/trustline.`
    };
  }

  // For XLM keep a small reserve for fees/minimum balance.
  const buffer = isXlm ? 1.5 : 0;
  const available = entry.balance - entry.sellingLiabilities - buffer;

  return {
    sufficient: available >= Number(amount),
    balances,
    available,
    reason:
      available >= Number(amount)
        ? null
        : `Wallet balance (${available.toFixed(7)}) is below the requested payment (${amount}).`
  };
}

/**
 * Submit a real payment on Stellar testnet and return the transaction hash
 * after Horizon accepts it. Throws with a precise operational error otherwise.
 */
export async function submitPayment({ destination, amount, memo }) {
  const payer = getPayerKeypair();
  const asset = getPaymentAsset();
  const stellarAmount = toStellarAmount(amount);

  let sourceAccount;
  try {
    sourceAccount = await server.loadAccount(payer.publicKey());
  } catch {
    throw new AppError(
      'Payment wallet does not exist on testnet. Fund it first (Friendbot).',
      400,
      'WALLET_NOT_FUNDED'
    );
  }

  const builder = new TransactionBuilder(sourceAccount, {
    fee: BASE_FEE,
    networkPassphrase: PASSPHRASE
  }).addOperation(
    Operation.payment({
      destination,
      asset,
      amount: stellarAmount
    })
  );
  if (memo) builder.addMemo(Memo.text(String(memo).slice(0, 28)));
  const tx = builder.setTimeout(60).build();

  tx.sign(payer);

  try {
    const response = await server.submitTransaction(tx);
    return {
      hash: response.hash,
      ledger: response.ledger,
      success: response.successful === true
    };
  } catch (err) {
    const horizonMsg =
      err?.response?.data?.extras?.result_codes?.transaction ||
      err?.response?.data?.detail ||
      err.message ||
      'unknown error';
    // op_underfunded / op_no_trustline / etc. surface as plain text
    throw new AppError(
      `Stellar settlement failed: ${horizonMsg}`,
      402,
      'SETTLEMENT_FAILED',
      { resultCodes: err?.response?.data?.extras?.result_codes }
    );
  }
}

/**
 * Independently verify a transaction hash on Horizon. A transaction is only
 * considered settled when Horizon reports it as successful AND the payment
 * operation matches the expected destination/asset/amount.
 *
 * Finality: a payment accepted by Horizon may not appear for a few seconds
 * (one ledger close ≈ 5s on testnet). We poll briefly before declaring
 * "not found" so callers do not misreport a settled payment as unverifiable.
 */
export async function verifyTransaction(transactionHash, expected = {}) {
  if (!transactionHash || typeof transactionHash !== 'string') {
    return { verified: false, reason: 'No transaction hash provided.' };
  }

  // Use the Horizon REST API directly: simpler and independent of SDK record shapes.
  let record = null;
  let lastError = null;
  const attempts = 6; // up to ~30s of polling
  for (let i = 0; i < attempts; i += 1) {
    try {
      const response = await fetch(`${env.stellarHorizonUrl}/transactions/${encodeURIComponent(transactionHash)}`);
      if (response.status === 404 || response.status === 400) {
        lastError = `Horizon returned ${response.status} for transaction ${transactionHash} (still propagating).`;
      } else if (!response.ok) {
        return { verified: false, reason: `Horizon returned ${response.status} for transaction ${transactionHash}.` };
      } else {
        record = await response.json();
        break;
      }
    } catch (err) {
      lastError = `Could not reach Horizon to verify transaction: ${err.message}`;
      record = null;
    }
    if (i < attempts - 1) {
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
  if (!record && lastError) {
    return { verified: false, reason: lastError };
  }

  if (!record || record.id !== transactionHash) {
    return { verified: false, reason: 'Transaction hash not found on Horizon (testnet).' };
  }
  if (record.successful !== true) {
    return { verified: false, reason: 'Transaction found but marked failed on testnet.' };
  }

  if (expected.destination || expected.amount) {
    let ops;
    try {
      const opsResponse = await fetch(
        `${env.stellarHorizonUrl}/transactions/${encodeURIComponent(transactionHash)}/operations`
      );
      if (!opsResponse.ok) {
        return { verified: false, reason: 'Could not fetch transaction operations from Horizon.' };
      }
      ops = await opsResponse.json();
    } catch (err) {
      return { verified: false, reason: `Could not fetch transaction operations: ${err.message}` };
    }
    const paymentOp = (ops || []).find((op) => op.type === 'payment');
    if (!paymentOp) {
      return { verified: false, reason: 'Transaction contains no payment operation.' };
    }
    if (expected.destination && paymentOp.to !== expected.destination) {
      return { verified: false, reason: 'Payment destination does not match the expected service provider.' };
    }
    if (expected.amount && Math.abs(Number(paymentOp.amount) - Number(expected.amount)) > 1e-7) {
      return { verified: false, reason: 'Payment amount does not match the approved quote.' };
    }
  }

  return {
    verified: true,
    hash: record.hash,
    ledger: record.ledger,
    createdAt: record.created_at,
    operationCount: record.operation_count
  };
}

export async function getWalletTransactions(publicKey = getPayerPublicKey(), limit = 20) {
  if (!publicKey) return [];
  try {
    const { records } = await server
      .payments()
      .forAccount(publicKey)
      .order('desc')
      .limit(limit)
      .call();
    return records.map((r) => ({
      id: r.id,
      hash: r.transaction_hash,
      type: r.type,
      from: r.from,
      to: r.to,
      asset:
        r.asset_type === 'native'
          ? 'XLM'
          : `${r.asset_code}:${r.asset_issuer}`,
      amount: r.amount,
      createdAt: r.created_at
    }));
  } catch {
    return [];
  }
}
