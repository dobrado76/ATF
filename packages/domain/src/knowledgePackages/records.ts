import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../wiki/paths.js';
import { bundledKnowledgePackages, filesForBundledPackage } from './catalog.js';
import { emptyKnowledgePackageInstallStore, knowledgeFoundationsRoot } from './install.js';
import type { KnowledgePackageInstallStore, KnowledgePackageManifest } from './types.js';
import { KNOWLEDGE_PACKAGE_INSTALLS_SCHEMA, KNOWLEDGE_PACKAGE_SCHEMA } from './types.js';
import { validateKnowledgePackageManifest } from './validate.js';

function catalogDir(libraryRoot: string): string {
  return path.join(knowledgeFoundationsRoot(libraryRoot), 'catalog');
}

function installsPath(libraryRoot: string): string {
  return path.join(knowledgeFoundationsRoot(libraryRoot), 'installed.json');
}

function isInstallStore(value: unknown): value is KnowledgePackageInstallStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as KnowledgePackageInstallStore;
  return row.schema === KNOWLEDGE_PACKAGE_INSTALLS_SCHEMA && Array.isArray(row.installs);
}

export function ensureBundledKnowledgeCatalog(libraryRoot: string): void {
  const dir = catalogDir(libraryRoot);
  fs.mkdirSync(dir, { recursive: true });
  for (const manifest of bundledKnowledgePackages()) {
    const file = path.join(dir, `${manifest.slug}.json`);
    if (fs.existsSync(file)) continue;
    writeAtomic(file, Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8'));
  }
}

export function listKnowledgePackageManifests(libraryRoot: string): KnowledgePackageManifest[] {
  ensureBundledKnowledgeCatalog(libraryRoot);
  const bySlug = new Map<string, KnowledgePackageManifest>();
  for (const bundled of bundledKnowledgePackages()) bySlug.set(bundled.slug, bundled);
  const dir = catalogDir(libraryRoot);
  if (fs.existsSync(dir)) {
    for (const name of fs.readdirSync(dir)) {
      if (!name.endsWith('.json')) continue;
      try {
        const parsed = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) as unknown;
        const check = validateKnowledgePackageManifest(parsed);
        if (check.ok && check.manifest) bySlug.set(check.manifest.slug, check.manifest);
      } catch {
        // skip corrupt
      }
    }
  }
  return [...bySlug.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function readKnowledgePackageManifest(libraryRoot: string, slugOrId: string): KnowledgePackageManifest | undefined {
  const needle = slugOrId.trim().toLowerCase();
  return listKnowledgePackageManifests(libraryRoot).find(
    (item) => item.slug.toLowerCase() === needle || item.id.toLowerCase() === needle,
  );
}

export function writeKnowledgePackageManifest(libraryRoot: string, manifest: KnowledgePackageManifest): void {
  ensureBundledKnowledgeCatalog(libraryRoot);
  const check = validateKnowledgePackageManifest(manifest);
  if (!check.ok) {
    throw new Error(check.findings.map((item) => item.message).join(' '));
  }
  const next = { ...manifest, schema: KNOWLEDGE_PACKAGE_SCHEMA as typeof manifest.schema, updatedAt: new Date().toISOString() };
  writeAtomic(
    path.join(catalogDir(libraryRoot), `${manifest.slug}.json`),
    Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'),
  );
}

export function readKnowledgePackageInstallStore(libraryRoot: string, now = new Date().toISOString()): KnowledgePackageInstallStore {
  ensureBundledKnowledgeCatalog(libraryRoot);
  const file = installsPath(libraryRoot);
  if (!fs.existsSync(file)) return emptyKnowledgePackageInstallStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (isInstallStore(parsed)) return parsed;
  } catch {
    // fall through
  }
  return emptyKnowledgePackageInstallStore(now);
}

export function writeKnowledgePackageInstallStore(libraryRoot: string, store: KnowledgePackageInstallStore): void {
  fs.mkdirSync(knowledgeFoundationsRoot(libraryRoot), { recursive: true });
  const next: KnowledgePackageInstallStore = {
    ...store,
    schema: KNOWLEDGE_PACKAGE_INSTALLS_SCHEMA,
    schemaVersion: store.schemaVersion,
  };
  writeAtomic(installsPath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}

export function loadBundledPackageFiles(slugOrId: string): Array<{ relativePath: string; markdown: string }> {
  return filesForBundledPackage(slugOrId);
}
