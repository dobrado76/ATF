import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  rebuildIndex,
  readIndex,
  getIndexLookup,
  invalidateIndexCache,
  LibraryQuery,
  loadLibrary,
} from '../src/index.js';
import { findProductRoot, privateLibrary } from './libraryLocation.js';

const fixtureRoot = privateLibrary(
  'lsm-studio-complete',
  findProductRoot(path.dirname(fileURLToPath(import.meta.url))),
);
const hasFixture = fs.existsSync(path.join(fixtureRoot, 'mmg.json'));

describe.skipIf(!hasFixture)('index rebuild', () => {
  it('rebuilds disposable index with queryable entities', () => {
    const indexPath = path.join(fixtureRoot, '.generated', 'index.json');
    if (fs.existsSync(indexPath)) fs.unlinkSync(indexPath);

    const index = rebuildIndex(fixtureRoot);
    expect(index.entities.length).toBeGreaterThan(10);
    expect(fs.existsSync(indexPath)).toBe(true);

    fs.unlinkSync(indexPath);
    const again = rebuildIndex(fixtureRoot);
    expect(again.entities.map((e) => e.id).sort()).toEqual(
      index.entities.map((e) => e.id).sort(),
    );

    const query = new LibraryQuery(again);
    expect(query.listIps().length).toBe(3);
    expect(query.listAssets().some((a) => a.title?.includes('LSM'))).toBe(true);
    expect(query.missingCoverage().length).toBeGreaterThan(0);
  });

  it('preserves malformed files without rewriting them', () => {
    const snapshot = loadLibrary(fixtureRoot);
    expect(snapshot.malformedPaths.length).toBe(0);
    const before = fs.readFileSync(path.join(fixtureRoot, 'mmg.json'), 'utf8');
    rebuildIndex(fixtureRoot);
    const after = fs.readFileSync(path.join(fixtureRoot, 'mmg.json'), 'utf8');
    expect(after).toBe(before);
    expect(readIndex(fixtureRoot)?.libraryId).toBeTruthy();
  });
});

describe('index in-memory cache and O(1) lookup', () => {
  it('caches parsed index by mtime+size, builds O(1) maps, and invalidates on disk updates', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-index-cache-'));
    try {
      const idxDir = path.join(tmp, '.generated');
      fs.mkdirSync(idxDir, { recursive: true });
      const idxPath = path.join(idxDir, 'index.json');
      const v1 = {
        schemaVersion: '1.0.0',
        libraryId: 'lib-test',
        generatedAt: '2026-01-01T00:00:00.000Z',
        entities: [
          { id: 'COMP-1', entityType: 'company', title: 'Alpha', path: 'company/alpha.json' },
          { id: 'TASK-1', entityType: 'task', title: 'First', path: 'tasks/t1.json' },
        ],
        coverage: [],
        findings: [],
      };
      fs.writeFileSync(idxPath, JSON.stringify(v1), 'utf8');
      invalidateIndexCache(tmp);

      const first = readIndex(tmp);
      const second = readIndex(tmp);
      expect(first).toBe(second);

      const lookup = getIndexLookup(tmp);
      expect(lookup?.byId.get('COMP-1')?.title).toBe('Alpha');
      expect(lookup?.byType.get('task')?.map((e) => e.id)).toEqual(['TASK-1']);

      // Overwrite on disk with different size -> cache must transparently refresh.
      const v2 = {
        ...v1,
        entities: [
          ...v1.entities,
          { id: 'TASK-2', entityType: 'task', title: 'Second Task', path: 'tasks/t2.json' },
        ],
      };
      fs.writeFileSync(idxPath, JSON.stringify(v2), 'utf8');
      const refreshed = getIndexLookup(tmp);
      expect(refreshed?.index).not.toBe(first);
      expect(refreshed?.byType.get('task')?.map((e) => e.id)).toEqual(['TASK-1', 'TASK-2']);

      // Deleting index.json must evict the cached entry.
      fs.unlinkSync(idxPath);
      expect(readIndex(tmp)).toBeNull();
      expect(getIndexLookup(tmp)).toBeNull();
    } finally {
      invalidateIndexCache(tmp);
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
