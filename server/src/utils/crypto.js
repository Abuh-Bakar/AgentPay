import crypto from 'crypto';

export function generatePaymentReference() {
  const random = crypto.randomBytes(8).toString('hex').toUpperCase();
  return `AP-${random}`;
}

export function generateIdempotencyKey(prefix = 'tx') {
  return `${prefix}_${crypto.randomUUID()}`;
}

export function roundAmount(value, decimals = 7) {
  const factor = Math.pow(10, decimals);
  return Math.round((Number(value) + Number.EPSILON) * factor) / factor;
}

export function toStellarAmount(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error('Payment amount must be a positive finite number.');
  }
  return num.toFixed(7);
}
