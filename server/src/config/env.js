import dotenv from 'dotenv';

dotenv.config();

const parseOrigins = (raw) => {
  if (!raw) {
    return ['http://localhost:5173', 'http://localhost:4173', 'http://localhost:3000'];
  }
  return raw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
};

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 5000),
  mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/agentpay',
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  corsOrigins: parseOrigins(process.env.CORS_ORIGINS),
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || `http://localhost:${process.env.PORT || 5000}`).replace(/\/$/, ''),

  // Stellar configuration (strictly testnet for hackathon MVP)
  stellarNetwork: (process.env.STELLAR_NETWORK || 'TESTNET').toUpperCase(),
  stellarHorizonUrl: process.env.STELLAR_HORIZON_URL || 'https://horizon-testnet.stellar.org',
  stellarNetworkPassphrase:
    process.env.STELLAR_NETWORK_PASSPHRASE || 'Test SDF Network ; September 2015',
  stellarPayerSecretKey: process.env.STELLAR_PAYER_SECRET_KEY || '',
  stellarWalletPublicKey: process.env.STELLAR_WALLET_PUBLIC_KEY || '',
  stellarProviderPublicKey: process.env.STELLAR_PROVIDER_PUBLIC_KEY || '',
  stellarUsdcAssetCode: process.env.STELLAR_USDC_ASSET_CODE || 'USDC',
  stellarUsdcAssetIssuer:
    process.env.STELLAR_USDC_ASSET_ISSUER ||
    'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
  // Set to "XLM" for fast zero-trustline testnet demos if USDC trustline is not yet funded
  stellarPaymentAsset: (process.env.STELLAR_PAYMENT_ASSET || 'USDC').toUpperCase(),

  // Optional external x402 facilitator URL (when using @x402/stellar facilitator)
  x402FacilitatorUrl: process.env.X402_FACILITATOR_URL || '',
  x402ChallengeTtlSeconds: Number(process.env.X402_CHALLENGE_TTL_SECONDS || 300),

  // Optional free-tier AI API (OpenAI-compatible chat completions endpoint)
  aiApiUrl: process.env.AI_API_URL || '',
  aiApiKey: process.env.AI_API_KEY || '',
  aiModel: process.env.AI_MODEL || 'llama-3.1-8b-instant',

  // Approval expiration window
  approvalTtlMinutes: Number(process.env.APPROVAL_TTL_MINUTES || 30),
  seedDefaultServices: process.env.SEED_DEFAULT_SERVICES !== 'false'
};

export function validateEnv() {
  const warnings = [];
  if (!env.jwtSecret || env.jwtSecret.length < 16) {
    throw new Error('JWT_SECRET must be set and at least 16 characters long.');
  }
  if (env.stellarNetwork !== 'TESTNET') {
    warnings.push(
      `STELLAR_NETWORK is set to "${env.stellarNetwork}". This MVP is built for Stellar TESTNET only.`
    );
  }
  if (!env.stellarPayerSecretKey) {
    warnings.push(
      'STELLAR_PAYER_SECRET_KEY is not configured. Autonomous on-chain signing is disabled until set.'
    );
  }
  if (!env.aiApiKey) {
    warnings.push(
      'AI_API_KEY is not configured. Using deterministic task interpretation fallback.'
    );
  }
  return warnings;
}
