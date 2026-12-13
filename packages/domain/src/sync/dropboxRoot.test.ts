import { describe, expect, it } from 'vitest';
import {
  localiseDropboxPath,
  portableDropboxPath,
  presentDropboxCatalogue,
  restoreDropboxCatalogue,
} from './dropboxRoot.js';

const laptop = 'C:\\Users\\epic\\Dropbox';
const home = 'D:\\Work\\Dropbox';

describe('Dropbox document roots', () => {
  it('maps an alias and another computer’s absolute path onto this Dropbox folder', () => {
    expect(localiseDropboxPath('${DropboxRoot}/Legal/a.pdf', laptop)).toBe('C:\\Users\\epic\\Dropbox\\Legal\\a.pdf');
    expect(localiseDropboxPath(`${home}\\Legal\\a.pdf`, laptop)).toBe('C:\\Users\\epic\\Dropbox\\Legal\\a.pdf');
    expect(localiseDropboxPath('${DropboxRoot}', laptop)).toBe('C:\\Users\\epic\\Dropbox');
  });

  it('keeps a path that does not share the Dropbox folder name', () => {
    expect(localiseDropboxPath('E:\\Archive\\Legal\\a.pdf', laptop)).toBeNull();
  });

  it('stores a local Dropbox path as an alias and refuses a folder outside it', () => {
    expect(portableDropboxPath('C:\\Users\\epic\\Dropbox\\Legal', laptop)).toBe('${DropboxRoot}/Legal');
    expect(portableDropboxPath('C:\\Users\\epic\\Dropbox', laptop)).toBe('${DropboxRoot}');
    expect(portableDropboxPath('E:\\Somewhere\\Legal', laptop)).toBeNull();
  });

  it('round-trips a home catalogue without replacing the home path', () => {
    const stored = {
      categories: [
        {
          id: 'legal',
          title: 'Legal',
          rootFolder: `${home}\\Legal`,
          entries: [{ id: 'e1', relativePath: 'a.pdf', orphanAbsolutePath: `${home}\\Old\\a.pdf` }],
        },
      ],
    };
    const shown = presentDropboxCatalogue(stored, laptop);
    expect(shown.categories[0]?.rootFolder).toBe('C:\\Users\\epic\\Dropbox\\Legal');
    expect(shown.categories[0]?.entries?.[0]?.orphanAbsolutePath).toBe('C:\\Users\\epic\\Dropbox\\Old\\a.pdf');
    expect(shown.categories[0]?.entries?.[0]?.relativePath).toBe('a.pdf');
    const restored = restoreDropboxCatalogue(shown, stored, laptop);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.catalogue.categories[0]?.rootFolder).toBe(`${home}\\Legal`);
    expect(restored.catalogue.categories[0]?.entries?.[0]?.orphanAbsolutePath).toBe(`${home}\\Old\\a.pdf`);
  });

  it('stores a new category under the alias and rejects a folder outside Dropbox', () => {
    const stored = { categories: [] as Array<{ id: string; rootFolder?: string; entries?: [] }> };
    const added = restoreDropboxCatalogue(
      { categories: [{ id: 'new', rootFolder: 'C:\\Users\\epic\\Dropbox\\Notes', entries: [] }] },
      stored,
      laptop,
    );
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(added.catalogue.categories[0]?.rootFolder).toBe('${DropboxRoot}/Notes');
    const rejected = restoreDropboxCatalogue(
      { categories: [{ id: 'nope', rootFolder: 'E:\\Other', entries: [] }] },
      stored,
      laptop,
    );
    expect(rejected).toEqual({
      ok: false,
      message: "That folder is outside this computer's Documents Dropbox folder.",
    });
  });
});
