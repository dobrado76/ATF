import { createHash } from 'node:crypto';
import type { HitlPayloadBinding } from './types.js';

/**
 * Deterministic canonical JSON: sorted object keys, stable arrays, trimmed strings.
 * Used as the integrity identifier for approval binding — not a substitute for auth.
 */
export function canonicalise(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

function sortValue(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'string') return value.trim();
    return value;
  }
  if (Array.isArray(value)) return value.map(sortValue);
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  const out: Record<string, unknown> = {};
  for (const [key, item] of entries) out[key] = sortValue(item);
  return out;
}

export function bindPayload(material: unknown): HitlPayloadBinding {
  const canonical = canonicalise(material);
  const digest = createHash('sha256').update(canonical, 'utf8').digest('hex');
  return { canonical, digest, digestAlg: 'sha256' };
}

export function bindingsMatch(a: HitlPayloadBinding, b: HitlPayloadBinding): boolean {
  return a.digestAlg === b.digestAlg && a.digest === b.digest;
}

export function bindingFromCanonical(canonical: string): HitlPayloadBinding {
  const digest = createHash('sha256').update(canonical, 'utf8').digest('hex');
  return { canonical, digest, digestAlg: 'sha256' };
}
