import { createHash } from 'node:crypto';

/** Stable fingerprint for campaign novelty / duplicate detection. */
export function researchFingerprint(seed: string): string {
  return createHash('sha256').update(seed.trim().toLowerCase()).digest('hex').slice(0, 16);
}

export function campaignFingerprintSeed(input: {
  researchQuestion: string;
  scope: string;
  title?: string;
}): string {
  // Title is display-only — dedup on question + scope so renamed duplicates still collide.
  void input.title;
  return `research:${input.researchQuestion}:${input.scope}`;
}
