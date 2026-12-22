import fs from 'node:fs';
import path from 'node:path';
import { generateEntityId } from '@mmg/schemas';
import {
  SEEDED_SOES,
  SoeConflictError,
  applyRecordEdit,
  contentTypeForPath,
  definitionForFile,
  findRelationshipIssues,
  isolatedNamespace,
  libraryFileSlug,
  mergeSoeDatasets,
  publishSoeSnapshot,
  readSoeSnapshot,
  recordIdentity,
  seedRecord,
  type ObjectStore,
  type SoeRecord,
} from '@mmg/domain';
import {
  assetPath,
  datasetPath,
  listAssetFiles,
  listSoeRecords,
  publicPathForAsset,
  readBaseline,
  readDataset,
  readSoeRecord,
  sameRecords,
  writeBaseline,
  writeDataset,
  writeSoeRecord,
  type SoeBaseline,
} from './soeFiles.js';
import { renameSyncWithRetry } from '@mmg/domain';

export type SoeStoreFactory = (input: {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}) => ObjectStore;

export class SoeService {
  constructor(private readonly options: {
    root: () => string | null;
    adminSecrets: () => { accessKeyId: string; secretAccessKey: string } | null;
    createStore: SoeStoreFactory;
    now?: () => Date;
    seed?: boolean;
  }) {}

  list() {
    const root = this.root();
    this.ensureSeeded(root);
    return listSoeRecords(root).map((record) => this.summary(record));
  }

  section(id: string, file: string) {
    const root = this.root();
    const record = this.require(root, id);
    const definition = record.datasets.find((item) => item.file === file);
    if (!definition) return { ok: false as const, message: 'That section is not in this SOE.' };
    const loaded = readDataset(root, record.slug, file);
    return {
      ok: true as const,
      file,
      identityField: definition.identityField,
      titleField: definition.titleField,
      kind: definition.kind,
      sha256: loaded?.sha256 ?? '',
      records: loaded?.records ?? [],
    };
  }

  saveRecord(input: { id: string; file: string; identity: string; record: Record<string, unknown>; expectedSha: string; occurrence?: number }) {
    return this.mutate(input.id, input.file, input.expectedSha, (records, definition) =>
      applyRecordEdit(records, definition, input.identity, input.record, input.occurrence ?? 0));
  }

  createRecord(input: { id: string; file: string; record: Record<string, unknown>; expectedSha: string }) {
    return this.mutate(input.id, input.file, input.expectedSha, (records, definition) => {
      const identity = recordIdentity(input.record, definition, records.length);
      if (identity.startsWith('index:') || identity.startsWith('title:') || identity.startsWith('group:') || identity.startsWith('number:')) {
        throw new Error(`Enter ${definition.identityField} before saving this new record.`);
      }
      return [...records, input.record];
    });
  }

  deleteRecord(input: { id: string; file: string; identity: string; expectedSha: string; occurrence?: number }) {
    return this.mutate(input.id, input.file, input.expectedSha, (records, definition) => {
      const occurrence = input.occurrence ?? 0;
      let seen = 0;
      const index = records.findIndex((record, recordIndex) => {
        if (recordIdentity(record, definition, recordIndex) !== input.identity) return false;
        const match = seen === occurrence;
        seen += 1;
        return match;
      });
      if (index < 0) throw new Error('Record was not found');
      const next = records.slice();
      next.splice(index, 1);
      return next;
    });
  }

  importAsset(input: { id: string; publicPath: string; bytes: Uint8Array }) {
    const root = this.root();
    const record = this.require(root, input.id);
    const target = assetPath(root, record.slug, input.publicPath, record.assetRoots);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const temp = `${target}.${process.pid}.tmp`;
    fs.writeFileSync(temp, input.bytes);
    renameSyncWithRetry(temp, target);
    return { ok: true as const, publicPath: input.publicPath, absolutePath: target };
  }

  assets(id: string) {
    const root = this.root();
    const record = this.require(root, id);
    const baseline = readBaseline(root, record.slug);
    const cached = new Map(listAssetFiles(root, record.slug).map((absolute) => [publicPathForAsset(root, record.slug, absolute), absolute]));
    const paths = new Set<string>([...cached.keys(), ...Object.keys(baseline.sourceAssets ?? {})]);
    return {
      ok: true as const,
      assets: [...paths].sort().map((publicPath) => {
        const absolute = cached.get(publicPath) ?? null;
        return {
          publicPath,
          absolutePath: absolute,
          cached: Boolean(absolute),
          bytes: absolute ? fs.statSync(absolute).size : baseline.sourceAssets?.[publicPath]?.bytes ?? null,
        };
      }),
    };
  }

  async materializeAsset(id: string, publicPath: string) {
    const root = this.root();
    const record = this.require(root, id);
    const target = assetPath(root, record.slug, publicPath, record.assetRoots);
    if (fs.existsSync(target)) return { ok: true as const, absolutePath: target, publicPath };
    const baseline = readBaseline(root, record.slug);
    const descriptor = baseline.sourceAssets?.[publicPath];
    if (!descriptor) return { ok: false as const, message: 'That file is not in the published snapshot.' };
    const store = this.storeFor(record);
    const object = await store.get(descriptor.key);
    if (!object) return { ok: false as const, message: 'The published file could not be read.' };
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, object.bytes);
    return { ok: true as const, absolutePath: target, publicPath };
  }

  async refresh(id: string) {
    try {
      return await this.refreshFromBucket(id);
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : 'Refresh failed' };
    }
  }

  private async refreshFromBucket(id: string) {
    const root = this.root();
    const record = this.require(root, id);
    const store = this.storeFor(record);
    const snapshot = await readSoeSnapshot(store, record.namespace);
    if (!snapshot) return { ok: false as const, message: `No index at ${record.namespace}/index.json in bucket ${record.bucket}.` };
    const expected = record.datasets.map((definition) => definition.file).sort();
    const actual = Object.keys(snapshot.manifest.datasets).sort();
    if (JSON.stringify(expected) !== JSON.stringify(actual)) {
      return { ok: false as const, message: `Published datasets differ from this SOE: ${actual.join(', ')}` };
    }
    const baseline = readBaseline(root, record.slug);
    const source = baseline.sourceDatasets ?? {};
    const conflicts: string[] = [];
    const nextSource = { ...source };
    for (const definition of record.datasets) {
      const remote = snapshot.datasets[definition.file] ?? [];
      const local = readDataset(root, record.slug, definition.file)?.records;
      const base = source[definition.file];
      if (!local || !base || sameRecords(local, base)) {
        writeDataset(root, record.slug, definition.file, remote);
        nextSource[definition.file] = remote;
        continue;
      }
      const merged = mergeSoeDatasets([definition], { [definition.file]: base }, { [definition.file]: local }, { [definition.file]: remote });
      if (merged.conflicts.length) {
        conflicts.push(...merged.conflicts);
        continue;
      }
      writeDataset(root, record.slug, definition.file, merged.datasets[definition.file] ?? []);
      nextSource[definition.file] = remote;
    }
    const issues = findRelationshipIssues(record.datasets, record.relationships ?? {}, snapshot.datasets);
    const next: SoeBaseline = {
      ...baseline,
      sourceEtag: snapshot.etag,
      sourceGeneration: snapshot.publication.generation,
      sourcePublicationId: snapshot.publication.publicationId,
      sourceDatasets: nextSource,
      sourceAssets: snapshot.manifest.assets,
      sourceIssues: issues,
    };
    writeBaseline(root, record.slug, next);
    this.writeSync(root, record, {
      sourceGeneration: snapshot.publication.generation,
      sourcePublicationId: snapshot.publication.publicationId,
    });
    return {
      ok: true as const,
      message: conflicts.length
        ? `Loaded generation ${snapshot.publication.generation}. ${conflicts.length} overlapping edit${conflicts.length === 1 ? '' : 's'} stayed in the working copy.`
        : `Loaded generation ${snapshot.publication.generation}.`,
      conflicts,
      generation: snapshot.publication.generation,
      siteOrigin: record.siteOrigin,
    };
  }

  async publish(id: string) {
    const root = this.root();
    const record = this.require(root, id);
    const baseline = readBaseline(root, record.slug);
    const localDatasets = Object.fromEntries(record.datasets.map((definition) => {
      const loaded = readDataset(root, record.slug, definition.file);
      return [definition.file, loaded?.records ?? []];
    }));
    const localAssets: Record<string, { bytes: Uint8Array; contentType: string }> = {};
    for (const absolute of listAssetFiles(root, record.slug)) {
      const publicPath = publicPathForAsset(root, record.slug, absolute);
      localAssets[publicPath] = {
        bytes: new Uint8Array(fs.readFileSync(absolute)),
        contentType: contentTypeForPath(publicPath),
      };
    }
    const store = this.storeFor(record);
    try {
      const result = await publishSoeSnapshot(store, {
        soe: record,
        localDatasets,
        baselineDatasets: baseline.publishedDatasets ?? null,
        localAssets,
        expectedIndexEtag: baseline.publishedEtag ?? null,
        now: this.options.now,
      });
      const isolated = isolatedNamespace(record.namespace);
      const committed = result.unchanged ? null : await readSoeSnapshot(store, isolated);
      writeBaseline(root, record.slug, {
        ...baseline,
        publishedEtag: result.indexEtag,
        publishedGeneration: result.generation,
        publishedPublicationId: result.publicationId,
        publishedDatasets: committed?.datasets ?? baseline.publishedDatasets ?? localDatasets,
      });
      this.writeSync(root, record, { isolatedGeneration: result.generation, isolatedPublicationId: result.publicationId });
      const site = record.siteOrigin.replace(/\/$/, '');
      return {
        ok: true as const,
        message: result.unchanged
          ? 'Nothing changed. No objects were uploaded.'
          : `Isolated generation ${result.generation} is stored under ${isolated}. The live index was not replaced.`,
        unchanged: result.unchanged,
        examinedDatasets: result.examinedDatasets,
        changedDatasets: result.changedDatasets,
        uploadedObjects: result.uploadedObjects,
        uploadedBytes: result.uploadedBytes,
        reusedObjects: result.reusedObjects,
        existingRelationshipIssues: result.existingRelationshipIssues,
        introducedRelationshipIssues: result.introducedRelationshipIssues,
        generation: result.generation,
        siteOrigin: site,
      };
    } catch (error) {
      if (error instanceof SoeConflictError) {
        return { ok: false as const, message: error.message, conflicts: error.conflicts };
      }
      return { ok: false as const, message: error instanceof Error ? error.message : 'Publish failed' };
    }
  }

  config(id: string) {
    const root = this.root();
    const record = this.require(root, id);
    return { ok: true as const, config: this.toConfig(root, record) };
  }

  saveConfig(input: {
    id: string;
    title: string;
    status: 'enabled' | 'disabled';
    siteOrigin: string;
    endpoint: string;
    bucket: string;
    namespace: string;
    assetRoots: string[];
    datasets: Array<{ file: string; identityField: string; titleField: string; kind: 'records' | 'categories' }>;
    relationships: Record<string, string>;
  }) {
    const root = this.root();
    const current = this.require(root, input.id);
    const title = input.title.trim();
    if (!title) return { ok: false as const, message: 'Enter a name.' };
    const bucket = input.bucket.trim();
    const namespace = input.namespace.trim();
    if (!bucket || !namespace) return { ok: false as const, message: 'Enter a bucket and a namespace.' };
    const datasets = normalizeDatasets(input.datasets);
    if (!datasets.ok) return datasets;
    const assetRoots = input.assetRoots.map((item) => item.trim()).filter(Boolean);
    if (!assetRoots.length || assetRoots.some((item) => !/^\/[a-z0-9-]+$/.test(item))) {
      return { ok: false as const, message: 'Each asset root is a path such as /images.' };
    }
    const relationships = Object.fromEntries(
      Object.entries(input.relationships)
        .map(([type, file]) => [type.trim(), file.trim()] as const)
        .filter(([type, file]) => type && file),
    );
    const now = (this.options.now ?? (() => new Date()))().toISOString();
    const next: SoeRecord = {
      ...current,
      title,
      status: input.status === 'disabled' ? 'disabled' : 'enabled',
      siteOrigin: input.siteOrigin.trim(),
      endpoint: input.endpoint.trim(),
      bucket,
      namespace,
      assetRoots,
      datasets: datasets.datasets,
      relationships,
      updatedAt: now,
    };
    const saved = writeSoeRecord(root, next);
    if (!saved.ok) return saved;
    return { ok: true as const, config: this.toConfig(root, next) };
  }

  async test(id: string) {
    try {
      const root = this.root();
      const record = this.require(root, id);
      const store = this.storeFor(record);
      const snapshot = await readSoeSnapshot(store, record.namespace);
      if (!snapshot) {
        return {
          ok: false as const,
          message: `No index at ${record.namespace}/index.json in bucket ${record.bucket}.`,
        };
      }
      const published = Object.keys(snapshot.datasets).sort().map((file) => ({
        file,
        records: snapshot.datasets[file]?.length ?? 0,
      }));
      const configured = new Set(record.datasets.map((definition) => definition.file));
      const publishedNames = new Set(published.map((item) => item.file));
      const missingFromPublication = record.datasets.map((definition) => definition.file).filter((file) => !publishedNames.has(file));
      const missingFromConfiguration = published.map((item) => item.file).filter((file) => !configured.has(file));
      const total = published.reduce((sum, item) => sum + item.records, 0);
      const aligned = missingFromPublication.length === 0 && missingFromConfiguration.length === 0;
      return {
        ok: true as const,
        aligned,
        message: aligned
          ? `Generation ${snapshot.publication.generation} has ${total} records across ${published.length} datasets.`
          : `Generation ${snapshot.publication.generation} is in the bucket. Its dataset list does not match this Codex, so Load leaves the working copy unchanged.`,
        generation: snapshot.publication.generation,
        published,
        missingFromPublication,
        missingFromConfiguration,
        suggested: published.map((item) => definitionForFile(item.file)),
      };
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : 'The connection test failed.' };
    }
  }

  create(input: { title: string; bucket: string; namespace: string; siteOrigin: string; endpoint: string; files: string[] }) {
    const root = this.root();
    const title = input.title.trim();
    if (!title) return { ok: false as const, message: 'Enter a name.' };
    const files = input.files.map((file) => file.trim()).filter(Boolean);
    if (!files.length) return { ok: false as const, message: 'Name at least one dataset file.' };
    const now = (this.options.now ?? (() => new Date()))().toISOString();
    const slug = uniqueSlug(root, libraryFileSlug(title, 'soe'));
    const record: SoeRecord = {
      $schema: 'mmg://schemas/soe/1.0.0',
      id: generateEntityId('SOE'),
      entityType: 'soe',
      schemaVersion: '1.0.0',
      title,
      slug,
      status: 'enabled',
      siteOrigin: input.siteOrigin.trim(),
      endpoint: input.endpoint.trim(),
      bucket: input.bucket.trim(),
      namespace: input.namespace.trim(),
      localWorkingDirectory: `soes/${slug}/datasets`,
      assetRoots: ['/docs', '/pdfs', '/images', '/covers', '/assets'],
      datasets: files.map((file) => definitionForFile(file)),
      createdAt: now,
      updatedAt: now,
    };
    const saved = writeSoeRecord(root, record);
    if (!saved.ok) return saved;
    return { ok: true as const, soe: this.summary(record) };
  }

  private mutate(
    id: string,
    file: string,
    expectedSha: string,
    change: (records: Array<Record<string, unknown>>, definition: SoeRecord['datasets'][number]) => Array<Record<string, unknown>>,
  ) {
    const root = this.root();
    const record = this.require(root, id);
    const definition = record.datasets.find((item) => item.file === file);
    if (!definition) return { ok: false as const, message: 'That section is not in this SOE.' };
    const loaded = readDataset(root, record.slug, file);
    const currentSha = loaded?.sha256 ?? '';
    if (expectedSha !== currentSha) {
      return { ok: false as const, message: 'This dataset changed on disk. Reload it before saving. Neither copy was discarded.' };
    }
    try {
      const records = change(loaded?.records ?? [], definition);
      const written = writeDataset(root, record.slug, file, records, expectedSha);
      if (!written.ok) return written;
      return { ok: true as const, sha256: written.sha256, records };
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : 'The record could not be saved' };
    }
  }

  private writeSync(root: string, record: SoeRecord, patch: NonNullable<SoeRecord['sync']>): void {
    const current = readSoeRecord(root, record.id) ?? record;
    writeSoeRecord(root, {
      ...current,
      sync: { ...current.sync, ...patch, updatedAt: (this.options.now ?? (() => new Date()))().toISOString() },
      updatedAt: (this.options.now ?? (() => new Date()))().toISOString(),
    });
  }

  private storeFor(record: SoeRecord): ObjectStore {
    const secrets = this.options.adminSecrets();
    if (!secrets) throw new Error('Save the admin R2 key on a blog first. Every SOE uses that same key.');
    if (!record.endpoint || !record.bucket) throw new Error('This SOE needs an endpoint and a bucket.');
    return this.options.createStore({
      endpoint: record.endpoint,
      bucket: record.bucket,
      accessKeyId: secrets.accessKeyId,
      secretAccessKey: secrets.secretAccessKey,
    });
  }

  private toConfig(root: string, record: SoeRecord) {
    return {
      id: record.id,
      title: record.title,
      slug: record.slug,
      status: record.status,
      siteOrigin: record.siteOrigin,
      endpoint: record.endpoint,
      bucket: record.bucket,
      namespace: record.namespace,
      assetRoots: record.assetRoots,
      datasets: record.datasets.map((definition) => {
        const loaded = readDataset(root, record.slug, definition.file);
        return {
          ...definition,
          localRecords: loaded ? loaded.records.length : null,
        };
      }),
      relationships: record.relationships ?? {},
      sourceGeneration: record.sync?.sourceGeneration ?? null,
      isolatedGeneration: record.sync?.isolatedGeneration ?? null,
    };
  }

  private summary(record: SoeRecord) {
    return {
      id: record.id,
      title: record.title,
      slug: record.slug,
      description: record.description ?? '',
      siteOrigin: record.siteOrigin,
      endpoint: record.endpoint,
      bucket: record.bucket,
      namespace: record.namespace,
      datasetFiles: record.datasets.map((definition) => definition.file),
      sourceGeneration: record.sync?.sourceGeneration ?? null,
      isolatedGeneration: record.sync?.isolatedGeneration ?? null,
    };
  }

  private ensureSeeded(root: string): void {
    if (this.options.seed === false) return;
    if (listSoeRecords(root).length > 0) return;
    const now = (this.options.now ?? (() => new Date()))().toISOString();
    for (const seed of SEEDED_SOES) writeSoeRecord(root, seedRecord(seed, now));
  }

  private require(root: string, id: string): SoeRecord {
    const record = readSoeRecord(root, id);
    if (!record) throw new Error('That SOE is not in the open library.');
    return record;
  }

  private root(): string {
    const root = this.options.root();
    if (!root) throw new Error('Open a library first.');
    return root;
  }
}

function normalizeDatasets(input: Array<{ file: string; identityField: string; titleField: string; kind: string }>) {
  const datasets = input.map((item) => {
    const file = item.file.trim();
    const fallback = file ? definitionForFile(file) : null;
    return {
      file,
      identityField: item.identityField.trim() || fallback?.identityField || 'id',
      titleField: item.titleField.trim() || fallback?.titleField || 'title',
      kind: item.kind === 'categories' ? 'categories' as const : 'records' as const,
    };
  }).filter((item) => item.file);
  if (!datasets.length) return { ok: false as const, message: 'Name at least one dataset file.' };
  const seen = new Set<string>();
  for (const item of datasets) {
    if (seen.has(item.file)) return { ok: false as const, message: `${item.file} is listed twice.` };
    seen.add(item.file);
  }
  return { ok: true as const, datasets };
}

function uniqueSlug(root: string, base: string): string {
  const used = new Set(listSoeRecords(root).map((record) => record.slug));
  if (!used.has(base)) return base;
  let index = 2;
  while (used.has(`${base}-${index}`)) index += 1;
  return `${base}-${index}`;
}

export function datasetFile(root: string, record: SoeRecord, file: string): string {
  return datasetPath(root, record.slug, file);
}
