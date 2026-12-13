import { createHash } from 'node:crypto';

export function opportunityFingerprint(seed: string): string {
  return createHash('sha256').update(seed.trim().toLowerCase()).digest('hex').slice(0, 16);
}

export function opportunityFingerprintSeed(input: {
  source: string;
  title: string;
  objective?: string;
}): string {
  return `opportunity:${input.source}:${input.title}:${input.objective ?? ''}`;
}
