import Approval from '../models/Approval.js';
import Transaction from '../models/Transaction.js';
import Agent from '../models/Agent.js';
import { asyncHandler, AppError } from '../utils/errors.js';
import { isValidObjectId } from '../utils/validators.js';
import { executeApprovedTransaction } from '../services/paymentService.js';

const releaseReservation = (agentId, amount) =>
  Agent.updateOne({ _id: agentId }, { $inc: { reservedAmount: -amount } });

export const getApprovals = asyncHandler(async (req, res) => {
  const { status } = req.query;
  const filter = { userId: req.user.id };
  if (status) filter.status = status;

  const approvals = await Approval.find(filter)
    .populate('agentId', 'name')
    .populate('serviceId', 'name category price')
    .sort({ createdAt: -1 })
    .limit(100);

  res.json(approvals);
});

async function loadPendingApproval(req) {
  if (!isValidObjectId(req.params.id)) throw new AppError('Invalid approval ID.', 400, 'INVALID_ID');
  const approval = await Approval.findOne({ _id: req.params.id, userId: req.user.id });
  if (!approval) throw new AppError('Approval request not found.', 404, 'NOT_FOUND');
  if (approval.status !== 'pending') {
    throw new AppError(`Approval is already ${approval.status}.`, 409, 'APPROVAL_NOT_PENDING');
  }
  if (approval.expiresAt < new Date()) {
    approval.status = 'expired';
    approval.decidedAt = new Date();
    await approval.save();
    // Only release if this transaction was still awaiting approval (guards against double release)
    const tx = await Transaction.findOneAndUpdate(
      { _id: approval.transactionId, status: 'awaiting_approval' },
      { $set: { status: 'failed', failureReason: 'Approval request expired.' } }
    );
    if (tx) await releaseReservation(approval.agentId, tx.amount);
    throw new AppError('Approval request has expired. The reservation was released.', 410, 'APPROVAL_EXPIRED');
  }
  return approval;
}

export const approveApproval = asyncHandler(async (req, res) => {
  await loadPendingApproval(req);

  // Atomic transition pending → approved: concurrent approvals can only win once.
  const now = new Date();
  const approval = await Approval.findOneAndUpdate(
    { _id: req.params.id, userId: req.user.id, status: 'pending' },
    {
      $set: {
        status: 'approved',
        approvedAt: now,
        decidedAt: now,
        decisionNote: String(req.body?.note || '').slice(0, 300)
      }
    },
    { new: true }
  );
  if (!approval) throw new AppError('Approval is no longer pending.', 409, 'APPROVAL_NOT_PENDING');

  try {
    const result = await executeApprovedTransaction(approval);
    res.json({ approval, result });
  } catch (err) {
    // Settlement failed after approval; approval stays approved, transaction failed.
    res.status(err.statusCode || 500).json({
      error: err.message,
      code: err.code || 'EXECUTION_FAILED',
      approval
    });
  }
});

export const rejectApproval = asyncHandler(async (req, res) => {
  await loadPendingApproval(req);

  const now = new Date();
  const approval = await Approval.findOneAndUpdate(
    { _id: req.params.id, userId: req.user.id, status: 'pending' },
    {
      $set: {
        status: 'rejected',
        decidedAt: now,
        decisionNote: String(req.body?.note || '').slice(0, 300)
      }
    },
    { new: true }
  );
  if (!approval) throw new AppError('Approval is no longer pending.', 409, 'APPROVAL_NOT_PENDING');

  // Atomic transition of the linked transaction guards against double reservation release
  const transaction = await Transaction.findOneAndUpdate(
    { _id: approval.transactionId, status: 'awaiting_approval' },
    { $set: { status: 'rejected', failureReason: 'Rejected by user.' } },
    { new: true }
  );
  if (transaction) {
    transaction.executionLog.push({
      step: 'approval_rejected',
      status: 'error',
      message: 'Human rejected the payment request.'
    });
    await transaction.save();
    await releaseReservation(approval.agentId, transaction.amount);
  }

  res.json({ approval, message: 'Payment request rejected and reservation released.' });
});
