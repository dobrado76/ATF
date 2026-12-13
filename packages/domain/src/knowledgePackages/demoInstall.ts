/**
 * Install bundled global_shared knowledge packages into a library (demo fixtures).
 * Registers Context Seeds via upsertKnowledgePackageSeed. Skips business-scoped packs
 * unless libraryBusinessId matches the pack owner.
 *
 * Demo installs use direct writes (same as generateDemoLibrary) — not writeAtomic —
 * so fixture generation stays under test timeouts while still producing a real install store.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { SeedConfigFile } from '../contextSeeds/types.js';
import { bundledKnowledgePackages, filesForBundledPackage } from './catalog.js';
import { upsertKnowledgePackageSeed } from './contextSeedBridge.js';
import { validateKnowledgePackageDependencies } from './dependencies.js';
import {
  emptyKnowledgePackageInstallStore,
  knowledgeFoundationsRoot,
  packageInstallDir,
  packageOverridesDir,
} from './install.js';
import { mayInstallKnowledgePackage } from './isolation.js';
import {
  writeKnowledgePackageInstallStore,
  ensureBundledKnowledgeCatalog,
} from './records.js';
import type {
  KnowledgePackageInstallRecord,
  KnowledgePackageInstallStore,
  KnowledgePackageManifest,
} from './types.js';
import { validateKnowledgePackageManifest } from './validate.js';

/** Install order respects required deps: glossary → standards/patterns → SDLC → decisions. */
const DEMO_INSTALL_ORDER = [
  'software-engineering-glossary',
  'implementation-standards',
  'engineering-patterns',
  'software-development-lifecycle',
  'engineering-decisions-lessons',
  'business-domain-glossary',
] as const;

function hashTree(files: Array<{ relativePath: string; markdown: string }>): string {
  const digest = crypto.createHash('sha256');
  for (const file of [...files].sort((a, b) => a.relativePath.localeCompare(b.relativePath))) {
    digest.update(file.relativePath);
    digest.update('\0');
    digest.update(file.markdown);
    digest.update('\0');
  }
  return digest.digest('hex');
}

function writeDemoPackage(input: {
  libraryRoot: string;
  manifest: KnowledgePackageManifest;
  files: Array<{ relativePath: string; markdown: string }>;
  store: KnowledgePackageInstallStore;
  available: readonly KnowledgePackageManifest[];
  now: string;
  libraryBusinessId: string;
}):
  | { ok: true; store: KnowledgePackageInstallStore; record: KnowledgePackageInstallRecord }
  | { ok: false; message: string } {
  const manifestCheck = validateKnowledgePackageManifest(input.manifest);
  if (!manifestCheck.ok) {
    return { ok: false, message: manifestCheck.findings.map((f) => f.message).join('; ') };
  }
  const depErrors = validateKnowledgePackageDependencies({
    root: input.manifest,
    available: input.available,
  }).filter((f) => f.severity === 'error');
  if (depErrors.length) {
    return { ok: false, message: depErrors.map((f) => f.message).join('; ') };
  }
  const allowed = mayInstallKnowledgePackage({
    libraryBusinessId: input.libraryBusinessId,
    manifest: input.manifest,
  });
  if (!allowed.ok) return { ok: false, message: allowed.message };

  const contentHash = hashTree(input.files);
  const existing = input.store.installs.find(
    (item) => item.packageId === input.manifest.id || item.slug === input.manifest.slug,
  );
  if (existing && existing.contentHash === contentHash && existing.enabled) {
    return { ok: true, store: input.store, record: existing };
  }

  const installRoot = packageInstallDir(input.libraryRoot, input.manifest.slug);
  fs.mkdirSync(installRoot, { recursive: true });
  fs.writeFileSync(
    path.join(installRoot, 'manifest.json'),
    `${JSON.stringify(input.manifest, null, 2)}\n`,
    'utf8',
  );
  for (const file of input.files) {
    const absolute = path.join(installRoot, file.relativePath);
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    const override = path.join(packageOverridesDir(input.libraryRoot, input.manifest.slug), file.relativePath);
    if (fs.existsSync(override)) continue;
    fs.writeFileSync(absolute, file.markdown, 'utf8');
  }

  const record: KnowledgePackageInstallRecord = {
    packageId: input.manifest.id,
    slug: input.manifest.slug,
    version: input.manifest.version,
    installedAt: existing?.installedAt ?? input.now,
    updatedAt: input.now,
    enabled: true,
    installPath: path.relative(input.libraryRoot, installRoot).replaceAll('\\', '/'),
    contentHash,
    ...(existing ? { previousVersion: existing.version } : {}),
    overridesPath: path
      .relative(input.libraryRoot, packageOverridesDir(input.libraryRoot, input.manifest.slug))
      .replaceAll('\\', '/'),
    contextSeedId: input.manifest.contextSeedId,
    validationStatus: 'valid',
  };

  const installs = existing
    ? input.store.installs.map((item) => (item.packageId === existing.packageId ? record : item))
    : [...input.store.installs, record];

  return {
    ok: true,
    record,
    store: { ...input.store, updatedAt: input.now, installs },
  };
}

export function installBundledKnowledgePackagesForLibrary(input: {
  libraryRoot: string;
  seedConfig: SeedConfigFile;
  now: string;
  /** Open library business id — business-scoped packs install only when owner matches. */
  libraryBusinessId: string;
  /** When set, only these slugs (still subject to isolation). Default: all bundled. */
  slugs?: readonly string[];
}): {
  store: KnowledgePackageInstallStore;
  seedConfig: SeedConfigFile;
  installed: string[];
  skipped: Array<{ slug: string; reason: string }>;
} {
  ensureBundledKnowledgeCatalog(input.libraryRoot);
  fs.mkdirSync(knowledgeFoundationsRoot(input.libraryRoot), { recursive: true });
  const available = bundledKnowledgePackages();
  const bySlug = new Map(available.map((item) => [item.slug, item]));
  const wanted = new Set(input.slugs ?? DEMO_INSTALL_ORDER);
  const ordered: KnowledgePackageManifest[] = [];
  for (const slug of DEMO_INSTALL_ORDER) {
    if (!wanted.has(slug)) continue;
    const manifest = bySlug.get(slug);
    if (manifest) ordered.push(manifest);
  }
  for (const manifest of available) {
    if (!wanted.has(manifest.slug)) continue;
    if (!ordered.some((item) => item.slug === manifest.slug)) ordered.push(manifest);
  }

  let store = emptyKnowledgePackageInstallStore(input.now);
  let seedConfig = input.seedConfig;
  const installed: string[] = [];
  const skipped: Array<{ slug: string; reason: string }> = [];

  for (const manifest of ordered) {
    const files = filesForBundledPackage(manifest.slug);
    if (files.length === 0) {
      skipped.push({ slug: manifest.slug, reason: 'Bundled package has no files.' });
      continue;
    }
    const result = writeDemoPackage({
      libraryRoot: input.libraryRoot,
      manifest,
      files,
      store,
      available,
      now: input.now,
      libraryBusinessId: input.libraryBusinessId,
    });
    if (!result.ok) {
      skipped.push({ slug: manifest.slug, reason: result.message });
      continue;
    }
    store = result.store;
    seedConfig = upsertKnowledgePackageSeed(seedConfig, { manifest, record: result.record });
    installed.push(manifest.slug);
  }

  writeKnowledgePackageInstallStore(input.libraryRoot, store);
  return { store, seedConfig, installed, skipped };
}
