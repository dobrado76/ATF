import { parse, stringify } from 'yaml';
import type {
  FolioArticle,
  FolioSource,
  FolioSummaryBasis,
  FolioTopic,
  FolioTopicMode,
} from './types.js';

const KNOWN_ARTICLE_KEYS = new Set([
  'id',
  'canonical_url',
  'title',
  'source_id',
  'source_name',
  'official_source',
  'published_at',
  'ingested_at',
  'updated_at',
  'revision',
  'topics',
  'topic_scores',
  'relevance_score',
  'read',
  'starred',
  'image_url',
  'excerpt',
  'content_completeness',
  'summary_basis',
  'summary_model',
  'summary_generated_at',
]);

export function folioSlug(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return slug.slice(0, 48) || 'item';
}

export function folioArticleId(canonicalUrl: string): string {
  let hash = 2166136261;
  for (let i = 0; i < canonicalUrl.length; i += 1) {
    hash ^= canonicalUrl.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `art_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function splitFrontmatter(markdown: string): { data: Record<string, unknown>; body: string } {
  const text = markdown.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  if (!text.startsWith('---')) return { data: {}, body: markdown };
  const end = text.indexOf('\n---', 3);
  if (end < 0) return { data: {}, body: markdown };
  let parsed: unknown;
  try {
    parsed = parse(text.slice(4, end));
  } catch {
    return { data: {}, body: markdown };
  }
  return {
    data: parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {},
    body: text.slice(end + 4).replace(/^\n/, ''),
  };
}

function join(data: Record<string, unknown>, body: string): string {
  return `---\n${stringify(data).trimEnd()}\n---\n\n${body.replace(/^\n+/, '')}`;
}

function strings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map((item) => item.trim());
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function sections(body: string): { known: Record<string, string>; extra: string } {
  const known: Record<string, string> = {};
  const extra: string[] = [];
  const normalized = body.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  let heading: string | null = null;
  let buf: string[] = [];
  const flush = () => {
    const content = buf.join('\n').trim();
    if (heading === 'TL;DR Summary' || heading === 'Saved Content' || heading === 'Notes') {
      known[heading] = content;
    } else if (heading) {
      extra.push(`## ${heading}\n\n${content}`);
    } else if (content) {
      extra.push(content);
    }
  };
  for (const line of lines) {
    const match = /^##\s+(.+?)\s*$/.exec(line);
    if (match) {
      flush();
      heading = match[1]!;
      buf = [];
    } else {
      buf.push(line);
    }
  }
  flush();
  return { known, extra: extra.join('\n\n') };
}

function articleBody(article: Pick<FolioArticle, 'summary' | 'savedContent' | 'userNotes' | 'extraMarkdown'>): string {
  const summary = article.summary.trim() || '_No summary generated yet._';
  const saved = article.savedContent.trim() || '_Only headline/metadata available._';
  const notes = article.userNotes.trim();
  const extra = article.extraMarkdown?.trim();
  return [
    `## TL;DR Summary\n\n${summary}`,
    `## Saved Content\n\n${saved}`,
    `## Notes\n\n${notes}`,
    extra ? extra : '',
  ].filter(Boolean).join('\n\n');
}

export function parseFolioTopic(markdown: string, filePath?: string): FolioTopic | null {
  const { data, body } = splitFrontmatter(markdown);
  const id = text(data.id).trim();
  const name = text(data.name).trim();
  if (!id || !name) return null;
  const mode: FolioTopicMode = data.mode === 'product-tracker' ? 'product-tracker' : 'broad';
  const notification = data.notification === 'immediate' || data.notification === 'silent' ? data.notification : 'digest';
  return {
    id,
    name,
    slug: text(data.slug).trim() || folioSlug(name),
    priority: typeof data.priority === 'number' ? data.priority : 50,
    mode,
    notification,
    dedicatedView: data.dedicated_view === true,
    includeTerms: strings(data.include_terms),
    requiredPhrases: strings(data.required_phrases),
    contextTerms: strings(data.context_terms),
    excludeTerms: strings(data.exclude_terms),
    sourceIds: strings(data.source_ids),
    description: body.trim(),
    updatedAt: text(data.updated_at) || new Date(0).toISOString(),
    ...(filePath ? { filePath } : {}),
  };
}

export function serializeFolioTopic(topic: FolioTopic): string {
  return join({
    id: topic.id,
    name: topic.name,
    slug: topic.slug,
    priority: topic.priority,
    mode: topic.mode,
    notification: topic.notification,
    dedicated_view: topic.dedicatedView,
    include_terms: topic.includeTerms,
    required_phrases: topic.requiredPhrases,
    context_terms: topic.contextTerms,
    exclude_terms: topic.excludeTerms,
    source_ids: topic.sourceIds,
    updated_at: topic.updatedAt,
  }, `${topic.description.trim()}\n`);
}

export function parseFolioSource(markdown: string, filePath?: string): FolioSource | null {
  const { data, body } = splitFrontmatter(markdown);
  const id = text(data.id).trim();
  const url = text(data.url).trim();
  if (!id || !url) return null;
  const type = data.type === 'atom' || data.type === 'json' ? data.type : 'rss';
  const status = data.last_status === 'ok' || data.last_status === 'error' ? data.last_status : 'pending';
  return {
    id,
    name: text(data.name).trim() || id,
    url,
    type,
    official: data.official === true,
    enabled: data.enabled !== false,
    priorityBoost: typeof data.priority_boost === 'number' ? data.priority_boost : 0,
    fetchIntervalMinutes: typeof data.fetch_interval_minutes === 'number' ? data.fetch_interval_minutes : 60,
    lastFetchedAt: typeof data.last_fetched_at === 'string' ? data.last_fetched_at : null,
    lastStatus: status,
    ...(typeof data.last_error === 'string' ? { lastError: data.last_error } : {}),
    ...(typeof data.etag === 'string' ? { etag: data.etag } : {}),
    ...(typeof data.last_modified === 'string' ? { lastModified: data.last_modified } : {}),
    notes: body.trim(),
    updatedAt: text(data.updated_at) || new Date(0).toISOString(),
    ...(filePath ? { filePath } : {}),
  };
}

export function serializeFolioSource(source: FolioSource): string {
  return join({
    id: source.id,
    name: source.name,
    url: source.url,
    type: source.type,
    official: source.official,
    enabled: source.enabled,
    priority_boost: source.priorityBoost,
    fetch_interval_minutes: source.fetchIntervalMinutes,
    last_fetched_at: source.lastFetchedAt,
    last_status: source.lastStatus,
    ...(source.lastError ? { last_error: source.lastError } : {}),
    ...(source.etag ? { etag: source.etag } : {}),
    ...(source.lastModified ? { last_modified: source.lastModified } : {}),
    updated_at: source.updatedAt,
  }, `${source.notes.trim()}\n`);
}

export function parseFolioArticle(markdown: string, filePath?: string): FolioArticle | null {
  const { data, body } = splitFrontmatter(markdown);
  const id = text(data.id).trim();
  const canonicalUrl = text(data.canonical_url).trim();
  const title = text(data.title).trim();
  if (!id || !canonicalUrl || !title) return null;
  const parsed = sections(body);
  const scores = data.topic_scores && typeof data.topic_scores === 'object' && !Array.isArray(data.topic_scores)
    ? Object.fromEntries(Object.entries(data.topic_scores as Record<string, unknown>).filter((entry): entry is [string, number] => typeof entry[1] === 'number'))
    : {};
  const rawSaved = parsed.known['Saved Content'] ?? '';
  const savedContent = rawSaved === '_Only headline/metadata available._' ? '' : rawSaved;
  const completeness = data.content_completeness === 'full' || data.content_completeness === 'headline-only'
    ? data.content_completeness
    : savedContent.length >= 600 ? 'full' : 'excerpt';
  const summaryBasis: FolioSummaryBasis | null =
    data.summary_basis === 'full-text' || data.summary_basis === 'excerpt-only' || data.summary_basis === 'headline-only'
      ? data.summary_basis
      : null;
  const extraFrontmatter: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (!KNOWN_ARTICLE_KEYS.has(key)) extraFrontmatter[key] = value;
  }
  return {
    id,
    canonicalUrl,
    title,
    sourceId: text(data.source_id),
    sourceName: text(data.source_name),
    officialSource: data.official_source === true,
    publishedAt: text(data.published_at),
    ingestedAt: text(data.ingested_at),
    updatedAt: text(data.updated_at),
    revision: typeof data.revision === 'number' ? data.revision : 1,
    topics: strings(data.topics),
    topicScores: scores,
    relevanceScore: typeof data.relevance_score === 'number' ? data.relevance_score : 0,
    read: data.read === true,
    starred: data.starred === true,
    ...(typeof data.image_url === 'string' && data.image_url.trim() ? { imageUrl: data.image_url.trim() } : {}),
    excerpt: text(data.excerpt),
    savedContent,
    contentCompleteness: completeness,
    summary: (parsed.known['TL;DR Summary'] ?? '').replace(/^_No summary generated yet\._$/, ''),
    summaryBasis,
    summaryModel: typeof data.summary_model === 'string' ? data.summary_model : null,
    summaryGeneratedAt: typeof data.summary_generated_at === 'string' ? data.summary_generated_at : null,
    userNotes: parsed.known.Notes ?? '',
    ...(filePath ? { filePath } : {}),
    ...(parsed.extra ? { extraMarkdown: parsed.extra } : {}),
    ...(Object.keys(extraFrontmatter).length > 0 ? { extraFrontmatter } : {}),
  };
}

export function serializeFolioArticle(article: FolioArticle): string {
  return join({
    id: article.id,
    canonical_url: article.canonicalUrl,
    title: article.title,
    source_id: article.sourceId,
    source_name: article.sourceName,
    official_source: article.officialSource,
    published_at: article.publishedAt,
    ingested_at: article.ingestedAt,
    updated_at: article.updatedAt,
    revision: article.revision,
    topics: article.topics,
    topic_scores: article.topicScores,
    relevance_score: Number(article.relevanceScore.toFixed(2)),
    read: article.read,
    starred: article.starred,
    ...(article.imageUrl ? { image_url: article.imageUrl } : {}),
    excerpt: article.excerpt,
    content_completeness: article.contentCompleteness,
    ...(article.summaryBasis ? { summary_basis: article.summaryBasis } : {}),
    ...(article.summaryModel ? { summary_model: article.summaryModel } : {}),
    ...(article.summaryGeneratedAt ? { summary_generated_at: article.summaryGeneratedAt } : {}),
    ...(article.extraFrontmatter ?? {}),
  }, `${articleBody(article)}\n`);
}
