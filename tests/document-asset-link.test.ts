import { describe, expect, it } from 'vitest';
import {
  documentLinkKey,
  encodeDocumentLinkValue,
  parseAssetLinks,
  parseDocumentLinkValue,
} from '../apps/desktop/src/renderer/lib/assetLinks';

describe('document asset links', () => {
  it('round-trips category and entry ids', () => {
    const value = encodeDocumentLinkValue('cat_1', 'doc_2');
    expect(value).toBe('mmg://documents/cat_1/doc_2');
    expect(parseDocumentLinkValue(value)).toEqual({
      categoryId: 'cat_1',
      entryId: 'doc_2',
    });
    expect(documentLinkKey('cat_1', 'doc_2')).toBe('cat_1\0doc_2');
  });

  it('accepts document kind in parseAssetLinks', () => {
    const links = parseAssetLinks([
      {
        id: 'link_1',
        kind: 'document',
        label: 'ABN pack',
        value: encodeDocumentLinkValue('cat_a', 'entry_b'),
      },
      { id: 'bad', kind: 'document', value: 'not-a-doc-ref' },
    ]);
    expect(links).toHaveLength(1);
    expect(links[0]?.label).toBe('ABN pack');
  });
});
