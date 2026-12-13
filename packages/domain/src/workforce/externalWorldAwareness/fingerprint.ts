import { createHash } from 'node:crypto';
import type { ChangeKind, ExternalObservation } from './types.js';

export function contentFingerprint(payload: unknown): string {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 16);
}

export function developmentFingerprint(input: {
  changeKind: ChangeKind;
  structuredKey?: string;
  title: string;
  versionOrId?: string;
}): string {
  const seed = input.structuredKey || input.versionOrId || input.title.toLowerCase().replace(/\s+/g, ' ').trim();
  return contentFingerprint({ kind: input.changeKind, seed });
}

export function observationEquals(a: ExternalObservation, b: ExternalObservation): boolean {
  return a.contentFingerprint === b.contentFingerprint && a.changeKind === b.changeKind;
}
