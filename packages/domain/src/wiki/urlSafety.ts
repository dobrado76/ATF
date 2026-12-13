import { isIP } from 'node:net';

const BLOCKED_HOSTS = new Set(['localhost', 'metadata.google.internal', 'metadata.internal']);

export function isBlockedHostname(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase().replace(/\.$/, '');
  if (BLOCKED_HOSTS.has(host)) return true;
  return host.endsWith('.local') || host.endsWith('.localhost') || host.endsWith('.internal');
}

export function isPublicAddress(address: string): boolean {
  const ip = address.toLowerCase();
  if (ip === '::1' || ip === '0:0:0:0:0:0:0:1') return false;
  if (ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd')) return false;
  if (ip.startsWith('::ffff:')) return isPublicAddress(ip.slice('::ffff:'.length));
  const version = isIP(ip);
  if (version === 4) {
    const [a = 0, b = 0] = ip.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    return true;
  }
  return version === 6;
}

export type PublicFetchDeps = {
  resolve: (hostname: string) => Promise<string[]>;
  request: (url: URL) => Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: Buffer }>;
  maxBytes?: number;
  maxRedirects?: number;
};

function header(headers: Record<string, string | string[] | undefined>, name: string): string | undefined {
  const value = headers[name] ?? headers[name.toLowerCase()];
  if (Array.isArray(value)) return value[0];
  return value;
}

async function assertPublic(url: URL, resolve: PublicFetchDeps['resolve']): Promise<void> {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('Only http and https URLs can be fetched.');
  if (url.username || url.password) throw new Error('URLs with credentials are rejected.');
  if (isBlockedHostname(url.hostname)) throw new Error(`Host ${url.hostname} is not a public address.`);
  if (isIP(url.hostname)) {
    if (!isPublicAddress(url.hostname)) throw new Error(`Address ${url.hostname} is not public.`);
    return;
  }
  const addresses = await resolve(url.hostname);
  if (addresses.length === 0 || addresses.some((address) => !isPublicAddress(address))) {
    throw new Error(`Host ${url.hostname} resolved to a non-public address.`);
  }
}

export async function fetchPublicHttp(inputUrl: string, deps: PublicFetchDeps): Promise<{ finalUrl: string; body: Buffer; contentType: string }> {
  const maxBytes = deps.maxBytes ?? 1_000_000;
  const maxRedirects = deps.maxRedirects ?? 3;
  let current = new URL(inputUrl);
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    await assertPublic(current, deps.resolve);
    const response = await deps.request(current);
    if (response.body.byteLength > maxBytes) throw new Error('The response exceeded the size limit.');
    if (response.status >= 300 && response.status < 400) {
      const location = header(response.headers, 'location');
      if (!location) throw new Error('Redirect had no location.');
      current = new URL(location, current);
      if (hop === maxRedirects) throw new Error('Too many redirects.');
      continue;
    }
    if (response.status < 200 || response.status >= 300) throw new Error(`Fetch failed with status ${response.status}.`);
    return { finalUrl: current.toString(), body: response.body, contentType: header(response.headers, 'content-type') ?? 'application/octet-stream' };
  }
  throw new Error('Too many redirects.');
}
