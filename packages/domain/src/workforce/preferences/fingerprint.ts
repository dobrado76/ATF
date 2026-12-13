/** Normalise preference statements for dedup — ignore trivial punctuation/case. */
export function preferenceFingerprint(statement: string): string {
  const normalised = statement
    .toLowerCase()
    .replace(/[''`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  let hash = 0x811c9dc5;
  for (let index = 0; index < normalised.length; index += 1) {
    hash ^= normalised.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `pref:${hash.toString(16).padStart(8, '0')}:${normalised.slice(0, 48)}`;
}

export function latentNeedFingerprint(statement: string): string {
  return `need:${preferenceFingerprint(statement).slice(5)}`;
}
