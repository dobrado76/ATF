import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const TRANSIENT_RENAME_CODES = new Set(['EPERM', 'EACCES', 'EBUSY']);
const RENAME_RETRY_DELAYS_MS = [10, 25, 50, 100, 200, 400];

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * `fs.renameSync` that tolerates the transient EPERM/EACCES/EBUSY Windows reports while
 * another handle (an indexer, antivirus scan or concurrent reader) briefly holds the target.
 * Retries for under a second, then rethrows the original error.
 */
export function renameSyncWithRetry(from: string, to: string): void {
  for (let attempt = 0; ; attempt++) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code ?? '';
      const delay = RENAME_RETRY_DELAYS_MS[attempt];
      if (process.platform !== 'win32' || !TRANSIENT_RENAME_CODES.has(code) || delay === undefined) throw err;
      sleepSync(delay);
    }
  }
}

/**
 * Temp file then rename for text that is not a JSON entity record.
 *
 * Kept free of schema/validation imports so modules reachable from renderer
 * barrels (`@mmg/domain/testing`, `@mmg/domain/workforce`) stay bundleable.
 */
export function atomicWriteText(absolutePath: string, body: string): void {
  const dir = path.dirname(absolutePath);
  fs.mkdirSync(dir, { recursive: true });
  const tempPath = path.join(dir, `.${path.basename(absolutePath)}.${process.pid}.${Date.now()}.tmp`);
  try {
    fs.writeFileSync(tempPath, body.endsWith('\n') ? body : `${body}\n`, 'utf8');
    renameSyncWithRetry(tempPath, absolutePath);
  } catch (err) {
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch {
      // ignore cleanup errors
    }

    throw err;
  }
}

/** Publish exact text atomically, optionally refusing to replace an existing file. */
export function atomicWriteExactText(absolutePath: string, body: string, createOnly = false): void {
  const dir = path.dirname(absolutePath);
  fs.mkdirSync(dir, { recursive: true });
  const temporary = path.join(dir, `.${path.basename(absolutePath)}.${crypto.randomUUID()}.tmp`);
  let created = false;
  try {
    const fd = fs.openSync(temporary, 'wx');
    created = true;
    try {
      fs.writeFileSync(fd, body, 'utf8');
    } finally {
      fs.closeSync(fd);
    }
    if (createOnly) {
      fs.linkSync(temporary, absolutePath);
      fs.unlinkSync(temporary);
    } else {
      renameSyncWithRetry(temporary, absolutePath);
    }
    created = false;
  } finally {
    if (created && fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}
