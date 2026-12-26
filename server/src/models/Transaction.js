import mongoose from 'mongoose';

const transactionSchema = new mongoose.Schema(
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
      required: true,
      index: true
    },
    serviceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      required: true,
      index: true
    },
    amount: {
      type: Number,
      required: true,
      min: 0
    },
    currency: {
      type: String,
      enum: ['USDC', 'XLM'],
      default: 'USDC'
    },
    network: {
      type: String,
      default: 'TESTNET'
    },
    transactionHash: {
      type: String,
      trim: true,
      sparse: true,
      unique: true
    },
    ledger: {
      type: Number
    },
    explorerUrl: {
      type: String
    },
    status: {
      type: String,
      enum: ['pending', 'awaiting_approval', 'processing', 'completed', 'failed', 'rejected'],
      default: 'pending',
      index: true
    },
    idempotencyKey: {
      type: String,
      unique: true,
      required: true
    },
    paymentReference: {
      type: String,
      required: true,
      index: true
    },
    taskPrompt: {
      type: String,
      trim: true,
      maxlength: 1000
    },
    requestParams: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    x402Challenge: {
      type: mongoose.Schema.Types.Mixed
    },
    serviceResponseStatus: {
      type: Number
    },
    serviceData: {
      type: mongoose.Schema.Types.Mixed
    },
    failureReason: {
      type: String,
      trim: true
    },
    verified: {
      type: Boolean,
      default: false
    },
    verifiedAt: {
      type: Date
    },
    executionLog: [
      {
        step: String,
        status: { type: String, enum: ['ok', 'pending', 'warn', 'error'] },
        message: String,
        timestamp: { type: Date, default: Date.now }
      }
    ]
  },
  { timestamps: true }
);

transactionSchema.index({ userId: 1, createdAt: -1 });
transactionSchema.index({ agentId: 1, createdAt: -1 });

export default mongoose.model('Transaction', transactionSchema);
