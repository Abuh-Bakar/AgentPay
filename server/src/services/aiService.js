import { env } from '../config/env.js';
import Service from '../models/Service.js';

/**
 * AI task-interpretation service.
 *
 * Produces STRUCTURED output only (a JSON object describing the intended
 * service category, search terms and parameters). No AI-generated code,
 * URLs, or commands are ever executed.
 *
 * Falls back to a deterministic keyword interpreter when no AI API is
 * configured or the API fails, so the product is always usable.
 */

const CATEGORY_KEYWORDS = {
  weather: ['weather', 'temperature', 'forecast', 'rain', 'climate', 'humidity', 'wind'],
  research: ['research', 'report', 'news', 'study', 'analysis on', 'investigate', 'trend'],
  currency: ['currency', 'exchange rate', 'forex', 'usd', 'eur', 'gbp', 'conversion', 'price of'],
  summarization: ['summar', 'tldr', 'digest', 'condense', 'brief'],
  analysis: ['analy', 'data', 'statistics', 'metrics', 'insight', 'evaluate'],
  data: ['data', 'dataset', 'records', 'lookup', 'statistics']
};

const KNOWN_CITIES = [];

function deterministicInterpret(prompt) {
  const text = (prompt || '').toLowerCase();
  const words = text.split(/[^a-z0-9]+/).filter(Boolean);

  // Category detection by keyword coverage score
  let bestCategory = 'other';
  let bestScore = 0;
  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    const score = keywords.reduce(
      (acc, kw) => acc + (text.includes(kw) ? kw.length : 0),
      0
    );
    if (score > bestScore) {
      bestScore = score;
      bestCategory = category;
    }
  }

  // Parameter extraction: city (after "in" / "for" / "of")
  let city = null;
  const cityMatch =
    text.match(/(?:weather|forecast|report|temperature)\s+(?:in|for|at|of)\s+([a-z\s]{2,40}?)(?:\s+(?:and|then|please|with|today|now|purchase|buy|the)|$)/) ||
    text.match(/\bin\s+([a-z\s]{2,40}?)(?:\s+(?:and|then|please|purchase|buy)|$)/);
  if (cityMatch) {
    city = cityMatch[1]
      .trim()
      .split(' ')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }

  const wantsPurchase = /purchase|buy|pay|order|acquire/.test(text);

  return {
    interpreted: true,
    engine: 'deterministic-fallback',
    intent: {
      category: bestCategory === 'other' && wantsPurchase ? 'other' : bestCategory,
      wantsPurchase,
      searchTerms: words.filter((w) => w.length > 3).slice(0, 5),
      parameters: city ? { city } : {},
      confidence: bestScore > 0 ? Math.min(0.95, 0.5 + bestScore / 50) : 0.3
    }
  };
}

async function aiInterpret(prompt) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(env.aiApiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.aiApiKey}`
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: env.aiModel,
        messages: [
          {
            role: 'system',
            content:
              'You convert user task instructions into a service purchase plan. Respond ONLY with a JSON object: {"category": one of "weather|research|currency|summarization|analysis|data|other", "wantsPurchase": boolean, "searchTerms": string[], "parameters": object, "confidence": number}. No prose, no code, no URLs.'
          },
          { role: 'user', content: prompt }
        ],
        temperature: 0.2
      })
    });

    if (!response.ok) throw new Error(`AI API responded ${response.status}`);

    const data = await response.json();
    let content = data?.choices?.[0]?.message?.content || '';
    // Strip markdown fences if the model wraps JSON
    content = content.replace(/```json|```/g, '').trim();

    const parsed = JSON.parse(content);
    const allowed = ['weather', 'research', 'currency', 'summarization', 'analysis', 'data', 'other'];

    return {
      interpreted: true,
      engine: 'ai',
      intent: {
        category: allowed.includes(parsed.category) ? parsed.category : 'other',
        wantsPurchase: parsed.wantsPurchase !== false,
        searchTerms: Array.isArray(parsed.searchTerms)
          ? parsed.searchTerms.map(String).slice(0, 5)
          : [],
        parameters:
          parsed.parameters && typeof parsed.parameters === 'object'
            ? parsed.parameters
            : {},
        confidence: Math.min(1, Math.max(0, Number(parsed.confidence) || 0.7))
      }
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function interpretTask(prompt) {
  if (env.aiApiUrl && env.aiApiKey) {
    try {
      return await aiInterpret(prompt);
    } catch (err) {
      console.warn(`[AI] Interpretation API failed, using fallback: ${err.message}`);
    }
  }
  return deterministicInterpret(prompt);
}

/**
 * Service discovery: rank active marketplace services against the interpreted
 * intent. Returns candidates sorted by relevance, then price.
 */
export async function discoverServices(intent, maxResults = 5) {
  const query = { active: true };
  if (intent.category && intent.category !== 'other') query.category = intent.category;

  let candidates = await Service.find(query).sort({ price: 1 }).limit(maxResults);

  if (candidates.length === 0) {
    // Broader search across categories using search terms
    candidates = await Service.find({ active: true }).limit(50);
  }

  const scored = candidates
    .map((service) => {
      let score = 0;
      const haystack = `${service.name} ${service.description} ${service.tags.join(' ')}`.toLowerCase();
      for (const term of intent.searchTerms) {
        if (term && haystack.includes(term.toLowerCase())) score += 2;
      }
      if (intent.parameters?.city && haystack.includes(String(intent.parameters.city).toLowerCase())) score += 3;
      if (service.category === intent.category) score += 4;
      if (service.isBuiltInX402) score += 1; // prefer genuine x402-protected services
      return { service, score };
    })
    .sort((a, b) => b.score - a.score || a.service.price - b.service.price);

  return scored.slice(0, maxResults).map((s) => s.service);
}
