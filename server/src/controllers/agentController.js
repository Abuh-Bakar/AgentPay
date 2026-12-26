import Agent from '../models/Agent.js';
import Service from '../models/Service.js';
import { asyncHandler, AppError } from '../utils/errors.js';
import { roundAmount } from '../utils/crypto.js';
import { isValidObjectId, sanitizeString, parseNonNegativeNumber } from '../utils/validators.js';
import { interpretTask, discoverServices } from '../services/aiService.js';
import { executePayment } from '../services/paymentService.js';

export const createAgent = asyncHandler(async (req, res) => {
  const { name, description, defaultTask, spendingLimit, perTransactionLimit, requiresApprovalAbove, currency } = req.body;

  if (!name || !name.trim()) {
    throw new AppError('Agent name is required.', 400, 'VALIDATION_ERROR');
  }

  const limit = parseNonNegativeNumber(spendingLimit ?? 1, 'Spending limit');
  const perTxLimit = parseNonNegativeNumber(perTransactionLimit ?? Math.min(0.5, limit), 'Per-transaction limit');
  const approvalThreshold = parseNonNegativeNumber(requiresApprovalAbove ?? Math.min(0.1, limit), 'Approval threshold');

  if (perTxLimit > limit) {
    throw new AppError('Per-transaction limit cannot exceed total spending limit.', 400, 'VALIDATION_ERROR');
  }

  const agent = await Agent.create({
    userId: req.user.id,
    name: sanitizeString(name, 80),
    description: sanitizeString(description, 500),
    defaultTask: sanitizeString(defaultTask, 500),
    spendingLimit: limit,
    perTransactionLimit: perTxLimit,
    requiresApprovalAbove: approvalThreshold,
    currency: currency === 'XLM' ? 'XLM' : 'USDC',
    status: 'active'
  });

  res.status(201).json(agent);
});

export const getAgents = asyncHandler(async (req, res) => {
  const agents = await Agent.find({ userId: req.user.id }).sort({ createdAt: -1 });
  res.json(agents);
});

export const getAgent = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    throw new AppError('Invalid agent ID.', 400, 'INVALID_ID');
  }
  const agent = await Agent.findOne({ _id: req.params.id, userId: req.user.id });
  if (!agent) throw new AppError('Agent not found.', 404, 'NOT_FOUND');
  res.json(agent);
});

export const updateAgent = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    throw new AppError('Invalid agent ID.', 400, 'INVALID_ID');
  }

  const { name, description, defaultTask, status, spendingLimit, perTransactionLimit, requiresApprovalAbove, currency } = req.body;
  const agent = await Agent.findOne({ _id: req.params.id, userId: req.user.id });
  if (!agent) throw new AppError('Agent not found.', 404, 'NOT_FOUND');

  if (name !== undefined) agent.name = sanitizeString(name, 80);
  if (description !== undefined) agent.description = sanitizeString(description, 500);
  if (defaultTask !== undefined) agent.defaultTask = sanitizeString(defaultTask, 500);
  if (status !== undefined) {
    if (!['active', 'inactive'].includes(status)) throw new AppError('Invalid status.', 400, 'VALIDATION_ERROR');
    agent.status = status;
  }
  if (spendingLimit !== undefined) {
    const limit = parseNonNegativeNumber(spendingLimit, 'Spending limit');
    agent.spendingLimit = limit;
    if (agent.perTransactionLimit > limit) agent.perTransactionLimit = limit;
    if (agent.requiresApprovalAbove > limit) agent.requiresApprovalAbove = limit;
  }
  if (perTransactionLimit !== undefined) {
    const limit = parseNonNegativeNumber(perTransactionLimit, 'Per-transaction limit');
    if (limit > agent.spendingLimit) throw new AppError('Per-transaction limit cannot exceed total spending limit.', 400, 'VALIDATION_ERROR');
    agent.perTransactionLimit = limit;
  }
  if (requiresApprovalAbove !== undefined) {
    const threshold = parseNonNegativeNumber(requiresApprovalAbove, 'Approval threshold');
    if (threshold > agent.spendingLimit) throw new AppError('Approval threshold cannot exceed total spending limit.', 400, 'VALIDATION_ERROR');
    agent.requiresApprovalAbove = threshold;
  }
  if (currency !== undefined) agent.currency = currency === 'XLM' ? 'XLM' : 'USDC';

  await agent.save();
  res.json(agent);
});

export const deleteAgent = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    throw new AppError('Invalid agent ID.', 400, 'INVALID_ID');
  }
  const agent = await Agent.findOneAndDelete({ _id: req.params.id, userId: req.user.id });
  if (!agent) throw new AppError('Agent not found.', 404, 'NOT_FOUND');
  res.json({ message: 'Agent deleted successfully.' });
});

export const runAgent = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    throw new AppError('Invalid agent ID.', 400, 'INVALID_ID');
  }
  const { prompt, serviceId, parameters, executionId } = req.body;
  const taskPrompt = sanitizeString(prompt || '', 1000);

  const agent = await Agent.findOne({ _id: req.params.id, userId: req.user.id });
  if (!agent) throw new AppError('Agent not found.', 404, 'NOT_FOUND');
  if (agent.status !== 'active') throw new AppError('Agent is inactive.', 400, 'AGENT_INACTIVE');

  const effectivePrompt = taskPrompt || agent.defaultTask;
  if (!effectivePrompt && !serviceId) {
    throw new AppError('Either a prompt or serviceId is required.', 400, 'VALIDATION_ERROR');
  }

  let service = null;
  let interpretation = null;
  const params = parameters && typeof parameters === 'object' ? { ...parameters } : {};

  if (serviceId) {
    if (!isValidObjectId(serviceId)) throw new AppError('Invalid serviceId.', 400, 'VALIDATION_ERROR');
    service = await Service.findOne({ _id: serviceId, active: true });
    if (!service) throw new AppError('Service not found.', 404, 'NOT_FOUND');
  } else {
    interpretation = await interpretTask(effectivePrompt);
    const candidates = await discoverServices(interpretation.intent);
    service = candidates[0] || null;
    if (!service) throw new AppError('No matching service found for this task.', 404, 'NO_SERVICE');
    if (interpretation.intent.parameters?.city && !params.city) {
      params.city = interpretation.intent.parameters.city;
    }
  }

  try {
    const result = await executePayment({
      userId: req.user.id,
      agentId: agent._id,
      service,
      taskPrompt: effectivePrompt || service.name,
      parameters: params,
      executionId: sanitizeString(executionId || '', 64) || null
    });

    res.status(result.status === 'completed' ? 200 : 202).json({
      status: result.status,
      interpretation,
      service: { id: service._id, name: service.name, price: service.price, currency: service.currency },
      transaction: result.transaction,
      approval: result.approval || null,
      message: result.message || null
    });
  } catch (err) {
    // Return the persisted transaction alongside the policy/settlement error
    if (err.details?.transactionId) {
      return res.status(err.statusCode || 400).json({
        error: err.message,
        code: err.code,
        details: err.details,
        interpretation,
        service: { id: service._id, name: service.name, price: service.price, currency: service.currency }
      });
    }
    throw err;
  }
});

export const getAgentStats = asyncHandler(async (req, res) => {
  const agents = await Agent.find({ userId: req.user.id });
  const totalAgents = agents.length;
  const activeAgents = agents.filter(a => a.status === 'active').length;
  const totalSpendingLimit = agents.reduce((sum, a) => sum + a.spendingLimit, 0);
  const totalSpent = agents.reduce((sum, a) => sum + a.spentAmount, 0);
  const totalReserved = agents.reduce((sum, a) => sum + a.reservedAmount, 0);

  res.json({
    totalAgents,
    activeAgents,
    totalSpendingLimit: roundAmount(totalSpendingLimit),
    totalSpent: roundAmount(totalSpent),
    totalReserved: roundAmount(totalReserved),
    availableAllowance: roundAmount(totalSpendingLimit - totalSpent - totalReserved)
  });
});
