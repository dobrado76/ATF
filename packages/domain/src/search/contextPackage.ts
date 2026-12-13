import fs from 'node:fs';
import path from 'node:path';
import type { GeneratedIndex } from '../indexBuilder.js';

export type ContextScope = 'global' | 'ip' | 'asset' | 'excerpts';

export type ContextPackage = {
  scope: ContextScope;
  focusId?: string;
  generatedAt: string;
  bounded: true;
  summary: {
    libraryId: string | null;
    entityCount: number;
    includedIds: string[];
  };
  entities: Array<{
    id: string;
    entityType: string;
    title?: string;
    path: string;
    status?: string;
    record?: Record<string, unknown>;
  }>;
  markdownExcerpts: Array<{
    entityId: string;
    provenance: string;
    excerpt: string;
  }>;
  relationships: Array<{
    id: string;
    type: string;
    fromId: string;
    toId: string;
  }>;
  notes: string[];
};

const MAX_GLOBAL_ENTITIES = 40;
const MAX_EXCERPT_CHARS = 600;

/**
 * Build a bounded hierarchical context package.
 * Never loads the full corpus by default.
 */
export function buildContextPackage(input: {
  libraryRoot: string;
  index: GeneratedIndex;
  scope: ContextScope;
  focusId?: string;
  includeRecords?: boolean;
}): ContextPackage {
  const { libraryRoot, index, scope } = input;
  const notes: string[] = [];
  const entities: ContextPackage['entities'] = [];
  const markdownExcerpts: ContextPackage['markdownExcerpts'] = [];
  let relationships: ContextPackage['relationships'] = [];

  if (scope === 'global') {
    notes.push(`Global package capped at ${MAX_GLOBAL_ENTITIES} entities.`);
    const selected = [...index.entities]
      .sort((a, b) => a.entityType.localeCompare(b.entityType) || a.id.localeCompare(b.id))
      .slice(0, MAX_GLOBAL_ENTITIES);
    for (const e of selected) {
      entities.push(toEntity(e, libraryRoot, Boolean(input.includeRecords)));
    }
    relationships = index.relationships.slice(0, 30);
  } else if (scope === 'ip') {
    const ipId = input.focusId;
    if (!ipId) throw new Error('IP-scoped context requires focusId');
    const ip = index.entities.find((e) => e.id === ipId && e.entityType === 'ip');
    if (!ip) throw new Error(`IP not found: ${ipId}`);
    entities.push(toEntity(ip, libraryRoot, true));
    const children = index.entities.filter(
      (e) => e.ipId === ipId || e.path.startsWith(path.dirname(ip.path) + '/'),
    );
    for (const e of children.slice(0, 60)) {
      entities.push(toEntity(e, libraryRoot, Boolean(input.includeRecords)));
    }
    const ids = new Set(entities.map((e) => e.id));
    relationships = index.relationships.filter((r) => ids.has(r.fromId) || ids.has(r.toId));
    pushMarkdown(libraryRoot, ip, markdownExcerpts);
  } else if (scope === 'asset' || scope === 'excerpts') {
    const assetId = input.focusId;
    if (!assetId) throw new Error('Asset-scoped context requires focusId');
    const asset = index.entities.find((e) => e.id === assetId && e.entityType === 'asset');
    if (!asset) throw new Error(`Asset not found: ${assetId}`);
    entities.push(toEntity(asset, libraryRoot, true));
    const related = index.entities.filter(
      (e) =>
        e.assetId === assetId ||
        (e.path.startsWith(path.dirname(asset.path) + '/') && e.id !== assetId),
    );
    for (const e of related) {
      entities.push(toEntity(e, libraryRoot, scope === 'asset'));
    }
    const ids = new Set(entities.map((e) => e.id));
    relationships = index.relationships.filter((r) => ids.has(r.fromId) || ids.has(r.toId));
    pushMarkdown(libraryRoot, asset, markdownExcerpts);
    if (scope === 'excerpts') {
      notes.push('Excerpts scope: records omitted except focus asset; markdown excerpts included.');
    }
  }

  return {
    scope,
    focusId: input.focusId,
    generatedAt: new Date().toISOString(),
    bounded: true,
    summary: {
      libraryId: index.libraryId,
      entityCount: entities.length,
      includedIds: entities.map((e) => e.id),
    },
    entities,
    markdownExcerpts,
    relationships,
    notes,
  };
}

function toEntity(
  e: GeneratedIndex['entities'][number],
  libraryRoot: string,
  includeRecord: boolean,
): ContextPackage['entities'][number] {
  const row: ContextPackage['entities'][number] = {
    id: e.id,
    entityType: e.entityType,
    title: e.title,
    path: e.path,
    status: e.status,
  };
  if (includeRecord) {
    const absolute = path.join(libraryRoot, e.path);
    if (fs.existsSync(absolute)) {
      try {
        row.record = JSON.parse(fs.readFileSync(absolute, 'utf8')) as Record<string, unknown>;
      } catch {
        // skip malformed
      }
    }
  }
  return row;
}

function pushMarkdown(
  libraryRoot: string,
  entity: GeneratedIndex['entities'][number],
  out: ContextPackage['markdownExcerpts'],
): void {
  const dir = path.join(libraryRoot, path.dirname(entity.path));
  const file = path.join(dir, 'summary.md');
  if (!fs.existsSync(file)) return;
  try {
    const text = fs.readFileSync(file, 'utf8');
    out.push({
      entityId: entity.id,
      provenance: path.relative(libraryRoot, file).replaceAll('\\', '/'),
      excerpt: text.slice(0, MAX_EXCERPT_CHARS),
    });
  } catch {
    // ignore
  }
}
