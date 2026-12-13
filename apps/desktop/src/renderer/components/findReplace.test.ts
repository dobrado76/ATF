import { describe, expect, it } from 'vitest';
import { findMatches, matchAfter, replaceAll, replaceOne } from './findReplace';

describe('find and replace', () => {
  it('matches literal text and can ignore letter case', () => {
    expect(findMatches('Alpha beta Alpha', 'alpha', false).map((match) => match.from)).toEqual([0, 11]);
    expect(findMatches('Alpha beta Alpha', 'alpha', true)).toEqual([]);
    expect(findMatches('Alpha', '', false)).toEqual([]);
  });

  it('replaces one match and points at the inserted text', () => {
    const replaced = replaceOne('one two one', 'one', 'three', false, 0);
    expect(replaced).toEqual({ text: 'three two one', from: 0, to: 5 });
    const next = findMatches(replaced?.text ?? '', 'one', false);
    expect(matchAfter(next, replaced?.to ?? 0)).toBe(0);
  });

  it('replaces every match as one document', () => {
    expect(replaceAll('a.a.a', 'a', 'bb', true)).toEqual({ text: 'bb.bb.bb', count: 3 });
    expect(replaceAll('a.a', 'a', '', true)).toEqual({ text: '.', count: 2 });
    expect(replaceAll('none', 'a', 'b', true)).toEqual({ text: 'none', count: 0 });
  });
});
