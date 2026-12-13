import { createHash } from 'node:crypto';
import type { MccDocumentAdsPayload } from './types.js';

/** Stable fingerprint of projected metadata (excludes projectedAt). */
export function fingerprintMccDocumentPayload(
  payload: Omit<MccDocumentAdsPayload, 'projectedAt' | 'projectionFingerprint'>,
): string {
  const canonical = stableStringify(payload);
  return createHash('sha256').update(canonical, 'utf8').digest('hex').slice(0, 32);
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}
