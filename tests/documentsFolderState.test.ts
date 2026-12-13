import { describe, expect, it } from 'vitest';
import {
  ancestorFolderKeys,
  findDocumentFile,
  folderKey,
  noteFolderDiscovery,
} from '../apps/desktop/src/renderer/modules/documents/documentsSearch';
import type { DocumentsTreeNodeDto } from '../apps/desktop/src/shared/contracts';

function folder(relativePath: string, children: DocumentsTreeNodeDto[] = []): DocumentsTreeNodeDto {
  const name = relativePath.split('/').pop() ?? relativePath;
  return { name, relativePath, kind: 'folder', absolutePath: `C:/docs/${relativePath}`, children };
}

function file(relativePath: string): DocumentsTreeNodeDto {
  const name = relativePath.split('/').pop() ?? relativePath;
  return { name, relativePath, kind: 'file', absolutePath: `C:/docs/${relativePath}` };
}

describe('documents folder memory', () => {
  it('treats Windows path differences as the same folder', () => {
    expect(folderKey('Books\\Drafts')).toBe(folderKey('books/drafts'));
    expect(ancestorFolderKeys('Books/Drafts/description.txt')).toEqual(['books', 'books/drafts']);
  });

  it('does not collapse a folder that was already open when the tree is scanned again', () => {
    const open = noteFolderDiscovery(
      { folderDiscoveryPrimed: true, seenFolderPaths: ['books', 'books/drafts'], collapsedFolderPaths: [] },
      ['Books\\Drafts', 'Books'],
    );
    expect(open).toBeNull();
  });

  it('collapses only a folder that has never been seen', () => {
    const next = noteFolderDiscovery(
      { folderDiscoveryPrimed: true, seenFolderPaths: ['books'], collapsedFolderPaths: [] },
      ['books', 'books/drafts'],
    );
    expect(next?.collapsedFolderPaths).toEqual(['books/drafts']);
    expect(next?.seenFolderPaths).toEqual(['books', 'books/drafts']);
  });

  it('does not prime an empty tree, so the first real scan stays expanded', () => {
    expect(noteFolderDiscovery({ folderDiscoveryPrimed: false, seenFolderPaths: [], collapsedFolderPaths: [] }, [])).toBeNull();
    const primed = noteFolderDiscovery(
      { folderDiscoveryPrimed: false, seenFolderPaths: [], collapsedFolderPaths: [] },
      ['books'],
    );
    expect(primed).toEqual({
      folderDiscoveryPrimed: true,
      seenFolderPaths: ['books'],
      collapsedFolderPaths: [],
    });
  });

  it('finds a selected file without caring about case', () => {
    const tree = [folder('Books', [file('Books/description.txt')])];
    expect(findDocumentFile(tree, 'books/description.txt')?.name).toBe('description.txt');
  });
});
