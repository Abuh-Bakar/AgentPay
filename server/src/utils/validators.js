import { AppError } from './errors.js';

export function isValidObjectId(id) {
  return typeof id === 'string' && /^[0-9a-fA-F]{24}$/.test(id);
}

export function isValidStellarPublicKey(key) {
  return typeof key === 'string' && /^G[A-Z2-7]{55}$/.test(key.trim());
}

export function sanitizeString(value, maxLen = 500) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function parsePositiveNumber(value, fieldName) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    throw new AppError(`${fieldName} must be a positive number.`, 400, 'VALIDATION_ERROR');
  }
  return num;
}

export function parseNonNegativeNumber(value, fieldName) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) {
    throw new AppError(`${fieldName} must be a non-negative number.`, 400, 'VALIDATION_ERROR');
  }
  return num;
}
