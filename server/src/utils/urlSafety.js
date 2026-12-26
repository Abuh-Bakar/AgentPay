import dns from 'dns/promises';
import net from 'net';
import { AppError } from './errors.js';

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    return (
      normalized === '::1' ||
      normalized === '::' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe80') ||
      normalized.startsWith('::ffff:127.') ||
      normalized.startsWith('::ffff:10.') ||
      normalized.startsWith('::ffff:192.168.') ||
      normalized.startsWith('::ffff:169.254.')
    );
  }
  return true;
}

/**
 * Validates that a user-supplied service endpoint is safe against SSRF.
 * Built-in local x402 routes are allowed when passed as relative "/api/x402/..." paths.
 */
export async function validateServiceEndpoint(endpoint, { allowInternalX402 = true } = {}) {
  if (!endpoint || typeof endpoint !== 'string') {
    throw new AppError('Service endpoint is required.', 400, 'INVALID_ENDPOINT');
  }

  const trimmed = endpoint.trim();

  if (allowInternalX402 && trimmed.startsWith('/api/x402/')) {
    if (trimmed.includes('..') || trimmed.includes('\\')) {
      throw new AppError('Invalid internal x402 endpoint path.', 400, 'INVALID_ENDPOINT');
    }
    return { type: 'internal', url: trimmed };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new AppError(
      'Service endpoint must be a valid https:// URL or a built-in /api/x402/ path.',
      400,
      'INVALID_ENDPOINT'
    );
  }

  if (parsed.protocol !== 'https:') {
    throw new AppError(
      'External service endpoints must use HTTPS.',
      400,
      'INVALID_ENDPOINT'
    );
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === '0.0.0.0'
  ) {
    throw new AppError('Private or localhost endpoints are not allowed.', 400, 'SSRF_BLOCKED');
  }

  if (net.isIP(hostname) && isPrivateIp(hostname)) {
    throw new AppError('Private IP endpoints are not allowed.', 400, 'SSRF_BLOCKED');
  }

  if (!net.isIP(hostname)) {
    try {
      const addresses = await dns.lookup(hostname, { all: true });
      for (const entry of addresses) {
        if (isPrivateIp(entry.address)) {
          throw new AppError(
            'Endpoint resolves to a private network address.',
            400,
            'SSRF_BLOCKED'
          );
        }
      }
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('Unable to resolve service endpoint hostname.', 400, 'DNS_ERROR');
    }
  }

  return { type: 'external', url: parsed.toString() };
}
