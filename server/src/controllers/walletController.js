import { asyncHandler } from '../utils/errors.js';
import { env } from '../config/env.js';
import {
  getPayerPublicKey,
  getAccountBalances,
  getWalletTransactions,
  getPaymentAssetLabel,
  getExplorerUrl
} from '../services/stellarService.js';

export const getWallet = asyncHandler(async (_req, res) => {
  const publicKey = getPayerPublicKey();
  res.json({
    network: env.stellarNetwork,
    horizonUrl: env.stellarHorizonUrl,
    publicKey,
    explorerUrl: publicKey
      ? `https://stellar.expert/explorer/testnet/account/${publicKey}`
      : null,
    paymentAsset: getPaymentAssetLabel(),
    configured: Boolean(publicKey)
  });
});

export const getWalletBalance = asyncHandler(async (_req, res) => {
  const publicKey = getPayerPublicKey();
  const result = await getAccountBalances(publicKey);
  res.json(result);
});

export const getWalletTransactionsList = asyncHandler(async (req, res) => {
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const payments = await getWalletTransactions(getPayerPublicKey(), limit);
  res.json(
    payments.map((p) => ({
      ...p,
      explorerUrl: getExplorerUrl(p.hash)
    }))
  );
});
