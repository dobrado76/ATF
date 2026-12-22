import { createHash, randomUUID } from 'node:crypto';
import type { ObjectStore } from '../journal/store.js';
import { isPrecondition } from '../journal/errors.js';

export const SOE_SCHEMA = 'mmg://schemas/soe/1.0.0';
export const ISOLATED_SEGMENT = 'mcc-verify';

export type SoeDatasetDefinition = {
  file: string;
  identityField: string;
  titleField: string;
  kind: 'records' | 'categories';
};

export type SoeSyncSummary = {
  sourceGeneration?: number | null;
  sourcePublicationId?: string | null;
  isolatedGeneration?: number | null;
  isolatedPublicationId?: string | null;
  updatedAt?: string;
};

export type SoeRecord = {
  $schema?: string;
  id: string;
  entityType: 'soe';
  schemaVersion: '1.0.0';
  title: string;
  slug: string;
  description?: string;
  status: 'enabled' | 'disabled';
  siteOrigin: string;
  endpoint: string;
  bucket: string;
  namespace: string;
  localWorkingDirectory?: string;
  ipId?: string;
  projectId?: string;
  assetRoots: string[];
  datasets: SoeDatasetDefinition[];
  relationships?: Record<string, string>;
  sync?: SoeSyncSummary;
  createdAt?: string;
  updatedAt?: string;
};

export type SoeObjectDescriptor = {
  key: string;
  sha256: string;
  bytes: number;
  contentType: string;
};

export type SoeManifest = {
  schemaVersion: 1;
  namespace: string;
  createdAt: string;
  datasets: Record<string, SoeObjectDescriptor>;
  assets: Record<string, SoeObjectDescriptor>;
};

export type SoePublication = {
  schemaVersion: 1;
  namespace: string;
  generation: number;
  publicationId: string;
  publishedAt: string;
  previousPublicationId?: string;
  manifest: SoeObjectDescriptor;
};

export class SoeConflictError extends Error {
  readonly conflicts: string[];

  constructor(message: string, conflicts: string[] = []) {
    super(message);
    this.name = 'SoeConflictError';
    this.conflicts = conflicts;
  }
}

export function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function encodeJson(value: unknown): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(value));
}

export function parseJson(bytes: Uint8Array): unknown {
  return JSON.parse(new TextDecoder().decode(bytes));
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value && typeof value === 'object') {
    const source = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) sorted[key] = sortValue(source[key]);
    return sorted;
  }
  return value;
}

export function validateNamespace(value: string): string {
  if (!/^[a-z0-9][a-z0-9_-]*(\/[a-z0-9][a-z0-9_-]*)*$/.test(value)) {
    throw new Error('SOE namespace must use lowercase path segments without traversal');
  }
  return value;
}

export function isolatedNamespace(namespace: string): string {
  return validateNamespace(`${validateNamespace(namespace)}/${ISOLATED_SEGMENT}`);
}

export function objectKey(namespace: string, hash: string): string {
  return `${namespace}/objects/sha256/${hash}`;
}

export function indexKey(namespace: string): string {
  return `${namespace}/index.json`;
}

export function assertSoeTarget(
  soe: { bucket: string; namespace: string },
  target: { bucket: string; namespace: string },
): void {
  if (soe.bucket !== target.bucket) {
    throw new Error('Refusing to publish into another SOE bucket');
  }
  const isolated = isolatedNamespace(soe.namespace);
  if (target.namespace === isolated) return;
  if (target.namespace === soe.namespace) {
    throw new Error('Refusing to publish outside the isolated prefix');
  }
  throw new Error('Refusing to publish into another SOE namespace');
}

export function validatePublicPath(publicPath: string, assetRoots: string[]): void {
  const roots = assetRoots.map((root) => root.replace(/\/+$/, ''));
  const safe = roots.some((root) => publicPath.startsWith(`${root}/`));
  if (!safe ||
    publicPath.includes('\\') || publicPath.includes('%') || publicPath.includes('//') ||
    /[?#]/.test(publicPath) ||
    // eslint-disable-next-line no-control-regex -- control characters are matched deliberately
    /[\u0000-\u001f\u007f]/.test(publicPath) ||
    publicPath.slice(1).split('/').some((part) => part === '.' || part === '..' || !part)) {
    throw new Error(`Unsafe public content path: ${publicPath}`);
  }
}

export function recordIdentity(record: Record<string, unknown>, definition: SoeDatasetDefinition, index: number): string {
  const primary = record[definition.identityField];
  if (typeof primary === 'string' && primary.trim()) return primary;
  if (typeof primary === 'number' && Number.isFinite(primary)) return String(primary);
  if (typeof record.id === 'string' && record.id.trim()) return record.id;
  if (typeof record.number === 'number') return `number:${record.number}`;
  if (typeof record.group === 'string' && record.group.trim()) return `group:${record.group}`;
  if (typeof record.title === 'string' && record.title.trim()) return `title:${record.title}`;
  return `index:${index}`;
}

export function validateDataset(definition: SoeDatasetDefinition, value: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(value)) throw new Error(`${definition.file} must be an array`);
  return value.map((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`${definition.file}[${index}] must be an object`);
    }
    const record = entry as Record<string, unknown>;
    if (definition.kind === 'categories') {
      if (typeof record.group !== 'string' || !record.group.trim() || !Array.isArray(record.subgroups)) {
        throw new Error(`${definition.file}[${index}]: missing group`);
      }
    } else {
      const identity = record[definition.identityField];
      if (definition.identityField === 'number') {
        if (typeof identity !== 'number' || !Number.isInteger(identity) || identity <= 0) {
          throw new Error(`${definition.file}[${index}]: missing number`);
        }
      } else if (typeof identity !== 'string' || !identity.trim()) {
        throw new Error(`${definition.file}[${index}]: missing ${definition.identityField}`);
      }
      const title = record[definition.titleField];
      if (typeof title !== 'string' || !title.trim()) {
        throw new Error(`${definition.file}[${index}]: missing ${definition.titleField}`);
      }
    }
    return record;
  });
}

export function validateDatasetSet(
  definitions: SoeDatasetDefinition[],
  values: Record<string, unknown>,
): Record<string, Array<Record<string, unknown>>> {
  const expected = definitions.map((definition) => definition.file).sort();
  const actual = Object.keys(values).sort();
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error('A content snapshot must contain exactly the configured datasets');
  }
  return Object.fromEntries(definitions.map((definition) => [definition.file, validateDataset(definition, values[definition.file])]));
}

export function findRelationshipIssues(
  definitions: SoeDatasetDefinition[],
  relationships: Record<string, string>,
  datasets: Record<string, Array<Record<string, unknown>>>,
): string[] {
  const ids = Object.fromEntries(definitions.map((definition) => [
    definition.file,
    new Set(datasets[definition.file]?.map((record, index) => recordIdentity(record, definition, index)) ?? []),
  ]));
  const issues = new Set<string>();
  for (const definition of definitions) {
    for (const record of datasets[definition.file] ?? []) {
      const identity = recordIdentity(record, definition, 0);
      if (record.relatedDocuments !== undefined) {
        if (!Array.isArray(record.relatedDocuments)) {
          issues.add(`${definition.file}:${identity} relatedDocuments`);
        } else {
          for (const reference of record.relatedDocuments) {
            if (!reference || typeof reference !== 'object') {
              issues.add(`${definition.file}:${identity} relatedDocuments`);
              continue;
            }
            const type = (reference as { type?: unknown }).type;
            const id = (reference as { id?: unknown }).id;
            const target = typeof type === 'string' ? relationships[type] : undefined;
            if (typeof type !== 'string' || typeof id !== 'string' || !target || !ids[target]?.has(id)) {
              issues.add(`${definition.file}:${identity} -> ${String(type)}:${String(id)}`);
            }
          }
        }
      }
      if (definition.file === 'technology.en.json' && record.precursors !== undefined) {
        if (!Array.isArray(record.precursors)) {
          issues.add(`${definition.file}:${identity} precursors`);
        } else {
          for (const precursor of record.precursors) {
            if (typeof precursor !== 'string' || !ids[definition.file]?.has(precursor)) {
              issues.add(`${definition.file}:${identity} -> technology:${String(precursor)}`);
            }
          }
        }
      }
    }
  }
  return [...issues].sort();
}

export function applyRecordEdit(
  records: Array<Record<string, unknown>>,
  definition: SoeDatasetDefinition,
  identity: string,
  next: Record<string, unknown>,
  occurrence = 0,
): Array<Record<string, unknown>> {
  let seen = 0;
  const index = records.findIndex((record, recordIndex) => {
    if (recordIdentity(record, definition, recordIndex) !== identity) return false;
    const match = seen === occurrence;
    seen += 1;
    return match;
  });
  if (index < 0) throw new Error('Record was not found');
  if (recordIdentity(next, definition, index) !== identity) throw new Error('The stable id cannot change');
  const copy = records.slice();
  copy[index] = next;
  return copy;
}

export type SoeMergeResult = {
  datasets: Record<string, Array<Record<string, unknown>>>;
  conflicts: string[];
};

export function mergeSoeDatasets(
  definitions: SoeDatasetDefinition[],
  baseline: Record<string, Array<Record<string, unknown>>>,
  local: Record<string, Array<Record<string, unknown>>>,
  remote: Record<string, Array<Record<string, unknown>>>,
): SoeMergeResult {
  const datasets: Record<string, Array<Record<string, unknown>>> = {};
  const conflicts: string[] = [];
  for (const definition of definitions) {
    const base = indexRecords(baseline[definition.file] ?? [], definition);
    const here = indexRecords(local[definition.file] ?? [], definition);
    const there = indexRecords(remote[definition.file] ?? [], definition);
    const order = [...there.keys()];
    for (const id of here.keys()) if (!there.has(id)) order.push(id);
    const merged: Array<Record<string, unknown>> = [];
    for (const id of order) {
      const baseJson = base.has(id) ? canonicalJson(base.get(id)) : null;
      const localJson = here.has(id) ? canonicalJson(here.get(id)) : null;
      const remoteJson = there.has(id) ? canonicalJson(there.get(id)) : null;
      if (localJson === remoteJson) {
        if (here.has(id)) merged.push(here.get(id)!);
        continue;
      }
      if (localJson === baseJson) {
        if (there.has(id)) merged.push(there.get(id)!);
        continue;
      }
      if (remoteJson === baseJson) {
        if (here.has(id)) merged.push(here.get(id)!);
        continue;
      }
      conflicts.push(`${definition.file}:${versionLabel(id)}`);
    }
    datasets[definition.file] = merged;
  }
  return { datasets, conflicts };
}

function versionKey(identity: string, occurrence: number): string {
  return `${identity}\u0000${occurrence}`;
}

function versionLabel(key: string): string {
  const [identity, occurrence] = key.split('\u0000');
  if (!occurrence || occurrence === '0') return identity ?? key;
  return `${identity} #${Number(occurrence) + 1}`;
}

function indexRecords(records: Array<Record<string, unknown>>, definition: SoeDatasetDefinition): Map<string, Record<string, unknown>> {
  const map = new Map<string, Record<string, unknown>>();
  const seen = new Map<string, number>();
  records.forEach((record, index) => {
    const identity = recordIdentity(record, definition, index);
    const occurrence = seen.get(identity) ?? 0;
    seen.set(identity, occurrence + 1);
    map.set(versionKey(identity, occurrence), record);
  });
  return map;
}

export function parseSoeRecord(value: unknown): SoeRecord | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Partial<SoeRecord>;
  if (record.entityType !== 'soe' || typeof record.id !== 'string' || typeof record.title !== 'string') return null;
  if (!Array.isArray(record.datasets) || typeof record.bucket !== 'string' || typeof record.namespace !== 'string') return null;
  return record as SoeRecord;
}

export function contentTypeForPath(publicPath: string): string {
  const lower = publicPath.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'text/html; charset=utf-8';
  return 'application/octet-stream';
}

export type SoePublishInput = {
  soe: Pick<SoeRecord, 'bucket' | 'namespace' | 'datasets' | 'assetRoots'> & { relationships?: Record<string, string> };
  localDatasets: Record<string, Array<Record<string, unknown>>>;
  baselineDatasets: Record<string, Array<Record<string, unknown>>> | null;
  localAssets: Record<string, { bytes: Uint8Array; contentType: string }>;
  removedAssets?: string[];
  expectedIndexEtag: string | null;
  acknowledgedRelationshipIssues?: string[];
  now?: () => Date;
  publicationId?: string;
};

export type SoePublishResult = {
  unchanged: boolean;
  uploadedObjects: number;
  uploadedBytes: number;
  reusedObjects: number;
  examinedDatasets: number;
  changedDatasets: string[];
  generation: number | null;
  publicationId: string | null;
  indexEtag: string | null;
  existingRelationshipIssues: string[];
  introducedRelationshipIssues: string[];
};

const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';

export async function publishSoeSnapshot(store: ObjectStore, input: SoePublishInput): Promise<SoePublishResult> {
  const namespace = isolatedNamespace(input.soe.namespace);
  assertSoeTarget(input.soe, { bucket: input.soe.bucket, namespace });
  const definitions = input.soe.datasets;
  const relationships = input.soe.relationships ?? {};
  const remote = await readPublication(store, namespace);
  if (input.expectedIndexEtag !== (remote?.etag ?? null)) {
    throw new SoeConflictError('The published snapshot changed');
  }
  const remoteDatasets = remote ? datasetsFromManifest(remote.manifest, remote.objects) : {};
  if (remote) {
    const remoteNames = Object.keys(remote.manifest.datasets).sort();
    const expectedNames = definitions.map((definition) => definition.file).sort();
    if (JSON.stringify(remoteNames) !== JSON.stringify(expectedNames)) {
      throw new Error('The published manifest datasets do not match this SOE configuration');
    }
  }
  let nextDatasets = input.localDatasets;
  if (remote && input.baselineDatasets) {
    const merged = mergeSoeDatasets(definitions, input.baselineDatasets, input.localDatasets, remoteDatasets);
    if (merged.conflicts.length) {
      throw new SoeConflictError('Overlapping edits were left untouched', merged.conflicts);
    }
    nextDatasets = merged.datasets;
  } else if (remote && !input.baselineDatasets) {
    const same = definitions.every((definition) =>
      canonicalJson(input.localDatasets[definition.file] ?? []) === canonicalJson(remoteDatasets[definition.file] ?? []));
    if (!same) throw new SoeConflictError('Refresh before publishing; there is no baseline to merge against');
  }
  const validated = validateDatasetSet(definitions, nextDatasets);
  const remoteIssues = remote ? findRelationshipIssues(definitions, relationships, remoteDatasets) : [];
  const issues = findRelationshipIssues(definitions, relationships, validated);
  const existing = issues.filter((issue) => remoteIssues.includes(issue));
  const introduced = issues.filter((issue) => !remoteIssues.includes(issue));
  const acknowledged = new Set(input.acknowledgedRelationshipIssues ?? []);
  const blocking = introduced.filter((issue) => !acknowledged.has(issue));
  if (blocking.length) throw new Error(`Unresolved content relationships:\n${blocking.join('\n')}`);

  const changedDatasets: string[] = [];
  const datasetBytes = new Map<string, Uint8Array>();
  for (const definition of definitions) {
    const remoteValue = remoteDatasets[definition.file];
    if (remoteValue && canonicalJson(remoteValue) === canonicalJson(validated[definition.file])) continue;
    changedDatasets.push(definition.file);
    datasetBytes.set(definition.file, encodeJson(validated[definition.file]));
  }
  for (const publicPath of Object.keys(input.localAssets)) validatePublicPath(publicPath, input.soe.assetRoots);
  for (const publicPath of input.removedAssets ?? []) validatePublicPath(publicPath, input.soe.assetRoots);
  const nextAssets: Record<string, SoeObjectDescriptor> = { ...(remote?.manifest.assets ?? {}) };
  for (const publicPath of input.removedAssets ?? []) delete nextAssets[publicPath];
  const assetUploads: Array<{ publicPath: string; bytes: Uint8Array; contentType: string }> = [];
  for (const [publicPath, asset] of Object.entries(input.localAssets)) {
    const hash = sha256(asset.bytes);
    const current = nextAssets[publicPath];
    if (current?.sha256 === hash && current.bytes === asset.bytes.byteLength) continue;
    assetUploads.push({ publicPath, bytes: asset.bytes, contentType: asset.contentType });
  }
  const examinedDatasets = definitions.length;
  if (!changedDatasets.length && !assetUploads.length && !(input.removedAssets ?? []).length && remote) {
    return {
      unchanged: true,
      uploadedObjects: 0,
      uploadedBytes: 0,
      reusedObjects: examinedDatasets + Object.keys(nextAssets).length,
      examinedDatasets,
      changedDatasets: [],
      generation: remote.publication.generation,
      publicationId: remote.publication.publicationId,
      indexEtag: remote.etag,
      existingRelationshipIssues: existing,
      introducedRelationshipIssues: introduced,
    };
  }

  let uploadedObjects = 0;
  let uploadedBytes = 0;
  let reusedObjects = 0;
  const manifest: SoeManifest = {
    schemaVersion: 1,
    namespace,
    createdAt: (input.now ?? (() => new Date()))().toISOString(),
    datasets: {},
    assets: nextAssets,
  };
  for (const definition of definitions) {
    const bytes = datasetBytes.get(definition.file);
    if (!bytes) {
      const descriptor = remote?.manifest.datasets[definition.file];
      if (!descriptor) throw new Error(`Missing published dataset ${definition.file}`);
      manifest.datasets[definition.file] = descriptor;
      reusedObjects += 1;
      continue;
    }
    const descriptor = await uploadImmutable(store, namespace, bytes, 'application/json');
    manifest.datasets[definition.file] = descriptor.descriptor;
    if (descriptor.uploaded) {
      uploadedObjects += 1;
      uploadedBytes += bytes.byteLength;
    } else reusedObjects += 1;
  }
  for (const asset of assetUploads) {
    const descriptor = await uploadImmutable(store, namespace, asset.bytes, asset.contentType);
    manifest.assets[asset.publicPath] = descriptor.descriptor;
    if (descriptor.uploaded) {
      uploadedObjects += 1;
      uploadedBytes += asset.bytes.byteLength;
    } else reusedObjects += 1;
  }
  const manifestBytes = encodeJson(manifest);
  const manifestDescriptor = await uploadImmutable(store, namespace, manifestBytes, 'application/json');
  if (manifestDescriptor.uploaded) {
    uploadedObjects += 1;
    uploadedBytes += manifestBytes.byteLength;
  }
  const committed = await commitIndex(store, namespace, manifestDescriptor.descriptor, remote?.publication, input);
  return {
    unchanged: false,
    uploadedObjects,
    uploadedBytes,
    reusedObjects,
    examinedDatasets,
    changedDatasets,
    generation: committed.publication.generation,
    publicationId: committed.publication.publicationId,
    indexEtag: committed.indexEtag,
    existingRelationshipIssues: existing,
    introducedRelationshipIssues: introduced,
  };
}

async function uploadImmutable(
  store: ObjectStore,
  namespace: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<{ descriptor: SoeObjectDescriptor; uploaded: boolean }> {
  const hash = sha256(bytes);
  const key = objectKey(namespace, hash);
  const existing = await store.get(key);
  if (existing && sha256(existing.bytes) === hash && existing.bytes.byteLength === bytes.byteLength) {
    return { uploaded: false, descriptor: { key, sha256: hash, bytes: bytes.byteLength, contentType } };
  }
  try {
    await store.put(key, bytes, { contentType, cacheControl: IMMUTABLE_CACHE, ifNoneMatch: '*' });
  } catch (error) {
    if (!isPrecondition(error)) throw error;
  }
  const verified = await store.get(key);
  if (!verified || sha256(verified.bytes) !== hash || verified.bytes.byteLength !== bytes.byteLength) {
    throw new Error('Content integrity verification failed');
  }
  return { uploaded: !existing, descriptor: { key, sha256: hash, bytes: bytes.byteLength, contentType } };
}

async function commitIndex(
  store: ObjectStore,
  namespace: string,
  manifest: SoeObjectDescriptor,
  previous: SoePublication | undefined,
  input: SoePublishInput,
): Promise<{ publication: SoePublication; indexEtag: string }> {
  const now = (input.now ?? (() => new Date()))();
  const publication: SoePublication = {
    schemaVersion: 1,
    namespace,
    generation: (previous?.generation ?? 0) + 1,
    publicationId: input.publicationId ?? randomUUID(),
    publishedAt: now.toISOString(),
    ...(previous ? { previousPublicationId: previous.publicationId } : {}),
    manifest,
  };
  const bytes = encodeJson(publication);
  const historyKey = `${namespace}/publications/${publication.publicationId}.json`;
  await store.put(historyKey, bytes, { contentType: 'application/json', cacheControl: IMMUTABLE_CACHE, ifNoneMatch: '*' });
  const history = await store.get(historyKey);
  if (!history || sha256(history.bytes) !== sha256(bytes)) throw new Error('Publication history verification failed');
  const key = indexKey(namespace);
  const written = await store.put(key, bytes, {
    contentType: 'application/json',
    cacheControl: 'no-cache',
    ...(input.expectedIndexEtag === null ? { ifNoneMatch: '*' as const } : { ifMatch: input.expectedIndexEtag }),
  });
  const committed = await store.get(key);
  if (!committed || committed.etag !== written.etag || sha256(committed.bytes) !== sha256(bytes)) {
    throw new Error('Active publication changed during confirmation');
  }
  return { publication, indexEtag: written.etag };
}

type LoadedPublication = {
  etag: string;
  publication: SoePublication;
  manifest: SoeManifest;
  objects: Map<string, Uint8Array>;
};

async function readPublication(store: ObjectStore, namespace: string): Promise<LoadedPublication | null> {
  const index = await store.get(indexKey(namespace));
  if (!index) return null;
  const publication = parsePublication(namespace, parseJson(index.bytes));
  const manifestObject = await store.get(publication.manifest.key);
  if (!manifestObject || sha256(manifestObject.bytes) !== publication.manifest.sha256) {
    throw new Error('Content integrity verification failed');
  }
  const manifest = parseManifest(namespace, parseJson(manifestObject.bytes));
  const objects = new Map<string, Uint8Array>();
  for (const descriptor of Object.values(manifest.datasets)) {
    const object = await store.get(descriptor.key);
    if (!object || sha256(object.bytes) !== descriptor.sha256 || object.bytes.byteLength !== descriptor.bytes) {
      throw new Error('Content integrity verification failed');
    }
    objects.set(descriptor.key, object.bytes);
  }
  return { etag: index.etag, publication, manifest, objects };
}

function datasetsFromManifest(manifest: SoeManifest, objects: Map<string, Uint8Array>): Record<string, Array<Record<string, unknown>>> {
  return Object.fromEntries(Object.entries(manifest.datasets).map(([file, descriptor]) => {
    const parsed = parseJson(objects.get(descriptor.key)!);
    if (!Array.isArray(parsed)) throw new Error(`${file} must be an array`);
    return [file, parsed as Array<Record<string, unknown>>];
  }));
}

function parseManifest(namespace: string, value: unknown): SoeManifest {
  if (!value || typeof value !== 'object') throw new Error('Manifest is invalid');
  const manifest = value as SoeManifest;
  if (manifest.schemaVersion !== 1 || manifest.namespace !== namespace) throw new Error('Manifest namespace mismatch');
  return manifest;
}

function parsePublication(namespace: string, value: unknown): SoePublication {
  if (!value || typeof value !== 'object') throw new Error('Publication is invalid');
  const publication = value as SoePublication;
  if (publication.schemaVersion !== 1 || publication.namespace !== namespace) throw new Error('Publication namespace mismatch');
  if (publication.manifest.key !== objectKey(namespace, publication.manifest.sha256)) {
    throw new Error('Content descriptor is not a namespace-isolated content-addressed key');
  }
  return publication;
}

export async function readSoeSnapshot(store: ObjectStore, namespace: string): Promise<{
  etag: string;
  publication: SoePublication;
  manifest: SoeManifest;
  datasets: Record<string, Array<Record<string, unknown>>>;
} | null> {
  const loaded = await readPublication(store, validateNamespace(namespace));
  if (!loaded) return null;
  return {
    etag: loaded.etag,
    publication: loaded.publication,
    manifest: loaded.manifest,
    datasets: datasetsFromManifest(loaded.manifest, loaded.objects),
  };
}

export function datasetDefinitionsMatch(soe: SoeRecord, names: string[]): boolean {
  return JSON.stringify(soe.datasets.map((definition) => definition.file).sort()) === JSON.stringify([...names].sort());
}
