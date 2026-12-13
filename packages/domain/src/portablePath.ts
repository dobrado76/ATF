import fs from 'node:fs';
import path from 'node:path';

/** Walk parents until a folder that contains `mmg.json`. */
export function findEnclosingLibraryRoot(start: string): string | null {
  let current = path.resolve(start);
  if (fs.existsSync(current) && fs.statSync(current).isFile()) current = path.dirname(current);
  for (let i = 0; i < 40; i += 1) {
    if (fs.existsSync(path.join(current, 'mmg.json'))) return current;
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
  return null;
}

/**
 * Path of `candidate` inside the library, using `/`.
 * `.` when the candidate is the library folder itself.
 * Null when the candidate is not an absolute path inside that library.
 */
export function toLibraryRelative(libraryRoot: string, candidate: string): string | null {
  if (!path.isAbsolute(candidate)) return null;
  const root = path.resolve(libraryRoot);
  const target = path.resolve(candidate);
  const relative = path.relative(root, target);
  if (relative === '') return '.';
  if (relative.startsWith('..') || path.isAbsolute(relative)) return null;
  return relative.replaceAll('\\', '/');
}

/** Resolve a stored path. Relative paths are inside the library. Absolute paths stay where they are. */
export function resolvePortablePath(libraryRoot: string, stored: string): string {
  const trimmed = stored.trim();
  if (path.isAbsolute(trimmed)) return path.resolve(trimmed);
  if (trimmed === '.') return path.resolve(libraryRoot);
  return path.resolve(libraryRoot, trimmed);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Remove the absolute library root from a string.
 * A path inside the library becomes a relative path. An external path is unchanged.
 */
export function stripLibraryRoot(libraryRoot: string, value: string): string {
  const exact = toLibraryRelative(libraryRoot, value);
  if (exact) return exact;
  const parts = path.resolve(libraryRoot).split(/[\\/]+/).filter((part) => part.length > 0);
  if (parts.length === 0) return value;
  const re = new RegExp(`${parts.map(escapeRegExp).join('[\\\\/]')}(?:[\\\\/]|$)`, 'gi');
  let changed = false;
  const next = value.replace(re, (match) => {
    changed = true;
    return match.endsWith('\\') || match.endsWith('/') ? '' : '.';
  });
  return changed ? next.replaceAll('\\', '/') : value;
}

/** Deep-copy JSON data with every in-library absolute path made relative. */
export function detachLibraryRoot<T>(libraryRoot: string, value: T): T {
  return rewrite(libraryRoot, value) as T;
}

function rewrite(libraryRoot: string, value: unknown): unknown {
  if (typeof value === 'string') return stripLibraryRoot(libraryRoot, value);
  if (Array.isArray(value)) return value.map((item) => rewrite(libraryRoot, item));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      out[key] = rewrite(libraryRoot, item);
    }
    return out;
  }
  return value;
}
