import fs from 'node:fs';
import path from 'node:path';
import type { GeneratedIndex } from '../indexBuilder.js';
import type { WikiPage } from '../wiki/pages.js';
import { loadPages, resolveVault } from '../wiki/vault.js';

export const MAX_SEARCH_MARKDOWN_BYTES = 512 * 1024;
const MAX_RECORD_JSON_BYTES = 512 * 1024;
const MAX_METADATA_TEXTS = 200;
const MAX_METADATA_TOTAL_CHARS = 32 * 1024;
const MAX_JSON_DEPTH = 8;
const MAX_JSON_STRING_CHARS = 2000;
const SKIP_SCAN_DIRS = new Set(['node_modules', 'dist', 'out', 'build', '.git', '.generated']);
const SKIP_JSON_KEYS = new Set([
  '$schema',
  'schemaVersion',
  'id',
  'entityId',
  'entityType',
  'createdAt',
  'updatedAt',
  'deletedAt',
  'archivedAt',
  'publishedAt',
  'scheduledAt',
  'observedAt',
  'startsAt',
  'endsAt',
  'dueAt',
  'status',
  'editorialStatus',
  'priority',
  'urgency',
  'health',
  'ipId',
  'assetId',
  'projectId',
  'blogId',
  'campaignId',
  'promotionId',
  'metricId',
  'marketingProfileId',
  'sourceIdeaId',
  'parentId',
  'revisionToken',
  'hash',
  'sha256',
  'checksum',
  'url',
  'href',
  'publicUrl',
  'thumbnailUrl',
  'imageUrl',
  'avatarUrl',
  'iconUrl',
  'body',
  'markdown',
  'tags',
  'topics',
]);
const NOISE_VALUE_RE = /^(?:mmg:\/\/|data:|https?:\/\/|\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})/i;

/**
 * Lowercase and collapse path/slug separators (`-`, `_`, `/`, `\`) and whitespace
 * into single spaces so space-separated queries match slugs and paths.
 */
export function normalizeSearchText(text: string): string {
  return text
    .toLowerCase()
    .replaceAll(/[-_/\\]+/g, ' ')
    .replaceAll(/\s+/g, ' ')
    .trim();
}

function textEqualsQuery(text: string, qLower: string, qNorm: string): boolean {
  if (!text) return false;
  if (text.toLowerCase() === qLower) return true;
  return qNorm.length > 0 && normalizeSearchText(text) === qNorm;
}

function textStartsWithQuery(text: string, qLower: string, qNorm: string): boolean {
  if (!text) return false;
  if (text.toLowerCase().startsWith(qLower)) return true;
  return qNorm.length > 0 && normalizeSearchText(text).startsWith(qNorm);
}

function textMatchesQuery(text: string, qLower: string, qNorm: string): boolean {
  if (!text) return false;
  if (text.toLowerCase().includes(qLower)) return true;
  return qNorm.length > 0 && normalizeSearchText(text).includes(qNorm);
}

export type SearchHitKind =
  | 'exact_id'
  | 'title'
  | 'alias'
  | 'tag'
  | 'metadata'
  | 'facet'
  | 'markdown'
  | 'source'
  | 'semantic';

export type SearchHit = {
  kind: SearchHitKind;
  entityId: string;
  entityType: string;
  title?: string;
  path: string;
  score: number;
  excerpt?: string;
  provenance?: string;
  blogId?: string;
};

export type SearchFacets = {
  entityType?: string;
  status?: string;
  priority?: string;
  ipId?: string;
  assetId?: string;
};

export type SearchQuery = {
  q?: string;
  facets?: SearchFacets;
  /** Include markdown full-text hits (default true when q present). */
  includeMarkdown?: boolean;
  /** Attempt lazy source text extraction for matching sources (default false). */
  includeSources?: boolean;
  /** Blend in offline semantic (TF-IDF cosine) ranking. */
  semantic?: boolean;
  limit?: number;
};

export type SearchResult = {
  query: SearchQuery;
  hits: SearchHit[];
  total: number;
  facets: {
    entityTypes: Array<{ value: string; count: number }>;
    statuses: Array<{ value: string; count: number }>;
    priorities: Array<{ value: string; count: number }>;
  };
};

function compareHits(a: SearchHit, b: SearchHit): number {
  if (b.score !== a.score) return b.score - a.score;
  const typeCmp = a.entityType.localeCompare(b.entityType);
  if (typeCmp !== 0) return typeCmp;
  const idCmp = a.entityId.localeCompare(b.entityId);
  if (idCmp !== 0) return idCmp;
  return (a.provenance ?? a.path).localeCompare(b.provenance ?? b.path);
}

/** Safely load maintained Wiki pages from the library vault, returning [] when no vault exists. */
export function safeLoadWikiPages(libraryRoot: string): WikiPage[] {
  try {
    const vaultRoot = resolveVault(libraryRoot);
    if (!fs.existsSync(vaultRoot)) return [];
    return loadPages(vaultRoot);
  } catch {
    return [];
  }
}

/**
 * Recursively collect `.md` files inside an entity directory (e.g. IP or Asset),
 * skipping hidden/generated directories and capping individual file sizes.
 */
export function collectEntityMarkdownFiles(
  dir: string,
  options?: { skipAssetsSubdir?: boolean; maxBytes?: number },
): string[] {
  const maxBytes = options?.maxBytes ?? MAX_SEARCH_MARKDOWN_BYTES;
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;

  const visit = (current: string, depth: number) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') || SKIP_SCAN_DIRS.has(entry.name)) continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (options?.skipAssetsSubdir && depth === 0 && entry.name.toLowerCase() === 'assets') {
          continue;
        }
        if (
          depth > 0 &&
          (fs.existsSync(path.join(full, 'asset.json')) || fs.existsSync(path.join(full, 'ip.json')))
        ) {
          continue;
        }
        visit(full, depth + 1);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
        try {
          const stat = fs.statSync(full);
          if (stat.size <= maxBytes) results.push(full);
        } catch {
          // ignore unreadable file
        }
      }
    }
  };

  visit(dir, 0);
  results.sort((a, b) => a.localeCompare(b));
  return results;
}

export type EntityJsonTextFields = {
  tags: string[];
  metadataTexts: string[];
  bodyTexts: string[];
  blogId?: string;
};

function pushString(target: string[], value: unknown): void {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length > 0) target.push(trimmed);
  }
}

function pushStringArray(target: string[], value: unknown): void {
  if (!Array.isArray(value)) return;
  for (const item of value) {
    if (typeof item === 'string' && item.trim().length > 0) {
      target.push(item.trim());
    }
  }
}

/** Read searchable metadata, tags, and body fields from a canonical entity JSON file. */
export function readEntityJsonTextFields(
  libraryRoot: string,
  entityPath: string,
): EntityJsonTextFields | null {
  const absolute = path.join(libraryRoot, entityPath);
  if (!fs.existsSync(absolute)) return null;
  try {
    const stat = fs.statSync(absolute);
    if (!stat.isFile() || stat.size > MAX_RECORD_JSON_BYTES) return null;
    const record = JSON.parse(fs.readFileSync(absolute, 'utf8')) as Record<string, unknown>;
    const tags: string[] = [];
    const metadataTexts: string[] = [];
    const bodyTexts: string[] = [];
    const seenMeta = new Set<string>();
    let totalMetaChars = 0;

    const addMetadata = (value: unknown): void => {
      if (typeof value !== 'string') return;
      if (metadataTexts.length >= MAX_METADATA_TEXTS || totalMetaChars >= MAX_METADATA_TOTAL_CHARS) {
        return;
      }
      const trimmed = value.trim();
      if (trimmed.length === 0 || trimmed.length > MAX_JSON_STRING_CHARS) return;
      if (NOISE_VALUE_RE.test(trimmed)) return;
      if (seenMeta.has(trimmed)) return;
      seenMeta.add(trimmed);
      metadataTexts.push(trimmed);
      totalMetaChars += trimmed.length;
    };

    pushStringArray(tags, record.tags);
    pushStringArray(tags, record.topics);

    for (const key of [
      'description',
      'summary',
      'overview',
      'notes',
      'excerpt',
      'slug',
      'code',
      'nextAction',
    ]) {
      addMetadata(record[key]);
    }

    pushString(bodyTexts, record.body);

    const article =
      record.article && typeof record.article === 'object' && !Array.isArray(record.article)
        ? (record.article as Record<string, unknown>)
        : null;
    if (article) {
      pushStringArray(tags, article.tags);
      for (const key of ['summary', 'excerpt', 'description', 'slug', 'postId']) {
        addMetadata(article[key]);
      }
      pushString(bodyTexts, article.markdown);
    }

    const collectNestedStrings = (value: unknown, depth: number): void => {
      if (
        depth > MAX_JSON_DEPTH ||
        metadataTexts.length >= MAX_METADATA_TEXTS ||
        totalMetaChars >= MAX_METADATA_TOTAL_CHARS
      ) {
        return;
      }
      if (typeof value === 'string') {
        addMetadata(value);
        return;
      }
      if (Array.isArray(value)) {
        for (const item of value) {
          collectNestedStrings(item, depth + 1);
          if (
            metadataTexts.length >= MAX_METADATA_TEXTS ||
            totalMetaChars >= MAX_METADATA_TOTAL_CHARS
          ) {
            return;
          }
        }
        return;
      }
      if (value && typeof value === 'object') {
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
          if (SKIP_JSON_KEYS.has(k)) continue;
          if (depth === 0 && k === 'title') continue;
          collectNestedStrings(v, depth + 1);
          if (
            metadataTexts.length >= MAX_METADATA_TEXTS ||
            totalMetaChars >= MAX_METADATA_TOTAL_CHARS
          ) {
            return;
          }
        }
      }
    };

    collectNestedStrings(record, 0);

    const blogId = typeof record.blogId === 'string' ? record.blogId : undefined;
    return { tags, metadataTexts, bodyTexts, blogId };
  } catch {
    return null;
  }
}

function matchesWikiFacets(page: WikiPage, facets?: SearchFacets): boolean {
  if (!facets) return true;
  if (facets.entityType && facets.entityType !== 'wiki_page') return false;
  if (facets.status && page.status !== facets.status && page.knowledgeStatus !== facets.status) {
    return false;
  }
  if (facets.priority || facets.ipId || facets.assetId) return false;
  return true;
}

function facetCounts(
  entities: GeneratedIndex['entities'],
  wikiPages: readonly WikiPage[] = [],
): SearchResult['facets'] {
  const entityTypes = new Map<string, number>();
  const statuses = new Map<string, number>();
  const priorities = new Map<string, number>();
  for (const e of entities) {
    entityTypes.set(e.entityType, (entityTypes.get(e.entityType) ?? 0) + 1);
    if (e.status) statuses.set(e.status, (statuses.get(e.status) ?? 0) + 1);
    if (e.priority) priorities.set(e.priority, (priorities.get(e.priority) ?? 0) + 1);
  }
  if (wikiPages.length > 0) {
    entityTypes.set('wiki_page', (entityTypes.get('wiki_page') ?? 0) + wikiPages.length);
    for (const page of wikiPages) {
      const st = page.status ?? page.knowledgeStatus;
      if (st) statuses.set(st, (statuses.get(st) ?? 0) + 1);
    }
  }
  const toList = (m: Map<string, number>) =>
    [...m.entries()]
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  return {
    entityTypes: toList(entityTypes),
    statuses: toList(statuses),
    priorities: toList(priorities),
  };
}

function matchesFacets(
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

function excerptAround(text: string, needle: string, radius = 80): string {
  const lower = text.toLowerCase();
  let idx = lower.indexOf(needle.toLowerCase());
  let matchLen = needle.length;
  if (idx < 0) {
    const qNorm = normalizeSearchText(needle);
    if (qNorm.length > 0) {
      const tokens = qNorm.split(' ').map((t) => t.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      const re = new RegExp(tokens.join('[-_/\\\\\\s]+'), 'i');
      const m = re.exec(text);
      if (m) {
        idx = m.index;
        matchLen = m[0].length;
      }
    }
  }
  if (idx < 0) return text.slice(0, radius * 2);
  const start = Math.max(0, idx - radius);
  const end = Math.min(text.length, idx + matchLen + radius);
  const slice = text.slice(start, end).replaceAll(/\s+/g, ' ').trim();
  return `${start > 0 ? '…' : ''}${slice}${end < text.length ? '…' : ''}`;
}

function wikiSeenKey(page: WikiPage): string {
  return `wiki:${page.relativePath}`;
}

function wikiSlug(relativePath: string): string {
  return path.basename(relativePath, path.extname(relativePath)).toLowerCase();
}

function entityIdentityMatches(
  entity: GeneratedIndex['entities'][number],
  qLower: string,
  qNorm: string,
): boolean {
  const title = entity.title ?? '';
  const slug =
    entity.slug ??
    (entity.entityType === 'ip' || entity.entityType === 'asset'
      ? path.basename(path.dirname(entity.path))
      : '');
  const code = entity.code ?? '';
  return (
    textMatchesQuery(title, qLower, qNorm) ||
    (slug.length > 0 && textMatchesQuery(slug, qLower, qNorm)) ||
    (code.length > 0 && textMatchesQuery(code, qLower, qNorm))
  );
}

function findParentMatch(
  e: GeneratedIndex['entities'][number],
  entityById: Map<string, GeneratedIndex['entities'][number]>,
  qLower: string,
  qNorm: string,
): { label: string; parent: GeneratedIndex['entities'][number] } | null {
  const directIp = e.ipId ? entityById.get(e.ipId) : undefined;
  const parentProject = e.projectId ? entityById.get(e.projectId) : undefined;
  const parentAsset = e.assetId ? entityById.get(e.assetId) : undefined;
  const parentIp =
    directIp ??
    (parentAsset?.ipId ? entityById.get(parentAsset.ipId) : undefined) ??
    (parentProject?.ipId ? entityById.get(parentProject.ipId) : undefined);

  if (parentIp && parentIp.id !== e.id && entityIdentityMatches(parentIp, qLower, qNorm)) {
    return { label: 'IP', parent: parentIp };
  }
  if (
    parentProject &&
    parentProject.id !== e.id &&
    entityIdentityMatches(parentProject, qLower, qNorm)
  ) {
    return { label: 'Project', parent: parentProject };
  }
  if (parentAsset && parentAsset.id !== e.id && entityIdentityMatches(parentAsset, qLower, qNorm)) {
    return { label: 'Asset', parent: parentAsset };
  }
  return null;
}

/**
 * Deterministic exact + structured + metadata/tag + parent-context + optional markdown search.
 * Ordering: exact_id (1000) > title/alias (700–900) > tag/metadata (650)
 * > parent IP/Project/Asset (640) > path (630) > markdown (600)
 * > source (550) > facet (500) > semantic (400–599).
 */
export function searchLibrary(input: {
  libraryRoot: string;
  index: GeneratedIndex;
  query: SearchQuery;
}): SearchResult {
  const { libraryRoot, index } = input;
  const query = input.query;
  const limit = query.limit ?? 50;
  const q = query.q?.trim() ?? '';
  const qLower = q.toLowerCase();
  const qNorm = normalizeSearchText(q);
  const hits: SearchHit[] = [];
  const seen = new Set<string>();

  const entityById = new Map(index.entities.map((e) => [e.id, e]));
  const scoped = index.entities.filter((e) => matchesFacets(e, query.facets));
  const allWikiPages = safeLoadWikiPages(libraryRoot);
  const scopedWikiPages = allWikiPages.filter((p) => matchesWikiFacets(p, query.facets));

  if (q) {
    // 1. Exact ID (score 1000)
    for (const e of scoped) {
      if (e.id === q || e.id.toLowerCase() === qLower) {
        hits.push({
          kind: 'exact_id',
          entityId: e.id,
          entityType: e.entityType,
          title: e.title,
          path: e.path,
          score: 1000,
          ...(e.blogId ? { blogId: e.blogId } : {}),
        });
        seen.add(e.id);
      }
    }
    for (const page of scopedWikiPages) {
      if (
        page.id === q ||
        page.id.toLowerCase() === qLower ||
        page.relativePath.toLowerCase() === qLower
      ) {
        hits.push({
          kind: 'exact_id',
          entityId: page.id,
          entityType: 'wiki_page',
          title: page.title,
          path: page.relativePath,
          score: 1000,
          provenance: page.relativePath,
        });
        seen.add(wikiSeenKey(page));
      }
    }

    // 2. Title / alias / slug / code (score 700–900)
    for (const e of scoped) {
      if (seen.has(e.id)) continue;
      const title = e.title ?? '';
      const titleLower = title.toLowerCase();
      const slug = (e.slug ?? path.basename(path.dirname(e.path))).toLowerCase();
      const code = (e.code ?? '').toLowerCase();
      if (
        textEqualsQuery(title, qLower, qNorm) ||
        textEqualsQuery(slug, qLower, qNorm) ||
        (code && textEqualsQuery(code, qLower, qNorm))
      ) {
        const isTitleHit =
          titleLower === qLower ||
          (slug !== qLower &&
            code !== qLower &&
            (textEqualsQuery(title, qLower, qNorm) || textStartsWithQuery(title, qLower, qNorm)));
        hits.push({
          kind: isTitleHit ? 'title' : 'alias',
          entityId: e.id,
          entityType: e.entityType,
          title: e.title,
          path: e.path,
          score: 900,
          ...(e.blogId ? { blogId: e.blogId } : {}),
        });
        seen.add(e.id);
      } else if (
        textStartsWithQuery(title, qLower, qNorm) ||
        textStartsWithQuery(slug, qLower, qNorm) ||
        (code && textStartsWithQuery(code, qLower, qNorm))
      ) {
        hits.push({
          kind: 'title',
          entityId: e.id,
          entityType: e.entityType,
          title: e.title,
          path: e.path,
          score: 800,
          ...(e.blogId ? { blogId: e.blogId } : {}),
        });
        seen.add(e.id);
      } else if (
        textMatchesQuery(title, qLower, qNorm) ||
        textMatchesQuery(e.id, qLower, qNorm) ||
        textMatchesQuery(slug, qLower, qNorm) ||
        (code && textMatchesQuery(code, qLower, qNorm))
      ) {
        hits.push({
          kind: 'title',
          entityId: e.id,
          entityType: e.entityType,
          title: e.title,
          path: e.path,
          score: 700,
          ...(e.blogId ? { blogId: e.blogId } : {}),
        });
        seen.add(e.id);
      }
    }

    for (const page of scopedWikiPages) {
      const key = wikiSeenKey(page);
      if (seen.has(key)) continue;
      const titleLower = page.title.toLowerCase();
      const slug = wikiSlug(page.relativePath);
      const aliases = page.aliases;
      if (
        textEqualsQuery(page.title, qLower, qNorm) ||
        textEqualsQuery(slug, qLower, qNorm) ||
        aliases.some((a) => textEqualsQuery(a, qLower, qNorm))
      ) {
        const isTitleHit =
          titleLower === qLower ||
          (slug !== qLower &&
            (textEqualsQuery(page.title, qLower, qNorm) ||
              textStartsWithQuery(page.title, qLower, qNorm)));
        hits.push({
          kind: isTitleHit ? 'title' : 'alias',
          entityId: page.id,
          entityType: 'wiki_page',
          title: page.title,
          path: page.relativePath,
          score: 900,
          ...(page.description ? { excerpt: page.description } : {}),
          provenance: page.relativePath,
        });
        seen.add(key);
      } else if (
        textStartsWithQuery(page.title, qLower, qNorm) ||
        textStartsWithQuery(slug, qLower, qNorm) ||
        aliases.some((a) => textStartsWithQuery(a, qLower, qNorm))
      ) {
        hits.push({
          kind: 'title',
          entityId: page.id,
          entityType: 'wiki_page',
          title: page.title,
          path: page.relativePath,
          score: 800,
          ...(page.description ? { excerpt: page.description } : {}),
          provenance: page.relativePath,
        });
        seen.add(key);
      } else if (
        textMatchesQuery(page.title, qLower, qNorm) ||
        textMatchesQuery(page.relativePath, qLower, qNorm) ||
        aliases.some((a) => textMatchesQuery(a, qLower, qNorm))
      ) {
        hits.push({
          kind: 'title',
          entityId: page.id,
          entityType: 'wiki_page',
          title: page.title,
          path: page.relativePath,
          score: 700,
          ...(page.description ? { excerpt: page.description } : {}),
          provenance: page.relativePath,
        });
        seen.add(key);
      }
    }

    // 3. Tag / metadata search (score 650)
    for (const e of scoped) {
      if (seen.has(e.id)) continue;
      const indexTags = e.tags ?? [];
      if (indexTags.some((t) => textMatchesQuery(t, qLower, qNorm))) {
        hits.push({
          kind: 'tag',
          entityId: e.id,
          entityType: e.entityType,
          title: e.title,
          path: e.path,
          score: 650,
          excerpt: `Tags: ${indexTags.join(', ')}`,
          provenance: e.path,
          ...(e.blogId ? { blogId: e.blogId } : {}),
        });
        seen.add(e.id);
        continue;
      }

      const indexMetaCandidates = [e.description, e.nextAction].filter(
        (v): v is string => typeof v === 'string' && v.trim().length > 0,
      );
      const indexMetaMatch = indexMetaCandidates.find((t) => textMatchesQuery(t, qLower, qNorm));
      if (indexMetaMatch) {
        hits.push({
          kind: 'metadata',
          entityId: e.id,
          entityType: e.entityType,
          title: e.title,
          path: e.path,
          score: 650,
          excerpt: excerptAround(indexMetaMatch, q),
          provenance: e.path,
          ...(e.blogId ? { blogId: e.blogId } : {}),
        });
        seen.add(e.id);
        continue;
      }

      const jsonFields = readEntityJsonTextFields(libraryRoot, e.path);
      if (!jsonFields) continue;
      const resolvedBlogId = e.blogId ?? jsonFields.blogId;

      if (jsonFields.tags.some((t) => textMatchesQuery(t, qLower, qNorm))) {
        hits.push({
          kind: 'tag',
          entityId: e.id,
          entityType: e.entityType,
          title: e.title,
          path: e.path,
          score: 650,
          excerpt: `Tags: ${jsonFields.tags.join(', ')}`,
          provenance: e.path,
          ...(resolvedBlogId ? { blogId: resolvedBlogId } : {}),
        });
        seen.add(e.id);
        continue;
      }

      const metaMatch = jsonFields.metadataTexts.find((t) => textMatchesQuery(t, qLower, qNorm));
      if (metaMatch) {
        hits.push({
          kind: 'metadata',
          entityId: e.id,
          entityType: e.entityType,
          title: e.title,
          path: e.path,
          score: 650,
          excerpt: excerptAround(metaMatch, q),
          provenance: e.path,
          ...(resolvedBlogId ? { blogId: resolvedBlogId } : {}),
        });
        seen.add(e.id);
      }
    }

    // 4. Parent IP / Project / Asset relationship match (score 640)
    for (const e of scoped) {
      if (seen.has(e.id)) continue;
      const parentMatch = findParentMatch(e, entityById, qLower, qNorm);
      if (parentMatch) {
        const parentLabel =
          parentMatch.parent.title ?? parentMatch.parent.slug ?? parentMatch.parent.id;
        hits.push({
          kind: 'metadata',
          entityId: e.id,
          entityType: e.entityType,
          title: e.title,
          path: e.path,
          score: 640,
          excerpt: `${parentMatch.label}: ${parentLabel}`,
          provenance: e.path,
          ...(e.blogId ? { blogId: e.blogId } : {}),
        });
        seen.add(e.id);
      }
    }

    // 5. Path match with raw & separator-normalized path (score 630)
    for (const e of scoped) {
      if (seen.has(e.id)) continue;
      if (textMatchesQuery(e.path, qLower, qNorm)) {
        hits.push({
          kind: 'metadata',
          entityId: e.id,
          entityType: e.entityType,
          title: e.title,
          path: e.path,
          score: 630,
          excerpt: excerptAround(e.path, q),
          provenance: e.path,
          ...(e.blogId ? { blogId: e.blogId } : {}),
        });
        seen.add(e.id);
      }
    }

    for (const page of scopedWikiPages) {
      const key = wikiSeenKey(page);
      if (seen.has(key)) continue;
      if (page.tags.some((t) => textMatchesQuery(t, qLower, qNorm))) {
        hits.push({
          kind: 'tag',
          entityId: page.id,
          entityType: 'wiki_page',
          title: page.title,
          path: page.relativePath,
          score: 650,
          excerpt: `Tags: ${page.tags.join(', ')}`,
          provenance: page.relativePath,
        });
        seen.add(key);
        continue;
      }
      const metaCandidates = [
        page.description,
        ...page.headings,
        page.domain ?? '',
        page.knowledgePackage ?? '',
      ].filter((v) => v.trim().length > 0);
      const metaMatch = metaCandidates.find((t) => textMatchesQuery(t, qLower, qNorm));
      if (metaMatch) {
        hits.push({
          kind: 'metadata',
          entityId: page.id,
          entityType: 'wiki_page',
          title: page.title,
          path: page.relativePath,
          score: 650,
          excerpt: excerptAround(metaMatch, q),
          provenance: page.relativePath,
        });
        seen.add(key);
      }
    }
  } else if (query.facets && Object.values(query.facets).some(Boolean)) {
    for (const e of scoped) {
      hits.push({
        kind: 'facet',
        entityId: e.id,
        entityType: e.entityType,
        title: e.title,
        path: e.path,
        score: 500,
        ...(e.blogId ? { blogId: e.blogId } : {}),
      });
    }
    for (const page of scopedWikiPages) {
      hits.push({
        kind: 'facet',
        entityId: page.id,
        entityType: 'wiki_page',
        title: page.title,
        path: page.relativePath,
        score: 500,
        ...(page.description ? { excerpt: page.description } : {}),
        provenance: page.relativePath,
      });
    }
  }

  const includeMarkdown = query.includeMarkdown !== false && q.length >= 2;
  if (includeMarkdown) {
    for (const mdHit of searchMarkdown({
      libraryRoot,
      index,
      needle: q,
      facets: query.facets,
      wikiPages: scopedWikiPages,
    })) {
      const mdKey = `md:${mdHit.entityId}:${mdHit.provenance ?? mdHit.path}`;
      if (seen.has(mdKey)) continue;
      hits.push(mdHit);
      seen.add(mdKey);
    }
  }

  if (query.includeSources && q.length >= 2) {
    for (const srcHit of searchSourcesLazy({
      libraryRoot,
      index,
      needle: q,
      facets: query.facets,
    })) {
      hits.push(srcHit);
    }
  }

  hits.sort(compareHits);
  const limited = hits.slice(0, limit);

  return {
    query,
    hits: limited,
    total: hits.length,
    facets: facetCounts(scoped, scopedWikiPages),
  };
}

export function searchMarkdown(input: {
  libraryRoot: string;
  index: GeneratedIndex;
  needle: string;
  facets?: SearchFacets;
  wikiPages?: readonly WikiPage[];
}): SearchHit[] {
  const hits: SearchHit[] = [];
  const needle = input.needle.toLowerCase();

  for (const entity of input.index.entities) {
    if (!matchesFacets(entity, input.facets)) continue;

    if (entity.entityType === 'asset' || entity.entityType === 'ip') {
      const dir = path.join(input.libraryRoot, path.dirname(entity.path));
      const files = collectEntityMarkdownFiles(dir, {
        skipAssetsSubdir: entity.entityType === 'ip',
      });
      for (const file of files) {
        let text: string;
        try {
          text = fs.readFileSync(file, 'utf8');
        } catch {
          continue;
        }
        if (!text.toLowerCase().includes(needle)) continue;
        const rel = path.relative(input.libraryRoot, file).replaceAll('\\', '/');
        hits.push({
          kind: 'markdown',
          entityId: entity.id,
          entityType: entity.entityType,
          title: entity.title,
          path: entity.path,
          score: 600,
          excerpt: excerptAround(text, input.needle),
          provenance: rel,
        });
      }
      continue;
    }

    const jsonFields = readEntityJsonTextFields(input.libraryRoot, entity.path);
    if (!jsonFields || jsonFields.bodyTexts.length === 0) continue;
    const matchedBody = jsonFields.bodyTexts.find((t) => t.toLowerCase().includes(needle));
    if (!matchedBody) continue;
    const resolvedBlogId = entity.blogId ?? jsonFields.blogId;
    hits.push({
      kind: 'markdown',
      entityId: entity.id,
      entityType: entity.entityType,
      title: entity.title,
      path: entity.path,
      score: 600,
      excerpt: excerptAround(matchedBody, input.needle),
      provenance: entity.path,
      ...(resolvedBlogId ? { blogId: resolvedBlogId } : {}),
    });
  }

  const wikiPages =
    input.wikiPages ??
    safeLoadWikiPages(input.libraryRoot).filter((p) => matchesWikiFacets(p, input.facets));
  for (const page of wikiPages) {
    const bodyText = page.body || page.markdown;
    if (!bodyText.toLowerCase().includes(needle)) continue;
    hits.push({
      kind: 'markdown',
      entityId: page.id,
      entityType: 'wiki_page',
      title: page.title,
      path: page.relativePath,
      score: 600,
      excerpt: excerptAround(bodyText, input.needle),
      provenance: page.relativePath,
    });
  }

  return hits.sort(compareHits);
}

/**
 * Lazy source extraction: only for source entities with a readable local path alias.
 * Unavailable sources are skipped without failing the search.
 */
export function searchSourcesLazy(input: {
  libraryRoot: string;
  index: GeneratedIndex;
  needle: string;
  facets?: SearchFacets;
}): SearchHit[] {
  const hits: SearchHit[] = [];
  const needle = input.needle.toLowerCase();

  for (const entity of input.index.entities) {
    if (entity.entityType !== 'source') continue;
    if (!matchesFacets(entity, input.facets)) continue;
    const absolute = path.join(input.libraryRoot, entity.path);
    if (!fs.existsSync(absolute)) continue;
    let record: Record<string, unknown>;
    try {
      record = JSON.parse(fs.readFileSync(absolute, 'utf8')) as Record<string, unknown>;
    } catch {
      continue;
    }
    const location = record.location as { pathAlias?: string; relativePath?: string } | undefined;
    const candidate =
      location?.pathAlias && fs.existsSync(location.pathAlias)
        ? location.pathAlias
        : location?.relativePath
          ? path.join(input.libraryRoot, location.relativePath)
          : null;
    if (!candidate || !fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) {
      continue;
    }
    let text: string;
    try {
      text = fs.readFileSync(candidate, 'utf8');
    } catch {
      continue;
    }
    if (!text.toLowerCase().includes(needle)) continue;
    hits.push({
      kind: 'source',
      entityId: entity.id,
      entityType: 'source',
      title: entity.title,
      path: entity.path,
      score: 550,
      excerpt: excerptAround(text, input.needle),
      provenance: candidate,
    });
  }

  return hits.sort(compareHits);
}
