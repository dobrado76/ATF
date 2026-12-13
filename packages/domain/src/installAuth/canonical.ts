import type { InstallAuthPayload } from './types.js';

/** Deterministic JSON for signatures — sorted keys, no whitespace variance. */
export function canonicalPayloadJson(payload: InstallAuthPayload): string {
  return JSON.stringify(sortValue(payload));
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(obj).sort()) {
      const item = obj[key];
      if (item === undefined) continue;
      out[key] = sortValue(item);
    }
    return out;
  }
  return value;
}
