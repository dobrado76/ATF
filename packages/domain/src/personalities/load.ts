import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Personality, PersonalityCollection } from './types.js';
import { normalisePersonality, validateCollection, validatePersonality } from './validate.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/**
 * Built-in catalogue location. Checked in order so development, packaged Electron
 * (extraResources) and tests all resolve without copying into each library.
 */
export function bundledCatalogueRoot(): string {
  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  const candidates = [
    path.join(HERE, 'catalogue'),
    resourcesPath ? path.join(resourcesPath, 'personalities') : '',
    path.join(process.cwd(), 'packages/domain/src/personalities/catalogue'),
    path.join(process.cwd(), 'resources/personalities'),
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, 'index.json'))) return candidate;
  }
  return candidates[0]!;
}

type IndexFile = { collections: string[] };

function readJson<T>(file: string): T | undefined {
  if (!fs.existsSync(file)) return undefined;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch {
    return undefined;
  }
}

export type LoadedCollection = {
  manifest: PersonalityCollection;
  personalities: Personality[];
  issues: Array<{ id?: string; message: string }>;
};

/** Load one collection folder (manifest.json + personalities.json). Invalid rows are skipped. */
export function loadCollectionDir(dir: string): LoadedCollection | undefined {
  const manifest = readJson<PersonalityCollection>(path.join(dir, 'manifest.json'));
  if (!manifest) return undefined;
  const manifestIssues = validateCollection(manifest);
  if (manifestIssues.length) {
    return { manifest, personalities: [], issues: manifestIssues.map((item) => ({ message: `${item.path}: ${item.message}` })) };
  }
  const raw = readJson<unknown>(path.join(dir, 'personalities.json'));
  const list = Array.isArray(raw) ? raw : [];
  const personalities: Personality[] = [];
  const issues: Array<{ id?: string; message: string }> = [];
  for (const item of list) {
    const problems = validatePersonality(item);
    if (problems.length) {
      const id = item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string' ? (item as { id: string }).id : undefined;
      issues.push({ ...(id ? { id } : {}), message: problems.map((p) => `${p.path}: ${p.message}`).join('; ') });
      continue;
    }
    const personality = normalisePersonality({ ...(item as Personality), collectionId: (item as Personality).collectionId ?? manifest.id });
    personalities.push(personality);
  }
  return { manifest: { ...manifest, personalityCount: personalities.length }, personalities, issues };
}

/** Bundled global catalogue. Missing folders are fine (catalogue may still be generating). */
export function loadBundledCatalogue(root = bundledCatalogueRoot()): {
  collections: PersonalityCollection[];
  personalities: Personality[];
  issues: Array<{ collection?: string; id?: string; message: string }>;
} {
  const index = readJson<IndexFile>(path.join(root, 'index.json'));
  const collectionIds = index?.collections
    ?? (fs.existsSync(path.join(root, 'collections'))
      ? fs.readdirSync(path.join(root, 'collections'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
      : []);
  const collections: PersonalityCollection[] = [];
  const personalities: Personality[] = [];
  const issues: Array<{ collection?: string; id?: string; message: string }> = [];
  const seen = new Set<string>();
  for (const id of collectionIds) {
    const loaded = loadCollectionDir(path.join(root, 'collections', id));
    if (!loaded) {
      issues.push({ collection: id, message: 'Collection folder missing or unreadable.' });
      continue;
    }
    if (loaded.manifest.status !== 'active') continue;
    collections.push(loaded.manifest);
    for (const issue of loaded.issues) issues.push({ collection: id, ...issue });
    for (const personality of loaded.personalities) {
      if (seen.has(personality.id)) {
        issues.push({ collection: id, id: personality.id, message: 'Duplicate personality id; later copy skipped.' });
        continue;
      }
      seen.add(personality.id);
      personalities.push(personality);
    }
  }
  return { collections, personalities, issues };
}
