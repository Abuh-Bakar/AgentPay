import Service from '../models/Service.js';
import { env } from '../config/env.js';
import { getPayerPublicKey } from './stellarService.js';

const slugify = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/**
 * Demo marketplace services. All five are genuine x402-protected endpoints
 * served by this backend (see routes/x402Routes.js) and settle real
 * Stellar testnet payments to the configured provider address.
 */
const DEMO_SERVICES = [
  {
    name: 'Weather Report',
    description:
      'Current weather conditions and a 3-day forecast for any city. Powered by live Open-Meteo data.',
    category: 'weather',
    price: 0.05,
    endpoint: '/api/x402/weather',
    tags: ['weather', 'forecast', 'temperature', 'city']
  },
  {
    name: 'Exchange Rates',
    description:
      'Live foreign exchange rates for a base currency, covering 160+ currencies.',
    category: 'currency',
    price: 0.04,
    endpoint: '/api/x402/currency',
    tags: ['currency', 'forex', 'exchange', 'rates']
  },
  {
    name: 'Text Summarization',
    description:
      'Extractive summarization of a long document into the requested number of key sentences.',
    category: 'summarization',
    price: 0.03,
    endpoint: '/api/x402/summarization',
    method: 'POST',
    tags: ['summarize', 'summary', 'text', 'digest']
  },
  {
    name: 'Data Analysis Toolkit',
    description:
      'Statistical analysis (mean, median, standard deviation, quartiles) over a JSON numeric dataset.',
    category: 'analysis',
    price: 0.04,
    endpoint: '/api/x402/analysis',
    tags: ['analysis', 'statistics', 'data', 'dataset']
  },
  {
    name: 'Research Digest',
    description:
      'Keyword extraction and an extractive key-findings digest over a supplied document corpus.',
    category: 'research',
    price: 0.06,
    endpoint: '/api/x402/research',
    method: 'POST',
    tags: ['research', 'report', 'keywords', 'findings']
  }
];

export async function seedServices() {
  if (!env.seedDefaultServices) return;

  const providerAddress = env.stellarProviderPublicKey || getPayerPublicKey();
  if (!providerAddress) {
    console.warn(
      '[seed] Skipping demo service seeding: no STELLAR_PROVIDER_PUBLIC_KEY / STELLAR_PAYER_SECRET_KEY configured yet.'
    );
    return;
  }

  for (const svc of DEMO_SERVICES) {
    const slug = slugify(svc.name);
    const existing = await Service.findOne({ slug });
    if (existing) continue;

    await Service.create({
      ...svc,
      slug,
      providerName: 'AgentPay Built-in Services',
      providerAddress,
      isBuiltInX402: true,
      method: svc.method || 'GET',
      currency: env.stellarPaymentAsset === 'XLM' ? 'XLM' : 'USDC',
      active: true
    });
    console.log(`[seed] Inserted service: ${svc.name}`);
  }
}
