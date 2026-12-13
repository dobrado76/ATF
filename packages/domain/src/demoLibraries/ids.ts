import crypto from 'node:crypto';

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Stable MMG id for a demo record: the same package, prefix and key always give the same id. */
export function demoId(packageId: string, prefix: string, key: string): string {
  const digest = crypto.createHash('sha256').update(`${packageId}\u0000${prefix}\u0000${key}`).digest();
  let out = '';
  for (let i = 0; i < 26; i += 1) out += CROCKFORD[digest[i]! % 32];
  // A ULID's first character encodes the high timestamp bits and must be 0–7.
  return `MMG-${prefix}-${CROCKFORD[digest[26]! % 8]}${out.slice(1)}`;
}

export function demoDate(anchorDate: string, day: number, hour = 9): string {
  const base = Date.parse(`${anchorDate}T00:00:00.000Z`);
  return new Date(base + day * 86_400_000 + hour * 3_600_000).toISOString();
}
