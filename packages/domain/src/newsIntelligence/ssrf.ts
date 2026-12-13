import { isIP } from 'node:net';

/**
 * Reject URLs that would let a feed subscription reach loopback, link-local,
 * private networks, or non-http(s) schemes. Hostnames are checked after URL parse;
 * DNS rebinding is mitigated at fetch time by re-validating the final URL.
 */
export function assertSafeRemoteUrl(raw: string): { ok: true; url: URL } | { ok: false; message: string } {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false, message: 'Invalid URL.' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, message: 'Only http and https feed URLs are allowed.' };
  }
  if (url.username || url.password) {
    return { ok: false, message: 'Feed URLs must not include credentials.' };
  }
  const host = url.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) {
    return { ok: false, message: 'Local hostnames are not allowed for feed fetch.' };
  }
  if (host === 'metadata.google.internal' || host.endsWith('.internal')) {
    return { ok: false, message: 'Internal hostnames are not allowed.' };
  }
  const ipVersion = isIP(host);
  if (ipVersion && isPrivateOrReservedIp(host)) {
    return { ok: false, message: 'Private or reserved IP addresses are not allowed.' };
  }
  return { ok: true, url };
}

function isPrivateOrReservedIp(host: string): boolean {
  if (host === '0.0.0.0' || host === '::' || host === '::1') return true;
  if (host.startsWith('127.')) return true;
  if (host.startsWith('10.')) return true;
  if (host.startsWith('192.168.')) return true;
  if (host.startsWith('169.254.')) return true;
  const parts = host.split('.').map(Number);
  if (parts.length === 4 && parts[0] === 172 && parts[1]! >= 16 && parts[1]! <= 31) return true;
  if (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80')) return true;
  return false;
}

/** After redirects, ensure the final URL is still safe. */
export function assertSafeRedirectChain(finalUrl: string): { ok: true } | { ok: false; message: string } {
  const checked = assertSafeRemoteUrl(finalUrl);
  return checked.ok ? { ok: true } : checked;
}
