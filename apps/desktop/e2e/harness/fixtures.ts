import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findProductRoot, initLibrary, privateLibrary } from '@mmg/domain';
import { repoRoot } from './env.js';

/**
 * `workforce` — copy of `lsm-studio-complete` when present, otherwise the seeded sample.
 * `sample`    — `scripts/seed-sample-library.ts` seeded into a temp folder once per run.
 * `empty`     — a fresh `initLibrary` in the temp library root.
 * Sources are only ever read; every suite gets its own copy.
 */
export type FixtureKind = 'workforce' | 'sample' | 'empty';

function fixtureCacheDir(): string {
  const id = process.env.MMG_E2E_RUN_ID ?? 'adhoc';
  return path.join(os.tmpdir(), `mmg-e2e-fixtures-${id}`);
}

export function seededSampleLibrary(): string {
  const override = process.env.MMG_E2E_SOURCE_LIBRARY?.trim();
  if (override) return path.resolve(override);
  const target = path.join(fixtureCacheDir(), 'sample-library');
  if (fs.existsSync(path.join(target, 'mmg.json'))) return target;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const seeded = spawnSync(
    process.execPath,
    [path.join(repoRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'scripts/seed-sample-library.ts', '--path', target, '--force'],
    { cwd: repoRoot, encoding: 'utf8' },
  );
  if (seeded.status !== 0 || !fs.existsSync(path.join(target, 'mmg.json'))) {
    throw new Error(`Could not seed the sample fixture into ${target}: ${seeded.stderr || seeded.stdout}`);
  }
  return target;
}

export function cleanupFixtureCache(): void {
  fs.rmSync(fixtureCacheDir(), { recursive: true, force: true });
}

/** Fill `libraryRoot` (an empty temp folder) from the requested fixture. */
export function materializeFixture(kind: FixtureKind, libraryRoot: string): void {
  if (kind === 'empty') {
    fs.rmSync(libraryRoot, { recursive: true, force: true });
    initLibrary({ root: libraryRoot, name: 'E2E empty library', timeZone: 'UTC' });
    return;
  }
  let source: string;
  if (kind === 'workforce') {
    const studio = privateLibrary('lsm-studio-complete', findProductRoot(repoRoot));
    source = fs.existsSync(path.join(studio, 'mmg.json')) ? studio : seededSampleLibrary();
  } else {
    source = seededSampleLibrary();
  }
  fs.cpSync(source, libraryRoot, {
    recursive: true,
    filter: (src) => !src.split(path.sep).includes('.git'),
  });
  fs.rmSync(path.join(libraryRoot, '.generated', 'index.json'), { force: true });
}
