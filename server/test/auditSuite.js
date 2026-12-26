import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { Keypair } from '@stellar/stellar-sdk';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';

// Import all application routes and services
import authRoutes from '../src/routes/authRoutes.js';
import agentRoutes from '../src/routes/agentRoutes.js';
import serviceRoutes from '../src/routes/serviceRoutes.js';
import paymentRoutes from '../src/routes/paymentRoutes.js';
import approvalRoutes from '../src/routes/approvalRoutes.js';
import walletRoutes from '../src/routes/walletRoutes.js';
import x402Routes from '../src/routes/x402Routes.js';
import { errorHandler, notFoundHandler } from '../src/middleware/errorMiddleware.js';
import { seedServices } from '../src/services/seedServices.js';
import { verifyTransaction } from '../src/services/stellarService.js';
import Agent from '../src/models/Agent.js';
import Service from '../src/models/Service.js';
import Transaction from '../src/models/Transaction.js';
import Approval from '../src/models/Approval.js';

let mongod;
let app;
let serverInstance;
let baseUrl;

async function fundWithFriendbot(pubkey) {
  const url = `https://friendbot.stellar.org/?addr=${encodeURIComponent(pubkey)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Friendbot failed (${res.status}): ${text}`);
  }
  return res.json();
}

async function setup() {
  console.log('=== AUDIT SETUP ===');

  // 1. In-memory Mongo
  mongod = await MongoMemoryServer.create();
  const uri = mongod.getUri();
  await mongoose.connect(uri);
  console.log('[OK] Connected to MongoMemoryServer at:', uri);

  // 2. Fresh testnet keypair for autonomous settlement test
  const pair = Keypair.random();
  const payerSecret = pair.secret();
  const payerPub = pair.publicKey();
  console.log('[OK] Generated throwaway testnet keypair:');
  console.log('  PUB:', payerPub);

  // 3. Fund with Friendbot
  console.log('[...] Funding account with Stellar Friendbot...');
  await fundWithFriendbot(payerPub);
  console.log('[OK] Account funded on Stellar testnet.');

  // Set environment variables for this process
  process.env.STELLAR_NETWORK = 'TESTNET';
  process.env.STELLAR_HORIZON_URL = 'https://horizon-testnet.stellar.org';
  process.env.STELLAR_NETWORK_PASSPHRASE = 'Test SDF Network ; September 2015';
  process.env.STELLAR_PAYER_SECRET_KEY = payerSecret;
  process.env.STELLAR_PROVIDER_PUBLIC_KEY = payerPub;
  process.env.STELLAR_PAYMENT_ASSET = 'XLM'; // Native for zero-trustline testnet demo
  process.env.JWT_SECRET = 'audit_super_secret_jwt_key_1234567890';
  process.env.CORS_ORIGINS = 'http://localhost:5173';

  // Re-import env to pick up runtime updates
  const { env } = await import('../src/config/env.js');
  env.stellarPayerSecretKey = payerSecret;
  env.stellarWalletPublicKey = payerPub;
  env.stellarProviderPublicKey = payerPub;
  env.stellarPaymentAsset = 'XLM';
  env.jwtSecret = process.env.JWT_SECRET;

  // 4. Seed built-in marketplace services
  await seedServices();
  console.log('[OK] Marketplace seeded with built-in services.');

  // 5. Express app instance
  app = express();
  app.use(helmet());
  app.use(cors());
  app.use(express.json());

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.use('/api/auth', authRoutes);
  app.use('/api/agents', agentRoutes);
  app.use('/api/services', serviceRoutes);
  app.use('/api/payments', paymentRoutes);
  app.use('/api/approvals', approvalRoutes);
  app.use('/api/wallet', walletRoutes);
  app.use('/api/x402', x402Routes);
  app.use(notFoundHandler);
  app.use(errorHandler);

  serverInstance = app.listen(0);
  const port = serverInstance.address().port;
  baseUrl = `http://localhost:${port}`;
  env.publicBaseUrl = baseUrl;
  console.log(`[OK] Audit server running at ${baseUrl}`);

  return { payerPub, payerSecret };
}

async function runAudit() {
  const { payerPub } = await setup();
  const results = {
    auth: false,
    agentCrud: false,
    policyEnforcement: false,
    approvalWorkflow: false,
    x402ChallengeNegotiation: false,
    stellarOnChainSettlement: false,
    horizonVerification: false,
    idempotencyPrevention: false,
    analyticsReporting: false
  };

  let token = '';
  let agentId = '';
  let weatherServiceId = '';
  let txHashToVerify = null;

  console.log('\n=== AUDIT SUITE STARTING ===\n');

  // TEST 1: User Registration + Login
  try {
    console.log('[TEST 1] Register user & Login...');
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Auditor User',
        email: 'auditor@example.com',
        password: 'Password123!'
      })
    });
    const regData = await regRes.json();
    if (regRes.status !== 201 || !regData.token) {
      throw new Error(`Register failed: ${JSON.stringify(regData)}`);
    }
    token = regData.token;

    // Login check
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'auditor@example.com', password: 'Password123!' })
    });
    const loginData = await loginRes.json();
    if (loginRes.status !== 200 || !loginData.token) {
      throw new Error(`Login failed: ${JSON.stringify(loginData)}`);
    }
    results.auth = true;
    console.log('  PASS: Registration and JWT login working correctly.');
  } catch (err) {
    console.error('  FAIL:', err.message);
  }

  // TEST 2: Agent Management (CRUD)
  try {
    console.log('[TEST 2] Create & Configure AI Agent...');
    const createRes = await fetch(`${baseUrl}/api/agents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        name: 'AuditWeatherBot',
        description: 'Automated weather buyer',
        defaultTask: 'Find the current weather in Lagos and purchase the weather report.',
        spendingLimit: 2,
        perTransactionLimit: 0.5,
        requiresApprovalAbove: 0.1,
        currency: 'XLM'
      })
    });
    const createData = await createRes.json();
    if (createRes.status !== 201 || !createData._id) {
      throw new Error(`Agent creation failed: ${JSON.stringify(createData)}`);
    }
    agentId = createData._id;
    results.agentCrud = true;
    console.log(`  PASS: Created agent ID ${agentId} with limit 2 XLM, per-tx 0.5 XLM, approval > 0.1 XLM.`);
  } catch (err) {
    console.error('  FAIL:', err.message);
  }

  // TEST 3: Direct x402 Protocol Negotiation (402 → X-PAYMENT)
  try {
    console.log('[TEST 3] Direct x402 Protocol Challenge...');
    const noPayRes = await fetch(`${baseUrl}/api/x402/weather?city=Lagos`);
    if (noPayRes.status !== 402) {
      throw new Error(`Expected 402 Payment Required, got ${noPayRes.status}`);
    }
    const challengeHeader = noPayRes.headers.get('X-PAYMENT-REQUEST');
    const body = await noPayRes.json();
    if (!challengeHeader || body.code !== 'X402_PAYMENT_REQUIRED') {
      throw new Error(`Missing X-PAYMENT-REQUEST header or code: ${JSON.stringify(body)}`);
    }
    results.x402ChallengeNegotiation = true;
    console.log('  PASS: Service correctly responded with HTTP 402 Payment Required and valid challenge requirements.');
  } catch (err) {
    console.error('  FAIL:', err.message);
  }

  // TEST 4: Human Approval Threshold Enforcement
  try {
    console.log('[TEST 4] Approval Threshold Enforcement (0.05 XLM service vs 0.02 threshold)...');

    // First update agent approval threshold down to 0.02 XLM so 0.05 exceeds it
    await fetch(`${baseUrl}/api/agents/${agentId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ requiresApprovalAbove: 0.02 })
    });

    const runRes = await fetch(`${baseUrl}/api/agents/${agentId}/run`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ prompt: 'Find the current weather in Lagos and purchase the report.' })
    });
    const runData = await runRes.json();

    if (runRes.status !== 202 || runData.status !== 'awaiting_approval' || !runData.approval) {
      throw new Error(`Expected status 202 awaiting_approval, got ${runRes.status}: ${JSON.stringify(runData)}`);
    }
    const approvalId = runData.approval._id;
    console.log(`  PASS: Payment of 0.05 XLM paused for human approval (Approval ID: ${approvalId}).`);

    // Now test approve endpoint
    console.log('  Testing human approval decision (POST /api/approvals/:id/approve)...');
    const approveRes = await fetch(`${baseUrl}/api/approvals/${approvalId}/approve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ note: 'Auditor approved this test payment' })
    });
    const approveData = await approveRes.json();
    if (approveRes.status !== 200 || approveData.result?.status !== 'completed') {
      throw new Error(`Approve failed: ${JSON.stringify(approveData)}`);
    }

    txHashToVerify = approveData.result.transaction.transactionHash;
    results.approvalWorkflow = true;
    console.log(`  PASS: Approved payment executed and settled on testnet! Tx Hash: ${txHashToVerify}`);
  } catch (err) {
    console.error('  FAIL:', err.message);
  }

  // TEST 5: Real Autonomous Execution + On-Chain Settlement
  try {
    console.log('[TEST 5] Full Autonomous AI Execution + Real Stellar Testnet Settlement...');

    // Reset approval threshold up to 1.0 XLM so execution goes straight to settlement
    await fetch(`${baseUrl}/api/agents/${agentId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ requiresApprovalAbove: 1.0 })
    });

    const execRes = await fetch(`${baseUrl}/api/agents/${agentId}/run`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ prompt: 'Find the current weather in Tokyo and purchase the weather report.' })
    });
    const execData = await execRes.json();

    if (execRes.status !== 200 || execData.status !== 'completed') {
      throw new Error(`Execution failed (${execRes.status}): ${JSON.stringify(execData)}`);
    }

    const tx = execData.transaction;
    if (!tx.transactionHash || !tx.serviceData?.paid) {
      throw new Error(`Transaction missing hash or payload: ${JSON.stringify(tx)}`);
    }

    results.stellarOnChainSettlement = true;
    console.log(`  PASS: Autonomous AI run completed!`);
    console.log(`    Payment Reference: ${tx.paymentReference}`);
    console.log(`    Stellar Tx Hash:    ${tx.transactionHash}`);
    console.log(`    Explorer URL:       ${tx.explorerUrl}`);
    console.log(`    Delivered Weather:  ${tx.serviceData.location?.name} (${tx.serviceData.current?.temperatureC}°C)`);
  } catch (err) {
    console.error('  FAIL:', err.message);
  }

  // TEST 6: Independent Horizon On-Chain Verification
  try {
    console.log('[TEST 6] Independent Horizon On-Chain Verification...');
    if (!txHashToVerify) throw new Error('No transaction hash available from prior test.');

    const verification = await verifyTransaction(txHashToVerify, {
      destination: payerPub,
      amount: 0.05
    });

    if (!verification.verified) {
      throw new Error(`Horizon verification failed: ${verification.reason}`);
    }

    results.horizonVerification = true;
    console.log(`  PASS: Stellar transaction ${txHashToVerify} independently verified on Horizon!`);
    console.log(`    Ledger: ${verification.ledger}, CreatedAt: ${verification.createdAt}`);
  } catch (err) {
    console.error('  FAIL:', err.message);
  }

  // TEST 7: Server-Side Policy Enforcement (Rejection of Unauthorized / Over-Limit Payments)
  try {
    console.log('[TEST 7] Server-Side Policy Enforcement (Over-Limit Rejection)...');

    // Create a constrained agent with limit 0.01 XLM (service costs 0.05 XLM)
    const tightAgentRes = await fetch(`${baseUrl}/api/agents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        name: 'PoorBot',
        spendingLimit: 0.01,
        perTransactionLimit: 0.01,
        requiresApprovalAbove: 0,
        currency: 'XLM'
      })
    });
    const tightAgent = await tightAgentRes.json();

    const overRes = await fetch(`${baseUrl}/api/agents/${tightAgent._id}/run`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ prompt: 'Find the current weather in Lagos and purchase the report.' })
    });

    const overData = await overRes.json();
    if (overRes.status !== 403 || overData.code !== 'POLICY_DENIED') {
      throw new Error(`Expected 403 POLICY_DENIED, got ${overRes.status}: ${JSON.stringify(overData)}`);
    }

    // Verify NO transaction hash was generated for this rejected attempt
    const failedTx = await Transaction.findById(overData.details?.transactionId);
    if (failedTx?.transactionHash) {
      throw new Error('CRITICAL SECURITY BUG: On-chain transaction hash generated for policy-denied attempt!');
    }

    results.policyEnforcement = true;
    console.log('  PASS: Server-side policy engine rejected over-limit payment. No funds moved, no transaction hash generated.');
  } catch (err) {
    console.error('  FAIL:', err.message);
  }

  // TEST 8: Idempotency / Duplicate Prevention
  try {
    console.log('[TEST 8] Duplicate Payment Prevention (Idempotency Key)...');
    const execId = `test_idempotency_${Date.now()}`;

    const run1 = await fetch(`${baseUrl}/api/agents/${agentId}/run`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ prompt: 'Find the current weather in Paris.', executionId: execId })
    });
    const data1 = await run1.json();

    const run2 = await fetch(`${baseUrl}/api/agents/${agentId}/run`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ prompt: 'Find the current weather in Paris.', executionId: execId })
    });
    const data2 = await run2.json();

    if (data1.transaction?._id !== data2.transaction?._id) {
      throw new Error('Idempotent requests yielded different transaction IDs!');
    }

    results.idempotencyPrevention = true;
    console.log('  PASS: Duplicate execution with identical idempotency key returned existing transaction without re-charging.');
  } catch (err) {
    console.error('  FAIL:', err.message);
  }

  // TEST 9: Real Analytics & Dashboard Aggregation
  try {
    console.log('[TEST 9] Real Analytics & Dashboard Endpoint...');
    const analyticsRes = await fetch(`${baseUrl}/api/payments/analytics`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const analytics = await analyticsRes.json();

    if (!analytics.summary || analytics.summary.totalTransactions < 2) {
      throw new Error(`Analytics data invalid: ${JSON.stringify(analytics)}`);
    }

    results.analyticsReporting = true;
    console.log('  PASS: Real analytics endpoint aggregates actual DB transactions:');
    console.log(`    Total transactions: ${analytics.summary.totalTransactions}`);
    console.log(`    Completed:          ${analytics.summary.completedTransactions}`);
    console.log(`    Total spent:        ${analytics.summary.totalSpent} XLM`);
    console.log(`    Success rate:       ${analytics.summary.successRate}%`);
  } catch (err) {
    console.error('  FAIL:', err.message);
  }

  console.log('\n=== AUDIT SUITE COMPLETED ===\n');
  console.log('RESULTS SUMMARY:', JSON.stringify(results, null, 2));

  // Cleanup
  if (serverInstance) serverInstance.close();
  if (mongoose.connection.readyState) await mongoose.disconnect();
  if (mongod) await mongod.stop();
  console.log('\n[OK] Test server & in-memory database shut down safely.');
}

runAudit().catch(async (err) => {
  console.error('\n[FATAL AUDIT ERROR]', err);
  if (serverInstance) serverInstance.close();
  if (mongoose.connection.readyState) await mongoose.disconnect();
  if (mongod) await mongod.stop();
  process.exit(1);
});
