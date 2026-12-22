import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { renameSyncWithRetry } from '../atomicWriteText.js';

export const WIKI_CATEGORIES = [
  'software',
  'categories',
  'entities',
  'concepts',
  'topics',
  'projects',
  'research',
  'organization',
  'decisions',
  'syntheses',
  'questions',
  'contradictions',
  'skills',
] as const;

export function sha256(bytes: Buffer | string): string {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

export function hashBytes(bytes: Buffer | null): string {
  return bytes === null ? 'missing' : sha256(bytes);
}

export function readBytes(absolute: string): Buffer | null {
  if (!fs.existsSync(absolute)) return null;
  return fs.readFileSync(absolute);
}

/** Confine a relative path to a root. Rejects absolute paths and `..`. */
export function resolveInside(root: string, relativePath: string): string {
  const relative = relativePath.replaceAll('\\', '/').replace(/^\/+/, '');
  if (!relative || relative.split('/').some((part) => part === '' || part === '.' || part === '..')) {
    throw new Error(`Path escapes the root: ${relativePath}`);
  }
  const absolute = path.resolve(root, relative);
  const delta = path.relative(path.resolve(root), absolute);
  if (delta.startsWith('..') || path.isAbsolute(delta)) {
    throw new Error(`Path escapes the root: ${relativePath}`);
  }
  return absolute;
}

export function isCuratorWritable(relativePath: string): boolean {
  const normalised = relativePath.replaceAll('\\', '/');
  if (normalised === 'AGENTS.md') return true;
  if (!normalised.endsWith('.md') || normalised.includes('/sources/')) return false;
  const [folder, ...rest] = normalised.split('/');
  if (!folder) return false;
  // Category match is case-insensitive so Title Case vault folders (Projects/, …) stay writable.
  const category = WIKI_CATEGORIES.find((name) => name.toLowerCase() === folder.toLowerCase());
  if (!category) return false;
  return rest.length > 0 && rest.every((part) => part.length > 0 && !part.startsWith('.'));
}

export function writeAtomic(absolute: string, bytes: Buffer): void {
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  const temporary = `${absolute}.${process.pid}.mcc-tmp`;
  const handle = fs.openSync(temporary, 'w');
  try {
    fs.writeSync(handle, bytes);
    fs.fsyncSync(handle);
  } finally {
    fs.closeSync(handle);
  }
  renameSyncWithRetry(temporary, absolute);
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}
