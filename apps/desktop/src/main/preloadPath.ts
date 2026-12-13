import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Resolve the built preload script (prefer CJS — required for reliable Electron loading). */
export function resolvePreloadScript(fromDir?: string): string {
  const baseDir = fromDir ?? path.dirname(fileURLToPath(import.meta.url));
  const dir = path.join(baseDir, '../preload');
  for (const name of ['index.cjs', 'index.js', 'index.mjs']) {
    const candidate = path.join(dir, name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return path.join(dir, 'index.cjs');
}
