import { describe, expect, it } from 'vitest';
import { isHeavyMarkdown, isSeparatorRow, prosePieces, splitReadableBlocks, splitTableRow, tokenizeInline } from './progressiveMarkdown';

describe('progressive markdown', () => {
  it('keeps an escaped pipe inside a wiki link cell', () => {
    const cells = splitTableRow('| - \\[ ] | [[Tools/Communication/Gmail\\|Gmail]] | <span title="Inbox">Google email</span> | \\~1.8B |');
    expect(cells[1]).toBe('[[Tools/Communication/Gmail\\|Gmail]]');
    expect(tokenizeInline(cells[1] ?? '')).toEqual([{ kind: 'wiki', target: 'Tools/Communication/Gmail', alias: 'Gmail' }]);
    expect(tokenizeInline(cells[2] ?? '')).toEqual([{ kind: 'span', title: 'Inbox', text: 'Google email' }]);
    expect(tokenizeInline(cells[0] ?? '')).toEqual([{ kind: 'text', text: '- [ ]' }]);
    expect(tokenizeInline(cells[3] ?? '')).toEqual([{ kind: 'text', text: '~1.8B' }]);
  });

  it('puts the writing ahead of each table', () => {
    const blocks = splitReadableBlocks('# Tools survey\n\nIntro.\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n## Next\n');
    expect(blocks.map((block) => block.kind)).toEqual(['prose', 'table', 'prose']);
    expect(blocks[0]).toMatchObject({ text: expect.stringContaining('Intro.') });
    expect(isSeparatorRow(splitTableRow('| --- | --- |'))).toBe(true);
    expect(prosePieces(blocks[0]?.kind === 'prose' ? blocks[0].text : '')[0]).toMatchObject({ kind: 'heading', text: 'Tools survey' });
  });

  it('treats a long table as heavy and a short note as light', () => {
    const light = '| A |\n| --- |\n| 1 |\n';
    const heavy = Array.from({ length: 40 }, () => '| a | b |').join('\n');
    expect(isHeavyMarkdown(light)).toBe(false);
    expect(isHeavyMarkdown(`# Note\n\n${heavy}`)).toBe(true);
    const fenced = `\`\`\`\n${Array.from({ length: 40 }, () => '| a |').join('\n')}\n\`\`\`\n`;
    expect(isHeavyMarkdown(fenced)).toBe(false);
  });
});
