# AgentPay

**Autonomous AI Payments Powered by Stellar.**

AgentPay is a hackathon MVP that lets AI agents discover digital services, evaluate prices, enforce spending rules, and purchase services autonomously using **real Stellar testnet payments** behind an **HTTP 402 (x402) payment flow**.

> Built for a Stellar-focused DoraHacks hackathon. This repository is a testnet demo — no real funds.

---

## What AgentPay does

1. A user creates an AI agent, gives it a task, and sets spending limits.
2. The agent interprets the instruction (AI API when configured, deterministic fallback otherwise).
3. The agent discovers a matching service in the marketplace and requests a price quote.
4. The backend enforces spending policy server-side (total limit, per-transaction cap, approval threshold) using **atomic reservations** to prevent concurrent overspend.
5. If the amount exceeds the approval threshold, execution pauses and waits for explicit human approval. No funds move.
6. The agent requests the paid service and receives a real **HTTP 402 Payment Required** challenge.
7. The server signs and submits a **real Stellar testnet payment** to the provider address.
8. The server retries the request with an `X-PAYMENT` proof (transaction hash + challenge id).
9. The service verifies the settlement **on-chain via Stellar Horizon** and only then returns the protected payload.
10. AgentPay stores the transaction, hash, explorer link, execution log, and delivered service response.

The result is verifiable: every completed payment includes a Stellar testnet transaction hash that can be checked independently on Stellar Expert / Horizon.

---

## Why it matters

AI agents can already reason and call tools, but paying for services is still usually manual (cards, subscriptions, human checkout). AgentPay demonstrates a practical pattern for **agentic commerce**: agents can pay for what they need, while humans keep control through explicit budgets and approval gates.

## Why Stellar

- **Fast finality & low fees** make micropayments for API/data services practical.
- **Simple asset model** (XLM / issued assets like USDC) fits machine-to-machine payments.
- **Public, verifiable ledger** means settlement can be independently confirmed (no “trust me” payment status).
- **Testnet + Friendbot** make it easy for judges to reproduce the demo.

## How x402 is implemented

AgentPay implements the x402 pattern end-to-end:

- **Protected service endpoints** (`/api/x402/*`) return `402 Payment Required` with a JSON payment requirement (amount, asset, network, payTo, challenge id, expiry).
- The **agent execution engine** reads the challenge, validates it against the quoted marketplace price and provider address, then submits a Stellar payment.
- The retry includes an `X-PAYMENT` header containing the challenge id and the Stellar transaction hash.
- The service middleware **verifies the payment on Horizon** (transaction exists, succeeded, correct destination, correct amount) before releasing the resource.
- Challenges are single-use and time-limited to prevent replay.

The project also includes the official `@x402/core`, `@x402/fetch`, and `@x402/stellar` packages (v2.35.0) as dependencies. The runtime settlement/verification path in this MVP uses the Stellar SDK + Horizon verification directly for transparency and auditability; see **Known limitations**.

---

## Key features

- **Auth**: register/login, bcrypt password hashing, JWT, protected routes, profile update.
- **Dashboard**: real stats from the database (agents, transactions, spend, remaining allowance, recent activity).
- **Agent management**: create/edit/pause/delete agents, default task, spending limit, per-tx limit, approval threshold.
- **Agent execution engine**: interprets tasks, discovers services, quotes, enforces policy, pays, verifies, delivers.
- **Marketplace**: built-in x402-protected services (weather, FX rates, summarization, data analysis, research digest).
- **Stellar wallet view**: public address, live Horizon balances, recent on-chain payments, explorer links. Secret key stays server-side.
- **Transaction history**: filterable records with status, hash, explorer link, execution log, delivered payload.
- **Approvals**: pending queue; approve triggers real settlement, reject releases the reservation.
- **Analytics**: spend over time, top services, per-agent performance (all from real DB data).

---

## Tech stack

| Layer | Tech |
|---|---|
| Frontend | React 18, Vite, React Router, Axios, Lucide React, plain CSS |
| Backend | Node.js, Express (ES modules) |
| Database | MongoDB + Mongoose |
| Auth/Security | JWT, bcryptjs, Helmet, CORS, express-rate-limit |
| Blockchain | Stellar Testnet, Horizon, `@stellar/stellar-sdk` |
| Payments | x402 HTTP 402 flow + on-chain Stellar settlement verification |
| AI | Optional OpenAI-compatible chat completions API; deterministic fallback built in |

---

## Project structure

```text
agentpay/
  client/                 # React + Vite frontend
    src/
      components/         # Layout, shared UI
      context/            # Auth context
      pages/              # Landing, auth, dashboard, agents, marketplace, wallet, tx, analytics, settings
      services/           # Axios API client
      styles/             # Plain CSS
  server/                 # Express API
    src/
      config/             # env, db
      controllers/        # auth, agents, services, payments, approvals, wallet
      middleware/          # JWT auth, error handler
      models/             # User, Agent, Service, Transaction, Approval
      routes/             # REST routes + x402 protected routes
      services/           # stellar, x402, payment engine, AI, built-in services, seed
      utils/              # errors, crypto, validators, SSRF-safe URL checks
  README.md
```

---

## Setup

### Prerequisites

- Node.js 18+ (Node 20+ recommended)
- npm
- MongoDB (local) **or** a MongoDB Atlas free-tier cluster
- A Stellar **testnet** account (secret key) to act as the demo payer wallet

### 1. Install

```bash
# from the agentpay/ directory
cd server && npm install
cd ../client && npm install
```

### 2. Configure environment

Create `server/.env` from the example:

```bash
cp server/.env.example server/.env
```

Minimum required values:

```env
PORT=5000
MONGO_URI=mongodb://localhost:27017/agentpay
JWT_SECRET=replace_with_a_long_random_secret_at_least_16_chars

# Stellar TESTNET (required for real on-chain demo)
STELLAR_NETWORK=TESTNET
STELLAR_HORIZON_URL=https://horizon-testnet.stellar.org
STELLAR_NETWORK_PASSPHRASE=Test SDF Network ; September 2015

# Server-managed payer wallet (testnet secret key) — NEVER expose to frontend
STELLAR_PAYER_SECRET_KEY=S...YOUR_TESTNET_SECRET...
# Public key derived from the secret (also used as the built-in service provider address)
STELLAR_PROVIDER_PUBLIC_KEY=G...YOUR_TESTNET_PUBLIC...
```

Optional:

```env
# Where the frontend runs (CORS)
CORS_ORIGINS=http://localhost:5173
PUBLIC_BASE_URL=http://localhost:5000

# Use XLM for the simplest demo (no trustline needed), or USDC if you have a trustline funded
STELLAR_PAYMENT_ASSET=XLM

# Optional free-tier AI (OpenAI-compatible). If omitted, deterministic fallback is used.
# AI_API_URL=https://api.groq.com/openai/v1/chat/completions
# AI_API_KEY=...
# AI_MODEL=llama-3.1-8b-instant
```

### 3. Fund the testnet wallet

The payer account must exist and be funded on Stellar testnet.

- **XLM (recommended for easiest demo):** fund the account with Friendbot:
  - `https://friendbot.stellar.org/?addr=YOUR_PUBLIC_KEY`
- **USDC:** you must also establish a trustline to the configured USDC issuer and hold testnet USDC. For hackathon demos, **XLM mode (`STELLAR_PAYMENT_ASSET=XLM`) is the least fragile option**.

### 4. Run

```bash
# terminal 1
cd server
npm run dev

# terminal 2
cd client
npm run dev
```

- Frontend: http://localhost:5173
- API: http://localhost:5000/api/health

The server seeds the built-in x402 marketplace services on first run (only when a provider public key is configured).

---

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `PORT` | no | API port (default 5000) |
| `MONGO_URI` | yes | MongoDB connection string |
| `JWT_SECRET` | yes | JWT signing secret (min 16 chars) |
| `JWT_EXPIRES_IN` | no | Token lifetime (default `7d`) |
| `CORS_ORIGINS` | no | Comma-separated allowed origins |
| `PUBLIC_BASE_URL` | no | Server base URL used for internal x402 calls |
| `STELLAR_NETWORK` | yes | Must be `TESTNET` for this MVP |
| `STELLAR_HORIZON_URL` | yes | Horizon URL (testnet) |
| `STELLAR_NETWORK_PASSPHRASE` | yes | Testnet passphrase |
| `STELLAR_PAYER_SECRET_KEY` | for real payments | Testnet secret key for signing (server-only) |
| `STELLAR_PROVIDER_PUBLIC_KEY` | recommended | Provider/public key for seeded services |
| `STELLAR_PAYMENT_ASSET` | no | `XLM` (default demo-friendly) or `USDC` |
| `STELLAR_USDC_ASSET_CODE` / `STELLAR_USDC_ASSET_ISSUER` | for USDC | USDC asset config |
| `AI_API_URL` / `AI_API_KEY` / `AI_MODEL` | no | Optional AI interpreter (fallback is automatic) |
| `APPROVAL_TTL_MINUTES` | no | Approval expiry window |

---

## API overview

### Auth
- `POST /api/auth/register` — create account
- `POST /api/auth/login` — login
- `GET /api/auth/me` — current user (auth)
- `PATCH /api/auth/me` — update profile (auth)

### Agents
- `GET /api/agents` — list (auth)
- `POST /api/agents` — create
- `GET /api/agents/:id` — detail
- `PATCH /api/agents/:id` — update
- `DELETE /api/agents/:id` — delete
- `POST /api/agents/:id/run` — interpret task + execute payment flow

### Services / Marketplace
- `GET /api/services` — list
- `GET /api/services/:id` — detail
- `POST /api/services` — create (auth)
- `PATCH /api/services/:id` — update (owner)

### Payments
- `POST /api/payments/quote` — policy + price preview (no funds moved)
- `POST /api/payments/execute` — full x402 payment flow
- `GET /api/payments/history` — filterable history
- `GET /api/payments/:id` — detail (includes execution log, x402 challenge, service payload)
- `GET /api/payments/:id/verify` — re-verify on Horizon
- `GET /api/payments/analytics` — dashboard analytics

### Approvals
- `GET /api/approvals` — list
- `POST /api/approvals/:id/approve` — approve & settle
- `POST /api/approvals/:id/reject` — reject & release reservation

### Wallet
- `GET /api/wallet` — configured testnet wallet info
- `GET /api/wallet/balance` — live Horizon balances
- `GET /api/wallet/transactions` — recent on-chain payments

### x402-protected services (demo)
- `GET /api/x402/weather?city=Lagos` (and currency/analysis/summarization/research)
  - without `X-PAYMENT`: returns **402** + payment requirements
  - with valid `X-PAYMENT`: verifies on-chain settlement, returns protected JSON

---

## Database models

- **User**: name, email, passwordHash, stellarPublicKey, timestamps.
- **Agent**: owner, name, description, defaultTask, status, spendingLimit, spentAmount, reservedAmount, currency, perTransactionLimit, requiresApprovalAbove, run counters.
- **Service**: name, slug, description, category, endpoint, price, currency, provider, isBuiltInX402, method, tags, active.
- **Transaction**: user/agent/service refs, amount, currency, network, transactionHash, ledger, explorerUrl, status, idempotencyKey, paymentReference, taskPrompt, requestParams, x402Challenge, serviceData, executionLog, verification fields.
- **Approval**: user/agent/service/transaction refs, requestedAmount, status, reason, expiresAt, decision metadata.

No private keys or secrets are stored in MongoDB.

---

## Security model

- Passwords hashed with bcrypt; JWT auth on protected routes.
- Helmet, CORS allowlist, rate limiting (global + stricter auth limiter).
- Input validation and Mongoose schema validation.
- **Server-side spending enforcement**: atomic `findOneAndUpdate` reservations prevent concurrent overspend.
- **Approval gate**: above-threshold payments create a pending approval and do not settle until approved.
- **No secret leakage**: Stellar secret key is server-env only, never returned to client, never sent to AI.
- **x402 verification is on-chain**: the service releases data only after Horizon confirms the tx (hash, success, destination, amount).
- **Idempotency**: execution/transaction idempotency keys prevent duplicate charges.
- **SSRF protection**: external service endpoints must be HTTPS and are checked against private/local/resolved-private IPs; built-in x402 endpoints are allowlisted.
- No arbitrary AI-generated commands are executed. AI output is parsed as structured JSON only.

**Testnet only.** Do not use real secrets or mainnet assets with this MVP.

---

## Testing

Automated tests are **not fully implemented** in this MVP (time-boxed hackathon build). Recommended manual verification:

1. **Auth**: register, login, access `/app` protected routes, logout.
2. **Agent policy**: create an agent with a low per-tx/total limit; attempt an over-limit purchase → should be denied with no on-chain hash.
3. **Approval flow**: set `requiresApprovalAbove` below the service price; run agent → status `awaiting_approval`, no hash; approve in Settings → settles and delivers; reject → reservation released.
4. **Real x402 settlement** (requires funded testnet wallet):
   - Run: “Find the current weather in Lagos and purchase the weather report.”
   - Confirm: 402 challenge logged, Stellar tx hash recorded, explorer link opens, transaction verified, weather payload delivered.
5. **Verification**: open a completed transaction and click “Verify on-chain”.
6. **Duplicate protection**: re-run with the same idempotency key (API) returns the existing transaction.

Suggested commands (when tests are added): `cd server && npm test`, `cd client && npm test`.

---

## Demo scenario (judge script)

**Setup:** server running with a funded testnet payer wallet (`STELLAR_PAYMENT_ASSET=XLM` recommended), client running.

1. Register a user and log in.
2. Create agent **WeatherAgent**:
   - Spending limit: `1` (XLM/USDC as configured)
   - Per-transaction limit: `0.5`
   - Approval threshold: `0.1`
3. Run task: `Find the current weather in Lagos and purchase the weather report.`
4. Because the price is below/above threshold per your setting, either:
   - it settles immediately, or
   - it pauses for approval (approve in Settings to settle).
5. Open the transaction: show the **Stellar tx hash**, the **execution log** (402 → payment submitted → verified), and the **delivered weather JSON**.
6. Click the explorer link to confirm the transaction on Stellar testnet.

**Over-limit case:** set per-transaction limit to `0.01` and run again. AgentPay rejects the payment (policy denied) and **does not** submit an on-chain transaction.

---

## Known limitations / honest notes

- **Testnet MVP**: not production-ready; no mainnet support.
- **Wallet model**: uses a single server-managed payer wallet (env secret). No per-user custodial wallets / smart accounts yet.
- **x402 packages**: official `@x402/*` packages are included in dependencies; the live flow is implemented with a native 402 + Stellar SDK + Horizon verification path for clarity and to guarantee verifiable on-chain settlement in this environment. A future version should wire the official facilitator/client adapters end-to-end.
- **AI**: optional external LLM; deterministic fallback is used when no API key is set (works offline for demo categories).
- **Marketplace services** are built-in demo endpoints (real x402-gated). External third-party service onboarding is minimal.
- **No automated test suite yet** (manual test plan above).
- **No deployment links / tx hashes are fabricated here**. Run locally with a funded testnet key to generate real hashes.

## Future improvements

- Per-user smart-account wallets and policy-bound signing.
- Full `@x402/stellar` facilitator/client adapter integration.
- On-chain spending policy contracts / escrow.
- More service providers and authenticated service catalogs.
- Production observability, retries, and webhook delivery.
- Comprehensive automated tests + CI.

---

## License

MIT (hackathon submission).
