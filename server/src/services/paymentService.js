import mongoose from 'mongoose';
import Transaction from '../models/Transaction.js';
import Agent from '../models/Agent.js';
import Approval from '../models/Approval.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import { generatePaymentReference, generateIdempotencyKey, roundAmount } from '../utils/crypto.js';
import { isValidObjectId } from '../utils/validators.js';
import { hasSufficientBalance, submitPayment, getExplorerUrl } from './stellarService.js';
import { validateServiceEndpoint } from '../utils/urlSafety.js';

/**
 * AgentPay execution engine.
 *
 * The full x402 purchase pipeline:
 *
 *   interpret → discover → quote → policy gate (atomic reservation)
 *   → [human approval if threshold exceeded]
 *   → 402 challenge from service → Stellar testnet payment
 *   → X-PAYMENT retry → service verifies settlement on-chain
 *   → protected payload delivered → transaction recorded + verified
 *
 * Financial rules are enforced here with atomic findOneAndUpdate
 * reservations — never by the AI layer.
 */

function logStep(transaction, step, status, message) {
  transaction.executionLog.push({ step, status, message });
}

/**
 * Atomically reserve spending capacity on the agent.
 * Returns the updated agent doc, or null when policy denies the payment.
 */
async function reserveSpend(agentId, amount) {
  return Agent.findOneAndUpdate(
    {
      _id: agentId,
      status: 'active',
      $expr: {
        $and: [
          { $lte: [{ $add: ['$spentAmount', '$reservedAmount', amount] }, '$spendingLimit'] },
          { $lte: [amount, '$perTransactionLimit'] }
        ]
      }
    },
    { $inc: { reservedAmount: roundAmount(amount) } },
    { new: true }
  );
}

async function releaseReservation(agentId, amount) {
  await Agent.updateOne(
    { _id: agentId },
    { $inc: { reservedAmount: -roundAmount(amount) } }
  );
}

async function commitSpend(agentId, amount) {
  await Agent.updateOne(
    { _id: agentId },
    {
      $inc: { spentAmount: roundAmount(amount), reservedAmount: -roundAmount(amount), totalRuns: 1 },
      $set: { lastRunAt: new Date() }
    }
  );
}

/** Static policy evaluation for quotes (no mutation). */
export function evaluatePolicy(agent, amount) {
  const reasons = [];
  if (agent.status !== 'active') reasons.push('Agent is inactive.');
  const remaining = roundAmount(agent.spendingLimit - agent.spentAmount - agent.reservedAmount);
  if (amount > agent.perTransactionLimit) {
    reasons.push(`Amount ${amount} exceeds per-transaction limit ${agent.perTransactionLimit}.`);
  }
  if (amount > remaining) {
    reasons.push(`Amount ${amount} exceeds remaining allowance ${remaining}.`);
  }
  const needsApproval = agent.requiresApprovalAbove > 0 && amount > agent.requiresApprovalAbove;
  return {
    allowed: reasons.length === 0,
    needsApproval,
    reasons,
    remaining,
    willExceedPerTransaction: amount > agent.perTransactionLimit,
    willExceedAllowance: amount > remaining
  };
}

/**
 * Execute the x402 purchase for a (service, agent) pair.
 * `initiator` describes how the run started, for the execution log.
 */
export async function executePayment({ userId, agentId, service, taskPrompt, parameters = {}, executionId = null }) {
  const idempotencyKey = executionId || generateIdempotencyKey('tx');

  // Idempotency: never charge twice for the same logical execution.
  const existing = await Transaction.findOne({ idempotencyKey });
  if (existing) return existing;

  const agent = await Agent.findOne({ _id: agentId, userId });
  if (!agent) throw new AppError('Agent not found.', 404, 'NOT_FOUND');

  // MVP guard: settlement asset is the server-configured Stellar payment asset.
  if (service.currency !== env.stellarPaymentAsset) {
    throw new AppError(
      `Service is priced in ${service.currency} but this server settles in ${env.stellarPaymentAsset}. Update STELLAR_PAYMENT_ASSET or the service currency.`,
      400,
      'ASSET_MISMATCH'
    );
  }
  if (agent.currency !== service.currency) {
    throw new AppError(
      `Agent currency (${agent.currency}) does not match service currency (${service.currency}).`,
      400,
      'CURRENCY_MISMATCH'
    );
  }

  const amount = roundAmount(service.price);

  const transaction = await Transaction.create({
    userId,
    agentId,
    serviceId: service._id,
    amount,
    currency: service.currency,
    network: env.stellarNetwork,
    idempotencyKey,
    paymentReference: generatePaymentReference(),
    taskPrompt: taskPrompt || '',
    requestParams: parameters,
    status: 'pending'
  });

  logStep(transaction, 'task_received', 'ok', `Task: "${(taskPrompt || service.name).slice(0, 120)}"`);
  logStep(transaction, 'service_selected', 'ok', `${service.name} @ ${amount} ${service.currency}`);

  // ---- POLICY GATE (atomic) --------------------------------------------
  const reserved = await reserveSpend(agent._id, amount);
  if (!reserved) {
    const evaluation = evaluatePolicy(agent, amount);
    transaction.status = 'failed';
    transaction.failureReason = evaluation.reasons.join(' ') || 'Spending policy denied the payment.';
    logStep(transaction, 'policy_check', 'error', transaction.failureReason);
    await transaction.save();
    throw new AppError(transaction.failureReason, 403, 'POLICY_DENIED', {
      evaluation,
      transactionId: transaction._id
    });
  }
  logStep(transaction, 'policy_check', 'ok', `Reserved ${amount} ${agent.currency} against agent allowance.`);

  // ---- APPROVAL GATE ----------------------------------------------------
  const needsApproval =
    agent.requiresApprovalAbove > 0 && amount > agent.requiresApprovalAbove;

  if (needsApproval) {
    const approval = await Approval.create({
      userId,
      agentId: agent._id,
      serviceId: service._id,
      transactionId: transaction._id,
      requestedAmount: amount,
      currency: service.currency,
      reason: `Payment of ${amount} ${service.currency} exceeds approval threshold ${agent.requiresApprovalAbove} ${agent.currency}.`,
      status: 'pending',
      expiresAt: new Date(Date.now() + env.approvalTtlMinutes * 60 * 1000)
    });
    transaction.status = 'awaiting_approval';
    logStep(
      transaction,
      'approval_required',
      'pending',
      `Amount exceeds approval threshold (${agent.requiresApprovalAbove}). Waiting for human approval.`
    );
    await transaction.save();
    return {
      status: 'awaiting_approval',
      transaction,
      approval,
      message: 'Payment exceeds approval threshold. Human approval required before settlement.'
    };
  }

  // ---- SETTLE ------------------------------------------------------------
  try {
    const result = await settleAndFetch({ transaction, service, parameters });
    return result;
  } catch (err) {
    await handleSettlementFailure({ transaction, agentId: agent._id, amount, err });
    throw err;
  }
}

/**
 * If no Stellar payment was submitted, release the reservation (no money moved).
 * If a payment WAS submitted, the funds have left the wallet, so the spend is
 * committed and the transaction keeps its on-chain hash for reconciliation.
 */
async function handleSettlementFailure({ transaction, agentId, amount, err }) {
  transaction.failureReason = err.message;
  logStep(transaction, 'settlement', 'error', err.message);
  if (transaction.transactionHash) {
    transaction.status = 'failed';
    logStep(
      transaction,
      'reconciliation_required',
      'warn',
      `Payment ${transaction.transactionHash} was submitted on testnet but delivery failed. Spend committed; verify on the explorer.`
    );
    await transaction.save();
    await commitSpend(agentId, amount);
  } else {
    transaction.status = 'failed';
    await transaction.save();
    await releaseReservation(agentId, amount);
  }
}

/**
 * The live x402 exchange: challenge → pay → verified retry → payload.
 * Assumes the policy reservation is already held by the caller.
 */
async function settleAndFetch({ transaction, service, parameters }) {
  // 1. Wallet balance pre-check (fail fast, clearer UX than op_underfunded).
  const balanceCheck = await hasSufficientBalance(transaction.amount);
  if (!balanceCheck.sufficient) {
    throw new AppError(
      balanceCheck.reason || 'Payment wallet has insufficient balance.',
      402,
      'INSUFFICIENT_FUNDS',
      { balances: balanceCheck.balances }
    );
  }
  logStep(transaction, 'balance_check', 'ok', 'Server wallet balance is sufficient.');

  // 2. Request the service — expect the 402 challenge.
  const endpointInfo = await validateServiceEndpoint(service.endpoint, { allowInternalX402: true });
  const method = service.method === 'POST' ? 'POST' : 'GET';
  const target = new URL(
    endpointInfo.type === 'internal'
      ? `${env.publicBaseUrl}${service.endpoint}`
      : service.endpoint
  );

  // For GET, small scalar params go in the query string; for POST they are the JSON body.
  for (const [k, v] of Object.entries(parameters || {})) {
    if (method === 'GET' && (typeof v === 'string' || typeof v === 'number')) {
      target.searchParams.set(k, String(v).slice(0, 200));
    }
  }

  const buildInit = (extraHeaders = {}) => ({
    method,
    headers: {
      Accept: 'application/json',
      ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
      ...extraHeaders
    },
    ...(method === 'POST' ? { body: JSON.stringify(parameters || {}) } : {}),
    signal: AbortSignal.timeout(20000)
  });

  let firstResponse;
  try {
    firstResponse = await fetch(target.toString(), buildInit());
  } catch (err) {
    throw new AppError('Could not reach the service endpoint.', 502, 'SERVICE_UNREACHABLE');
  }

  if (firstResponse.status !== 402) {
    throw new AppError(
      firstResponse.status === 200
        ? 'Service responded 200 without a payment challenge — this endpoint is not x402-protected. Refusing to misrepresent a free API as a paid service.'
        : `Service endpoint returned unexpected status ${firstResponse.status}.`,
      502,
      'X402_PROTOCOL_ERROR'
    );
  }

  let requirements;
  try {
    const body = await firstResponse.json();
    requirements = body.paymentRequirements || body;
  } catch {
    throw new AppError('Malformed 402 challenge from service.', 502, 'X402_PROTOCOL_ERROR');
  }
  transaction.x402Challenge = requirements;
  logStep(
    transaction,
    'quote_received',
    'ok',
    `402 challenge received: ${requirements.maxAmountRequired || requirements.exactAmountRequired} ${requirements.asset} → ${requirements.payTo?.slice(0, 12)}…`
  );

  // 3. Confirm the challenge matches the quoted marketplace price.
  const challengeAmount = Number(requirements.maxAmountRequired || requirements.exactAmountRequired);
  if (Math.abs(challengeAmount - transaction.amount) > 1e-7) {
    throw new AppError(
      'Service challenge amount does not match the marketplace quote.',
      409,
      'QUOTE_MISMATCH'
    );
  }
  if (requirements.payTo !== service.providerAddress) {
    throw new AppError(
      'Service challenge payee does not match the registered provider address.',
      409,
      'PAYEE_MISMATCH'
    );
  }

  // 4. Sign + submit the real Stellar testnet payment.
  const payment = await submitPayment({
    destination: requirements.payTo,
    amount: transaction.amount,
    memo: `AP:${transaction.paymentReference}`
  });
  transaction.transactionHash = payment.hash;
  transaction.ledger = payment.ledger;
  transaction.explorerUrl = getExplorerUrl(payment.hash);
  transaction.status = 'processing';
  logStep(
    transaction,
    'payment_submitted',
    'ok',
    `Stellar testnet payment submitted: ${payment.hash}`
  );
  await transaction.save();

  // 5. Present the payment and collect the protected payload.
  const paymentHeader = Buffer.from(
    JSON.stringify({
      challengeId: requirements.challengeId,
      transactionHash: payment.hash,
      paymentReference: transaction.paymentReference
    }),
    'utf8'
  ).toString('base64');

  let paidResponse;
  try {
    paidResponse = await fetch(target.toString(), buildInit({ 'X-PAYMENT': paymentHeader }));
  } catch {
    throw new AppError(
      'Payment settled but the service could not be reached for retrieval. Transaction is recorded for manual retrieval.',
      502,
      'RETRIEVAL_FAILED'
    );
  }

  if (paidResponse.status !== 200) {
    let reason = `Service rejected the paid request (status ${paidResponse.status}).`;
    try {
      const body = await paidResponse.json();
      if (body.reason) reason = body.reason;
    } catch { /* keep default */ }
    throw new AppError(reason, 402, 'X402_VERIFICATION_FAILED');
  }

  const servicePayload = await paidResponse.json();
  transaction.serviceResponseStatus = 200;
  transaction.serviceData = servicePayload;
  transaction.status = 'completed';
  transaction.verified = true;
  transaction.verifiedAt = new Date();
  logStep(transaction, 'settlement_verified', 'ok', 'Payment verified on-chain and service payload delivered.');
  logStep(transaction, 'run_complete', 'ok', `Reference ${transaction.paymentReference}`);
  await transaction.save();

  // 6. Commit the spend.
  await commitSpend(transaction.agentId, transaction.amount);

  return { status: 'completed', transaction };
}

/** Execute a previously-approved transaction (called from approval flow). */
export async function executeApprovedTransaction(approval) {
  const transaction = await Transaction.findById(approval.transactionId);
  if (!transaction) throw new AppError('Linked transaction not found.', 404, 'NOT_FOUND');
  if (transaction.status !== 'awaiting_approval') {
    return { status: transaction.status, transaction };
  }

  const service = await mongoose.model('Service').findById(transaction.serviceId);
  if (!service || !service.active) {
    await releaseReservation(transaction.agentId, transaction.amount);
    transaction.status = 'failed';
    transaction.failureReason = 'Service is no longer available.';
    await transaction.save();
    throw new AppError('Service is no longer available.', 410, 'SERVICE_INACTIVE');
  }

  // The reservation for this transaction is still held from the original run.
  try {
    const result = await settleAndFetch({
      transaction,
      service,
      parameters: transaction.requestParams
    });
    return result;
  } catch (err) {
    await handleSettlementFailure({
      transaction,
      agentId: transaction.agentId,
      amount: transaction.amount,
      err
    });
    throw err;
  }
}
