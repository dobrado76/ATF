/**
 * Bump the patch segment of apps/desktop/package.json (and sync root package.json).
 * Usage: tsx scripts/bump-desktop-patch.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const desktopPkgPath = path.join(root, 'apps/desktop/package.json');
const rootPkgPath = path.join(root, 'package.json');

function bumpPatch(version: string): string {
  const match = /^(\d+)\.(\d+)\.(\d+)(.*)$/.exec(version.trim());
  if (!match) {
    throw new Error(`Unsupported version format: ${version}`);
  }
  const major = match[1]!;
  const minor = match[2]!;
  const patch = Number.parseInt(match[3]!, 10) + 1;
  const suffix = match[4] ?? '';
  if (!Number.isFinite(patch)) {
    throw new Error(`Unsupported version format: ${version}`);
  }
  return `${major}.${minor}.${patch}${suffix}`;
}

const desktopPkg = JSON.parse(fs.readFileSync(desktopPkgPath, 'utf8')) as {
  version: string;
};
const previous = desktopPkg.version;
const next = bumpPatch(previous);
desktopPkg.version = next;
fs.writeFileSync(desktopPkgPath, `${JSON.stringify(desktopPkg, null, 2)}\n`, 'utf8');

const rootPkg = JSON.parse(fs.readFileSync(rootPkgPath, 'utf8')) as { version: string };
rootPkg.version = next;
fs.writeFileSync(rootPkgPath, `${JSON.stringify(rootPkg, null, 2)}\n`, 'utf8');

console.log(`Bumped version ${previous} → ${next}`);
