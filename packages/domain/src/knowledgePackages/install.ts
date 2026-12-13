import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { resolveInside, writeAtomic } from '../wiki/paths.js';
import { validateKnowledgePackageDependencies } from './dependencies.js';
import { mayInstallKnowledgePackage } from './isolation.js';
import type {
  KnowledgePackageConflict,
  KnowledgePackageInstallRecord,
  KnowledgePackageInstallStore,
  KnowledgePackageManifest,
  KnowledgePackageValidationFinding,
} from './types.js';
import { KNOWLEDGE_PACKAGE_INSTALLS_SCHEMA, KNOWLEDGE_PACKAGE_SCHEMA_VERSION } from './types.js';
import { validateKnowledgePackageManifest } from './validate.js';

export function emptyKnowledgePackageInstallStore(now: string): KnowledgePackageInstallStore {
  return {
    schema: KNOWLEDGE_PACKAGE_INSTALLS_SCHEMA,
    schemaVersion: KNOWLEDGE_PACKAGE_SCHEMA_VERSION,
    updatedAt: now,
    installs: [],
  };
}

export function knowledgeFoundationsRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'knowledge-foundations');
}

export function packageInstallDir(libraryRoot: string, slug: string): string {
  return path.join(knowledgeFoundationsRoot(libraryRoot), slug);
}

export function packageOverridesDir(libraryRoot: string, slug: string): string {
  return path.join(knowledgeFoundationsRoot(libraryRoot), 'overrides', slug);
}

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

export function previewKnowledgePackageInstall(input: {
  libraryRoot: string;
  manifest: KnowledgePackageManifest;
  files: Array<{ relativePath: string; markdown: string }>;
  available: readonly KnowledgePackageManifest[];
  /** Open library business id — required to enforce business glossary isolation. */
  libraryBusinessId?: string;
}): {
  findings: KnowledgePackageValidationFinding[];
  conflicts: KnowledgePackageConflict[];
  contentHash: string;
  ok: boolean;
} {
  const manifestCheck = validateKnowledgePackageManifest(input.manifest);
  const depFindings = validateKnowledgePackageDependencies({
    root: input.manifest,
    available: input.available,
  });
  const findings = [...manifestCheck.findings, ...depFindings];
  if (input.libraryBusinessId) {
    const allowed = mayInstallKnowledgePackage({
      libraryBusinessId: input.libraryBusinessId,
      manifest: input.manifest,
    });
    if (!allowed.ok) {
      findings.push({ severity: 'error', code: 'invalid-manifest', message: allowed.message, path: 'owner' });
    }
  }
  const contentHash = hashTree(input.files);
  const conflicts: KnowledgePackageConflict[] = [];
  const installRoot = packageInstallDir(input.libraryRoot, input.manifest.slug);

  for (const file of input.files) {
    const absolute = path.join(installRoot, file.relativePath);
    if (!fs.existsSync(absolute)) continue;
    const local = fs.readFileSync(absolute, 'utf8');
    const localHash = crypto.createHash('sha256').update(local).digest('hex');
    const incomingHash = crypto.createHash('sha256').update(file.markdown).digest('hex');
    if (localHash !== incomingHash) {
      // Detect local edit vs prior package version: if an override exists, treat as intentional.
      const override = path.join(packageOverridesDir(input.libraryRoot, input.manifest.slug), file.relativePath);
      if (fs.existsSync(override)) continue;
      conflicts.push({
        entryId: file.relativePath,
        reason: 'local_modified',
        localPath: path.relative(input.libraryRoot, absolute).replaceAll('\\', '/'),
        incomingHash,
        localHash,
      });
    }
  }

  const ok = !findings.some((item) => item.severity === 'error') && conflicts.length === 0;
  return { findings, conflicts, contentHash, ok };
}

/**
 * Install or update a knowledge package into the library.
 * Idempotent when content hash matches. Never silently overwrites local edits — use force or overrides.
 */
export function installKnowledgePackage(input: {
  libraryRoot: string;
  manifest: KnowledgePackageManifest;
  files: Array<{ relativePath: string; markdown: string }>;
  store: KnowledgePackageInstallStore;
  available: readonly KnowledgePackageManifest[];
  now: string;
  force?: boolean;
  libraryBusinessId?: string;
}): {
  ok: true;
  store: KnowledgePackageInstallStore;
  record: KnowledgePackageInstallRecord;
  skippedUnchanged: boolean;
} | {
  ok: false;
  message: string;
  findings: KnowledgePackageValidationFinding[];
  conflicts: KnowledgePackageConflict[];
} {
  const preview = previewKnowledgePackageInstall({
    libraryRoot: input.libraryRoot,
    manifest: input.manifest,
    files: input.files,
    available: input.available,
    libraryBusinessId: input.libraryBusinessId,
  });
  if (!preview.ok && !input.force) {
    return {
      ok: false,
      message: preview.conflicts.length
        ? 'Local modifications conflict with the incoming package. Use overrides or force after review.'
        : 'Package validation failed.',
      findings: preview.findings,
      conflicts: preview.conflicts,
    };
  }

  const existing = input.store.installs.find(
    (item) => item.packageId === input.manifest.id || item.slug === input.manifest.slug,
  );
  if (existing && existing.contentHash === preview.contentHash && existing.enabled) {
    return {
      ok: true,
      skippedUnchanged: true,
      record: existing,
      store: input.store,
    };
  }

  const installRoot = packageInstallDir(input.libraryRoot, input.manifest.slug);
  fs.mkdirSync(installRoot, { recursive: true });
  writeAtomic(
    path.join(installRoot, 'manifest.json'),
    Buffer.from(`${JSON.stringify(input.manifest, null, 2)}\n`, 'utf8'),
  );

  for (const file of input.files) {
    const absolute = resolveInside(installRoot, file.relativePath);
    const override = path.join(packageOverridesDir(input.libraryRoot, input.manifest.slug), file.relativePath);
    if (fs.existsSync(override) && !input.force) {
      // Keep local override; do not mutate shared canonical or local override from reinstall.
      continue;
    }
    writeAtomic(absolute, Buffer.from(file.markdown, 'utf8'));
  }

  const record: KnowledgePackageInstallRecord = {
    packageId: input.manifest.id,
    slug: input.manifest.slug,
    version: input.manifest.version,
    installedAt: existing?.installedAt ?? input.now,
    updatedAt: input.now,
    enabled: true,
    installPath: path.relative(input.libraryRoot, installRoot).replaceAll('\\', '/'),
    contentHash: preview.contentHash,
    ...(existing ? { previousVersion: existing.version } : {}),
    overridesPath: path.relative(input.libraryRoot, packageOverridesDir(input.libraryRoot, input.manifest.slug)).replaceAll('\\', '/'),
    contextSeedId: input.manifest.contextSeedId,
    validationStatus: preview.findings.some((item) => item.severity === 'error') ? 'invalid' : 'valid',
  };

  const installs = existing
    ? input.store.installs.map((item) => (item.packageId === existing.packageId ? record : item))
    : [...input.store.installs, record];

  return {
    ok: true,
    skippedUnchanged: false,
    record,
    store: { ...input.store, updatedAt: input.now, installs },
  };
}

export function setKnowledgePackageEnabled(
  store: KnowledgePackageInstallStore,
  input: { packageId: string; enabled: boolean; now: string },
): { ok: true; store: KnowledgePackageInstallStore } | { ok: false; message: string } {
  const current = store.installs.find((item) => item.packageId === input.packageId || item.slug === input.packageId);
  if (!current) return { ok: false, message: 'Package is not installed.' };
  const record = { ...current, enabled: input.enabled, updatedAt: input.now };
  return {
    ok: true,
    store: {
      ...store,
      updatedAt: input.now,
      installs: store.installs.map((item) => (item.packageId === current.packageId ? record : item)),
    },
  };
}

export function removeKnowledgePackage(
  store: KnowledgePackageInstallStore,
  input: { libraryRoot: string; packageId: string; now: string; deleteFiles?: boolean },
): { ok: true; store: KnowledgePackageInstallStore } | { ok: false; message: string } {
  const current = store.installs.find((item) => item.packageId === input.packageId || item.slug === input.packageId);
  if (!current) return { ok: false, message: 'Package is not installed.' };
  if (input.deleteFiles) {
    const dir = packageInstallDir(input.libraryRoot, current.slug);
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  }
  return {
    ok: true,
    store: {
      ...store,
      updatedAt: input.now,
      installs: store.installs.filter((item) => item.packageId !== current.packageId),
    },
  };
}
