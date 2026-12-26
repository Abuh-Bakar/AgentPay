import express from 'express';
import Service from '../models/Service.js';
import { requireX402Payment } from '../services/x402Service.js';
import { builtinHandlers } from '../services/builtinServices.js';

const router = express.Router();

/**
 * Built-in x402-protected services.
 * Each route: 402 challenge (no X-PAYMENT) → on-chain verification → payload.
 * Handlers run only after a verified Stellar testnet settlement.
 */
const ROUTES = [
  ['weather', '/weather'],
  ['currency', '/currency'],
  ['summarization', '/summarization'],
  ['analysis', '/analysis'],
  ['research', '/research']
];

for (const [category, path] of ROUTES) {
  router.all(
    path,
    requireX402Payment(async () => {
      // The built-in service record for this category
      return Service.findOne({ category, isBuiltInX402: true, active: true });
    }),
    builtinHandlers[category]
  );
}

export default router;
