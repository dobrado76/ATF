/**
 * Empty the repo-root `releases/` folder before a new dist build.
 * On Windows an old installer is often locked (Explorer, Defender, or the
 * home server still serving it). Skip those files with a warning so dist
 * can still write a new versioned installer alongside them.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const releasesDir = path.join(root, 'releases');

const LOCKED = new Set(['EBUSY', 'EPERM', 'EACCES']);

function tryRemove(target: string): boolean {
  try {
    fs.rmSync(target, { recursive: true, force: true });
    return true;
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? String((error as { code: unknown }).code) : '';
    if (LOCKED.has(code)) {
      console.warn(`Skipped locked release file (close Explorer/AV or stop serving it): ${target}`);
      return false;
    }
    throw error;
  }
}

fs.mkdirSync(releasesDir, { recursive: true });
let skipped = 0;
for (const name of fs.readdirSync(releasesDir)) {
  if (!tryRemove(path.join(releasesDir, name))) skipped += 1;
}
if (skipped > 0) {
  console.warn(`Cleared ${releasesDir} with ${skipped} locked item(s) left in place.`);
} else {
  console.log(`Cleared ${releasesDir}`);
}
