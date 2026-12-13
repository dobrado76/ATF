import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import { defaultMonitoringPolicy, normaliseMonitoringPolicy } from './policy.js';
import {
  EXTERNAL_WORLD_SCHEMA,
  EXTERNAL_WORLD_SCHEMA_VERSION,
  type ExternalDevelopment,
  type ExternalObservation,
  type ExternalSource,
  type ExternalWorldStore,
  type MonitoringPolicy,
  type WatchInterest,
} from './types.js';

export function externalWorldRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'external-world-awareness');
}

function storePath(libraryRoot: string): string {
  return path.join(externalWorldRoot(libraryRoot), 'registry.json');
}

export function emptyExternalWorldStore(now: string): ExternalWorldStore {
  return {
    schema: EXTERNAL_WORLD_SCHEMA,
    schemaVersion: EXTERNAL_WORLD_SCHEMA_VERSION,
    policy: defaultMonitoringPolicy(),
    interests: [],
    sources: [],
    developments: [],
    observations: [],
    updatedAt: now,
  };
}

function isStore(value: unknown): value is ExternalWorldStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as ExternalWorldStore;
  return row.schema === EXTERNAL_WORLD_SCHEMA && !!row.policy && Array.isArray(row.developments);
}

export function readExternalWorldStore(libraryRoot: string, now = new Date().toISOString()): ExternalWorldStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyExternalWorldStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyExternalWorldStore(now);
    return {
      ...parsed,
      schemaVersion: EXTERNAL_WORLD_SCHEMA_VERSION,
      policy: normaliseMonitoringPolicy(parsed.policy),
      interests: parsed.interests ?? [],
      sources: parsed.sources ?? [],
      developments: parsed.developments ?? [],
      observations: parsed.observations ?? [],
    };
  } catch {
    return emptyExternalWorldStore(now);
  }
}

export function writeExternalWorldStore(libraryRoot: string, store: ExternalWorldStore): void {
  fs.mkdirSync(externalWorldRoot(libraryRoot), { recursive: true });
  const next: ExternalWorldStore = {
    ...store,
    schema: EXTERNAL_WORLD_SCHEMA,
    schemaVersion: EXTERNAL_WORLD_SCHEMA_VERSION,
    policy: {
      ...normaliseMonitoringPolicy(store.policy),
      semanticMonitoringDefault: false,
      autoApplyForbidden: true,
      requireConfirmationForCostlyWatches: true,
    },
  };
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}

export function setExternalPolicy(store: ExternalWorldStore, policy: Partial<MonitoringPolicy>, now: string): ExternalWorldStore {
  return { ...store, policy: normaliseMonitoringPolicy({ ...store.policy, ...policy }), updatedAt: now };
}

export function upsertInterest(store: ExternalWorldStore, interest: WatchInterest, now: string): ExternalWorldStore {
  const interests = [...store.interests];
  const idx = interests.findIndex((item) => item.id === interest.id);
  if (idx >= 0) interests[idx] = interest;
  else interests.unshift(interest);
  return { ...store, interests, updatedAt: now };
}

export function upsertSource(store: ExternalWorldStore, source: ExternalSource, now: string): ExternalWorldStore {
  const sources = [...store.sources];
  const idx = sources.findIndex((item) => item.id === source.id);
  if (idx >= 0) sources[idx] = source;
  else sources.unshift(source);
  return { ...store, sources, updatedAt: now };
}

export function replaceDevelopments(
  store: ExternalWorldStore,
  developments: ExternalDevelopment[],
  observations: ExternalObservation[],
  now: string,
): ExternalWorldStore {
  return {
    ...store,
    developments: developments.slice(0, 200),
    observations: [...observations, ...store.observations].slice(0, 300),
    updatedAt: now,
  };
}

export function upsertDevelopment(store: ExternalWorldStore, development: ExternalDevelopment, now: string): ExternalWorldStore {
  const developments = [...store.developments];
  const idx = developments.findIndex((item) => item.id === development.id);
  if (idx >= 0) developments[idx] = development;
  else developments.unshift(development);
  return { ...store, developments, updatedAt: now };
}
