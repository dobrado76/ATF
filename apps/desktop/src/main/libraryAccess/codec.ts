import { Buffer } from 'node:buffer';
import { portableDropboxPath } from '@mmg/domain';
import {
  decodeLibraryPath,
  encodeLibraryPath,
  looksLikeAbsolutePath,
  matchScope,
  resolveScopedPath,
  type LibraryScope,
} from './paths.js';

const BYTES = '$mmgBytes';

function isBytes(value: unknown): value is Uint8Array {
  return Buffer.isBuffer(value) || value instanceof Uint8Array;
}

export function rewriteOutgoing(value: unknown, libraryId: string, scopes: readonly LibraryScope[]): unknown {
  if (typeof value === 'string') {
    const matched = matchScope(scopes, value);
    if (!matched) return value;
    return encodeLibraryPath({ libraryId, scope: matched.scope, relative: matched.relative });
  }
  if (isBytes(value)) {
    return { [BYTES]: Buffer.from(value).toString('base64') };
  }
  if (Array.isArray(value)) return value.map((item) => rewriteOutgoing(item, libraryId, scopes));
  if (!value || typeof value !== 'object') return value;
  const record = value as Record<string, unknown>;
  if (typeof record[BYTES] === 'string' && Object.keys(record).length === 1) return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(record)) {
    out[key] = rewriteOutgoing(item, libraryId, scopes);
  }
  return out;
}

export function rewriteIncoming(value: unknown, libraryId: string, scopes: readonly LibraryScope[]): unknown {
  if (typeof value === 'string') {
    const ref = decodeLibraryPath(value);
    if (!ref) return value;
    if (ref.libraryId !== libraryId) throw new Error('That path belongs to a different library.');
    return resolveScopedPath(scopes, ref.scope, ref.relative);
  }
  if (Array.isArray(value)) return value.map((item) => rewriteIncoming(item, libraryId, scopes));
  if (!value || typeof value !== 'object') return value;
  const record = value as Record<string, unknown>;
  if (typeof record[BYTES] === 'string' && Object.keys(record).length === 1) {
    return Buffer.from(record[BYTES], 'base64');
  }
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(record)) {
    out[key] = rewriteIncoming(item, libraryId, scopes);
  }
  return out;
}

/** Turn this computer's Dropbox paths into `${DropboxRoot}/…` before they are sent home. */
export function rewriteDropboxOutbound(value: unknown, dropboxRoot: string | null): unknown {
  if (!dropboxRoot) return value;
  if (typeof value === 'string') {
    if (!looksLikeAbsolutePath(value)) return value;
    return portableDropboxPath(value, dropboxRoot) ?? value;
  }
  if (Array.isArray(value)) return value.map((item) => rewriteDropboxOutbound(item, dropboxRoot));
  if (!value || typeof value !== 'object') return value;
  const record = value as Record<string, unknown>;
  if (typeof record[BYTES] === 'string' && Object.keys(record).length === 1) return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(record)) {
    out[key] = rewriteDropboxOutbound(item, dropboxRoot);
  }
  return out;
}
