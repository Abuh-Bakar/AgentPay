import mongoose from 'mongoose';

const agentSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80
    },
    description: {
      type: String,
      trim: true,
      maxlength: 500,
      default: ''
    },
    defaultTask: {
      type: String,
      trim: true,
      maxlength: 500,
      default: ''
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active'
    },
    spendingLimit: {
      type: Number,
      required: true,
      min: 0,
      default: 1
    },
    spentAmount: {
      type: Number,
      min: 0,
      default: 0
    },
    // Atomic in-flight reservation to prevent concurrent overspending
    reservedAmount: {
      type: Number,
      min: 0,
      default: 0
    },
    currency: {
      type: String,
      enum: ['USDC', 'XLM'],
      default: 'USDC'
    },
    perTransactionLimit: {
      type: Number,
      min: 0,
      default: 0.5
    },
    requiresApprovalAbove: {
      type: Number,
      min: 0,
      default: 0.1
    },
    totalRuns: {
      type: Number,
      default: 0
    },
    lastRunAt: {
      type: Date
    }
  },
  { timestamps: true }
);

agentSchema.index({ userId: 1, name: 1 });

export default mongoose.model('Agent', agentSchema);
