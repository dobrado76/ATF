import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import { bundledCapabilityPackages, findBundledPackage } from './catalog.js';
import { emptyInstallStore } from './install.js';
import {
  CAPABILITY_PACKAGE_INSTALLS_SCHEMA,
  CAPABILITY_PACKAGE_SCHEMA,
  CAPABILITY_PACKAGE_SCHEMA_VERSION,
  type CapabilityPackageInstallStore,
  type CapabilityPackageManifest,
} from './types.js';

export function capabilityPackagesRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'capability-packages');
}

function catalogDir(libraryRoot: string): string {
  return path.join(capabilityPackagesRoot(libraryRoot), 'catalog');
}

function installsPath(libraryRoot: string): string {
  return path.join(capabilityPackagesRoot(libraryRoot), 'installed.json');
}

function isManifest(value: unknown): value is CapabilityPackageManifest {
  if (!value || typeof value !== 'object') return false;
  const row = value as CapabilityPackageManifest;
  return row.schema === CAPABILITY_PACKAGE_SCHEMA
    && typeof row.id === 'string'
    && typeof row.slug === 'string'
    && Array.isArray(row.skills)
    && Array.isArray(row.workflows);
}

function isInstallStore(value: unknown): value is CapabilityPackageInstallStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as CapabilityPackageInstallStore;
  return row.schema === CAPABILITY_PACKAGE_INSTALLS_SCHEMA && Array.isArray(row.installs);
}

export function ensureBundledCatalog(libraryRoot: string): void {
  const dir = catalogDir(libraryRoot);
  fs.mkdirSync(dir, { recursive: true });
  for (const manifest of bundledCapabilityPackages()) {
    const file = path.join(dir, `${manifest.slug}.json`);
    if (fs.existsSync(file)) continue;
    writeAtomic(file, Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8'));
  }
}

export function listCapabilityPackageManifests(libraryRoot: string): CapabilityPackageManifest[] {
  ensureBundledCatalog(libraryRoot);
  const dir = catalogDir(libraryRoot);
  const bySlug = new Map<string, CapabilityPackageManifest>();
  for (const bundled of bundledCapabilityPackages()) bySlug.set(bundled.slug, bundled);
  if (fs.existsSync(dir)) {
    for (const name of fs.readdirSync(dir)) {
      if (!name.endsWith('.json')) continue;
      try {
        const parsed = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) as unknown;
        if (isManifest(parsed)) bySlug.set(parsed.slug, parsed);
      } catch {
        // skip corrupt
      }
    }
  }
  return [...bySlug.values()].sort((a, b) => a.title.localeCompare(b.title));
}

export function readCapabilityPackageManifest(libraryRoot: string, slugOrId: string): CapabilityPackageManifest | undefined {
  const all = listCapabilityPackageManifests(libraryRoot);
  const needle = slugOrId.trim().toLowerCase();
  return all.find((item) => item.slug.toLowerCase() === needle || item.id.toLowerCase() === needle)
    ?? findBundledPackage(slugOrId);
}

export function writeCapabilityPackageManifest(libraryRoot: string, manifest: CapabilityPackageManifest): void {
  ensureBundledCatalog(libraryRoot);
  const next: CapabilityPackageManifest = {
    ...manifest,
    schema: CAPABILITY_PACKAGE_SCHEMA,
    schemaVersion: CAPABILITY_PACKAGE_SCHEMA_VERSION,
  };
  writeAtomic(
    path.join(catalogDir(libraryRoot), `${manifest.slug}.json`),
    Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'),
  );
}

export function readInstallStore(libraryRoot: string, now = new Date().toISOString()): CapabilityPackageInstallStore {
  const file = installsPath(libraryRoot);
  if (!fs.existsSync(file)) return emptyInstallStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isInstallStore(parsed)) return emptyInstallStore(now);
    return {
      ...parsed,
      schemaVersion: CAPABILITY_PACKAGE_SCHEMA_VERSION,
      installs: parsed.installs.filter((item) => item && typeof item.packageId === 'string'),
    };
  } catch {
    return emptyInstallStore(now);
  }
}

export function writeInstallStore(libraryRoot: string, store: CapabilityPackageInstallStore): void {
  fs.mkdirSync(capabilityPackagesRoot(libraryRoot), { recursive: true });
  const next: CapabilityPackageInstallStore = {
    ...store,
    schema: CAPABILITY_PACKAGE_INSTALLS_SCHEMA,
    schemaVersion: CAPABILITY_PACKAGE_SCHEMA_VERSION,
  };
  writeAtomic(installsPath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}
