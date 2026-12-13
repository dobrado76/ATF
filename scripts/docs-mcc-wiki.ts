/**
 * Refresh the MCC product map in a library vault (projects/MCC) and curator skills.
 * Usage: npm run docs:mcc-wiki -- --path <library-root>
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const pathFlag = args.findIndex((item) => item === '--path');
const libraryRoot = pathFlag >= 0 ? args[pathFlag + 1] : process.env.MMG_LIBRARY_ROOT?.trim();

if (!libraryRoot) {
  console.error('Usage: npm run docs:mcc-wiki -- --path <library-root>');
  console.error('Or set MMG_LIBRARY_ROOT.');
  process.exit(1);
}

const root = path.resolve(libraryRoot);
if (!fs.existsSync(path.join(root, 'mmg.json'))) {
  console.error(`Not a library root (missing mmg.json): ${root}`);
  process.exit(1);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const env = { ...process.env, MMG_LIBRARY_ROOT: root };

for (const script of ['fill-mcc-architecture.ts', 'fill-mcc-chapters.ts']) {
  const result = spawnSync(process.execPath, ['--import', 'tsx', path.join(here, script)], {
    cwd: repo,
    env,
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

console.log(`MCC wiki refreshed in ${root}`);
