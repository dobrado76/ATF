/**
 * C3 / K9 — Portable directory export and import for Markdown knowledge packages.
 * Preserves manifest, relative entry paths, internal references, and idempotency.
 * Uses writeAtomic (never raw writeFileSync) and resolveInside for path safety.
 */

import fs from 'node:fs';
import path from 'node:path';
import { resolveInside, writeAtomic } from '../wiki/paths.js';
import { installKnowledgePackage, packageInstallDir, previewKnowledgePackageInstall } from './install.js';
import { readKnowledgePackageInstallStore, writeKnowledgePackageInstallStore } from './records.js';
import type {
  KnowledgePackageConflict,
  KnowledgePackageInstallRecord,
  KnowledgePackageManifest,
  KnowledgePackageValidationFinding,
} from './types.js';
import { validateKnowledgePackageManifest } from './validate.js';

function walkMarkdownRelative(dir: string, root: string, out: Array<{ relativePath: string; markdown: string }>): void {
  if (!fs.existsSync(dir)) return;
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    if (item.name.startsWith('.')) continue;
    const full = path.join(dir, item.name);
    if (item.isDirectory()) walkMarkdownRelative(full, root, out);
    else if (item.isFile() && item.name.toLowerCase().endsWith('.md')) {
      out.push({
        relativePath: path.relative(root, full).replaceAll('\\', '/'),
        markdown: fs.readFileSync(full, 'utf8'),
      });
    }
  }
}

/**
 * K9 — Export an installed knowledge package to a destination directory.
 */
export function exportKnowledgePackageToDirectory(input: {
  libraryRoot: string;
  slug: string;
  destinationDir: string;
}): { ok: true; exportedPath: string; fileCount: number } | { ok: false; message: string } {
  const sourceDir = packageInstallDir(input.libraryRoot, input.slug);
  const manifestPath = path.join(sourceDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    return { ok: false, message: `Knowledge package "${input.slug}" is not installed in this library.` };
  }
  const rawManifest = fs.readFileSync(manifestPath, 'utf8');
  const files: Array<{ relativePath: string; markdown: string }> = [];
  walkMarkdownRelative(sourceDir, sourceDir, files);

  const outRoot = path.resolve(input.destinationDir, input.slug);
  fs.mkdirSync(outRoot, { recursive: true });
  writeAtomic(path.join(outRoot, 'manifest.json'), Buffer.from(rawManifest, 'utf8'));
  for (const file of files) {
    const target = resolveInside(outRoot, file.relativePath);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    writeAtomic(target, Buffer.from(file.markdown, 'utf8'));
  }
  return { ok: true, exportedPath: outRoot, fileCount: files.length + 1 };
}

/**
 * C3 / K9 — Import a Markdown knowledge package from a directory into a library.
 * Validates manifest, checks business isolation & dependencies, detects local conflicts,
 * and stays idempotent on repeated imports.
 */
export function importKnowledgePackageFromDirectory(input: {
  libraryRoot: string;
  sourceDir: string;
  available: readonly KnowledgePackageManifest[];
  now: string;
  libraryBusinessId?: string;
  force?: boolean;
  dryRun?: boolean;
}):
  | {
      ok: true;
      dryRun: boolean;
      manifest: KnowledgePackageManifest;
      record?: KnowledgePackageInstallRecord;
      unchanged?: boolean;
      writtenFiles?: string[];
      findings: KnowledgePackageValidationFinding[];
    }
  | {
      ok: false;
      message: string;
      findings: KnowledgePackageValidationFinding[];
      conflicts: KnowledgePackageConflict[];
    } {
  const absSource = path.resolve(input.sourceDir);
  const manifestPath = path.join(absSource, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    return {
      ok: false,
      message: `No manifest.json found in "${absSource}".`,
      findings: [{ severity: 'error', code: 'invalid-manifest', message: 'Missing manifest.json' }],
      conflicts: [],
    };
  }
  let manifest: KnowledgePackageManifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as KnowledgePackageManifest;
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Malformed manifest.json.',
      findings: [{ severity: 'error', code: 'invalid-manifest', message: 'Malformed manifest.json' }],
      conflicts: [],
    };
  }

  const check = validateKnowledgePackageManifest(manifest);
  if (!check.ok) {
    return {
      ok: false,
      message: check.findings.filter((f) => f.severity === 'error').map((f) => f.message).join('; '),
      findings: check.findings,
      conflicts: [],
    };
  }

  const files: Array<{ relativePath: string; markdown: string }> = [];
  walkMarkdownRelative(absSource, absSource, files);
  const available = [...input.available, manifest];

  if (input.dryRun) {
    const preview = previewKnowledgePackageInstall({
      libraryRoot: input.libraryRoot,
      manifest,
      files,
      available,
      libraryBusinessId: input.libraryBusinessId,
    });
    if (!preview.ok) {
      return {
        ok: false,
        message: 'Import preview detected validation errors or local conflicts.',
        findings: preview.findings,
        conflicts: preview.conflicts,
      };
    }
    return { ok: true, dryRun: true, manifest, findings: preview.findings };
  }

  const store = readKnowledgePackageInstallStore(input.libraryRoot);
  const res = installKnowledgePackage({
    libraryRoot: input.libraryRoot,
    manifest,
    files,
    store,
    available,
    now: input.now,
    force: input.force,
    libraryBusinessId: input.libraryBusinessId,
  });
  if (!res.ok) {
    return {
      ok: false,
      message: res.message,
      findings: res.findings,
      conflicts: res.conflicts,
    };
  }
  writeKnowledgePackageInstallStore(input.libraryRoot, res.store);
  return {
    ok: true,
    dryRun: false,
    manifest,
    record: res.record,
    unchanged: res.skippedUnchanged,
    writtenFiles: res.skippedUnchanged ? [] : files.map((f) => f.relativePath),
    findings: [],
  };
}
