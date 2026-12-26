/**
 * Built-in x402-protected digital services.
 *
 * Each handler runs ONLY after the x402 middleware has verified an actual
 * Stellar testnet settlement for this specific challenge. The payloads are
 * genuine computations/live data — not placeholder strings.
 */

const json = (res, payload) => res.status(200).json(payload);

async function safeFetch(url, timeoutMs = 10000) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'User-Agent': 'AgentPay/1.0 (hackathon MVP)' }
  });
  if (!response.ok) throw new Error(`Upstream responded ${response.status}`);
  return response.json();
}

/** Weather report backed by the free Open-Meteo APIs (no key required). */
async function weatherHandler(req, res) {
  const city = String(req.query.city || req.query.location || 'Lagos').slice(0, 100);

  const geo = await safeFetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`
  );

  if (!geo?.results?.length) {
    return json(res, {
      service: 'weather-report',
      requestedCity: city,
      error: 'City could not be located.',
      generatedAt: new Date().toISOString()
    });
  }

  const place = geo.results[0];
  const weather = await safeFetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current_weather=true&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=3`
  );

  const cw = weather.current_weather;
  return json(res, {
    service: 'weather-report',
    paid: true,
    location: {
      name: place.name,
      country: place.country,
      admin1: place.admin1 || '',
      latitude: place.latitude,
      longitude: place.longitude
    },
    current: {
      temperatureC: cw.temperature,
      windSpeedKmh: cw.wind_speed,
      windDirectionDeg: cw.wind_direction,
      weatherCode: cw.weathercode,
      observedAt: cw.time
    },
    forecast: (weather.daily?.time || []).map((date, i) => ({
      date,
      maxC: weather.daily.temperature_2m_max?.[i],
      minC: weather.daily.temperature_2m_min?.[i],
      precipitationProbabilityPct: weather.daily.precipitation_probability_max?.[i]
    })),
    generatedAt: new Date().toISOString()
  });
}

/** Live FX rates backed by open.er-api.com (free, no key). */
async function currencyHandler(req, res) {
  const base = String(req.query.base || req.query.from || 'USD').toUpperCase().slice(0, 3);
  const rates = await safeFetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(base)}`);
  return json(res, {
    service: 'currency-data',
    paid: true,
    baseCurrency: rates.base_code,
    rates: rates.rates,
    asOf: rates.time_last_update_utc,
    generatedAt: new Date().toISOString()
  });
}

/** Extractive summarization (frequency-scored sentence ranking) — real NLP, no key. */
function summarizeText(text, sentenceCount) {
  const sentences = text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .filter((s) => s.trim().length > 10);

  if (sentences.length <= sentenceCount) return sentences;

  const stop = new Set('the a an and or but in on of to for with is are was were be this that it as at by from'.split(' '));
  const freq = new Map();
  for (const word of text.toLowerCase().match(/[a-z']+/g) || []) {
    if (stop.has(word) || word.length < 3) continue;
    freq.set(word, (freq.get(word) || 0) + 1);
  }

  const ranked = sentences
    .map((sentence, index) => ({
      sentence,
      index,
      score: (sentence.toLowerCase().match(/[a-z']+/g) || []).reduce(
        (acc, w) => acc + (freq.get(w) || 0),
        0
      )
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, sentenceCount)
    .sort((a, b) => a.index - b.index)
    .map((s) => s.sentence);

  return ranked;
}

async function summarizationHandler(req, res) {
  const body = typeof req.body === 'object' && req.body !== null ? req.body : {};
  const text = String(body.text || req.query.text || '').slice(0, 20000);
  const sentenceCount = Math.min(10, Math.max(1, Number(body.sentences || req.query.sentences) || 3));

  if (text.length < 50) {
    return res.status(400).json({ error: 'Provide at least 50 characters of text to summarize.' });
  }

  const summary = summarizeText(text, sentenceCount);
  return json(res, {
    service: 'text-summarization',
    paid: true,
    originalLengthChars: text.length,
    summaryLengthChars: summary.join(' ').length,
    sentenceCount: summary.length,
    summary,
    generatedAt: new Date().toISOString()
  });
}

/** Deterministic statistical analysis over a JSON numeric dataset. */
async function analysisHandler(req, res) {
  const body = typeof req.body === 'object' && req.body !== null ? req.body : {};
  let values = body.values || [];
  if (typeof values === 'string') {
    try { values = JSON.parse(values); } catch { values = []; }
  }
  if (!Array.isArray(values)) values = [];
  values = values.filter((v) => Number.isFinite(Number(v))).map(Number).slice(0, 10000);

  if (values.length < 2) {
    return res.status(400).json({ error: 'Provide a "values" array of at least 2 numbers.' });
  }

  const sorted = [...values].sort((a, b) => a - b);
  const sum = values.reduce((a, b) => a + b, 0);
  const mean = sum / values.length;
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
  const quantile = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];

  return json(res, {
    service: 'data-analysis',
    paid: true,
    count: values.length,
    sum,
    mean,
    median: quantile(0.5),
    min: sorted[0],
    max: sorted[sorted.length - 1],
    stdDev: Math.sqrt(variance),
    q25: quantile(0.25),
    q75: quantile(0.75),
    generatedAt: new Date().toISOString()
  });
}

/** Trend-research digest: frequency analysis over a supplied document corpus. */
async function researchHandler(req, res) {
  const body = typeof req.body === 'object' && body !== null ? body.body ? body : {} : {};
  let corpus = body.corpus || body.text || req.query.topic;
  corpus = String(corpus || '').slice(0, 50000);
  const topic = String(body.topic || req.query.topic || corpus.slice(0, 80)).slice(0, 120);

  if (corpus.length < 100) {
    return res.status(400).json({ error: 'Provide a "corpus" (or "topic" with source text) of at least 100 characters.' });
  }

  const stop = new Set('the a an and or but in on of to for with is are was were be this that it as at by from not have has had will would can could should'.split(' '));
  const words = corpus.toLowerCase().match(/[a-z'-]{3,}/g) || [];
  const freq = new Map();
  for (const w of words) if (!stop.has(w)) freq.set(w, (freq.get(w) || 0) + 1);

  const keywords = [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([term, count]) => ({ term, count }));

  const summary = summarizeText(corpus, 4);

  return json(res, {
    service: 'research-digest',
    paid: true,
    topic,
    keywords,
    keyFindings: summary,
    corpusLengthChars: corpus.length,
    generatedAt: new Date().toISOString()
  });
}

export const builtinHandlers = {
  weather: weatherHandler,
  currency: currencyHandler,
  summarization: summarizationHandler,
  analysis: analysisHandler,
  research: researchHandler
};
