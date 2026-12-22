import fs from 'node:fs';
import path from 'node:path';
import { serializeCanonicalJson } from '@mmg/schemas';
import type { LibrarySnapshot } from './loadLibrary.js';
import { loadSnapshotCached, invalidateSnapshotCache } from './snapshotCache.js';
import { calculateCoverage, type CoverageFinding } from './coverage.js';
import { externalLinksFromRecord, primaryOpenLinkFromRecord, type ExternalLink, type OpenLink } from './externalLinks.js';
import type { ValidationFinding } from './findings.js';
import { renameSyncWithRetry } from './atomicWriteText.js';

export const INDEX_FORMAT_VERSION = '1.0.0';

export interface GeneratedIndex {
  formatVersion: string;
  schemaSetVersion: string;
  libraryId: string | null;
  generatedAt: string;
  entities: Array<{
    id: string;
    entityType: string;
    path: string;
    title?: string;
    slug?: string;
    description?: string;
    blogId?: string;
    status?: string;
    priority?: string;
    ipId?: string;
    assetId?: string;
    assetType?: string;
    code?: string;
    displayOrder?: number;
    /** Absolute path to linked LSM Studio project (assets). */
    lsmProject?: string;
    /** Absolute path to external working folder (assets). */
    externalAssetFolder?: string;
    /** Folder, file, URL, and GitHub links (assets). Includes a legacy external folder. */
    externalLinks?: ExternalLink[];
    /** Link opened from the asset type label (document, website, file, folder, GitHub, or wiki). */
    openLink?: OpenLink;
    health?: string;
    phase?: string;
    nextAction?: string;
    urgency?: string;
    dueAt?: string;
    startsAt?: string;
    endsAt?: string;
    scheduledAt?: string;
    publishedAt?: string;
    projectId?: string;
    campaignId?: string;
    approvalState?: string;
    channel?: string;
    destinationKey?: string;
    transportStatus?: string;
    transportOutOfSync?: boolean;
    tags?: string[];
    channels?: string[];
    marketingProfileId?: string;
    sourceIdeaId?: string;
    metricId?: string;
    promotionId?: string;
    observedAt?: string;
  }>;
  relationships: Array<{
    id: string;
    type: string;
    fromId: string;
    toId: string;
  }>;
  reverseRelationships: Record<string, string[]>;
  coverage: CoverageFinding[];
  findings: ValidationFinding[];
}

export function buildIndex(snapshot: LibrarySnapshot): GeneratedIndex {
  const relationships: GeneratedIndex['relationships'] = [];
  const reverseRelationships: Record<string, string[]> = {};

  for (const entity of snapshot.byType.get('relationship') ?? []) {
    const fromId = (entity.record.from as { entityId: string }).entityId;
    const toId = (entity.record.to as { entityId: string }).entityId;
    const type = String(entity.record.relationshipType ?? 'other');
    relationships.push({ id: entity.id, type, fromId, toId });
    reverseRelationships[toId] = [...(reverseRelationships[toId] ?? []), entity.id];
    reverseRelationships[fromId] = [...(reverseRelationships[fromId] ?? []), entity.id];
  }

  return {
    formatVersion: INDEX_FORMAT_VERSION,
    schemaSetVersion: '1.0.0',
    libraryId: snapshot.libraryId,
    generatedAt: new Date().toISOString(),
    entities: [...snapshot.entities.values()].map((e) => ({
      id: e.id,
      entityType: e.entityType,
      path: path.relative(snapshot.root, e.path).replaceAll('\\', '/'),
      title: typeof e.record.title === 'string' ? e.record.title : typeof e.record.name === 'string' ? e.record.name : undefined,
      slug: typeof e.record.slug === 'string' ? e.record.slug : journalString(e.record, 'slug'),
      description: summarySnippetFromRecord(e.record),
      blogId: typeof e.record.blogId === 'string' ? e.record.blogId : undefined,
      status: typeof e.record.status === 'string' ? e.record.status : undefined,
      priority: typeof e.record.priority === 'string' ? e.record.priority : undefined,
      ipId: typeof e.record.ipId === 'string' ? e.record.ipId : undefined,
      assetId: typeof e.record.assetId === 'string' ? e.record.assetId : undefined,
      assetType: typeof e.record.assetType === 'string' ? e.record.assetType : undefined,
      code: assetCodeFromRecord(e.record),
      displayOrder: typeof e.record.displayOrder === 'number' ? e.record.displayOrder : undefined,
      lsmProject: typeof e.record.lsmProject === 'string' ? e.record.lsmProject : undefined,
      externalAssetFolder:
        typeof e.record.externalAssetFolder === 'string' ? e.record.externalAssetFolder : undefined,
      ...(e.entityType === 'asset'
        ? {
            externalLinks: externalLinksFromRecord(e.record),
            ...(primaryOpenLinkFromRecord(e.record)
              ? { openLink: primaryOpenLinkFromRecord(e.record) }
              : {}),
          }
        : {}),
      health: typeof e.record.health === 'string' ? e.record.health : undefined,
      phase: typeof e.record.phase === 'string' ? e.record.phase : undefined,
      nextAction: typeof e.record.nextAction === 'string' ? e.record.nextAction : undefined,
      urgency: typeof e.record.urgency === 'string' ? e.record.urgency : undefined,
      dueAt: typeof e.record.dueAt === 'string' ? e.record.dueAt : undefined,
      startsAt: typeof e.record.startsAt === 'string' ? e.record.startsAt : undefined,
      endsAt: typeof e.record.endsAt === 'string' ? e.record.endsAt : undefined,
      scheduledAt: typeof e.record.scheduledAt === 'string' ? e.record.scheduledAt : undefined,
      publishedAt:
        typeof e.record.publishedAt === 'string'
          ? e.record.publishedAt
          : journalString(e.record, 'publishedAt'),
      projectId: typeof e.record.projectId === 'string' ? e.record.projectId : undefined,
      campaignId: typeof e.record.campaignId === 'string' ? e.record.campaignId : undefined,
      approvalState:
        typeof e.record.approvalState === 'string' ? e.record.approvalState : undefined,
      channel: typeof e.record.channel === 'string' ? e.record.channel : undefined,
      destinationKey:
        typeof e.record.destinationKey === 'string' ? e.record.destinationKey : undefined,
      transportStatus: nestedString(e.record.transport, 'remoteStatus'),
      transportOutOfSync: nestedBoolean(e.record.transport, 'outOfSync'),
      tags:
        stringArray(e.record.tags) ??
        journalStringArray(e.record, 'tags') ??
        (e.entityType === 'blog' ? stringArray(e.record.topics) : undefined),
      channels: stringArray(e.record.channels),
      marketingProfileId:
        typeof e.record.marketingProfileId === 'string'
          ? e.record.marketingProfileId
          : undefined,
      sourceIdeaId:
        typeof e.record.sourceIdeaId === 'string' ? e.record.sourceIdeaId : undefined,
      metricId: typeof e.record.metricId === 'string' ? e.record.metricId : undefined,
      promotionId:
        typeof e.record.promotionId === 'string' ? e.record.promotionId : undefined,
      observedAt:
        typeof e.record.observedAt === 'string' ? e.record.observedAt : undefined,
    })),
    relationships,
    reverseRelationships,
    coverage: calculateCoverage(snapshot),
    findings: snapshot.findings,
  };
}

export interface IndexLookup {
  index: GeneratedIndex;
  byId: Map<string, GeneratedIndex['entities'][number]>;
  byType: Map<string, GeneratedIndex['entities']>;
}

interface CachedIndexEntry extends IndexLookup {
  mtimeMs: number;
  size: number;
}

const indexCache = new Map<string, CachedIndexEntry>();

function buildLookup(index: GeneratedIndex, mtimeMs: number, size: number): CachedIndexEntry {
  const byId = new Map<string, GeneratedIndex['entities'][number]>();
  const byType = new Map<string, GeneratedIndex['entities']>();
  for (const row of index.entities) {
    byId.set(row.id, row);
    const list = byType.get(row.entityType);
    if (list) list.push(row);
    else byType.set(row.entityType, [row]);
  }
  return { index, byId, byType, mtimeMs, size };
}

export function invalidateIndexCache(root?: string): void {
  if (root) indexCache.delete(path.resolve(root));
  else indexCache.clear();
}

/**
 * Persist the disposable index. The index is rebuildable, so on Windows we tolerate
 * a locked target (concurrent reader / AV scanner) by retrying the atomic replace and
 * finally falling back to a direct write rather than throwing.
 */
export function writeIndexFile(root: string, index: GeneratedIndex): GeneratedIndex {
  const resolvedRoot = path.resolve(root);
  const generatedDir = path.join(resolvedRoot, '.generated');
  fs.mkdirSync(generatedDir, { recursive: true });
  const target = path.join(generatedDir, 'index.json');
  const temp = path.join(generatedDir, `index.${process.pid}.${Date.now()}.tmp.json`);
  const payload = serializeCanonicalJson(index);
  fs.writeFileSync(temp, payload, 'utf8');

  let renamed = false;
  for (let attempt = 0; attempt < 5 && !renamed; attempt++) {
    try {
      renameSyncWithRetry(temp, target);
      renamed = true;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if ((code === 'EPERM' || code === 'EEXIST' || code === 'EBUSY') && attempt < 4) {
        const until = Date.now() + 20;
        while (Date.now() < until) {
          /* brief spin before retrying the replace */
        }
        continue;
      }
      try {
        fs.writeFileSync(target, payload, 'utf8');
        renamed = true;
      } finally {
        try {
          fs.rmSync(temp, { force: true });
        } catch {
          // ignore
        }
      }
    }
  }
  try {
    const stat = fs.statSync(target);
    indexCache.set(resolvedRoot, buildLookup(index, stat.mtimeMs, stat.size));
  } catch {
    indexCache.delete(resolvedRoot);
  }
  return index;
}

export function rebuildIndex(root: string, opts?: { fresh?: boolean }): GeneratedIndex {
  if (opts?.fresh) {
    invalidateSnapshotCache(root);
    invalidateIndexCache(root);
  }
  const snapshot = loadSnapshotCached(root);
  return writeIndexFile(root, buildIndex(snapshot));
}

/** Patch one entity's display order and rewrite the index. No coverage rebuild. */
export function patchIndexedDisplayOrder(
  root: string,
  id: string,
  displayOrder: number | undefined,
): boolean {
  const index = readIndex(root);
  if (!index) return false;
  const idx = index.entities.findIndex((entity) => entity.id === id);
  if (idx < 0) return false;
  const entities = [...index.entities];
  const nextRow = { ...entities[idx]! };
  if (typeof displayOrder === 'number') nextRow.displayOrder = displayOrder;
  else delete nextRow.displayOrder;
  entities[idx] = nextRow;
  writeIndexFile(root, { ...index, entities });
  return true;
}

/**
 * Mtime + size validated in-memory lookup for `.generated/index.json`.
 * Avoids re-reading and JSON.parse'ing the full index on every entity query/get.
 */
export function getIndexLookup(root: string): IndexLookup | null {
  const resolvedRoot = path.resolve(root);
  const target = path.join(resolvedRoot, '.generated', 'index.json');
  let stat: fs.Stats;
  try {
    stat = fs.statSync(target);
  } catch {
    indexCache.delete(resolvedRoot);
    return null;
  }
  const cached = indexCache.get(resolvedRoot);
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
    return cached;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(target, 'utf8')) as GeneratedIndex;
    const entry = buildLookup(parsed, stat.mtimeMs, stat.size);
    indexCache.set(resolvedRoot, entry);
    return entry;
  } catch {
    indexCache.delete(resolvedRoot);
    return null;
  }
}

export function readIndex(root: string): GeneratedIndex | null {
  return getIndexLookup(root)?.index ?? null;
}

/** Prefer first-class `code`, fall back to legacy extensions.catalogCode. */
export function assetCodeFromRecord(record: Record<string, unknown>): string | undefined {
  if (typeof record.code === 'string' && record.code.trim()) return record.code.trim();
  const extensions = record.extensions;
  if (extensions && typeof extensions === 'object' && !Array.isArray(extensions)) {
    const catalogCode = (extensions as Record<string, unknown>).catalogCode;
    if (typeof catalogCode === 'string' && catalogCode.trim()) return catalogCode.trim();
  }
  return undefined;
}

function nestedString(value: unknown, key: string): string | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const nested = (value as Record<string, unknown>)[key];
  return typeof nested === 'string' ? nested : undefined;
}

function nestedBoolean(value: unknown, key: string): boolean | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const nested = (value as Record<string, unknown>)[key];
  return typeof nested === 'boolean' ? nested : undefined;
}

function journalArticle(record: Record<string, unknown>): Record<string, unknown> | null {
  if (record.entityType !== 'journal_article') return null;
  const article = record.article;
  if (!article || typeof article !== 'object' || Array.isArray(article)) return null;
  return article as Record<string, unknown>;
}

function journalString(record: Record<string, unknown>, key: string): string | undefined {
  const value = journalArticle(record)?.[key];
  return typeof value === 'string' ? value : undefined;
}

function journalStringArray(record: Record<string, unknown>, key: string): string[] | undefined {
  return stringArray(journalArticle(record)?.[key]);
}

function stringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const values = value.filter(
    (candidate): candidate is string =>
      typeof candidate === 'string' && candidate.length > 0,
  );
  return values.length > 0 ? values : undefined;
}

function summarySnippetFromRecord(record: Record<string, unknown>): string | undefined {
  const candidates = [
    record.description,
    record.summary,
    record.overview,
    record.excerpt,
    journalString(record, 'summary'),
    journalString(record, 'excerpt'),
    journalString(record, 'description'),
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      const normalized = candidate.trim();
      return normalized.length > 500 ? normalized.slice(0, 500) : normalized;
    }
  }
  return undefined;
}
