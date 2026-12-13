import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import {
  buildContextPackage,
  collectEntityMarkdownFiles,
  createSavedSearchId,
  normalizeMarkdown,
  normalizeSearchText,
  readEntityJsonTextFields,
  readIndex,
  rebuildIndex,
  safeLoadWikiPages,
  searchLibrary,
  SemanticModel,
  extractText,
  type ContextScope,
  type GeneratedIndex,
  type SavedSearch,
  type SearchFacets,
  type SearchQuery,
  type SearchResult,
} from '@mmg/domain';
import type { WikiPage } from '@mmg/domain/wiki';
import { serializeCanonicalJson } from '@mmg/schemas';
import type {
  ContextPackageDto,
  SavedSearchDto,
  SearchQueryDto,
  SearchResultDto,
} from '../shared/contracts.js';
import { libraryService } from './libraryService.js';

function savedPath(): string {
  return path.join(app.getPath('userData'), 'saved-searches.json');
}

export function runSearch(query: SearchQueryDto): SearchResultDto {
  const root = libraryService.assertOpen();
  const index = readIndex(root) ?? rebuildIndex(root);
  const result = searchLibrary({
    libraryRoot: root,
    index,
    query: query as SearchQuery,
  });

  const q = query.q?.trim();
  if ((query as SearchQuery).semantic && q && q.length >= 2) {
    return blendSemantic(root, index, result, q, query.limit ?? 50);
  }
  return result;
}

function entityMatchesFacets(
  e: GeneratedIndex['entities'][number],
  facets?: SearchFacets,
): boolean {
  if (!facets) return true;
  if (facets.entityType && e.entityType !== facets.entityType) return false;
  if (facets.status && e.status !== facets.status) return false;
  if (facets.priority && e.priority !== facets.priority) return false;
  if (facets.ipId && e.ipId !== facets.ipId) return false;
  if (facets.assetId && e.assetId !== facets.assetId) return false;
  return true;
}

function wikiMatchesFacets(page: WikiPage, facets?: SearchFacets): boolean {
  if (!facets) return true;
  if (facets.entityType && facets.entityType !== 'wiki_page') return false;
  if (facets.status && page.status !== facets.status && page.knowledgeStatus !== facets.status) {
    return false;
  }
  if (facets.priority || facets.ipId || facets.assetId) return false;
  return true;
}

/** Build an offline semantic corpus from index metadata + Wiki pages + Blog articles + all IP/Asset markdown, then merge hits. */
function blendSemantic(
  root: string,
  index: GeneratedIndex,
  base: SearchResult,
  q: string,
  limit: number,
): SearchResultDto {
  const facets = base.query.facets;
  const entityById = new Map(index.entities.map((e) => [e.id, e]));
  const scopedEntities = index.entities.filter((e) => entityMatchesFacets(e, facets));
  const docs: Array<{ id: string; text: string }> = [];

  for (const e of scopedEntities) {
    const directIp = e.ipId ? entityById.get(e.ipId) : undefined;
    const parentProject = e.projectId ? entityById.get(e.projectId) : undefined;
    const parentAsset = e.assetId ? entityById.get(e.assetId) : undefined;
    const parentIp =
      directIp ??
      (parentAsset?.ipId ? entityById.get(parentAsset.ipId) : undefined) ??
      (parentProject?.ipId ? entityById.get(parentProject.ipId) : undefined);

    const parts: string[] = [
      e.title ?? '',
      e.entityType,
      e.status ?? '',
      e.priority ?? '',
      e.slug ?? '',
      normalizeSearchText(e.slug ?? ''),
      normalizeSearchText(e.path),
      e.code ?? '',
      e.description ?? '',
      e.nextAction ?? '',
      ...(e.tags ?? []),
      ...(parentIp
        ? [parentIp.title ?? '', normalizeSearchText(parentIp.slug ?? ''), parentIp.code ?? '']
        : []),
      ...(parentProject
        ? [parentProject.title ?? '', normalizeSearchText(parentProject.slug ?? '')]
        : []),
      ...(parentAsset
        ? [parentAsset.title ?? '', normalizeSearchText(parentAsset.slug ?? '')]
        : []),
    ];

    if (e.entityType === 'asset' || e.entityType === 'ip') {
      const dir = path.join(root, path.dirname(e.path));
      for (const file of collectEntityMarkdownFiles(dir, {
        skipAssetsSubdir: e.entityType === 'ip',
      })) {
        const extracted = extractText(file);
        if (extracted) parts.push(extracted);
      }
    }

    const jsonFields = readEntityJsonTextFields(root, e.path);
    if (jsonFields) {
      parts.push(...jsonFields.tags);
      for (const meta of jsonFields.metadataTexts) {
        parts.push(meta, normalizeSearchText(meta));
      }
      for (const body of jsonFields.bodyTexts) {
        parts.push(normalizeMarkdown(body));
      }
    }

    docs.push({ id: e.id, text: parts.filter(Boolean).join(' ') });
  }

  const wikiByDocId = new Map<string, WikiPage>();
  const scopedWiki = safeLoadWikiPages(root).filter((p) => wikiMatchesFacets(p, facets));
  for (const page of scopedWiki) {
    const docId = `wiki:${page.relativePath}`;
    wikiByDocId.set(docId, page);
    const text = [
      page.title,
      page.relativePath,
      page.description,
      ...page.aliases,
      ...page.tags,
      ...page.headings,
      normalizeMarkdown(page.body || page.markdown),
    ]
      .filter(Boolean)
      .join(' ');
    docs.push({ id: docId, text });
  }

  const model = new SemanticModel(docs);
  const semanticHits = model.rank(q, limit);
  const byId = new Map(scopedEntities.map((e) => [e.id, e]));
  const existing = new Set<string>();
  for (const h of base.hits) {
    existing.add(h.entityId);
    if (h.entityType === 'wiki_page') existing.add(`wiki:${h.path}`);
  }

  const merged = [...base.hits];
  for (const hit of semanticHits) {
    if (existing.has(hit.id)) continue;
    const wikiPage = wikiByDocId.get(hit.id);
    if (wikiPage) {
      if (existing.has(wikiPage.id)) continue;
      merged.push({
        kind: 'semantic',
        entityId: wikiPage.id,
        entityType: 'wiki_page',
        title: wikiPage.title,
        path: wikiPage.relativePath,
        provenance: wikiPage.relativePath,
        ...(wikiPage.description ? { excerpt: wikiPage.description } : {}),
        score: Math.round(400 + hit.score * 199),
      });
      continue;
    }
    const entity = byId.get(hit.id);
    if (!entity) continue;
    merged.push({
      kind: 'semantic',
      entityId: entity.id,
      entityType: entity.entityType,
      title: entity.title,
      path: entity.path,
      ...(entity.blogId ? { blogId: entity.blogId } : {}),
      // Map cosine 0..1 into the 400-599 band so lexical matches still rank first.
      score: Math.round(400 + hit.score * 199),
    });
  }
  merged.sort((a, b) => b.score - a.score || a.entityId.localeCompare(b.entityId));
  return { ...base, hits: merged.slice(0, limit), total: merged.length };
}

export function runContextPackage(input: {
  scope: ContextScope;
  focusId?: string;
  includeRecords?: boolean;
}): ContextPackageDto {
  const root = libraryService.assertOpen();
  const index = readIndex(root) ?? rebuildIndex(root);
  return buildContextPackage({
    libraryRoot: root,
    index,
    scope: input.scope,
    focusId: input.focusId,
    includeRecords: input.includeRecords,
  });
}

export function listSavedSearches(): SavedSearchDto[] {
  const file = savedPath();
  if (!fs.existsSync(file)) return [];
  return JSON.parse(fs.readFileSync(file, 'utf8')) as SavedSearchDto[];
}

export function saveSavedSearch(input: {
  id?: string;
  name: string;
  query: SearchQueryDto;
}): SavedSearchDto {
  const all = listSavedSearches();
  const now = new Date().toISOString();
  const existing = input.id ? all.find((s) => s.id === input.id) : undefined;
  const row: SavedSearch = {
    id: existing?.id ?? createSavedSearchId(),
    name: input.name,
    query: input.query,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  const next = existing
    ? all.map((s) => (s.id === existing.id ? row : s))
    : [...all, row];
  fs.mkdirSync(path.dirname(savedPath()), { recursive: true });
  fs.writeFileSync(savedPath(), serializeCanonicalJson(next), 'utf8');
  return row;
}

export function deleteSavedSearch(id: string): void {
  const next = listSavedSearches().filter((s) => s.id !== id);
  fs.writeFileSync(savedPath(), serializeCanonicalJson(next), 'utf8');
}
