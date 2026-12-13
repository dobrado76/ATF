import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initLibrary } from './initLibrary.js';
import { patchIndexedDisplayOrder, readIndex, rebuildIndex } from './indexBuilder.js';
import { incrementalRebuild, indexFromMemory } from './incremental.js';
import { invalidateSnapshotCache, noteCachedRecord } from './snapshotCache.js';
import { atomicWriteJson } from './atomicWrite.js';
import { generateEntityId } from '@mmg/schemas';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    invalidateSnapshotCache(dir);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function temp(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-inc-'));
  tempDirs.push(dir);
  return dir;
}

const SEED_IP_ID = generateEntityId('IP');

function writeAsset(root: string, ipSlug: string, slug: string, title: string): string {
  const id = generateEntityId('ASSET');
  const dir = path.join(root, 'ip', ipSlug, 'assets', slug);
  const file = path.join(dir, 'asset.json');
  const result = atomicWriteJson({
    absolutePath: file,
    record: {
      $schema: 'mmg://schemas/asset/1.0.0',
      schemaVersion: '1.0.0',
      id,
      entityType: 'asset',
      title,
      slug,
      assetType: 'other',
      status: 'idea',
      priority: 'medium',
      ipId: SEED_IP_ID,
    },
    backup: false,
  });
  if (!result.ok) throw new Error(`seed asset failed: ${result.message}`);
  return file;
}

function normalise(index: ReturnType<typeof rebuildIndex>): unknown {
  return { ...index, generatedAt: 'X' };
}

describe('incremental index', () => {
  it('produces an index logically equivalent to a full rebuild after an edit', () => {
    const root = temp();
    initLibrary({ root, name: 'Incremental Demo' });
    const ipDir = path.join(root, 'ip', 'demo-ip');
    atomicWriteJson({
      absolutePath: path.join(ipDir, 'ip.json'),
      record: {
        $schema: 'mmg://schemas/ip/1.0.0',
        schemaVersion: '1.0.0',
        id: SEED_IP_ID,
        entityType: 'ip',
        title: 'Demo IP',
        slug: 'demo-ip',
        status: 'active',
      },
      backup: false,
    });
    writeAsset(root, 'demo-ip', 'alpha', 'Alpha');
    rebuildIndex(root, { fresh: true });

    // Add a second asset and update the index incrementally.
    const betaPath = writeAsset(root, 'demo-ip', 'beta', 'Beta');
    const incremental = incrementalRebuild(root, [betaPath]);

    // A completely fresh full rebuild (no cache) must match.
    const full = rebuildIndex(root, { fresh: true });

    expect(normalise(incremental)).toEqual(normalise(full));
    expect(incremental.entities.some((e) => e.title === 'Beta')).toBe(true);
  });

  it('drops entities whose files were deleted', () => {
    const root = temp();
    initLibrary({ root, name: 'Delete Demo' });
    const gonePath = writeAsset(root, 'orphan-ip', 'gone', 'Gone');
    rebuildIndex(root, { fresh: true });
    expect(indexFromMemory(root).entities.some((e) => e.title === 'Gone')).toBe(true);

    fs.rmSync(gonePath);
    const incremental = incrementalRebuild(root, [gonePath]);
    expect(incremental.entities.some((e) => e.title === 'Gone')).toBe(false);

    const full = rebuildIndex(root, { fresh: true });
    expect(normalise(incremental)).toEqual(normalise(full));
  });

  it('does not resurrect deleted entities when flushed with an empty path list', () => {
    const root = temp();
    initLibrary({ root, name: 'Empty Flush Demo' });
    const gonePath = writeAsset(root, 'orphan-ip', 'gone', 'Gone');
    rebuildIndex(root, { fresh: true });
    fs.rmSync(gonePath);

    // Stale cache still holds the deleted file until prune; empty flush must full-reconcile.
    const resurrected = incrementalRebuild(root, []);
    expect(resurrected.entities.some((e) => e.title === 'Gone')).toBe(false);
  });

  it('prunes missing files even when the watcher only reported an unrelated path', () => {
    const root = temp();
    initLibrary({ root, name: 'Partial Flush Demo' });
    const keepPath = writeAsset(root, 'orphan-ip', 'keep', 'Keep');
    const gonePath = writeAsset(root, 'orphan-ip', 'gone', 'Gone');
    rebuildIndex(root, { fresh: true });
    fs.rmSync(gonePath);

    const incremental = incrementalRebuild(root, [keepPath]);
    expect(incremental.entities.some((e) => e.title === 'Gone')).toBe(false);
    expect(incremental.entities.some((e) => e.title === 'Keep')).toBe(true);
  });

  it('keeps a display-order patch when a later incremental rebuild touches another file', () => {
    const root = temp();
    initLibrary({ root, name: 'Order Patch Demo' });
    const ipFile = path.join(root, 'ip', 'demo-ip', 'ip.json');
    atomicWriteJson({
      absolutePath: ipFile,
      record: {
        $schema: 'mmg://schemas/ip/1.0.0',
        schemaVersion: '1.0.0',
        id: SEED_IP_ID,
        entityType: 'ip',
        title: 'Demo IP',
        slug: 'demo-ip',
        status: 'active',
        displayOrder: 0,
      },
      backup: false,
    });
    const assetPath = writeAsset(root, 'demo-ip', 'alpha', 'Alpha');
    rebuildIndex(root, { fresh: true });

    const record = {
      $schema: 'mmg://schemas/ip/1.0.0',
      schemaVersion: '1.0.0',
      id: SEED_IP_ID,
      entityType: 'ip',
      title: 'Demo IP',
      slug: 'demo-ip',
      status: 'active',
      displayOrder: 10,
    };
    const written = atomicWriteJson({ absolutePath: ipFile, record, backup: false });
    expect(written.ok).toBe(true);
    expect(noteCachedRecord(root, ipFile, record)).toBe(true);
    expect(patchIndexedDisplayOrder(root, SEED_IP_ID, 10)).toBe(true);

    incrementalRebuild(root, [assetPath]);
    const ip = readIndex(root)?.entities.find((entity) => entity.id === SEED_IP_ID);
    expect(ip?.displayOrder).toBe(10);
  });

  it('ignores non-canonical overlay files such as documents/catalogue.json', () => {
    const root = temp();
    initLibrary({ root, name: 'Catalogue Overlay Demo' });
    rebuildIndex(root, { fresh: true });

    const catalogueDir = path.join(root, 'documents');
    fs.mkdirSync(catalogueDir, { recursive: true });
    const cataloguePath = path.join(catalogueDir, 'catalogue.json');
    fs.writeFileSync(
      cataloguePath,
      JSON.stringify({ $schema: 'mmg://schemas/documents-catalogue/2.0.0', categories: [] }),
      'utf8',
    );

    const incremental = incrementalRebuild(root, [cataloguePath]);
    expect(incremental.findings.some((f) => f.code === 'unknown_entity_type')).toBe(false);
    expect(normalise(incremental)).toEqual(normalise(rebuildIndex(root, { fresh: true })));
  });
});
