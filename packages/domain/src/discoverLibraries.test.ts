import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  discoverLibraries,
  resolveLibrariesHome,
  slugifyLibraryFolder,
} from './discoverLibraries.js';
import { initLibrary } from './initLibrary.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-discover-'));
  tempDirs.push(dir);
  return dir;
}

describe('discoverLibraries', () => {
  it('lists only immediate children with mmg.json', () => {
    const home = tempDir();
    initLibrary({ root: path.join(home, 'alpha'), name: 'Alpha' });
    initLibrary({ root: path.join(home, 'beta'), name: 'Beta' });
    fs.mkdirSync(path.join(home, 'not-a-lib'));
    fs.mkdirSync(path.join(home, 'nested', 'deep'), { recursive: true });
    initLibrary({ root: path.join(home, 'nested', 'deep', 'hidden'), name: 'Hidden' });

    const found = discoverLibraries(home);
    expect(found.map((l) => l.name).sort()).toEqual(['Alpha', 'Beta']);
  });
});

describe('resolveLibrariesHome', () => {
  it('uses parent when the selected folder is a library', () => {
    const home = tempDir();
    const lib = path.join(home, 'mine');
    initLibrary({ root: lib, name: 'Mine' });

    const result = resolveLibrariesHome(lib);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.home).toBe(path.resolve(home));
    expect(result.selectedLibraryRoot).toBe(path.resolve(lib));
  });

  it('uses the folder when it contains libraries', () => {
    const home = tempDir();
    initLibrary({ root: path.join(home, 'one'), name: 'One' });

    const result = resolveLibrariesHome(home);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.home).toBe(path.resolve(home));
    expect(result.selectedLibraryRoot).toBeUndefined();
  });

  it('rejects empty non-library folders', () => {
    const empty = tempDir();
    const result = resolveLibrariesHome(empty);
    expect(result.ok).toBe(false);
  });
});

describe('slugifyLibraryFolder', () => {
  it('slugifies display names', () => {
    expect(slugifyLibraryFolder('My Personal Library')).toBe('my-personal-library');
  });
});
