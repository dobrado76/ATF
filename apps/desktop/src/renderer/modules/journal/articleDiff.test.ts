import { describe, expect, it } from 'vitest';
import { diffArticles, diffLines, diffSummary } from './articleDiff';

describe('article diff', () => {
  it('marks an inserted line on the local side and keeps the surrounding lines', () => {
    const rows = diffLines('alpha\nomega', 'alpha\nbeta\nomega');
    expect(rows.map((row) => row.kind)).toEqual(['equal', 'added', 'equal']);
    expect(rows[1]).toMatchObject({ left: '', right: 'beta', leftNumber: null, rightNumber: 2 });
    expect(rows[0].leftNumber).toBe(1);
    expect(rows[2].rightNumber).toBe(3);
  });

  it('marks a deleted line on the base side', () => {
    const rows = diffLines('alpha\nbeta\nomega', 'alpha\nomega');
    expect(rows.map((row) => row.kind)).toEqual(['equal', 'removed', 'equal']);
    expect(rows[1].left).toBe('beta');
    expect(rows[1].right).toBe('');
  });

  it('highlights the words that changed inside a line', () => {
    const rows = diffLines('Topics: Philosophy', 'Topics: Philosophy, Writing');
    expect(rows).toHaveLength(1);
    expect(rows[0].kind).toBe('changed');
    expect(rows[0].rightParts.filter((part) => part.mark === 'added').map((part) => part.text).join('')).toBe(', Writing');
    expect(rows[0].leftParts.every((part) => part.mark !== 'added')).toBe(true);
  });

  it('puts the published article on the left and a topic change in the local copy', () => {
    const rows = diffArticles(
      { title: 'Same', slug: 'same', description: '', markdown: 'Body', categories: ['Philosophy'], tags: [] },
      { title: 'Same', slug: 'same', description: '', markdown: 'Body\n\nA new paragraph.', categories: ['Philosophy', 'Writing'], tags: [] },
    );
    const topics = rows.find((row) => row.left.startsWith('Topics:'));
    expect(topics?.kind).toBe('changed');
    expect(topics?.right).toBe('Topics: Philosophy, Writing');
    expect(rows.some((row) => row.kind === 'added' && row.right === 'A new paragraph.')).toBe(true);
    expect(diffSummary(rows)).toMatch(/changed/);
    expect(diffSummary(rows)).toMatch(/added/);
  });
});
