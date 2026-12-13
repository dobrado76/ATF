export const WEB_ACCESS_DEFAULT_TIMEOUT_MS = 10_000;
export const WEB_ACCESS_MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
export const WEB_ACCESS_MAX_IMAGE_BYTES = 15 * 1024 * 1024;
export const WEB_ACCESS_MAX_REDIRECTS = 3;
export const WEB_ACCESS_DEFAULT_MAX_CHARS = 6_000;
export const WEB_ACCESS_MAX_CHARS_LIMIT = 24_000;
export const WEB_ACCESS_DEFAULT_MAX_RESULTS = 5;
export const WEB_ACCESS_MAX_RESULTS_LIMIT = 10;
export const WEB_ACCESS_DEFAULT_MAX_IMAGES = 12;
export const WEB_ACCESS_MAX_IMAGES_LIMIT = 40;

export const WEB_ACCESS_ALLOWED_IMAGE_MIME_TYPES = new Set<string>([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/svg+xml',
]);

/**
 * Normalise an HTTP Content-Type header to an allowed web image MIME type,
 * or return null if the type is not an allowed image format (e.g. HTML, JS, executables).
 */
export function normalizeAllowedWebImageMimeType(rawContentType: string | null | undefined): string | null {
  const base = String(rawContentType ?? '')
    .split(';')[0]
    ?.trim()
    .toLowerCase();
  if (!base) return null;
  const normalized = base === 'image/jpg' ? 'image/jpeg' : base;
  return WEB_ACCESS_ALLOWED_IMAGE_MIME_TYPES.has(normalized) ? normalized : null;
}

export type UrlGuardResult =
  | { ok: true; url: URL }
  | { ok: false; code: string; message: string };

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata.goog',
  'metadata',
  'instance-data',
]);

const BLOCKED_HOST_SUFFIXES = [
  '.localhost',
  '.local',
  '.localdomain',
  '.internal',
  '.home.arpa',
];

function stripBrackets(host: string): string {
  if (host.startsWith('[') && host.endsWith(']')) {
    return host.slice(1, -1);
  }
  return host;
}

/** Parse a standard dotted-quad IPv4 address into 4 octets, or null if not IPv4. */
export function parseIpv4Octets(raw: string): [number, number, number, number] | null {
  const parts = raw.split('.');
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    if (part.length > 1 && part.startsWith('0')) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    octets.push(n);
  }
  return [octets[0]!, octets[1]!, octets[2]!, octets[3]!];
}

/** Check whether an IPv4 octet tuple falls in any loopback, private, link-local, metadata, Tailscale CGNAT, or reserved range. */
export function isBlockedIpv4Octets(octets: readonly [number, number, number, number]): boolean {
  const [a, b] = octets;
  // 0.0.0.0/8 ("this" network / unspecified)
  if (a === 0) return true;
  // 10.0.0.0/8 (RFC1918 private)
  if (a === 10) return true;
  // 100.64.0.0/10 (Tailscale / RFC6598 CGNAT: 100.64.0.0 - 100.127.255.255)
  if (a === 100 && b >= 64 && b <= 127) return true;
  // 127.0.0.0/8 (loopback)
  if (a === 127) return true;
  // 169.254.0.0/16 (link-local & cloud metadata 169.254.169.254)
  if (a === 169 && b === 254) return true;
  // 172.16.0.0/12 (RFC1918 private: 172.16.0.0 - 172.31.255.255)
  if (a === 172 && b >= 16 && b <= 31) return true;
  // 192.0.0.0/24 (IETF protocol assignments)
  if (a === 192 && b === 0 && octets[2] === 0) return true;
  // 192.168.0.0/16 (RFC1918 private)
  if (a === 192 && b === 168) return true;
  // 198.18.0.0/15 (benchmarking)
  if (a === 198 && (b === 18 || b === 19)) return true;
  // 224.0.0.0/4 (multicast) and 240.0.0.0/4 (reserved / broadcast 255.255.255.255)
  if (a >= 224) return true;
  return false;
}

/** Expand an IPv6 address (with optional embedded IPv4) into 8 16-bit groups, or null if invalid. */
export function parseIpv6Groups(raw: string): number[] | null {
  const withoutZone = raw.split('%')[0] ?? raw;
  if (!withoutZone.includes(':')) return null;

  let input = withoutZone.toLowerCase();
  // Handle embedded IPv4 suffix (e.g. ::ffff:127.0.0.1)
  const lastColon = input.lastIndexOf(':');
  const tail = input.slice(lastColon + 1);
  if (tail.includes('.')) {
    const v4 = parseIpv4Octets(tail);
    if (!v4) return null;
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    input = `${input.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const doubleColonParts = input.split('::');
  if (doubleColonParts.length > 2) return null;

  const parseSide = (side: string): number[] | null => {
    if (!side) return [];
    const tokens = side.split(':');
    const out: number[] = [];
    for (const token of tokens) {
      if (!/^[0-9a-f]{1,4}$/.test(token)) return null;
      out.push(Number.parseInt(token, 16));
    }
    return out;
  };

  if (doubleColonParts.length === 1) {
    const groups = parseSide(doubleColonParts[0]!);
    return groups && groups.length === 8 ? groups : null;
  }

  const left = parseSide(doubleColonParts[0]!);
  const right = parseSide(doubleColonParts[1]!);
  if (!left || !right) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

/** Check whether an IPv4 or IPv6 address string is private, loopback, link-local, metadata, Tailscale CGNAT, or reserved. */
export function isBlockedIpAddress(raw: string): boolean {
  const cleaned = stripBrackets(raw.trim().toLowerCase());
  if (!cleaned) return true;

  const ipv4 = parseIpv4Octets(cleaned);
  if (ipv4) {
    return isBlockedIpv4Octets(ipv4);
  }

  const groups = parseIpv6Groups(cleaned);
  if (!groups) return false;

  // :: (unspecified) and ::1 (loopback)
  const allZeroPrefix = groups.slice(0, 7).every((g) => g === 0);
  if (allZeroPrefix && (groups[7] === 0 || groups[7] === 1)) return true;

  // ::ffff:0:0/96 (IPv4-mapped IPv6)
  if (
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0xffff
  ) {
    const octets: [number, number, number, number] = [
      (groups[6]! >> 8) & 0xff,
      groups[6]! & 0xff,
      (groups[7]! >> 8) & 0xff,
      groups[7]! & 0xff,
    ];
    return isBlockedIpv4Octets(octets);
  }

  // 64:ff9b::/96 (NAT64 well-known prefix) — check embedded IPv4
  if (
    groups[0] === 0x0064 &&
    groups[1] === 0xff9b &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0
  ) {
    const octets: [number, number, number, number] = [
      (groups[6]! >> 8) & 0xff,
      groups[6]! & 0xff,
      (groups[7]! >> 8) & 0xff,
      groups[7]! & 0xff,
    ];
    return isBlockedIpv4Octets(octets);
  }

  // fc00::/7 (Unique local addresses: fc00:: - fdff::)
  if ((groups[0]! & 0xfe00) === 0xfc00) return true;

  // fe80::/10 (Link-local: fe80:: - febf::)
  if ((groups[0]! & 0xffc0) === 0xfe80) return true;

  // fec0::/10 (Deprecated site-local)
  if ((groups[0]! & 0xffc0) === 0xfec0) return true;

  // ff00::/8 (Multicast)
  if ((groups[0]! & 0xff00) === 0xff00) return true;

  // 100::/64 (Discard-Only)
  if (groups[0] === 0x0100 && groups[1] === 0 && groups[2] === 0 && groups[3] === 0) return true;

  return false;
}

/** Validate a URL before any network or DNS call. */
export function validatePublicWebUrl(raw: string): UrlGuardResult {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    return { ok: false, code: 'invalid_url', message: 'URL is required.' };
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { ok: false, code: 'invalid_url', message: 'Invalid URL.' };
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return {
      ok: false,
      code: 'blocked_scheme',
      message: 'Only http and https URLs are allowed.',
    };
  }

  if (url.username || url.password) {
    return {
      ok: false,
      code: 'blocked_credentials',
      message: 'URLs must not include embedded credentials.',
    };
  }

  const rawHost = stripBrackets(url.hostname.toLowerCase()).replace(/\.+$/, '');
  if (!rawHost) {
    return { ok: false, code: 'invalid_url', message: 'URL is missing a hostname.' };
  }

  if (
    BLOCKED_HOSTNAMES.has(rawHost) ||
    BLOCKED_HOST_SUFFIXES.some((suffix) => rawHost.endsWith(suffix))
  ) {
    return {
      ok: false,
      code: 'blocked_host',
      message: `Access to local or internal host "${rawHost}" is blocked.`,
    };
  }

  if (isBlockedIpAddress(rawHost)) {
    return {
      ok: false,
      code: 'blocked_ip',
      message: `Access to private, loopback, link-local, metadata, or Tailscale IP "${rawHost}" is blocked.`,
    };
  }

  return { ok: true, url };
}

/** Validate every DNS-resolved IP address before opening a connection. */
export function assertSafeResolvedAddresses(
  hostname: string,
  addresses: readonly string[],
): { ok: true } | { ok: false; code: string; message: string } {
  if (!addresses || addresses.length === 0) {
    return {
      ok: false,
      code: 'dns_empty',
      message: `Could not resolve hostname "${hostname}".`,
    };
  }

  for (const addr of addresses) {
    if (isBlockedIpAddress(addr)) {
      return {
        ok: false,
        code: 'blocked_resolved_ip',
        message: `Hostname "${hostname}" resolved to blocked IP "${addr}".`,
      };
    }
  }

  return { ok: true };
}
