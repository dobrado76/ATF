import fs from 'node:fs';
import path from 'node:path';

export type DiscoveredLibrary = {
  root: string;
  name: string;
  id: string;
  schemaVersion: string;
};

export type ResolveLibrariesHomeResult =
  | { ok: true; home: string; selectedLibraryRoot?: string }
  | { ok: false; error: string };

export function isLibraryRoot(dir: string): boolean {
  return fs.existsSync(path.join(path.resolve(dir), 'mmg.json'));
}

export function readLibrarySummary(root: string): DiscoveredLibrary | null {
  const resolved = path.resolve(root);
  const manifestPath = path.join(resolved, 'mmg.json');
  if (!fs.existsSync(manifestPath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Record<string, unknown>;
    if (raw.entityType !== 'library' || typeof raw.id !== 'string') return null;
    return {
      root: resolved,
      id: raw.id,
      name: typeof raw.name === 'string' && raw.name.length > 0 ? raw.name : path.basename(resolved),
      schemaVersion: typeof raw.schemaVersion === 'string' ? raw.schemaVersion : 'unknown',
    };
  } catch {
    return null;
  }
}

/** Immediate children of `home` that contain a valid `mmg.json`. */
export function discoverLibraries(home: string): DiscoveredLibrary[] {
  const resolved = path.resolve(home);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) return [];

  const out: DiscoveredLibrary[] = [];
  for (const entry of fs.readdirSync(resolved, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const summary = readLibrarySummary(path.join(resolved, entry.name));
    if (summary) out.push(summary);
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Resolve a user-picked folder into a libraries home.
 * - Library folder (`mmg.json`) → home = parent, selectedLibraryRoot = folder
 * - Folder with library children → home = folder
 */
export function resolveLibrariesHome(selectedPath: string): ResolveLibrariesHomeResult {
  const resolved = path.resolve(selectedPath);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    return { ok: false, error: 'Path is not a directory' };
  }

  if (isLibraryRoot(resolved)) {
    return { ok: true, home: path.dirname(resolved), selectedLibraryRoot: resolved };
  }

  const children = discoverLibraries(resolved);
  if (children.length > 0) {
    return { ok: true, home: resolved };
  }

  return {
    ok: false,
    error: 'Folder is not a library and contains no libraries (folders with mmg.json).',
  };
}

export function slugifyLibraryFolder(name: string): string {
  return name
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/(^-|-$)/g, '')
    .slice(0, 64);
}
