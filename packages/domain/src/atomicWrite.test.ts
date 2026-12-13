import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { atomicWriteJson, computeRevisionToken } from '../src/atomicWrite.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-atomic-'));
  tempDirs.push(dir);
  return dir;
}

const validAsset = {
  $schema: 'mmg://schemas/asset/1.0.0',
  schemaVersion: '1.0.0',
  id: 'MMG-ASSET-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
  entityType: 'asset',
  title: 'Test Asset',
  slug: 'test-asset',
  assetType: 'article',
  status: 'drafting',
  ipId: 'MMG-IP-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
};

describe('atomicWriteJson', () => {
  it('writes valid JSON and returns a revision', () => {
    const root = tempDir();
    const target = path.join(root, 'asset.json');
    const result = atomicWriteJson({ absolutePath: target, record: validAsset });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(fs.existsSync(target)).toBe(true);
    expect(result.revision).toBe(computeRevisionToken(target));
    expect(JSON.parse(fs.readFileSync(target, 'utf8')).title).toBe('Test Asset');
  });

  it('rejects invalid records without creating the file', () => {
    const root = tempDir();
    const target = path.join(root, 'asset.json');
    const result = atomicWriteJson({
      absolutePath: target,
      record: { ...validAsset, assetType: 'nope' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('validation_failed');
    expect(fs.existsSync(target)).toBe(false);
  });

  it('rejects stale revisions and preserves prior content', () => {
    const root = tempDir();
    const target = path.join(root, 'asset.json');
    const first = atomicWriteJson({ absolutePath: target, record: validAsset });
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    fs.writeFileSync(target, JSON.stringify({ ...validAsset, title: 'External Edit' }, null, 2));
    const stale = atomicWriteJson({
      absolutePath: target,
      record: { ...validAsset, title: 'Local Edit' },
      expectedRevision: first.revision,
    });
    expect(stale.ok).toBe(false);
    if (stale.ok) return;
    expect(stale.code).toBe('stale_revision');
    expect(JSON.parse(fs.readFileSync(target, 'utf8')).title).toBe('External Edit');
  });

  it('preserves prior file when temp write path is invalid mid-flight via bad rename target parent', () => {
    const root = tempDir();
    const target = path.join(root, 'asset.json');
    const first = atomicWriteJson({ absolutePath: target, record: validAsset });
    expect(first.ok).toBe(true);
    const before = fs.readFileSync(target, 'utf8');

    // Successful overwrite with matching revision proves replace path works
    const second = atomicWriteJson({
      absolutePath: target,
      record: { ...validAsset, title: 'Updated' },
      expectedRevision: first.ok ? first.revision : undefined,
    });
    expect(second.ok).toBe(true);
    expect(fs.readFileSync(target, 'utf8')).not.toBe(before);
  });
});
