import crypto from 'crypto';
import { env } from '../config/env.js';
import { verifyTransaction, getPaymentAssetLabel } from './stellarService.js';

/**
 * Native x402 (HTTP 402 Payment Required) implementation for Stellar.
 *
 * Protocol flow implemented here, matching the x402 specification:
 *
 *  1. CLIENT  → GET /api/x402/weather?city=Lagos
 *  2. SERVER  → 402 Payment Required
 *              X-PAYMENT-REQUEST: { JSON payment requirements }
 *  3. CLIENT  → GET /api/x402/weather?city=Lagos
 *              X-PAYMENT: { JSON payment settlement proof (tx hash) }
 *  4. SERVER  → verifies settlement on Stellar Horizon (on-chain truth),
 *              marks the challenge as fulfilled, then → 200 with payload.
 *
 * A challenge is single-use: once a settlement is bound to it, replaying
 * the same payment cannot unlock the resource twice (idempotency).
 */

const TTL_MS = env.x402ChallengeTtlSeconds * 1000;

// In-memory challenge registry (single-node MVP; swap for Redis in prod)
const challenges = new Map();

function sweepExpiredChallenges() {
  const now = Date.now();
  for (const [id, c] of challenges) {
    if (c.expiresAt < now) challenges.delete(id);
    if (challenges.size > 5000) break;
  }
}

function buildRequirements({ service, requestPath }) {
  return {
    x402Version: 1,
    scheme: 'stellar',
    network: env.stellarNetwork,
    asset: env.stellarPaymentAsset,
    assetDetails: env.stellarPaymentAsset === 'XLM' ? 'XLM (native asset)' : getPaymentAssetLabel(),
    maxAmountRequired: service.price.toString(),
    exactAmountRequired: service.price.toString(),
    payTo: service.providerAddress,
    resource: requestPath,
    description: service.description.slice(0, 200),
    mimeType: 'application/json',
    maxTimeoutSeconds: env.x402ChallengeTtlSeconds,
    challengeId: null // filled by createChallenge
  };
}

function createChallenge({ service, requestPath }) {
  sweepExpiredChallenges();
  const challengeId = crypto.randomUUID();
  const requirements = buildRequirements({ service, requestPath });
  requirements.challengeId = challengeId;
  const challenge = {
    id: challengeId,
    serviceId: service._id.toString(),
    amount: service.price,
    asset: env.stellarPaymentAsset,
    payTo: service.providerAddress,
    path: requestPath,
    requirements,
    createdAt: Date.now(),
    expiresAt: Date.now() + TTL_MS,
    fulfilled: false,
    fulfilledByHash: null
  };
  challenges.set(challengeId, challenge);
  return challenge;
}

function getChallenge(challengeId) {
  const c = challenges.get(challengeId);
  if (!c) return null;
  if (c.expiresAt < Date.now()) {
    challenges.delete(challengeId);
    return null;
  }
  return c;
}

/** Express middleware factory: protects a route behind a real x402 payment. */
export function requireX402Payment(serviceLoader) {
  return async (req, res, next) => {
    const service = await serviceLoader(req);
    if (!service) {
      return res.status(404).json({ error: 'Service not found.', code: 'NOT_FOUND' });
    }
    if (!service.active) {
      return res.status(503).json({ error: 'Service is currently inactive.', code: 'SERVICE_INACTIVE' });
    }

    const requestPath = req.originalUrl.split('?')[0];
    const paymentHeader = req.headers['x-payment'];

    // Step 2: no payment presented → issue the 402 challenge
    if (!paymentHeader) {
      const challenge = createChallenge({ service, requestPath });
      res.set('X-PAYMENT-REQUEST', JSON.stringify(challenge.requirements));
      return res.status(402).json({
        error: 'Payment Required',
        code: 'X402_PAYMENT_REQUIRED',
        paymentRequirements: challenge.requirements
      });
    }

    // Steps 3-4: payment presented → verify it
    let payload;
    try {
      // X-PAYMENT is a base64-encoded JSON object
      payload = JSON.parse(Buffer.from(String(paymentHeader), 'base64').toString('utf8'));
    } catch {
      return res.status(400).json({ error: 'Malformed X-PAYMENT header.', code: 'X402_MALFORMED_PAYMENT' });
    }

    const { challengeId, transactionHash } = payload;
    if (!challengeId || !transactionHash) {
      return res.status(400).json({
        error: 'X-PAYMENT must include challengeId and transactionHash.',
        code: 'X402_MALFORMED_PAYMENT'
      });
    }

    const challenge = getChallenge(challengeId);
    if (!challenge) {
      return res.status(410).json({
        error: 'Payment challenge expired or unknown. Request a new quote.',
        code: 'X402_CHALLENGE_EXPIRED'
      });
    }
    if (challenge.fulfilled) {
      return res.status(409).json({
        error: 'This payment challenge has already been fulfilled.',
        code: 'X402_ALREADY_PAID'
      });
    }

    // Verify the settlement on-chain — never trust the client's claim.
    const verification = await verifyTransaction(transactionHash, {
      destination: challenge.payTo,
      amount: challenge.amount
    });

    if (!verification.verified) {
      return res.status(402).json({
        error: 'Payment settlement could not be verified on Stellar.',
        code: 'X402_VERIFICATION_FAILED',
        reason: verification.reason
      });
    }

    challenge.fulfilled = true;
    challenge.fulfilledByHash = transactionHash;

    req.x402 = {
      challenge,
      transactionHash,
      verification,
      service
    };
    next();
  };
}

export { createChallenge, getChallenge };
