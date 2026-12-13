import { describe, expect, it } from 'vitest';
import { MemoryObjectStore } from '../journal/store.js';
import { definitionForFile, seedRecord, SEEDED_SOES } from './catalog.js';
import {
  SoeConflictError,
  applyRecordEdit,
  assertSoeTarget,
  validateDataset,
  encodeJson,
  isolatedNamespace,
  mergeSoeDatasets,
  objectKey,
  publishSoeSnapshot,
  sha256,
  type SoeDatasetDefinition,
  type SoeRecord,
} from './contract.js';

const characters = definitionForFile('characters.en.json');
const factions = definitionForFile('factions.en.json');
const glossary = definitionForFile('glossary.en.json');

function soe(definitions: SoeDatasetDefinition[], bucket = 'codex-fixture', namespace = 'fixture'): SoeRecord {
  return {
    ...seedRecord(SEEDED_SOES[1]!, '2026-11-08T00:00:00.000Z'),
    id: 'MMG-SOE-01ARZ3NDEKTSV4RRFFQ69G5FC2',
    bucket,
    namespace,
    datasets: definitions,
    relationships: { character: 'characters.en.json', faction: 'factions.en.json', factions: 'factions.en.json' },
    assetRoots: ['/images', '/docs', '/pdfs'],
  };
}

const pair = [characters, factions];

describe('SOE working edits', () => {
  it('keeps unknown fields and the stable id when a name and affiliation change', () => {
    const original = [{
      id: 'ethan',
      name: 'Ethan',
      role: 'protagonist',
      affiliation: ['House'],
      extra: { keep: true },
      nickname: 'E',
    }];
    const next = applyRecordEdit(original, characters, 'ethan', {
      ...original[0]!,
      name: 'Ethan Caldwell',
      affiliation: ['House', 'Institute'],
    });
    expect(next[0]).toMatchObject({
      id: 'ethan',
      name: 'Ethan Caldwell',
      affiliation: ['House', 'Institute'],
      extra: { keep: true },
      nickname: 'E',
    });
    expect(() => applyRecordEdit(original, characters, 'ethan', { ...original[0]!, id: 'other', name: 'Ethan' })).toThrow(/stable id/);
  });

  it('updates the requested copy when one id appears more than once', () => {
    const original = [
      { id: 'elian', name: 'Elian', firstMention: 0 },
      { id: 'elian', name: 'Elian', firstMention: 5 },
    ];
    const next = applyRecordEdit(original, characters, 'elian', { id: 'elian', name: 'Elian revised', firstMention: 5 }, 1);
    expect(next[0]).toMatchObject({ name: 'Elian', firstMention: 0 });
    expect(next[1]).toMatchObject({ name: 'Elian revised', firstMention: 5 });
    expect(() => applyRecordEdit(original, characters, 'elian', { id: 'elian', name: 'Missing' }, 2)).toThrow(/not found/);
  });

  it('accepts more than one version of the same id', () => {
    const records = validateDataset(characters, [
      { id: 'elian', name: 'Elian', firstMention: 0 },
      { id: 'elian', name: 'Elian', firstMention: 5 },
    ]);
    expect(records.map((record) => record.firstMention)).toEqual([0, 5]);
  });

  it('keeps every version of one id when merging', () => {
    const baseline = {
      'characters.en.json': [
        { id: 'elian', name: 'Elian', firstMention: 0 },
        { id: 'elian', name: 'Elian', firstMention: 5 },
      ],
      'factions.en.json': [{ id: 'house', name: 'House' }],
    };
    const local = {
      'characters.en.json': [
        { id: 'elian', name: 'Elian', firstMention: 0 },
        { id: 'elian', name: 'Elian revised', firstMention: 5 },
        { id: 'elian', name: 'Elian late', firstMention: 8 },
      ],
      'factions.en.json': [{ id: 'house', name: 'House' }],
    };
    const merged = mergeSoeDatasets(pair, baseline, local, baseline);
    expect(merged.conflicts).toEqual([]);
    expect(merged.datasets['characters.en.json']).toEqual(local['characters.en.json']);
  });

  it('merges non-overlapping record edits and stops on an overlap', () => {
    const baseline = {
      'characters.en.json': [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
      'factions.en.json': [{ id: 'house', name: 'House' }],
    };
    const local = {
      'characters.en.json': [{ id: 'a', name: 'A local' }, { id: 'b', name: 'B' }],
      'factions.en.json': [{ id: 'house', name: 'House' }],
    };
    const remote = {
      'characters.en.json': [{ id: 'a', name: 'A' }, { id: 'b', name: 'B remote' }],
      'factions.en.json': [{ id: 'house', name: 'House' }],
    };
    const merged = mergeSoeDatasets(pair, baseline, local, remote);
    expect(merged.conflicts).toEqual([]);
    expect(merged.datasets['characters.en.json'].map((record) => record.name)).toEqual(['A local', 'B remote']);

    const overlap = mergeSoeDatasets(pair, baseline, local, {
      ...remote,
      'characters.en.json': [{ id: 'a', name: 'A remote' }, { id: 'b', name: 'B remote' }],
    });
    expect(overlap.conflicts).toEqual(['characters.en.json:a']);
    expect(overlap.datasets['characters.en.json'].some((record) => record.id === 'a')).toBe(false);
  });
});

describe('SOE snapshot publish', () => {
  const now = () => new Date('2026-11-08T01:00:00.000Z');

  function datasets(name = 'Ethan') {
    return {
      'characters.en.json': [{ id: 'ethan', name, extra: { keep: true } }],
      'factions.en.json': [{ id: 'house', name: 'House' }],
    };
  }

  it('uploads nothing when the snapshot is unchanged, and only the changed dataset next time', async () => {
    const store = new MemoryObjectStore(now);
    const record = soe(pair);
    const first = await publishSoeSnapshot(store, {
      soe: record,
      localDatasets: datasets(),
      baselineDatasets: null,
      localAssets: {},
      expectedIndexEtag: null,
      now,
      publicationId: '11111111-1111-4111-8111-111111111111',
    });
    expect(first.unchanged).toBe(false);
    expect(first.generation).toBe(1);
    const afterFirst = store.keys();

    const second = await publishSoeSnapshot(store, {
      soe: record,
      localDatasets: datasets(),
      baselineDatasets: datasets(),
      localAssets: {},
      expectedIndexEtag: first.indexEtag,
      now,
    });
    expect(second.unchanged).toBe(true);
    expect(second.uploadedObjects).toBe(0);
    expect(store.keys()).toEqual(afterFirst);

    const third = await publishSoeSnapshot(store, {
      soe: record,
      localDatasets: datasets('Ethan Caldwell'),
      baselineDatasets: datasets(),
      localAssets: {},
      expectedIndexEtag: first.indexEtag,
      now,
      publicationId: '22222222-2222-4222-8222-222222222222',
    });
    expect(third.changedDatasets).toEqual(['characters.en.json']);
    expect(third.generation).toBe(2);
    const added = store.keys().filter((key) => !afterFirst.includes(key));
    expect(added.some((key) => key.endsWith('/index.json'))).toBe(false);
    expect(added.some((key) => key.includes('/publications/'))).toBe(true);
    expect(added.filter((key) => key.includes('/objects/'))).toHaveLength(2);
  });

  it('uploads a new image without uploading the unchanged datasets', async () => {
    const store = new MemoryObjectStore(now);
    const record = soe(pair);
    const first = await publishSoeSnapshot(store, {
      soe: record,
      localDatasets: datasets(),
      baselineDatasets: null,
      localAssets: { '/images/kept.png': { bytes: new Uint8Array([1, 2, 3]), contentType: 'image/png' } },
      expectedIndexEtag: null,
      now,
      publicationId: '11111111-1111-4111-8111-111111111111',
    });
    const before = new Set(store.keys());
    const image = new Uint8Array([4, 5, 6]);
    const next = await publishSoeSnapshot(store, {
      soe: record,
      localDatasets: datasets(),
      baselineDatasets: datasets(),
      localAssets: {
        '/images/kept.png': { bytes: new Uint8Array([1, 2, 3]), contentType: 'image/png' },
        '/images/new.png': { bytes: image, contentType: 'image/png' },
      },
      expectedIndexEtag: first.indexEtag,
      now,
      publicationId: '33333333-3333-4333-8333-333333333333',
    });
    expect(next.changedDatasets).toEqual([]);
    const added = store.keys().filter((key) => !before.has(key) && key.includes('/objects/'));
    expect(added).toHaveLength(2);
    expect(store.keys().filter((key) => key.includes(isolatedNamespace('other')))).toEqual([]);
  });

  it('leaves the previous index active when an upload fails', async () => {
    const store = new MemoryObjectStore(now);
    const record = soe(pair);
    const first = await publishSoeSnapshot(store, {
      soe: record,
      localDatasets: datasets(),
      baselineDatasets: null,
      localAssets: {},
      expectedIndexEtag: null,
      now,
      publicationId: '11111111-1111-4111-8111-111111111111',
    });
    const index = `${isolatedNamespace(record.namespace)}/index.json`;
    const before = (await store.get(index))!.etag;
    const changed = datasets('Changed');
    const object = objectKey(isolatedNamespace(record.namespace), sha256(encodeJson(changed['characters.en.json'])));
    store.failNextPut(object, 'before', 'timeout');
    await expect(publishSoeSnapshot(store, {
      soe: record,
      localDatasets: datasets('Changed'),
      baselineDatasets: datasets(),
      localAssets: {},
      expectedIndexEtag: first.indexEtag,
      now,
    })).rejects.toThrow(/Simulated failure/);
    expect((await store.get(index))!.etag).toBe(before);
  });

  it('detects a concurrent index change and does not discard either edit', async () => {
    const store = new MemoryObjectStore(now);
    const record = soe(pair);
    const first = await publishSoeSnapshot(store, {
      soe: record,
      localDatasets: datasets(),
      baselineDatasets: null,
      localAssets: {},
      expectedIndexEtag: null,
      now,
      publicationId: '11111111-1111-4111-8111-111111111111',
    });
    const remote = await publishSoeSnapshot(store, {
      soe: record,
      localDatasets: datasets('Remote'),
      baselineDatasets: datasets(),
      localAssets: {},
      expectedIndexEtag: first.indexEtag,
      now,
      publicationId: '44444444-4444-4444-8444-444444444444',
    });
    await expect(publishSoeSnapshot(store, {
      soe: record,
      localDatasets: datasets('Local'),
      baselineDatasets: datasets(),
      localAssets: {},
      expectedIndexEtag: first.indexEtag,
      now,
    })).rejects.toBeInstanceOf(SoeConflictError);
    expect((await store.get(`${isolatedNamespace(record.namespace)}/index.json`))!.etag).toBe(remote.indexEtag);

    await expect(publishSoeSnapshot(store, {
      soe: record,
      localDatasets: datasets('Local'),
      baselineDatasets: datasets(),
      localAssets: {},
      expectedIndexEtag: remote.indexEtag,
      now,
    })).rejects.toMatchObject({ conflicts: ['characters.en.json:ethan'] });
  });

  it('publishes a fifth SOE from configuration alone and refuses another bucket or namespace', async () => {
    const store = new MemoryObjectStore(now);
    const fifth = soe([characters, glossary], 'codex-fifth', 'fifth');
    fifth.relationships = { character: 'characters.en.json' };
    const published = await publishSoeSnapshot(store, {
      soe: fifth,
      localDatasets: {
        'characters.en.json': [{ id: 'ada', name: 'Ada' }],
        'glossary.en.json': [{ id: 'term', term: 'Term', definition: 'Meaning' }],
      },
      baselineDatasets: null,
      localAssets: {},
      expectedIndexEtag: null,
      now,
      publicationId: '55555555-5555-4555-8555-555555555555',
    });
    expect(published.generation).toBe(1);
    expect(store.keys().every((key) => key.startsWith(`${isolatedNamespace('fifth')}/`))).toBe(true);
    expect(() => assertSoeTarget(fifth, { bucket: 'codex-caldwell-legacy', namespace: isolatedNamespace('fifth') })).toThrow(/another SOE bucket/);
    expect(() => assertSoeTarget(fifth, { bucket: 'codex-fifth', namespace: isolatedNamespace('caldwell-legacy') })).toThrow(/another SOE namespace/);
    expect(() => assertSoeTarget(fifth, { bucket: 'codex-fifth', namespace: 'fifth' })).toThrow(/isolated prefix/);
  });

  it('reports an existing relationship and blocks a new one', async () => {
    const store = new MemoryObjectStore(now);
    const record = soe(pair);
    const broken = {
      'characters.en.json': [{ id: 'ethan', name: 'Ethan', relatedDocuments: [{ type: 'faction', id: 'missing' }] }],
      'factions.en.json': [{ id: 'house', name: 'House' }],
    };
    const first = await publishSoeSnapshot(store, {
      soe: record,
      localDatasets: broken,
      baselineDatasets: null,
      localAssets: {},
      expectedIndexEtag: null,
      acknowledgedRelationshipIssues: ['characters.en.json:ethan -> faction:missing'],
      now,
      publicationId: '66666666-6666-4666-8666-666666666666',
    });
    expect(first.existingRelationshipIssues).toEqual([]);
    const again = await publishSoeSnapshot(store, {
      soe: record,
      localDatasets: broken,
      baselineDatasets: broken,
      localAssets: {},
      expectedIndexEtag: first.indexEtag,
      now,
    });
    expect(again.unchanged).toBe(true);
    expect(again.existingRelationshipIssues).toEqual(['characters.en.json:ethan -> faction:missing']);
    await expect(publishSoeSnapshot(store, {
      soe: record,
      localDatasets: {
        ...broken,
        'characters.en.json': [{ id: 'ethan', name: 'Ethan', relatedDocuments: [{ type: 'faction', id: 'other' }] }],
      },
      baselineDatasets: broken,
      localAssets: {},
      expectedIndexEtag: first.indexEtag,
      now,
    })).rejects.toThrow(/Unresolved content relationships/);
  });
});
