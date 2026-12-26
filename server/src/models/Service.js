import mongoose from 'mongoose';

const serviceSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120
    },
    slug: {
      type: String,
      trim: true,
      lowercase: true,
      index: true
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 800
    },
    category: {
      type: String,
      required: true,
      trim: true,
      enum: ['weather', 'research', 'currency', 'summarization', 'analysis', 'data', 'other'],
      index: true
    },
    endpoint: {
      type: String,
      required: true,
      trim: true
    },
    price: {
      type: Number,
      required: true,
      min: 0.0000001
    },
    currency: {
      type: String,
      enum: ['USDC', 'XLM'],
      default: 'USDC'
    },
    providerName: {
      type: String,
      trim: true,
      default: 'AgentPay Service Provider'
    },
    providerAddress: {
      type: String,
      required: true,
      trim: true
    },
    isBuiltInX402: {
      type: Boolean,
      default: false
    },
    method: {
      type: String,
      enum: ['GET', 'POST'],
      default: 'GET'
    },
    tags: [{ type: String, trim: true, lowercase: true }],
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    active: {
      type: Boolean,
      default: true,
      index: true
    }
  },
  { timestamps: true }
);

export default mongoose.model('Service', serviceSchema);
