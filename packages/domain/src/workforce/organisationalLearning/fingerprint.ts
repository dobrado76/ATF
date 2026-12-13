import { createHash } from 'node:crypto';

export function learningFingerprint(parts: readonly string[]): string {
  const normalised = parts
    .map((part) => part.trim().toLowerCase().replace(/\s+/g, ' '))
    .filter(Boolean)
    .join('|');
  return createHash('sha256').update(normalised).digest('hex').slice(0, 24);
}

export function evaluationDefinitionHash(input: {
  acceptanceCriteria: readonly string[];
  reviewLevels?: readonly number[];
}): string {
  return learningFingerprint([
    'eval',
    ...input.acceptanceCriteria.map((item) => item.slice(0, 120)),
    ...(input.reviewLevels ?? []).map(String),
  ]);
}
