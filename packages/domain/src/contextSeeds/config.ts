import fs from 'node:fs';
import path from 'node:path';
import { resolveInside, writeAtomic } from '../wiki/paths.js';
import type { SeedConfigFile, SeedIndex, SeedSourceConfig } from './types.js';

export const CONTEXT_SEEDS_CONFIG_FILE = 'context-seeds.json';

export function contextSeedsConfigPath(libraryRoot: string): string {
  return path.join(libraryRoot, CONTEXT_SEEDS_CONFIG_FILE);
}

export function contextSeedsGeneratedRoot(libraryRoot: string): string {
  return path.join(libraryRoot, '.generated', 'context-seeds');
}

export function seedIndexDir(libraryRoot: string, seedId: string): string {
  return resolveInside(contextSeedsGeneratedRoot(libraryRoot), safeSeedSegment(seedId));
}

export function seedIndexPath(libraryRoot: string, seedId: string): string {
  return path.join(seedIndexDir(libraryRoot, seedId), 'index.json');
}

export function seedZipCacheDir(libraryRoot: string, seedId: string, archiveIdentity: string): string {
  const safeIdentity = archiveIdentity.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 64) || 'archive';
  return path.join(seedIndexDir(libraryRoot, seedId), 'zip-cache', safeIdentity);
}

export function safeSeedSegment(id: string): string {
  const cleaned = id.trim().replace(/[^a-zA-Z0-9._-]+/g, '_');
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    throw new Error(`Invalid Context Seed id: ${id}`);
  }
  return cleaned;
}

export function readSeedConfig(libraryRoot: string): SeedConfigFile {
  const file = contextSeedsConfigPath(libraryRoot);
  if (!fs.existsSync(file)) return { schemaVersion: '1.0.0', seeds: [] };
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<SeedConfigFile>;
    const seeds = Array.isArray(raw.seeds) ? raw.seeds.filter(isValidSeedConfig) : [];
    return { schemaVersion: '1.0.0', seeds };
  } catch {
    return { schemaVersion: '1.0.0', seeds: [] };
  }
}

export function writeSeedConfig(libraryRoot: string, config: SeedConfigFile): SeedConfigFile {
  const next: SeedConfigFile = {
    schemaVersion: '1.0.0',
    seeds: config.seeds.map((item) => ({
      ...item,
      id: safeSeedSegment(item.id),
      title: item.title.trim() || item.id,
      sourcePath: item.sourcePath.trim(),
      updatedAt: item.updatedAt ?? new Date().toISOString(),
    })),
  };
  writeAtomic(contextSeedsConfigPath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
  return next;
}

export function upsertSeedConfig(libraryRoot: string, seed: SeedSourceConfig): SeedConfigFile {
  const current = readSeedConfig(libraryRoot);
  const nextSeed = { ...seed, id: safeSeedSegment(seed.id), updatedAt: new Date().toISOString() };
  const exists = current.seeds.some((item) => item.id === nextSeed.id);
  const seeds = exists
    ? current.seeds.map((item) => (item.id === nextSeed.id ? nextSeed : item))
    : [...current.seeds, nextSeed];
  return writeSeedConfig(libraryRoot, { schemaVersion: '1.0.0', seeds });
}

export function removeSeedConfig(libraryRoot: string, seedId: string): SeedConfigFile {
  const current = readSeedConfig(libraryRoot);
  return writeSeedConfig(libraryRoot, {
    schemaVersion: '1.0.0',
    seeds: current.seeds.filter((item) => item.id !== seedId),
  });
}

export function resolveSeedSourcePath(
  libraryRoot: string,
  config: Pick<SeedSourceConfig, 'sourceType' | 'sourcePath'>,
): string {
  if (config.sourceType === 'library_dir' || config.sourceType === 'library_zip') {
    return resolveInside(libraryRoot, config.sourcePath);
  }
  const trimmed = config.sourcePath.trim();
  if (!trimmed) throw new Error('External Context Seed sourcePath cannot be empty.');
  return path.resolve(trimmed);
}

export function readSeedIndex(libraryRoot: string, seedId: string): SeedIndex | undefined {
  const file = seedIndexPath(libraryRoot, seedId);
  if (!fs.existsSync(file)) return undefined;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as SeedIndex;
  } catch {
    return undefined;
  }
}

export function writeSeedIndex(libraryRoot: string, index: SeedIndex): SeedIndex {
  const file = seedIndexPath(libraryRoot, index.seedId);
  const body = JSON.stringify(index);
  writeAtomic(file, Buffer.from(body, 'utf8'));
  return index;
}

export function seedStorageBytes(libraryRoot: string, seedId: string): number {
  const dir = seedIndexDir(libraryRoot, seedId);
  if (!fs.existsSync(dir)) return 0;
  let total = 0;
  const walk = (current: string) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) total += fs.statSync(full).size;
    }
  };
  walk(dir);
  return total;
}

function isValidSeedConfig(item: unknown): item is SeedSourceConfig {
  if (!item || typeof item !== 'object') return false;
  const candidate = item as Partial<SeedSourceConfig>;
  return typeof candidate.id === 'string'
    && typeof candidate.title === 'string'
    && typeof candidate.sourceType === 'string'
    && typeof candidate.sourcePath === 'string';
}
