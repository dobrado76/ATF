import fs from 'node:fs';
import path from 'node:path';
import { pathIsInside } from '@mmg/domain';

export const LIBRARY_PATH_PREFIX = 'mmg-path:';

export type LibraryPathRef = {
  v: 1;
  libraryId: string;
  scope: string;
  relative: string;
};

export type LibraryScope = {
  scope: string;
  root: string;
};

export function encodeLibraryPath(ref: Omit<LibraryPathRef, 'v'>): string {
  return LIBRARY_PATH_PREFIX + encodeURIComponent(JSON.stringify({ v: 1, ...ref }));
}

export function decodeLibraryPath(value: string): LibraryPathRef | null {
  if (!value.startsWith(LIBRARY_PATH_PREFIX)) return null;
  try {
    const parsed = JSON.parse(decodeURIComponent(value.slice(LIBRARY_PATH_PREFIX.length))) as LibraryPathRef;
    if (parsed?.v !== 1 || typeof parsed.libraryId !== 'string' || typeof parsed.scope !== 'string') return null;
    if (typeof parsed.relative !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function isLibraryPathToken(value: string): boolean {
  return value.startsWith(LIBRARY_PATH_PREFIX);
}

/** True when a string is a single filesystem path rather than document text. */
export function looksLikeAbsolutePath(value: string): boolean {
  if (value.length === 0 || value.length > 1024 || value.includes('\n') || value.includes('\r')) return false;
  if (value.startsWith(LIBRARY_PATH_PREFIX) || value.startsWith('mmg-media:') || value.startsWith('data:')) return false;
  if (value.startsWith('http://') || value.startsWith('https://')) return false;
  return path.isAbsolute(value);
}

function toPosix(relative: string): string {
  return relative.split(path.sep).join('/');
}

export function relativeInside(root: string, candidate: string): string | null {
  const base = path.resolve(root);
  const target = path.resolve(candidate);
  if (!pathIsInside(base, target)) return null;
  if (path.relative(base, target) === '') return '';
  return toPosix(path.relative(base, target));
}

function realExisting(target: string): string {
  let current = path.resolve(target);
  const tail: string[] = [];
  while (!fs.existsSync(current)) {
    const parent = path.dirname(current);
    if (parent === current) throw new Error('Path escapes authorised library root');
    tail.push(path.basename(current));
    current = parent;
  }
  const real = fs.realpathSync(current);
  return tail.length === 0 ? real : path.resolve(real, ...tail.reverse());
}

/**
 * Accept a path only when both its lexical form and its real path (symlinks and
 * Windows junctions included) stay inside `root`.
 */
export function confineToRoot(root: string, candidate: string): string {
  const lexicalRoot = path.resolve(root);
  const lexical = path.resolve(candidate);
  if (!pathIsInside(lexicalRoot, lexical)) {
    throw new Error('Path escapes authorised library root');
  }
  let realRoot: string;
  try {
    realRoot = fs.realpathSync(lexicalRoot);
  } catch {
    throw new Error('Path escapes authorised library root');
  }
  const realTarget = realExisting(lexical);
  if (!pathIsInside(realRoot, realTarget)) {
    throw new Error('Path escapes authorised library root');
  }
  return lexical;
}

export function resolveScopedPath(scopes: readonly LibraryScope[], scope: string, relative: string): string {
  const match = scopes.find((item) => item.scope === scope);
  if (!match) throw new Error('That path is outside the libraries this server hosts.');
  const parts = relative.split('/').filter((part) => part.length > 0);
  if (parts.some((part) => part === '.' || part === '..')) {
    throw new Error('Path escapes authorised library root');
  }
  const candidate = parts.length === 0 ? match.root : path.join(match.root, ...parts);
  return confineToRoot(match.root, candidate);
}

export function matchScope(scopes: readonly LibraryScope[], candidate: string): { scope: string; relative: string } | null {
  if (!looksLikeAbsolutePath(candidate)) return null;
  let best: { scope: string; relative: string; length: number } | null = null;
  for (const item of scopes) {
    const relative = relativeInside(item.root, candidate);
    if (relative === null) continue;
    const length = path.resolve(item.root).length;
    if (!best || length > best.length) best = { scope: item.scope, relative, length };
  }
  return best ? { scope: best.scope, relative: best.relative } : null;
}

export function isTailscaleIpv4(value: string): boolean {
  const parts = value.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  return parts[0] === 100 && parts[1] !== undefined && parts[1] >= 64 && parts[1] <= 127;
}

export function isLoopbackAddress(value: string): boolean {
  const ip = value.replace(/^::ffff:/, '');
  return ip === '127.0.0.1' || ip === '::1';
}

/** Tailscale CGNAT plus loopback. Public addresses are refused. */
export function isPrivateLibraryPeer(value: string | undefined): boolean {
  if (!value) return false;
  const ip = value.replace(/^::ffff:/, '');
  return isLoopbackAddress(ip) || isTailscaleIpv4(ip);
}
