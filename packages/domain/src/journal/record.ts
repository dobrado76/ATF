import { generateEntityId, SCHEMA_VERSION } from '@mmg/schemas';
import { validateArticle, type JournalArticle } from './article.js';

export const JOURNAL_ENTITY_SCHEMA = 'mmg://schemas/journal_article/1.0.0';

export type JournalEditorialStatus = 'draft' | 'in_review' | 'ready';

export type JournalSyncState =
  | 'local_draft'
  | 'locally_modified'
  | 'publishing'
  | 'synchronized'
  | 'remote_newer'
  | 'verification_pending'
  | 'conflict'
  | 'failed'
  | 'unpublished';

export type JournalReceipt = {
  at: string;
  operation: 'publish' | 'update' | 'unpublish' | 'republish' | 'restore' | 'verify';
  postId: string;
  slug: string;
  publicUrl?: string;
  revisionKey?: string;
  sha256?: string;
  manifestGeneration?: number;
  manifestEtag?: string;
  verification?: string;
  message?: string;
};

export const JOURNAL_REMIX_STATUSES = ['draft', 'rewriting', 'ready', 'queued', 'sent'] as const;

export type JournalRemixStatus = (typeof JOURNAL_REMIX_STATUSES)[number];

export type JournalRemixDelivery = {
  channel: 'medium';
  postId: string;
  url: string;
  visibility: 'draft' | 'public' | 'unlisted';
  at: string;
};

/** A reworded copy for another channel. Never part of the website article. */
export type JournalRemix = {
  id: string;
  target: string;
  title: string;
  description: string;
  markdown: string;
  status: JournalRemixStatus;
  notes?: string;
  delivery?: JournalRemixDelivery;
  createdAt: string;
  updatedAt: string;
};

export type JournalRecord = {
  $schema: string;
  schemaVersion: '1.0.0';
  id: string;
  entityType: 'journal_article';
  /** Publishing blog. Missing means the migrated Meaningfulness journal. */
  blogId?: string;
  title: string;
  editorialStatus: JournalEditorialStatus;
  notes?: string;
  article: JournalArticle;
  identity: { slugLocked: boolean; publishedAtLocked: boolean };
  remote?: {
    visibility?: 'published' | 'unpublished' | 'none';
    baseManifestEtag?: string;
    baseRevisionKey?: string;
    baseRevisionSha256?: string;
    observedManifestEtag?: string;
    observedRevisionSha256?: string;
    publicUrl?: string;
    manifestGeneration?: number;
  };
  links?: {
    ipId?: string;
    assetIds?: string[];
    publicationIds?: string[];
    campaignIds?: string[];
  };
  sync: {
    state: JournalSyncState;
    lastSyncAt?: string;
    lastVerifiedAt?: string;
    lastError?: string;
    verification?:
      | 'not_checked'
      | 'uploaded'
      | 'manifest_committed'
      | 'site_visible'
      | 'revision_verified'
      | 'pending'
      | 'hidden';
  };
  receipts?: JournalReceipt[];
  /** Channel rewrites. Private to this library; omitted from the website publication. */
  remixes?: JournalRemix[];
  createdAt?: string;
  updatedAt?: string;
};

export function createJournalRecord(input: {
  id?: string;
  title: string;
  article: JournalArticle;
  editorialStatus?: JournalEditorialStatus;
  notes?: string;
  links?: JournalRecord['links'];
  remote?: JournalRecord['remote'];
  sync?: Partial<JournalRecord['sync']>;
  receipts?: JournalReceipt[];
  slugLocked?: boolean;
  publishedAtLocked?: boolean;
  blogId?: string;
  now?: string;
}): JournalRecord {
  const now = input.now ?? new Date().toISOString();
  const article = validateArticle(input.article);
  const record: JournalRecord = {
    $schema: JOURNAL_ENTITY_SCHEMA,
    schemaVersion: SCHEMA_VERSION,
    id: input.id ?? generateEntityId('JOURNAL'),
    entityType: 'journal_article',
    ...(input.blogId ? { blogId: input.blogId } : {}),
    title: input.title.trim() || article.title,
    editorialStatus: input.editorialStatus ?? 'draft',
    article,
    identity: {
      slugLocked: input.slugLocked ?? false,
      publishedAtLocked: input.publishedAtLocked ?? false,
    },
    sync: {
      state: input.sync?.state ?? 'local_draft',
      ...cleanSync(input.sync),
    },
    createdAt: now,
    updatedAt: now,
  };
  if (input.notes && input.notes.trim()) record.notes = input.notes;
  if (input.remote && Object.values(input.remote).some((value) => value !== undefined && value !== '')) {
    record.remote = input.remote;
  }
  if (input.links && hasLinks(input.links)) record.links = input.links;
  if (input.receipts && input.receipts.length > 0) record.receipts = input.receipts.slice(-50);
  return record;
}

export function parseJournalRecord(value: unknown): JournalRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Journal record is not an object.');
  }
  const record = value as JournalRecord;
  if (record.entityType !== 'journal_article' || typeof record.id !== 'string') {
    throw new Error('Journal record identity is invalid.');
  }
  record.article = validateArticle(record.article);
  if (record.blogId !== undefined && typeof record.blogId !== 'string') delete record.blogId;
  const remixes = normalizeRemixes(record.remixes);
  if (remixes.length > 0) record.remixes = remixes;
  else delete record.remixes;
  return record;
}

export function normalizeRemixes(value: unknown): JournalRemix[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const remixes: JournalRemix[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const row = item as Partial<JournalRemix>;
    const id = typeof row.id === 'string' ? row.id.trim() : '';
    const target = typeof row.target === 'string' ? row.target.trim() : '';
    if (!id || seen.has(id) || !target || target === 'mmg_website') continue;
    if (!JOURNAL_REMIX_STATUSES.includes(row.status as JournalRemixStatus)) continue;
    if (typeof row.title !== 'string' || typeof row.markdown !== 'string') continue;
    seen.add(id);
    const remix: JournalRemix = {
      id,
      target,
      title: row.title,
      description: typeof row.description === 'string' ? row.description : '',
      markdown: row.markdown,
      status: row.status as JournalRemixStatus,
      createdAt: typeof row.createdAt === 'string' ? row.createdAt : new Date(0).toISOString(),
      updatedAt: typeof row.updatedAt === 'string' ? row.updatedAt : new Date(0).toISOString(),
    };
    if (typeof row.notes === 'string' && row.notes.trim()) remix.notes = row.notes.trim();
    const delivery = normalizeMediumDelivery((row as { delivery?: unknown }).delivery);
    if (delivery) remix.delivery = delivery;
    remixes.push(remix);
  }
  return remixes;
}

function normalizeMediumDelivery(value: unknown): JournalRemixDelivery | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const row = value as Partial<JournalRemixDelivery>;
  if (row.channel !== 'medium') return undefined;
  if (typeof row.postId !== 'string' || !row.postId.trim()) return undefined;
  if (typeof row.url !== 'string' || !row.url.trim()) return undefined;
  if (row.visibility !== 'draft' && row.visibility !== 'public' && row.visibility !== 'unlisted') return undefined;
  if (typeof row.at !== 'string' || !row.at.trim()) return undefined;
  return { channel: 'medium', postId: row.postId.trim(), url: row.url.trim(), visibility: row.visibility, at: row.at };
}

function cleanSync(sync: Partial<JournalRecord['sync']> | undefined): Partial<JournalRecord['sync']> {
  if (!sync) return {};
  const next: Partial<JournalRecord['sync']> = {};
  if (sync.lastSyncAt) next.lastSyncAt = sync.lastSyncAt;
  if (sync.lastVerifiedAt) next.lastVerifiedAt = sync.lastVerifiedAt;
  if (sync.lastError) next.lastError = sync.lastError;
  if (sync.verification) next.verification = sync.verification;
  return next;
}

function hasLinks(links: NonNullable<JournalRecord['links']>): boolean {
  return Boolean(
    links.ipId ||
      links.assetIds?.length ||
      links.publicationIds?.length ||
      links.campaignIds?.length,
  );
}
