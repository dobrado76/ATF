import fs from 'node:fs';
import path from 'node:path';

export const LIBRARY_INSIDE_APPLICATION_ERROR =
  'A library cannot live inside the application folder. Keep libraries in their own directory, outside this repository.';

function comparable(candidate: string): string {
  const resolved = path.resolve(candidate);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function rootWithWorkspaces(start: string): string | null {
  let current = path.resolve(start);
  for (let i = 0; i < 10; i += 1) {
    const pkgPath = path.join(current, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { workspaces?: unknown };
        if (parsed.workspaces) return current;
      } catch {
        // Keep walking. A broken package.json is not the product root.
      }
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return null;
}

/** Walk up to the workspace root (the package.json that declares workspaces). */
export function findProductRoot(start: string): string {
  return rootWithWorkspaces(start) ?? rootWithWorkspaces(process.cwd()) ?? path.resolve(start);
}

export function pathIsInside(parent: string, candidate: string): boolean {
  const root = comparable(parent);
  const target = comparable(candidate);
  const relative = path.relative(root, target);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

/**
 * Where library folders live. Each library is its own directory inside
 * `BCC-Libraries` (preferred) or legacy `MMG-Libraries`, next to this checkout.
 * `MMG_LIBRARIES_HOME` overrides that directory for tests and scripts.
 */
export function privateLibrariesHome(productRoot = findProductRoot(process.cwd())): string {
  const override = process.env.MMG_LIBRARIES_HOME;
  if (override && override.trim().length > 0) return path.resolve(override);
  const parent = path.resolve(productRoot, '..');
  const bcc = path.join(parent, 'BCC-Libraries');
  const legacy = path.join(parent, 'MMG-Libraries');
  if (fs.existsSync(legacy) && !fs.existsSync(bcc)) return legacy;
  return bcc;
}

export function privateLibrary(
  folderName: string,
  productRoot = findProductRoot(process.cwd()),
): string {
  return path.join(privateLibrariesHome(productRoot), folderName);
}

export function libraryInsideProductError(libraryRoot: string, productRoot: string): string | null {
  if (!pathIsInside(productRoot, libraryRoot)) return null;
  return LIBRARY_INSIDE_APPLICATION_ERROR;
}

/**
 * A saved path that still points into this checkout, the old shared Libraries
 * folder, or the old folder beside the checkout, opens the library's own
 * folder in `BCC-Libraries` / `MMG-Libraries` when that folder has `mmg.json`.
 */
export function relocatedLibraryRoot(
  saved: string,
  productRoot = findProductRoot(process.cwd()),
): string {
  const resolved = path.resolve(saved);
  const ownFolder = privateLibrary(path.basename(resolved), productRoot);
  const parent = path.resolve(productRoot, '..');
  const sharedLibraries = path.resolve(parent, 'Libraries');
  const fromSharedHome =
    pathIsInside(sharedLibraries, resolved) && comparable(sharedLibraries) !== comparable(resolved);
  const base = path.basename(resolved);
  const fromOldSibling =
    comparable(path.dirname(resolved)) === comparable(parent) &&
    base !== 'BCC-Libraries' &&
    base !== 'MMG-Libraries' &&
    base !== path.basename(productRoot);
  if (
    (pathIsInside(productRoot, resolved) || fromSharedHome || fromOldSibling) &&
    fs.existsSync(path.join(ownFolder, 'mmg.json'))
  ) {
    return ownFolder;
  }
  return resolved;
}
