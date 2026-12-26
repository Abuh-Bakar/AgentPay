import dns from 'node:dns'; dns.setServers(['8.8.8.8', '1.1.1.1']);

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import connectDB from './config/db.js';
import { env, validateEnv } from './config/env.js';
import { notFoundHandler, errorHandler } from './middleware/errorMiddleware.js';
import { seedServices } from './services/seedServices.js';

import authRoutes from './routes/authRoutes.js';
import agentRoutes from './routes/agentRoutes.js';
import serviceRoutes from './routes/serviceRoutes.js';
import paymentRoutes from './routes/paymentRoutes.js';
import approvalRoutes from './routes/approvalRoutes.js';
import walletRoutes from './routes/walletRoutes.js';
import x402Routes from './routes/x402Routes.js';

// Fail fast if core configuration (JWT secret) is missing
const warnings = validateEnv();
for (const warning of warnings) console.warn(`[config] ${warning}`);

const app = express();

app.use(helmet());
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow same-origin/server-to-server requests with no Origin header and whitelisted origins
      if (!origin || env.corsOrigins.includes(origin)) return callback(null, true);
      return callback(new Error('Not allowed by CORS'));
    }
  })
);
app.use(express.json({ limit: '1mb' }));

// Global rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500,
  standardHeaders: true,
  legacyHeaders: false
});
app.use('/api', limiter);

// Tighter limit on authentication endpoints (brute-force protection)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false
});

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'AgentPay API',
    network: env.stellarNetwork,
    timestamp: new Date().toISOString()
  });
});

app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/agents', agentRoutes);
app.use('/api/services', serviceRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/approvals', approvalRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api/x402', x402Routes);

app.use(notFoundHandler);
app.use(errorHandler);

async function start() {
  await connectDB();
  await seedServices();
  app.listen(env.port, () => {
    console.log(`AgentPay API running on port ${env.port} (${env.stellarNetwork})`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err.message);
  process.exit(1);
});

export default app;
