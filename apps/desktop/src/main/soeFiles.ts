import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { atomicWriteJson, canonicalJson, incrementalRebuild, validatePublicPath } from '@mmg/domain';
import type { SoeDatasetDefinition, SoeObjectDescriptor, SoeRecord } from '@mmg/domain';
import { parseSoeRecord } from '@mmg/domain';
import { renameSyncWithRetry } from '@mmg/domain';

export type SoeBaseline = {
  sourceEtag?: string;
  sourceGeneration?: number;
  sourcePublicationId?: string;
  sourceDatasets?: Record<string, Array<Record<string, unknown>>>;
  sourceAssets?: Record<string, SoeObjectDescriptor>;
  sourceIssues?: string[];
  publishedEtag?: string | null;
  publishedGeneration?: number | null;
  publishedPublicationId?: string | null;
  publishedDatasets?: Record<string, Array<Record<string, unknown>>> | null;
};

export function soeDirectory(root: string, slug: string): string {
  return path.join(root, 'soes', slug);
}

export function soeRecordPath(root: string, slug: string): string {
  return path.join(root, 'soes', `${slug}.json`);
}

export function datasetPath(root: string, slug: string, file: string): string {
  if (!/^[!a-z0-9][a-z0-9.-]*\.json$/.test(file)) throw new Error('Invalid dataset file');
  return path.join(soeDirectory(root, slug), 'datasets', file);
}

export function baselinePath(root: string, slug: string): string {
  return path.join(soeDirectory(root, slug), 'baseline.json');
}

export function assetPath(root: string, slug: string, publicPath: string, assetRoots: string[]): string {
  validatePublicPath(publicPath, assetRoots);
  const relative = publicPath.replace(/^\/+/, '');
  const target = path.resolve(soeDirectory(root, slug), 'assets', ...relative.split('/'));
  const rootDir = path.resolve(soeDirectory(root, slug), 'assets');
  if (target !== rootDir && !target.startsWith(rootDir + path.sep)) throw new Error('Unsafe public content path');
  return target;
}

export function listSoeRecords(root: string): SoeRecord[] {
  const dir = path.join(root, 'soes');
  if (!fs.existsSync(dir)) return [];
  const records: SoeRecord[] = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    const absolute = path.join(dir, name);
    if (!fs.statSync(absolute).isFile()) continue;
    try {
      const parsed = parseSoeRecord(JSON.parse(fs.readFileSync(absolute, 'utf8')));
      if (parsed) records.push(parsed);
    } catch {
      // A dataset file is never stored beside the SOE record.
    }
  }
  return records.sort((a, b) => a.title.localeCompare(b.title));
}

export function readSoeRecord(root: string, id: string): SoeRecord | null {
  return listSoeRecords(root).find((record) => record.id === id) ?? null;
}

export function writeSoeRecord(root: string, record: SoeRecord): { ok: true } | { ok: false; message: string } {
  const target = soeRecordPath(root, record.slug);
  const existing = readSoeRecord(root, record.id);
  const previous = existing && path.resolve(soeRecordPath(root, existing.slug)) !== path.resolve(target)
    ? soeRecordPath(root, existing.slug)
    : undefined;
  const result = atomicWriteJson({ absolutePath: target, record: record as unknown as Record<string, unknown> });
  if (!result.ok) return { ok: false, message: result.message };
  if (previous && fs.existsSync(previous)) fs.rmSync(previous, { force: true });
  incrementalRebuild(root, [target, ...(previous ? [previous] : [])]);
  return { ok: true };
}

export function readBaseline(root: string, slug: string): SoeBaseline {
  const file = baselinePath(root, slug);
  if (!fs.existsSync(file)) return {};
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as SoeBaseline;
  } catch {
    return {};
  }
}

export function writeBaseline(root: string, slug: string, baseline: SoeBaseline): void {
  writeBytes(baselinePath(root, slug), Buffer.from(`${JSON.stringify(baseline)}\n`));
}

export function readDataset(root: string, slug: string, file: string): { records: Array<Record<string, unknown>>; sha256: string } | null {
  const absolute = datasetPath(root, slug, file);
  if (!fs.existsSync(absolute)) return null;
  const bytes = fs.readFileSync(absolute);
  const parsed = JSON.parse(bytes.toString('utf8')) as unknown;
  if (!Array.isArray(parsed)) throw new Error(`${file} must be an array`);
  return {
    records: parsed as Array<Record<string, unknown>>,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  };
}

export function writeDataset(
  root: string,
  slug: string,
  file: string,
  records: Array<Record<string, unknown>>,
  expectedSha?: string,
): { ok: true; sha256: string } | { ok: false; message: string } {
  const absolute = datasetPath(root, slug, file);
  if (expectedSha) {
    const current = fs.existsSync(absolute)
      ? createHash('sha256').update(fs.readFileSync(absolute)).digest('hex')
      : '';
    if (current !== expectedSha) {
      return { ok: false, message: 'This dataset changed on disk. Reload it before saving. Neither copy was discarded.' };
    }
  }
  const body = Buffer.from(`${JSON.stringify(records, null, 2)}\n`);
  writeBytes(absolute, body);
  return { ok: true, sha256: createHash('sha256').update(body).digest('hex') };
}

export function writeDatasetBytes(root: string, slug: string, file: string, records: Array<Record<string, unknown>>): void {
  writeDataset(root, slug, file, records);
}

export function sameRecords(left: Array<Record<string, unknown>> | undefined, right: Array<Record<string, unknown>> | undefined): boolean {
  return canonicalJson(left ?? []) === canonicalJson(right ?? []);
}

export function listAssetFiles(root: string, slug: string): string[] {
  const dir = path.join(soeDirectory(root, slug), 'assets');
  if (!fs.existsSync(dir)) return [];
  const files: string[] = [];
  const walk = (current: string) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) files.push(full);
    }
  };
  walk(dir);
  return files;
}

export function publicPathForAsset(root: string, slug: string, absolute: string): string {
  const dir = path.join(soeDirectory(root, slug), 'assets');
  const relative = path.relative(dir, absolute).split(path.sep).join('/');
  return `/${relative}`;
}

function writeBytes(file: string, bytes: Buffer): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.tmp`);
  fs.writeFileSync(temp, bytes);
  renameSyncWithRetry(temp, file);
}

export function emptyDatasets(definitions: SoeDatasetDefinition[]): Record<string, Array<Record<string, unknown>>> {
  return Object.fromEntries(definitions.map((definition) => [definition.file, []]));
}
