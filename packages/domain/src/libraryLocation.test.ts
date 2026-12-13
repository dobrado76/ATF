import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  findProductRoot,
  libraryInsideProductError,
  pathIsInside,
  privateLibrary,
  relocatedLibraryRoot,
} from './libraryLocation.js';

const productRoot = findProductRoot(path.dirname(fileURLToPath(import.meta.url)));

describe('library location', () => {
  it('keeps private libraries outside the application repository', () => {
    const library = privateLibrary('sample-library', productRoot);
    expect(pathIsInside(productRoot, library)).toBe(false);
    expect(['BCC-Libraries', 'MMG-Libraries']).toContain(path.basename(path.dirname(library)));
    expect(libraryInsideProductError(library, productRoot)).toBeNull();
    expect(libraryInsideProductError(path.join(productRoot, 'fixtures', 'libraries', 'sample-library'), productRoot)).toBeTruthy();
  });

  it('follows a saved in-repo path to that library’s own folder', () => {
    const own = privateLibrary('sample-library-reloc-test', productRoot);
    fs.mkdirSync(own, { recursive: true });
    fs.writeFileSync(path.join(own, 'mmg.json'), '{}\n');
    try {
      const saved = path.join(productRoot, 'fixtures', 'libraries', 'sample-library-reloc-test');
      const moved = relocatedLibraryRoot(saved, productRoot);
      expect(moved).toBe(own);
      expect(pathIsInside(productRoot, moved)).toBe(false);
    } finally {
      fs.rmSync(own, { recursive: true, force: true });
    }
  });

  it('does not keep a library inside a shared Libraries folder', () => {
    const own = privateLibrary('sample-shared-test', productRoot);
    fs.mkdirSync(own, { recursive: true });
    fs.writeFileSync(path.join(own, 'mmg.json'), '{}\n');
    try {
      const saved = path.join(productRoot, '..', 'Libraries', 'sample-shared-test');
      const moved = relocatedLibraryRoot(saved, productRoot);
      expect(moved).toBe(own);
      expect(['BCC-Libraries', 'MMG-Libraries']).toContain(path.basename(path.dirname(moved)));
    } finally {
      fs.rmSync(own, { recursive: true, force: true });
    }
  });

  it('follows a library that used to sit beside the checkout', () => {
    const own = privateLibrary('sample-sibling-reloc-test', productRoot);
    fs.mkdirSync(own, { recursive: true });
    fs.writeFileSync(path.join(own, 'mmg.json'), '{}\n');
    try {
      const saved = path.join(productRoot, '..', 'sample-sibling-reloc-test');
      expect(relocatedLibraryRoot(saved, productRoot)).toBe(own);
    } finally {
      fs.rmSync(own, { recursive: true, force: true });
    }
  });
});
