import Transaction from '../models/Transaction.js';
import Agent from '../models/Agent.js';
import Service from '../models/Service.js';
import { asyncHandler, AppError } from '../utils/errors.js';
import { isValidObjectId, sanitizeString } from '../utils/validators.js';
import { evaluatePolicy, executePayment } from '../services/paymentService.js';
import { interpretTask, discoverServices } from '../services/aiService.js';
import { verifyTransaction, getExplorerUrl } from '../services/stellarService.js';
import { roundAmount } from '../utils/crypto.js';

/**
 * POST /api/payments/quote
 * Preview what an agent would pay for a task without moving any funds.
 */
export const quotePayment = asyncHandler(async (req, res) => {
  const { agentId, prompt, serviceId } = req.body;
  if (!isValidObjectId(agentId)) throw new AppError('Valid agentId is required.', 400, 'VALIDATION_ERROR');

  const agent = await Agent.findOne({ _id: agentId, userId: req.user.id });
  if (!agent) throw new AppError('Agent not found.', 404, 'NOT_FOUND');

  let service = null;
  let interpretation = null;
  let candidates = [];

  if (serviceId) {
    if (!isValidObjectId(serviceId)) throw new AppError('Invalid serviceId.', 400, 'VALIDATION_ERROR');
    service = await Service.findOne({ _id: serviceId, active: true });
    if (!service) throw new AppError('Service not found.', 404, 'NOT_FOUND');
    candidates = [service];
  } else {
    const text = sanitizeString(prompt || agent.defaultTask, 1000);
    if (!text) throw new AppError('Provide a prompt or serviceId.', 400, 'VALIDATION_ERROR');
    interpretation = await interpretTask(text);
    candidates = await discoverServices(interpretation.intent);
    service = candidates[0] || null;
    if (!service) throw new AppError('No matching service found in the marketplace.', 404, 'NO_SERVICE');
  }

  const amount = roundAmount(service.price);
  const evaluation = evaluatePolicy(agent, amount);

  res.json({
    quote: {
      agentId: agent._id,
      agentName: agent.name,
      serviceId: service._id,
      serviceName: service.name,
      amount,
      currency: service.currency,
      provider: service.providerName,
      x402Protected: service.isBuiltInX402
    },
    interpretation,
    candidates: candidates.map((c) => ({
      id: c._id,
      name: c.name,
      category: c.category,
      price: c.price,
      currency: c.currency
    })),
    policy: evaluation
  });
});

/**
 * POST /api/payments/execute
 * Full autonomous purchase: interpret → discover → policy → x402 pay → verify → deliver.
 */
export const executePaymentRequest = asyncHandler(async (req, res) => {
  const { agentId, prompt, serviceId, parameters, executionId } = req.body;
  if (!isValidObjectId(agentId)) throw new AppError('Valid agentId is required.', 400, 'VALIDATION_ERROR');

  const agent = await Agent.findOne({ _id: agentId, userId: req.user.id });
  if (!agent) throw new AppError('Agent not found.', 404, 'NOT_FOUND');

  let service = null;
  let interpretation = null;
  let params = parameters && typeof parameters === 'object' ? { ...parameters } : {};
  const text = sanitizeString(prompt || agent.defaultTask, 1000);

  if (serviceId) {
    if (!isValidObjectId(serviceId)) throw new AppError('Invalid serviceId.', 400, 'VALIDATION_ERROR');
    service = await Service.findOne({ _id: serviceId, active: true });
    if (!service) throw new AppError('Service not found.', 404, 'NOT_FOUND');
  } else {
    if (!text) throw new AppError('Provide a prompt or serviceId.', 400, 'VALIDATION_ERROR');
    interpretation = await interpretTask(text);
    const candidates = await discoverServices(interpretation.intent);
    service = candidates[0] || null;
    if (!service) throw new AppError('No matching service found in the marketplace.', 404, 'NO_SERVICE');
    if (interpretation.intent.parameters?.city && !params.city) {
      params.city = interpretation.intent.parameters.city;
    }
  }

  const result = await executePayment({
    userId: req.user.id,
    agentId: agent._id,
    service,
    taskPrompt: text || service.name,
    parameters: params,
    executionId: sanitizeString(executionId, 64) || null
  });

  res.status(202).json({
    status: result.status,
    interpretation,
    service: { id: service._id, name: service.name, price: service.price, currency: service.currency },
    transaction: result.transaction,
    approval: result.approval || null,
    message: result.message || null
  });
});

/**
 * GET /api/payments/history
 * Filter by agent, status, service, date range.
 */
export const getPaymentHistory = asyncHandler(async (req, res) => {
  const { agentId, status, serviceId, from, to, limit = 50, page = 1 } = req.query;
  const filter = { userId: req.user.id };

  if (agentId) filter.agentId = agentId;
  if (serviceId) filter.serviceId = serviceId;
  if (status) filter.status = status;
  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = new Date(from);
    if (to) filter.createdAt.$lte = new Date(to);
  }

  const perPage = Math.min(100, Math.max(1, Number(limit) || 50));
  const skip = (Math.max(1, Number(page) || 1) - 1) * perPage;

  const [transactions, total] = await Promise.all([
    Transaction.find(filter)
      .populate('agentId', 'name status')
      .populate('serviceId', 'name category price currency')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(perPage),
    Transaction.countDocuments(filter)
  ]);

  res.json({ transactions, total, page: Number(page) || 1, limit: perPage });
});

export const getPayment = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) throw new AppError('Invalid transaction ID.', 400, 'INVALID_ID');
  const transaction = await Transaction.findOne({ _id: req.params.id, userId: req.user.id })
    .populate('agentId', 'name status')
    .populate('serviceId', 'name category price currency providerName');
  if (!transaction) throw new AppError('Transaction not found.', 404, 'NOT_FOUND');
  res.json(transaction);
});

/**
 * GET /api/payments/:id/verify
 * Independently re-verify the transaction on Stellar Horizon.
 */
export const verifyPayment = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) throw new AppError('Invalid transaction ID.', 400, 'INVALID_ID');
  const transaction = await Transaction.findOne({ _id: req.params.id, userId: req.user.id });
  if (!transaction) throw new AppError('Transaction not found.', 404, 'NOT_FOUND');

  if (!transaction.transactionHash) {
    return res.json({
      verified: false,
      status: transaction.status,
      reason: 'No on-chain transaction hash recorded for this payment.'
    });
  }

  const service = await Service.findById(transaction.serviceId);
  const verification = await verifyTransaction(transaction.transactionHash, {
    destination: service?.providerAddress,
    amount: transaction.amount
  });

  if (verification.verified && !transaction.verified) {
    transaction.verified = true;
    transaction.verifiedAt = new Date();
    await transaction.save();
  }

  res.json({
    verified: verification.verified,
    reason: verification.reason || null,
    transactionHash: transaction.transactionHash,
    ledger: verification.ledger || transaction.ledger,
    explorerUrl: getExplorerUrl(transaction.transactionHash),
    status: transaction.status
  });
});

/** GET /api/analytics - dashboard + analytics aggregates from real data only. */
export const getAnalytics = asyncHandler(async (req, res) => {
  const userId = req.user.id;
  const agents = await Agent.find({ userId });
  const transactions = await Transaction.find({ userId })
    .populate('serviceId', 'name category')
    .populate('agentId', 'name')
    .sort({ createdAt: -1 })
    .limit(1000);

  const completed = transactions.filter((t) => t.status === 'completed');
  const failed = transactions.filter((t) => t.status === 'failed');
  const awaiting = transactions.filter((t) => t.status === 'awaiting_approval');

  const totalSpent = roundAmount(completed.reduce((s, t) => s + t.amount, 0));
  const totalLimit = roundAmount(agents.reduce((s, a) => s + a.spendingLimit, 0));
  const totalReserved = roundAmount(agents.reduce((s, a) => s + a.reservedAmount, 0));

  // Per-service spend + purchase counts
  const byService = new Map();
  for (const t of completed) {
    const key = t.serviceId?._id?.toString() || 'unknown';
    const entry = byService.get(key) || {
      serviceId: key,
      name: t.serviceId?.name || 'Unknown service',
      category: t.serviceId?.category || 'other',
      purchases: 0,
      totalSpent: 0
    };
    entry.purchases += 1;
    entry.totalSpent = roundAmount(entry.totalSpent + t.amount);
    byService.set(key, entry);
  }

  // Per-agent performance
  const perAgent = agents.map((a) => {
    const agentTx = transactions.filter((t) => t.agentId?._id?.toString() === a._id.toString() || t.agentId?.toString() === a._id.toString());
    const agentCompleted = agentTx.filter((t) => t.status === 'completed');
    return {
      agentId: a._id,
      name: a.name,
      status: a.status,
      spendingLimit: a.spendingLimit,
      spentAmount: a.spentAmount,
      remaining: roundAmount(a.spendingLimit - a.spentAmount - a.reservedAmount),
      purchases: agentCompleted.length,
      failures: agentTx.filter((t) => t.status === 'failed').length,
      totalSpent: roundAmount(agentCompleted.reduce((s, t) => s + t.amount, 0))
    };
  });

  // Daily volume for the last 14 days (real timestamps only)
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    days.push({ date: d.toISOString().slice(0, 10), volume: 0, count: 0 });
  }
  const dayIndex = new Map(days.map((d, i) => [d.date, i]));
  for (const t of completed) {
    const key = new Date(t.createdAt).toISOString().slice(0, 10);
    if (dayIndex.has(key)) {
      const entry = days[dayIndex.get(key)];
      entry.volume = roundAmount(entry.volume + t.amount);
      entry.count += 1;
    }
  }

  res.json({
    summary: {
      totalAgents: agents.length,
      activeAgents: agents.filter((a) => a.status === 'active').length,
      totalTransactions: transactions.length,
      completedTransactions: completed.length,
      failedTransactions: failed.length,
      awaitingApproval: awaiting.length,
      totalSpent,
      totalSpendingLimit: totalLimit,
      totalReserved,
      remainingAllowance: roundAmount(Math.max(0, totalLimit - totalSpent - totalReserved)),
      successRate: transactions.length
        ? Math.round((completed.length / transactions.length) * 100)
        : 0
    },
    topServices: [...byService.values()].sort((a, b) => b.totalSpent - a.totalSpent),
    agentPerformance: perAgent,
    dailyVolume: days,
    recentTransactions: transactions.slice(0, 8)
  });
});
