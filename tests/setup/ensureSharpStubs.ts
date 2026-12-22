/**
 * Read-only guard for optional native/SDK packages. Tests must not write into node_modules or the repo
 * (see docs/engineering/BASELINE.md, WP-07). vitest.config.ts aliases @img/colour and @aws-sdk/client-s3 to
 * local stubs; this only warns when a shared install is missing sharp's Windows entry so the cause is obvious.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const win32Dir = path.join(repoRoot, 'node_modules', '@img', 'sharp-win32-x64');
const globalKey = '__atfSharpStubWarned';
const scope = globalThis as Record<string, unknown>;

if (
  process.platform === 'win32'
  && fs.existsSync(path.join(win32Dir, 'lib'))
  && !fs.existsSync(path.join(win32Dir, 'index.cjs'))
  && !scope[globalKey]
) {
  scope[globalKey] = true;
  console.warn('[tests/setup] @img/sharp-win32-x64/index.cjs is missing; run `npm ci` to repair the install. Image tests may fail.');
}
