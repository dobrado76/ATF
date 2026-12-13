import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../wiki/paths.js';
import {
  MEDIA_PRODUCTION_SCHEMA,
  MEDIA_PRODUCTION_SCHEMA_VERSION,
  type MediaProductionDocument,
  type MediaProductionStore,
  type PublicationPackage,
  type PublicationRecord,
} from './types.js';

export function mediaProductionRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'media-production');
}

function storePath(libraryRoot: string): string {
  return path.join(mediaProductionRoot(libraryRoot), 'registry.json');
}

export function emptyMediaProductionStore(now = new Date().toISOString()): MediaProductionStore {
  return {
    schema: MEDIA_PRODUCTION_SCHEMA,
    schemaVersion: MEDIA_PRODUCTION_SCHEMA_VERSION,
    documents: [],
    packages: [],
    records: [],
    youtubeConfigured: false,
    podcastHostConfigured: false,
    spotifyPartnerConfigured: false,
    updatedAt: now,
  };
}

function isStore(value: unknown): value is MediaProductionStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as MediaProductionStore;
  return row.schema === MEDIA_PRODUCTION_SCHEMA && Array.isArray(row.documents) && Array.isArray(row.packages);
}

export function readMediaProductionStore(libraryRoot: string, now = new Date().toISOString()): MediaProductionStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyMediaProductionStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyMediaProductionStore(now);
    return {
      ...parsed,
      schemaVersion: MEDIA_PRODUCTION_SCHEMA_VERSION,
      documents: parsed.documents.filter((d) => d && typeof d.id === 'string'),
      packages: parsed.packages.filter((p) => p && typeof p.id === 'string'),
      records: Array.isArray(parsed.records) ? parsed.records.filter((r) => r && typeof r.id === 'string') : [],
      youtubeConfigured: Boolean(parsed.youtubeConfigured),
      podcastHostConfigured: Boolean(parsed.podcastHostConfigured),
      spotifyPartnerConfigured: Boolean(parsed.spotifyPartnerConfigured),
    };
  } catch {
    return emptyMediaProductionStore(now);
  }
}

export function writeMediaProductionStore(libraryRoot: string, store: MediaProductionStore): void {
  fs.mkdirSync(mediaProductionRoot(libraryRoot), { recursive: true });
  const next: MediaProductionStore = {
    ...store,
    schema: MEDIA_PRODUCTION_SCHEMA,
    schemaVersion: MEDIA_PRODUCTION_SCHEMA_VERSION,
  };
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}

export function upsertProductionDocument(
  store: MediaProductionStore,
  doc: MediaProductionDocument,
  now: string,
): MediaProductionStore {
  return {
    ...store,
    documents: [doc, ...store.documents.filter((item) => item.id !== doc.id)],
    updatedAt: now,
  };
}

export function upsertPublicationPackage(
  store: MediaProductionStore,
  pkg: PublicationPackage,
  now: string,
): MediaProductionStore {
  return {
    ...store,
    packages: [pkg, ...store.packages.filter((item) => item.id !== pkg.id)],
    updatedAt: now,
  };
}

export function upsertPublicationRecord(
  store: MediaProductionStore,
  record: PublicationRecord,
  now: string,
): MediaProductionStore {
  return {
    ...store,
    records: [record, ...store.records.filter((item) => item.id !== record.id)],
    updatedAt: now,
  };
}

export function getProductionDocument(store: MediaProductionStore, id: string): MediaProductionDocument | undefined {
  return store.documents.find((item) => item.id === id);
}

export function getPublicationPackage(store: MediaProductionStore, id: string): PublicationPackage | undefined {
  return store.packages.find((item) => item.id === id);
}
