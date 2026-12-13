import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import { renderWorkSpecification } from './render.js';
import { WORK_SPEC_SCHEMA, type WorkSpecification } from './types.js';

export function workSpecificationsRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'work-specifications');
}

function specFile(libraryRoot: string, id: string): string {
  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error('Invalid work specification id.');
  return path.join(workSpecificationsRoot(libraryRoot), `${id}.json`);
}

export function isWorkSpecification(value: unknown): value is WorkSpecification {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<WorkSpecification>;
  return row.schema === WORK_SPEC_SCHEMA && typeof row.id === 'string' && Array.isArray(row.steps) && Array.isArray(row.acceptanceCriteria);
}

/**
 * Writes `<id>.json` (canonical) and `<id>.md` (readable). A new revision archives the
 * previous content under `history/<id>/r<n>.json`. Refuses to overwrite a newer
 * revision written by someone else.
 */
export function writeWorkSpecification(
  libraryRoot: string,
  spec: WorkSpecification,
  names: Record<string, string> = {},
): { ok: true; spec: WorkSpecification } | { ok: false; message: string } {
  const file = specFile(libraryRoot, spec.id);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const previous = readWorkSpecification(libraryRoot, spec.id);
  if (previous && previous.revision > spec.revision) {
    return { ok: false, message: `Revision ${previous.revision} on disk is newer than ${spec.revision}. Reload before saving.` };
  }
  if (previous && previous.revision < spec.revision) {
    const history = path.join(workSpecificationsRoot(libraryRoot), 'history', spec.id);
    fs.mkdirSync(history, { recursive: true });
    writeAtomic(path.join(history, `r${previous.revision}.json`), Buffer.from(`${JSON.stringify(previous, null, 2)}\n`, 'utf8'));
  }
  writeAtomic(file, Buffer.from(`${JSON.stringify(spec, null, 2)}\n`, 'utf8'));
  writeAtomic(file.replace(/\.json$/, '.md'), Buffer.from(renderWorkSpecification(spec, names), 'utf8'));
  return { ok: true, spec };
}

export function readWorkSpecification(libraryRoot: string, id: string): WorkSpecification | undefined {
  const file = specFile(libraryRoot, id);
  if (!fs.existsSync(file)) return undefined;
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    return isWorkSpecification(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export function listWorkSpecifications(libraryRoot: string): WorkSpecification[] {
  const dir = workSpecificationsRoot(libraryRoot);
  if (!fs.existsSync(dir)) return [];
  const out: WorkSpecification[] = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    const spec = readWorkSpecification(libraryRoot, name.slice(0, -5));
    if (spec) out.push(spec);
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function listWorkSpecificationRevisions(libraryRoot: string, id: string): number[] {
  const history = path.join(workSpecificationsRoot(libraryRoot), 'history', id);
  if (!fs.existsSync(history)) return [];
  return fs.readdirSync(history)
    .map((name) => /^r(\d+)\.json$/.exec(name)?.[1])
    .filter((item): item is string => Boolean(item))
    .map(Number)
    .sort((a, b) => a - b);
}
