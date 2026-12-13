import { describe, expect, it } from 'vitest';
import { headingSlug, markdownLinkAt, sourceOffsetForHash, wikiLinkAt } from './editorLinks';

describe('editor links', () => {
  const page = [
    '# Industry',
    '',
    'See [Docs](#cat-industry) and [[Tools/Communication/Gmail|Gmail]].',
    '<a id="cat-industry"></a>',
  ].join('\n');

  it('finds a wiki link and a markdown link at a caret', () => {
    const wiki = page.indexOf('[[');
    expect(wikiLinkAt(page, wiki + 2)?.target).toBe('Tools/Communication/Gmail');
    const markdown = page.indexOf('[Docs]');
    expect(markdownLinkAt(page, markdown + 1)?.href).toBe('#cat-industry');
  });

  it('finds a heading slug and an id attribute', () => {
    expect(headingSlug('Docs, auth, enterprise')).toBe('docs-auth-enterprise');
    expect(sourceOffsetForHash(page, 'industry')).toBe(0);
    expect(sourceOffsetForHash(page, 'cat-industry')).toBe(page.indexOf('id="cat-industry"'));
  });
});
