import fs from 'node:fs';
import path from 'node:path';
import { loadLibrary } from './loadLibrary.js';
import { rebuildIndex } from './indexBuilder.js';
import { SCHEMA_VERSION } from '@mmg/schemas';

export type BackupResult = {
  sourceRoot: string;
  backupRoot: string;
  fileCount: number;
  createdAt: string;
};

export type RestoreResult = {
  backupRoot: string;
  targetRoot: string;
  fileCount: number;
};

/**
 * Copy a library tree to a backup folder (excluding only OS junk).
 * Does not modify the source library.
 */
export function backupLibrary(input: {
  libraryRoot: string;
  backupParent: string;
  label?: string;
}): BackupResult {
  const source = path.resolve(input.libraryRoot);
  if (!fs.existsSync(path.join(source, 'mmg.json'))) {
    throw new Error(`Not a library root: ${source}`);
  }
  const stamp = new Date().toISOString().replaceAll(/[:.]/g, '-');
  const name = input.label ?? `mmg-backup-${stamp}`;
  const backupRoot = path.join(path.resolve(input.backupParent), name);
  if (fs.existsSync(backupRoot)) {
    throw new Error(`Backup path already exists: ${backupRoot}`);
  }
  const fileCount = copyTree(source, backupRoot);
  return {
    sourceRoot: source,
    backupRoot,
    fileCount,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Restore a backup into an empty target directory.
 * Refuses to overwrite an existing library unless force=true.
 */
export function restoreLibrary(input: {
  backupRoot: string;
  targetRoot: string;
  force?: boolean;
}): RestoreResult {
  const backup = path.resolve(input.backupRoot);
  const target = path.resolve(input.targetRoot);
  if (!fs.existsSync(path.join(backup, 'mmg.json'))) {
    throw new Error(`Backup is not a library: ${backup}`);
  }
  if (fs.existsSync(path.join(target, 'mmg.json')) && !input.force) {
    throw new Error(`Target already contains a library: ${target}`);
  }
  fs.mkdirSync(target, { recursive: true });
  const fileCount = copyTree(backup, target);
  // Regenerated index after restore
  rebuildIndex(target);
  return { backupRoot: backup, targetRoot: target, fileCount };
}

export type MigrationReport = {
  libraryRoot: string;
  fromVersion: string | null;
  toVersion: string;
  changed: number;
  notes: string[];
};

/**
 * Soft migrator: validates library and records schema set version.
 * Breaking rewrites require explicit future migrators — this never invents fields.
 */
export function migrateLibrarySchema(libraryRoot: string): MigrationReport {
  const root = path.resolve(libraryRoot);
  const snapshot = loadLibrary(root);
  const manifestPath = path.join(root, 'mmg.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Record<string, unknown>;
  const fromVersion =
    typeof manifest.schemaVersion === 'string' ? manifest.schemaVersion : null;
  const notes: string[] = [];
  let changed = 0;

  if (fromVersion !== SCHEMA_VERSION) {
    manifest.schemaVersion = SCHEMA_VERSION;
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    changed += 1;
    notes.push(`Updated library manifest schemaVersion to ${SCHEMA_VERSION}`);
  } else {
    notes.push('Manifest already at current schema version');
  }

  notes.push(`Validated ${snapshot.entities.size} entities; findings=${snapshot.findings.length}`);
  rebuildIndex(root);
  notes.push('Rebuilt generated index');

  return {
    libraryRoot: root,
    fromVersion,
    toVersion: SCHEMA_VERSION,
    changed,
    notes,
  };
}

function copyTree(src: string, dest: string): number {
  let count = 0;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      count += copyTree(from, to);
    } else if (entry.isFile()) {
      fs.copyFileSync(from, to);
      count += 1;
    }
  }
  return count;
}
