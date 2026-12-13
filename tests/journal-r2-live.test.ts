import { describe, expect, it } from 'vitest';
import { assertIsolatedPublicationPrefix, JOURNAL_PREFIX } from '@mmg/domain';

describe('journal R2 live gate', () => {
  it('refuses the live journal prefix for isolated tests', () => {
    expect(() => assertIsolatedPublicationPrefix(JOURNAL_PREFIX)).toThrow(/live journal prefix/);
  });

  it.skipIf(process.env.JOURNAL_R2_LIVE !== '1')('accepts only an isolated validation prefix when opted in', () => {
    const prefix = process.env.JOURNAL_R2_PREFIX ?? '';
    expect(prefix.startsWith('validation/')).toBe(true);
    expect(() => assertIsolatedPublicationPrefix(prefix)).not.toThrow();
    expect(prefix).not.toBe(JOURNAL_PREFIX);
  });
});
