import { describe, expect, it } from 'vitest';
import type { DocumentsTreeNodeDto } from '../apps/desktop/src/shared/contracts';
import {
  documentMatchesQuery,
  filterDocumentSearchHits,
  flattenDocumentFiles,
  parentRelativePath,
  searchHitSecondaryLine,
} from '../apps/desktop/src/renderer/modules/documents/documentsSearch';

function file(
  partial: Partial<DocumentsTreeNodeDto> & Pick<DocumentsTreeNodeDto, 'name' | 'relativePath'>,
): DocumentsTreeNodeDto {
  return {
    kind: 'file',
    absolutePath: `C:/lib/${partial.relativePath}`,
    ...partial,
  };
}

describe('documentsSearch', () => {
  it('flattens nested files', () => {
    const files = flattenDocumentFiles([
      {
        kind: 'folder',
        name: 'a',
        relativePath: 'a',
        absolutePath: 'C:/lib/a',
        children: [file({ name: 'one.png', relativePath: 'a/one.png', title: 'Hero' })],
      },
      file({ name: 'two.png', relativePath: 'two.png' }),
    ]);
    expect(files.map((f) => f.name)).toEqual(['one.png', 'two.png']);
  });

  it('matches cosmetic title and real filename without duplicates', () => {
    const index = [
      {
        categoryId: 'c1',
        categoryTitle: 'Brand',
        files: [
          file({ name: 'logo-64.png', relativePath: 'logo-64.png', title: 'Primary logo' }),
          file({ name: 'logo-64.png', relativePath: 'logo-64.png', title: 'Primary logo' }),
        ],
      },
    ];
    expect(filterDocumentSearchHits(index, 'primary', false)).toHaveLength(1);
    expect(filterDocumentSearchHits(index, 'logo-64', false)).toHaveLength(1);
  });

  it('respects match case', () => {
    const node = file({ name: 'Logo.PNG', relativePath: 'Logo.PNG' });
    expect(documentMatchesQuery(node, 'logo', false)).toBe(true);
    expect(documentMatchesQuery(node, 'logo', true)).toBe(false);
    expect(documentMatchesQuery(node, 'Logo', true)).toBe(true);
  });

  it('builds secondary path line', () => {
    const hit = {
      key: 'k',
      categoryId: 'c1',
      categoryTitle: 'Brand',
      node: file({
        name: 'logo-64.png',
        relativePath: 'assets/logo-64.png',
        title: 'Primary logo',
      }),
    };
    expect(searchHitSecondaryLine(hit, { kind: 'all' })).toBe('logo-64.png · Brand · assets');
    expect(parentRelativePath('assets/logo-64.png')).toBe('assets');
  });
});
