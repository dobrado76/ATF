import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  actionsForAsset,
  fromScreenshotAsset,
  readMediaManagerStore,
  searchMediaAssets,
  syncMediaManagerCatalog,
  upsertMediaAsset,
  writeMediaManagerStore,
  type UniversalMediaAsset,
} from '@mmg/domain/mediaManager';

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function tempRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-mm-'));
  roots.push(root);
  return root;
}

describe('Media Manager catalog', () => {
  it('registers screenshots into the universal catalog without a second binary', () => {
    const root = tempRoot();
    const shot = {
      id: 'shot_1',
      libraryId: 'lib-a',
      createdAt: '2026-03-22T10:00:00.000Z',
      updatedAt: '2026-03-22T10:00:00.000Z',
      title: 'HUD overlap',
      captureMode: 'region' as const,
      relativePath: 'media/screenshots/files/shot_1.png',
      mimeType: 'image/png' as const,
      width: 800,
      height: 600,
      byteSize: 12,
      contentHash: 'abc',
      annotations: [],
      tags: ['hud'],
    };
    let store = readMediaManagerStore(root, 'lib-a');
    store = syncMediaManagerCatalog({ store, libraryId: 'lib-a', screenshots: [shot] });
    writeMediaManagerStore(root, store);
    const reloaded = readMediaManagerStore(root, 'lib-a');
    const asset = reloaded.assets.find((item) => item.sourceRecordId === 'shot_1');
    expect(asset?.category).toBe('screenshot');
    expect(asset?.relativePath).toBe('media/screenshots/files/shot_1.png');
    expect(searchMediaAssets(reloaded, { category: 'screenshot' })).toHaveLength(1);
  });

  it('exposes actions based on readiness without inventing ready capabilities', () => {
    const asset = fromScreenshotAsset({
      id: 'shot_2',
      libraryId: 'lib-a',
      createdAt: '2026-03-22T10:00:00.000Z',
      updatedAt: '2026-03-22T10:00:00.000Z',
      title: 'Shot',
      captureMode: 'screen',
      relativePath: 'media/screenshots/files/shot_2.png',
      mimeType: 'image/png',
      width: 1,
      height: 1,
      byteSize: 1,
      contentHash: 'x',
      annotations: [],
      tags: [],
    }, 'lib-a');
    const actions = actionsForAsset(asset, [
      { capabilityId: 'text_to_image', ready: true, adapterId: 'openai', reason: 'ready', localPreferred: false },
      { capabilityId: 'image_upscaling', ready: false, reason: 'No upscaler', localPreferred: true },
    ]);
    const similar = actions.find((item) => item.id === 'generate_similar');
    const upscale = actions.find((item) => item.id === 'upscale');
    expect(similar?.available).toBe(true);
    expect(upscale?.available).toBe(false);
    expect(actions.some((item) => item.id === 'send_to_cosner')).toBe(true);
  });

  it('searches by tag and keeps creative + screenshot rows distinct by source', () => {
    const root = tempRoot();
    let store = readMediaManagerStore(root, 'lib-a');
    const generated: UniversalMediaAsset = {
      id: 'MMA_gen1',
      libraryId: 'lib-a',
      category: 'image',
      origin: 'generated',
      title: 'Blog hero',
      relativePath: 'media/projects/jobs/a.png',
      mimeType: 'image/png',
      byteSize: 10,
      contentHash: 'h1',
      createdAt: '2026-03-22T11:00:00.000Z',
      updatedAt: '2026-03-22T11:00:00.000Z',
      tags: ['blog'],
      collectionIds: [],
      relations: [],
      usages: [],
      sourceSystem: 'creative',
      sourceRecordId: 'MASSET_1',
      generatorTool: 'openai_images',
      prompt: 'hero',
    };
    store = upsertMediaAsset(store, generated, generated.updatedAt);
    store = syncMediaManagerCatalog({
      store,
      libraryId: 'lib-a',
      screenshots: [{
        id: 'shot_3',
        libraryId: 'lib-a',
        createdAt: '2026-03-22T12:00:00.000Z',
        updatedAt: '2026-03-22T12:00:00.000Z',
        title: 'Capture',
        captureMode: 'window',
        relativePath: 'media/screenshots/files/shot_3.png',
        mimeType: 'image/png',
        width: 2,
        height: 2,
        byteSize: 2,
        contentHash: 'h2',
        annotations: [],
        tags: [],
      }],
    });
    writeMediaManagerStore(root, store);
    const loaded = readMediaManagerStore(root, 'lib-a');
    expect(searchMediaAssets(loaded, { tag: 'blog' })).toHaveLength(1);
    expect(loaded.assets).toHaveLength(2);
  });
});
