import mongoose from 'mongoose';

const approvalSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    agentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Agent',
      required: true
    },
    serviceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      required: true
    },
    transactionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Transaction',
      required: true,
      unique: true
    },
    requestedAmount: {
      type: Number,
      required: true,
      min: 0
    },
    currency: {
      type: String,
      enum: ['USDC', 'XLM'],
      default: 'USDC'
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 500
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'expired'],
      default: 'pending',
      index: true
    },
    expiresAt: {
      type: Date,
      required: true
    },
    approvedAt: {
      type: Date
    },
    decidedAt: {
      type: Date
    },
    decisionNote: {
      type: String,
      trim: true,
      maxlength: 300
    }
  },
  { timestamps: true }
);

export default mongoose.model('Approval', approvalSchema);
