import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initLibrary, MemoryObjectStore, type ObjectStore } from '@mmg/domain';
import { encodeJson, objectKey, sha256 } from '../packages/domain/src/soe/contract.js';
import { SoeService } from '../apps/desktop/src/main/soeService.js';

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function library(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-soe-'));
  roots.push(root);
  initLibrary({ root, name: 'SOE test' });
  return root;
}

function service(root: string, stores: Map<string, MemoryObjectStore>, seed = false) {
  return new SoeService({
    root: () => root,
    seed,
    now: () => new Date('2026-11-08T00:00:00.000Z'),
    adminSecrets: () => ({ accessKeyId: 'admin', secretAccessKey: 'admin-secret' }),
    createStore: ({ bucket }) => {
      const existing = stores.get(bucket);
      if (existing) return existing;
      const created = new MemoryObjectStore();
      stores.set(bucket, created);
      return created;
    },
  });
}

async function seedSnapshot(store: ObjectStore, namespace: string, datasets: Record<string, unknown>, assets: Record<string, Uint8Array> = {}) {
  const datasetDescriptors: Record<string, unknown> = {};
  for (const [file, value] of Object.entries(datasets)) {
    const bytes = encodeJson(value);
    const hash = sha256(bytes);
    const key = objectKey(namespace, hash);
    await store.put(key, bytes, { contentType: 'application/json', cacheControl: 'public, max-age=31536000, immutable' });
    datasetDescriptors[file] = { key, sha256: hash, bytes: bytes.byteLength, contentType: 'application/json' };
  }
  const assetDescriptors: Record<string, unknown> = {};
  for (const [publicPath, bytes] of Object.entries(assets)) {
    const hash = sha256(bytes);
    const key = objectKey(namespace, hash);
    await store.put(key, bytes, { contentType: publicPath.endsWith('.pdf') ? 'application/pdf' : 'text/html; charset=utf-8', cacheControl: 'public, max-age=31536000, immutable' });
    assetDescriptors[publicPath] = { key, sha256: hash, bytes: bytes.byteLength, contentType: publicPath.endsWith('.pdf') ? 'application/pdf' : 'text/html; charset=utf-8' };
  }
  const manifest = {
    schemaVersion: 1,
    namespace,
    createdAt: '2026-11-08T00:00:00.000Z',
    datasets: datasetDescriptors,
    assets: assetDescriptors,
  };
  const manifestBytes = encodeJson(manifest);
  const manifestHash = sha256(manifestBytes);
  const manifestKey = objectKey(namespace, manifestHash);
  await store.put(manifestKey, manifestBytes, { contentType: 'application/json', cacheControl: 'public, max-age=31536000, immutable' });
  const publication = {
    schemaVersion: 1,
    namespace,
    generation: 1,
    publicationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    publishedAt: '2026-11-08T00:00:00.000Z',
    manifest: { key: manifestKey, sha256: manifestHash, bytes: manifestBytes.byteLength, contentType: 'application/json' },
  };
  await store.put(`${namespace}/index.json`, encodeJson(publication), { contentType: 'application/json', cacheControl: 'no-cache' });
}

describe('SOE manager', () => {
  it('keeps two SOEs isolated, preserves unknown fields, and does not write R2 on save', async () => {
    const root = library();
    const stores = new Map<string, MemoryObjectStore>();
    const soes = service(root, stores);
    const first = soes.create({
      title: 'North',
      bucket: 'codex-north',
      namespace: 'north',
      siteOrigin: 'https://north.example',
      endpoint: 'https://example.r2.cloudflarestorage.com',
      files: ['characters.en.json', 'factions.en.json', 'glossary.en.json', 'timeline.en.json'],
    });
    const second = soes.create({
      title: 'South',
      bucket: 'codex-south',
      namespace: 'south',
      siteOrigin: 'https://south.example',
      endpoint: 'https://example.r2.cloudflarestorage.com',
      files: ['glossary.en.json'],
    });
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(soes.section(first.soe.id, 'characters.en.json').ok).toBe(true);
    expect(soes.section(second.soe.id, 'characters.en.json')).toMatchObject({ ok: false });

    const created = soes.createRecord({
      id: first.soe.id,
      file: 'characters.en.json',
      expectedSha: '',
      record: { id: 'ada', name: 'Ada', extra: { keep: true }, affiliation: ['North'] },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const saved = soes.saveRecord({
      id: first.soe.id,
      file: 'characters.en.json',
      identity: 'ada',
      expectedSha: created.sha256,
      record: { id: 'ada', name: 'Ada North', extra: { keep: true }, affiliation: ['North', 'Archive'] },
    });
    expect(saved.ok).toBe(true);
    const loaded = soes.section(first.soe.id, 'characters.en.json');
    expect(loaded.ok && loaded.records[0]).toMatchObject({
      id: 'ada',
      name: 'Ada North',
      affiliation: ['North', 'Archive'],
      extra: { keep: true },
    });
    expect(stores.size).toBe(0);

    const document = soes.createRecord({
      id: first.soe.id,
      file: 'factions.en.json',
      expectedSha: '',
      record: { id: 'house', name: 'House', document: '/docs/charter.html' },
    });
    expect(document.ok).toBe(true);
    soes.importAsset({ id: first.soe.id, publicPath: '/images/portrait.png', bytes: Uint8Array.from([1, 2, 3]) });
    soes.importAsset({ id: first.soe.id, publicPath: '/docs/note.html', bytes: Buffer.from('<p>Note</p>') });
    soes.importAsset({ id: first.soe.id, publicPath: '/pdfs/brief.pdf', bytes: Buffer.from('%PDF-1.4') });
    const faction = soes.section(first.soe.id, 'factions.en.json');
    expect(faction.ok && faction.records[0]).toMatchObject({ document: '/docs/charter.html' });
    const assets = soes.assets(first.soe.id);
    expect(assets.assets.map((asset) => asset.publicPath).sort()).toEqual(['/docs/note.html', '/images/portrait.png', '/pdfs/brief.pdf']);
    expect(fs.readFileSync(assets.assets.find((asset) => asset.publicPath === '/docs/note.html')!.absolutePath!, 'utf8')).toBe('<p>Note</p>');
    expect(fs.readFileSync(assets.assets.find((asset) => asset.publicPath === '/pdfs/brief.pdf')!.absolutePath!, 'utf8')).toBe('%PDF-1.4');
  });

  it('refreshes from the bucket without deleting local work and publishes only the isolated prefix', async () => {
    const root = library();
    const stores = new Map<string, MemoryObjectStore>();
    const soes = service(root, stores);
    const created = soes.create({
      title: 'North',
      bucket: 'codex-north',
      namespace: 'north',
      siteOrigin: 'https://north.example',
      endpoint: 'https://example.r2.cloudflarestorage.com',
      files: ['characters.en.json', 'glossary.en.json'],
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const store = new MemoryObjectStore();
    stores.set('codex-north', store);
    await seedSnapshot(store, 'north', {
      'characters.en.json': [{ id: 'ada', name: 'Ada', extra: { keep: true } }],
      'glossary.en.json': [{ id: 'term', term: 'Term' }],
    });
    const loaded = await soes.refresh(created.soe.id);
    expect(loaded.ok).toBe(true);
    const section = soes.section(created.soe.id, 'characters.en.json');
    expect(section.ok && section.records[0]).toMatchObject({ name: 'Ada', extra: { keep: true } });
    const edited = soes.saveRecord({
      id: created.soe.id,
      file: 'characters.en.json',
      identity: 'ada',
      expectedSha: section.ok ? section.sha256 : '',
      record: { id: 'ada', name: 'Ada Local', extra: { keep: true } },
    });
    expect(edited.ok).toBe(true);
    soes.createRecord({
      id: created.soe.id,
      file: 'glossary.en.json',
      expectedSha: soes.section(created.soe.id, 'glossary.en.json').ok ? soes.section(created.soe.id, 'glossary.en.json').sha256 : '',
      record: { id: 'local-term', term: 'Local' },
    });
    const keysBefore = store.keys().filter((key) => key.startsWith('north/'));
    const published = await soes.publish(created.soe.id);
    expect(published.ok).toBe(true);
    if (!published.ok) return;
    expect(published.unchanged).toBe(false);
    expect(store.keys().some((key) => key.startsWith('north/mcc-verify/'))).toBe(true);
    expect(store.keys().filter((key) => key.startsWith('north/') && !key.startsWith('north/mcc-verify/'))).toEqual(keysBefore);
    const again = await soes.publish(created.soe.id);
    expect(again.ok && again.unchanged).toBe(true);
    expect(again.ok && again.uploadedObjects).toBe(0);

    const localOnly = soes.section(created.soe.id, 'glossary.en.json');
    expect(localOnly.ok && localOnly.records.some((record) => record.id === 'local-term')).toBe(true);
    await soes.refresh(created.soe.id);
    const afterRefresh = soes.section(created.soe.id, 'glossary.en.json');
    expect(afterRefresh.ok && afterRefresh.records.some((record) => record.id === 'local-term')).toBe(true);
  });

  it('seeds the four bucket records and adds another SOE from configuration', () => {
    const root = library();
    const soes = service(root, new Map(), true);
    const listed = soes.list();
    expect(listed.map((item) => item.bucket).sort()).toEqual([
      'codex-caldwell-legacy',
      'codex-calia-chronicles',
      'codex-mallow-the-cat',
      'codex-octavian-archives',
    ]);
    const fifth = soes.create({
      title: 'Fifth Codex',
      bucket: 'codex-fifth',
      namespace: 'fifth',
      siteOrigin: 'https://fifth.example',
      endpoint: 'https://example.r2.cloudflarestorage.com',
      files: ['characters.en.json', 'glossary.en.json'],
    });
    expect(fifth.ok).toBe(true);
    if (!fifth.ok) return;
    expect(soes.list()).toHaveLength(5);
    expect(soes.section(fifth.soe.id, 'timeline.en.json')).toMatchObject({ ok: false });
    expect(soes.section(fifth.soe.id, 'characters.en.json').ok).toBe(true);
  });

  it('saves Codex configuration and reports the records sitting in the bucket', async () => {
    const root = library();
    const stores = new Map<string, MemoryObjectStore>();
    const soes = service(root, stores);
    const created = soes.create({
      title: 'Probe',
      bucket: 'codex-probe',
      namespace: 'probe',
      siteOrigin: 'https://probe.example',
      endpoint: 'https://example.r2.cloudflarestorage.com',
      files: ['characters.en.json'],
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const before = soes.config(created.soe.id);
    expect(before.ok && before.config.datasets[0]?.localRecords).toBeNull();
    const saved = soes.saveConfig({
      id: created.soe.id,
      title: 'Probe Codex',
      status: 'enabled',
      siteOrigin: 'https://probe.example',
      endpoint: 'https://example.r2.cloudflarestorage.com',
      bucket: 'codex-probe',
      namespace: 'probe',
      assetRoots: ['/docs', '/images'],
      datasets: [
        { file: 'characters.en.json', identityField: 'id', titleField: 'name', kind: 'records' },
        { file: 'glossary.en.json', identityField: '', titleField: '', kind: 'records' },
      ],
      relationships: { character: 'characters.en.json' },
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.config.title).toBe('Probe Codex');
    expect(saved.config.datasets.find((item) => item.file === 'glossary.en.json')?.titleField).toBe('term');
    const missing = await soes.test(created.soe.id);
    expect(missing.ok).toBe(false);
    const store = stores.get('codex-probe');
    expect(store).toBeTruthy();
    await seedSnapshot(store!, 'probe', {
      'characters.en.json': [{ id: 'ada', name: 'Ada' }],
      'glossary.en.json': [{ id: 'term', term: 'Codex' }],
    });
    const tested = await soes.test(created.soe.id);
    expect(tested.ok).toBe(true);
    expect(tested.aligned).toBe(true);
    expect(tested.published).toEqual([
      { file: 'characters.en.json', records: 1 },
      { file: 'glossary.en.json', records: 1 },
    ]);
    const mismatched = soes.saveConfig({
      ...saved.config,
      datasets: [{ file: 'missing.en.json', identityField: 'id', titleField: 'title', kind: 'records' }],
    });
    expect(mismatched.ok).toBe(true);
    const again = await soes.test(created.soe.id);
    expect(again.aligned).toBe(false);
    expect(again.missingFromConfiguration).toEqual(['characters.en.json', 'glossary.en.json']);
    const opened = soes.section(created.soe.id, 'missing.en.json');
    expect(opened.ok && opened.records).toEqual([]);
  });
});
