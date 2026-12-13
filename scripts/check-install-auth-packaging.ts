/**
 * Fail CI/dist if private install-auth key material appears in the tree that
 * would be packaged or committed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const FORBIDDEN_NAME = /install-auth-ed25519\.pkcs8|\.pkcs8\.b64$/i;

const SKIP_DIRS = new Set([
  'node_modules', '.git', 'out', 'dist', 'release', 'releases',
  'coverage', 'test-results', '.mmg-owner', 'playwright-report',
]);

let bad = 0;

function walk(dir: string): void {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
      continue;
    }
    if (FORBIDDEN_NAME.test(entry.name)) {
      console.error(`Forbidden private key path: ${full}`);
      bad += 1;
    }
  }
}

walk(ROOT);
if (bad > 0) {
  console.error(`install-auth packaging check failed (${bad} finding(s)).`);
  process.exit(1);
}
console.log('install-auth packaging check: ok');
