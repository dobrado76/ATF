import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { serializeCanonicalJson } from '@mmg/schemas';
import { detachLibraryRoot, findEnclosingLibraryRoot } from './portablePath.js';
import { validateRecord } from './validateRecord.js';
import type { ValidationFinding } from './findings.js';

export type RevisionToken = string;

export function computeRevisionTokenFromBuffer(
  raw: Buffer,
  stat: { mtimeMs: number; size: number },
): RevisionToken {
  const hash = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16);
  return `${stat.mtimeMs.toFixed(0)}:${stat.size}:${hash}`;
}

export function computeRevisionToken(absolutePath: string): RevisionToken {
  if (!fs.existsSync(absolutePath)) {
    return 'missing';
  }
  const stat = fs.statSync(absolutePath);
  const raw = fs.readFileSync(absolutePath);
  return computeRevisionTokenFromBuffer(raw, stat);
}

export type AtomicWriteInput = {
  absolutePath: string;
  record: Record<string, unknown>;
  expectedRevision?: RevisionToken;
  backup?: boolean;
};

export type AtomicWriteResult =
  | {
      ok: true;
      absolutePath: string;
      revision: RevisionToken;
    }
  | {
      ok: false;
      code: 'validation_failed' | 'stale_revision' | 'write_failed';
      message: string;
      findings?: ValidationFinding[];
      currentRevision?: RevisionToken;
    };

/**
 * Validate → optional backup → write temp → atomic replace → return new revision.
 * On failure, prior canonical file is preserved.
 */
export function atomicWriteJson(input: AtomicWriteInput): AtomicWriteResult {
  const { absolutePath, expectedRevision, backup } = input;
  const libraryRoot = findEnclosingLibraryRoot(absolutePath);
  const record = libraryRoot ? detachLibraryRoot(libraryRoot, input.record) : input.record;
  const validation = validateRecord(record, absolutePath);
  if (!validation.ok) {
    return {
      ok: false,
      code: 'validation_failed',
      message: 'Record failed schema validation',
      findings: validation.findings,
    };
  }

  if (expectedRevision !== undefined && fs.existsSync(absolutePath)) {
    const current = computeRevisionToken(absolutePath);
    if (current !== expectedRevision) {
      return {
        ok: false,
        code: 'stale_revision',
        message: 'File changed on disk since it was loaded',
        currentRevision: current,
      };
    }
  }

  const dir = path.dirname(absolutePath);
  fs.mkdirSync(dir, { recursive: true });
  const body = serializeCanonicalJson(record);
  const tempPath = path.join(
    dir,
    `.${path.basename(absolutePath)}.${process.pid}.${Date.now()}.tmp`,
  );

  try {
    if (backup && fs.existsSync(absolutePath)) {
      const stamp = new Date().toISOString().replaceAll(':', '-');
      const backupPath = path.join(dir, `${path.basename(absolutePath)}.bak.${stamp}`);
      fs.copyFileSync(absolutePath, backupPath);
    }

    fs.writeFileSync(tempPath, body, 'utf8');
    fs.renameSync(tempPath, absolutePath);
    return {
      ok: true,
      absolutePath,
      revision: computeRevisionToken(absolutePath),
    };
  } catch (err) {
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch {
      // ignore cleanup errors
    }
    return {
      ok: false,
      code: 'write_failed',
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

/** Temp file then rename for Markdown that is not a JSON entity record. */
export function atomicWriteText(absolutePath: string, body: string): void {
  const dir = path.dirname(absolutePath);
  fs.mkdirSync(dir, { recursive: true });
  const tempPath = path.join(dir, `.${path.basename(absolutePath)}.${process.pid}.${Date.now()}.tmp`);
  try {
    fs.writeFileSync(tempPath, body.endsWith('\n') ? body : `${body}\n`, 'utf8');
    fs.renameSync(tempPath, absolutePath);
  } catch (err) {
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch {
      // ignore cleanup errors
    }
    throw err;
  }
}
