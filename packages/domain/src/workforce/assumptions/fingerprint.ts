import { createHash } from 'node:crypto';

/** Normalise a statement for deduplication — wording noise must not create duplicates. */
export function normaliseAssumptionStatement(statement: string): string {
  return statement
    .toLowerCase()
    .replace(/[“”"']/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[.?!:;]+$/g, '')
    .trim();
}

export function assumptionFingerprint(statement: string, primarySubjectId?: string): string {
  const seed = `${normaliseAssumptionStatement(statement)}|${primarySubjectId ?? ''}`;
  return createHash('sha256').update(seed).digest('hex').slice(0, 16);
}
