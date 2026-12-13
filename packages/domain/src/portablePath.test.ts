import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { atomicWriteJson } from './atomicWrite.js';
import { initLibrary } from './initLibrary.js';
import { detachLibraryRoot, resolvePortablePath, stripLibraryRoot, toLibraryRelative } from './portablePath.js';
import { readConfig, writeConfig } from './wiki/vault.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function tempLibrary(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-portable-'));
  tempDirs.push(root);
  initLibrary({ root, name: 'Portable' });
  return root;
}

describe('portable library paths', () => {
  it('stores a path inside the library as a relative path', () => {
    const root = tempLibrary();
    const inside = path.join(root, 'ip', 'demo');
    expect(toLibraryRelative(root, inside)).toBe('ip/demo');
    expect(toLibraryRelative(root, root)).toBe('.');
    expect(stripLibraryRoot(root, `see ${inside}`)).toBe('see ip/demo');
    expect(stripLibraryRoot(root, 'E:\\Dropbox\\Elsewhere')).toBe('E:\\Dropbox\\Elsewhere');
  });

  it('resolves a relative path from the current library folder', () => {
    const root = tempLibrary();
    expect(resolvePortablePath(root, 'knowledge-vault')).toBe(path.resolve(root, 'knowledge-vault'));
    expect(resolvePortablePath(root, 'E:\\Dropbox\\Books')).toBe(path.resolve('E:\\Dropbox\\Books'));
  });

  it('does not write the library root into vault config', () => {
    const root = tempLibrary();
    writeConfig(root, path.join(root, 'knowledge-vault'));
    const raw = fs.readFileSync(path.join(root, 'knowledge', 'config.json'), 'utf8');
    expect(raw).not.toContain(root);
    expect(readConfig(root).vaultPath).toBe('knowledge-vault');
  });

  it('strips the library root before a canonical record is written', () => {
    const root = tempLibrary();
    const record = detachLibraryRoot(root, {
      entityType: 'note',
      folder: path.join(root, 'ip', 'demo'),
      external: 'E:\\Dropbox\\Books',
    });
    expect(record.folder).toBe('ip/demo');
    expect(record.external).toBe('E:\\Dropbox\\Books');
    expect(JSON.stringify(record)).not.toContain(root);

    const target = path.join(root, 'company', 'company.json');
    const existing = JSON.parse(fs.readFileSync(target, 'utf8')) as Record<string, unknown>;
    existing.name = `Files live in ${path.join(root, 'ip')}`;
    const written = atomicWriteJson({ absolutePath: target, record: existing });
    expect(written.ok).toBe(true);
    const saved = fs.readFileSync(target, 'utf8');
    expect(saved).not.toContain(root);
    expect(saved).toContain('ip');
  });
});
