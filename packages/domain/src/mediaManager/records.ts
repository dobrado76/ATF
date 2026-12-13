import fs from 'node:fs';
import path from 'node:path';
import { newId, writeAtomic } from '../wiki/paths.js';
import type {
  MediaCollection,
  MediaManagerStore,
  MediaSmartRule,
  UniversalMediaAsset,
} from './types.js';
import { MEDIA_MANAGER_SCHEMA, MEDIA_MANAGER_SCHEMA_VERSION } from './types.js';

export function mediaManagerRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'media', 'manager');
}

function storePath(libraryRoot: string): string {
  return path.join(mediaManagerRoot(libraryRoot), 'registry.json');
}

export function emptyMediaManagerStore(libraryId: string, now = new Date().toISOString()): MediaManagerStore {
  return {
    schema: MEDIA_MANAGER_SCHEMA,
    schemaVersion: MEDIA_MANAGER_SCHEMA_VERSION,
    libraryId,
    assets: [],
    collections: defaultCollections(now),
    updatedAt: now,
  };
}

export function defaultCollections(now = new Date().toISOString()): MediaCollection[] {
  const base = (systemKey: MediaCollection['systemKey'], title: string, smartRule: MediaSmartRule): MediaCollection => ({
    id: newId('mcol'),
    title,
    kind: 'system',
    assetIds: [],
    smartRule,
    systemKey,
    createdAt: now,
    updatedAt: now,
  });
  return [
    base('screenshots', 'Screenshots', { screenshotOnly: true }),
    base('generated', 'Generated media', { origin: 'generated' }),
    base('favourites', 'Favourites', { favouriteOnly: true }),
    base('unreviewed', 'Unreviewed', { unreviewedOnly: true }),
    base('recent', 'Recent', {}),
  ];
}

function isStore(value: unknown): value is MediaManagerStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as MediaManagerStore;
  return row.schema === MEDIA_MANAGER_SCHEMA && Array.isArray(row.assets) && Array.isArray(row.collections);
}

export function readMediaManagerStore(libraryRoot: string, libraryId: string, now = new Date().toISOString()): MediaManagerStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyMediaManagerStore(libraryId, now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyMediaManagerStore(libraryId, now);
    const collections = parsed.collections.length ? parsed.collections : defaultCollections(now);
    return {
      ...parsed,
      libraryId: parsed.libraryId || libraryId,
      schemaVersion: MEDIA_MANAGER_SCHEMA_VERSION,
      assets: parsed.assets.filter((item) => item && typeof item.id === 'string'),
      collections,
    };
  } catch {
    return emptyMediaManagerStore(libraryId, now);
  }
}

export function writeMediaManagerStore(libraryRoot: string, store: MediaManagerStore): void {
  fs.mkdirSync(mediaManagerRoot(libraryRoot), { recursive: true });
  writeAtomic(
    storePath(libraryRoot),
    Buffer.from(`${JSON.stringify({
      ...store,
      schema: MEDIA_MANAGER_SCHEMA,
      schemaVersion: MEDIA_MANAGER_SCHEMA_VERSION,
    }, null, 2)}\n`, 'utf8'),
  );
}

export function upsertMediaAsset(store: MediaManagerStore, asset: UniversalMediaAsset, now: string): MediaManagerStore {
  const others = store.assets.filter((item) => item.id !== asset.id);
  // Also drop any row that maps to the same source record to avoid duplicates after sync.
  const filtered = others.filter((item) => !(
    asset.sourceSystem
    && asset.sourceRecordId
    && item.sourceSystem === asset.sourceSystem
    && item.sourceRecordId === asset.sourceRecordId
    && item.id !== asset.id
  ));
  return {
    ...store,
    assets: [asset, ...filtered].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    updatedAt: now,
  };
}

export function getMediaAsset(store: MediaManagerStore, id: string): UniversalMediaAsset | undefined {
  const clean = id.trim().replace(/^media-asset:/i, '');
  if (!clean) return undefined;
  const normalizedPath = clean.replaceAll('\\', '/');
  return store.assets.find((item) => item.id === clean)
    ?? store.assets.find((item) => item.sourceRecordId === clean)
    ?? store.assets.find((item) => item.relativePath.replaceAll('\\', '/') === normalizedPath);
}

export function upsertCollection(store: MediaManagerStore, collection: MediaCollection, now: string): MediaManagerStore {
  const others = store.collections.filter((item) => item.id !== collection.id);
  return {
    ...store,
    collections: [collection, ...others].sort((a, b) => a.title.localeCompare(b.title)),
    updatedAt: now,
  };
}

export function matchesSmartRule(asset: UniversalMediaAsset, rule: MediaSmartRule, now = new Date().toISOString()): boolean {
  if (rule.category && asset.category !== rule.category) return false;
  if (rule.origin && asset.origin !== rule.origin) return false;
  if (rule.tag && !asset.tags.map((tag) => tag.toLowerCase()).includes(rule.tag.toLowerCase())) return false;
  if (rule.generatorTool && asset.generatorTool !== rule.generatorTool) return false;
  if (rule.createdAfterIso && asset.createdAt < rule.createdAfterIso) return false;
  if (rule.favouriteOnly && !asset.favourite) return false;
  if (rule.unreviewedOnly && asset.approvalState && asset.approvalState !== 'draft') return false;
  if (rule.screenshotOnly && asset.category !== 'screenshot') return false;
  if (rule.missingTranscript) {
    const hasTranscript = asset.relations.some((rel) => rel.kind === 'transcribed_from' || rel.kind === 'derived_from');
    if (hasTranscript || !['video', 'audio', 'voice'].includes(asset.category)) return false;
  }
  void now;
  return true;
}

export function resolveCollectionAssets(store: MediaManagerStore, collection: MediaCollection): UniversalMediaAsset[] {
  if (collection.kind === 'smart' || collection.kind === 'system') {
    const rule = collection.smartRule ?? {};
    if (collection.systemKey === 'recent') {
      return [...store.assets].filter((item) => !item.archived).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 48);
    }
    return store.assets.filter((item) => !item.archived && matchesSmartRule(item, rule));
  }
  const set = new Set(collection.assetIds);
  return store.assets.filter((item) => set.has(item.id) && !item.archived);
}

export function searchMediaAssets(
  store: MediaManagerStore,
  input: {
    q?: string;
    category?: string;
    origin?: string;
    tag?: string;
    generatorTool?: string;
    collectionId?: string;
    includeArchived?: boolean;
    limit?: number;
  },
): UniversalMediaAsset[] {
  const q = input.q?.trim().toLowerCase() ?? '';
  let rows = store.assets.filter((item) => input.includeArchived || !item.archived);
  if (input.collectionId) {
    const collection = store.collections.find((item) => item.id === input.collectionId);
    rows = collection ? resolveCollectionAssets(store, collection) : [];
  }
  if (input.category) rows = rows.filter((item) => item.category === input.category);
  if (input.origin) rows = rows.filter((item) => item.origin === input.origin);
  if (input.tag) {
    const tag = input.tag.toLowerCase();
    rows = rows.filter((item) => item.tags.some((value) => value.toLowerCase() === tag));
  }
  if (input.generatorTool) rows = rows.filter((item) => item.generatorTool === input.generatorTool);
  if (q) {
    rows = rows.filter((item) =>
      item.title.toLowerCase().includes(q)
      || item.description?.toLowerCase().includes(q)
      || item.tags.some((tag) => tag.toLowerCase().includes(q))
      || item.prompt?.toLowerCase().includes(q)
      || item.generatorTool?.toLowerCase().includes(q)
      || item.originalFilename?.toLowerCase().includes(q));
  }
  return rows.slice(0, input.limit ?? 200);
}

export function absoluteMediaPath(libraryRoot: string, relativePath: string): string {
  const normalised = relativePath.replaceAll('\\', '/');
  if (!normalised.startsWith('media/')) {
    throw new Error('Media Manager paths must stay under media/.');
  }
  return path.join(libraryRoot, ...normalised.split('/'));
}
