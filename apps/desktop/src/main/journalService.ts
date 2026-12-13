import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { app, safeStorage, shell } from 'electron';
import { isRemoteCaller } from './libraryAccess/context.js';
import { FOLDER_STAYS_MESSAGE } from './libraryAccess/policy.js';
import { generateEntityId, isValidEntityId } from '@mmg/schemas';
import {
  MEANINGFULNESS_BLOG_ID,
  MAX_MEDIA_BYTES,
  PUBLIC_AUTHOR,
  applyArticleEdits,
  applyArticlePathPattern,
  articleBlogId,
  decideBlogAccess,
  articlesReferencing,
  collectMediaReferences,
  createJournalRecord,
  formatIsoWithOffset,
  isAllowedMediaKey,
  isPubliclyEligible,
  libraryFileSlug,
  listingState,
  normalizeRemixes,
  meaningfulnessBlogRecord,
  parseBlogRecord,
  parseJournalRecord,
  isEchoPublicationPrefix,
  parseManifest,
  parseRevision,
  publicArticleUrl,
  publishEchoRevision,
  publicMediaUrl,
  publicationDateLocked,
  publishRevision,
  removePublishedArticle,
  serializeRevision,
  uniqueStableSlug,
  runBoundedAiTask,
  readArticleRevision,
  revisionHistory,
  validateArticle,
  validateImageBytes,
  verifyPublicImage,
  verifyWebsitePublication,
  withWordCount,
  type BlogAccessEmployee,
  type BlogRecord,
  type BucketStore,
  type JournalArticle,
  type JournalManifest,
  type JournalRecord,
  type JournalVisibility,
} from '@mmg/domain';
import type {
  BlogListResultDto,
  BlogMutationResultDto,
  BlogSaveInput,
  BlogSummaryDto,
  JournalArticleRowDto,
  JournalConnectInput,
  JournalRemixRewriteInput,
  JournalRemixRewriteResultDto,
  JournalConnectionResultDto,
  JournalConnectionStatusDto,
  JournalDetailDto,
  JournalListResultDto,
  JournalMediaItemDto,
  JournalMediaPageDto,
  JournalMutationResultDto,
  JournalSaveInput,
} from '../shared/contracts.js';
import { DEFAULT_JOURNAL_TIME_OFFSET, normalizeJournalTimeOffset } from '../shared/contracts.js';
import {
  createFileCredentialStore,
  defaultJournalConfig,
  type JournalConfig,
  type JournalCredentialPort,
  type JournalSecrets,
} from './journalCredentials.js';
import { createDesktopLibraryPort, journalArticlePath, type JournalLibraryPort } from './journalLibrary.js';
import {
  mediaLibraryMessage,
  listIconUrl,
  mediaPreviewUrl,
  parseListIconUrl,
  parseMediaPreviewUrl,
  reconcileMedia,
  rememberRemote,
  removeLocalMedia,
  resolveMediaFile,
  saveLocalMedia,
  saveOrReplaceLocalMedia,
  scanMediaLibrary,
  type LocalMediaFile,
} from './journalMediaLibrary.js';
import {
  articleMediaChanged,
  ensureListIcon,
  featuredSourceUrl,
  listIconKeyForUrl,
  listIconPath,
  listIconSource,
  mediaReferenceMatches,
  rememberListIconSources,
  writeListIcon,
  regeneratePairedThumbnails,
  retargetArticleMedia,
  shouldRefreshThumbnail,
  thumbnailLocalNames,
  type MediaRebind,
} from './journalThumbnails.js';
import { createR2ObjectStore } from './journalR2Store.js';
import { loadSettings } from './settingsStore.js';

type FetchLike = NonNullable<Parameters<typeof verifyWebsitePublication>[0]['fetchImpl']>;
type Loaded = { record: JournalRecord; revision: string; absolutePath: string };
type Opened = { config: JournalConfig; secrets: JournalSecrets; publications: BucketStore; media: BucketStore };

export type JournalServiceOptions = {
  library: JournalLibraryPort;
  credentials: JournalCredentialPort;
  createStore: (config: JournalConfig, secrets: JournalSecrets, bucket: string) => BucketStore;
  fetchImpl?: FetchLike;
  now?: () => Date;
  randomId?: () => string;
};

type ResolvedBlog = {
  id: string;
  config: JournalConfig;
  secrets: JournalSecrets | null;
  title: string;
  description: string;
  topics: string[];
  remixTargets: { id: string; label: string }[];
  guidanceDocumentId: string;
  record: BlogRecord | null;
};

export class JournalService {
  private readonly iconJobs = new Map<string, Promise<void>>();
  private iconSlots = 0;
  private readonly iconWaiters: Array<() => void> = [];

  constructor(private readonly options: JournalServiceOptions) {}

  private blog(blogId?: string): string {
    const id = blogId?.trim();
    return id || MEANINGFULNESS_BLOG_ID;
  }

  private readSlot(blogId?: string): ResolvedBlog {
    const id = this.blog(blogId);
    const port = this.options.credentials;
    const slot = port.readBlog
      ? port.readBlog(id)
      : id === MEANINGFULNESS_BLOG_ID
        ? port.read()
        : { config: { ...defaultJournalConfig(), blogStatus: 'disabled' as const, configured: false, writesEnabled: false }, secrets: null };
    const record = this.blogRecord(id);
    const config = { ...slot.config };
    if (record) {
      config.endpoint = record.endpoint;
      config.publicationBucket = record.publicationBucket;
      config.mediaBucket = record.mediaBucket;
      config.prefix = record.prefix;
      config.mediaPrefix = record.mediaPrefix;
      config.publicBaseUrl = record.publicBaseUrl;
      config.siteOrigin = record.siteOrigin;
      config.publicPathPattern = record.publicPathPattern;
      config.articleApiPattern = record.articleApiPattern;
      config.blogStatus = record.status;
      config.timeOffset = record.timeOffset;
    }
    return {
      id,
      config,
      secrets: slot.secrets,
      title: record?.title || (id === MEANINGFULNESS_BLOG_ID ? 'Meaningfulness — Journal' : 'Blog'),
      description: record?.description ?? '',
      topics: record?.topics ?? [],
      remixTargets: record?.remixTargets ?? [],
      guidanceDocumentId: record?.guidanceDocumentId ?? '',
      record,
    };
  }

  private writeSlot(blogId: string | undefined, config: JournalConfig, secrets: JournalSecrets | null): void {
    const id = this.blog(blogId);
    const port = this.options.credentials;
    if (port.writeBlog) port.writeBlog(id, config, secrets);
    else if (id === MEANINGFULNESS_BLOG_ID) port.write(config, secrets);
    else throw new Error('This credential store cannot save another blog.');
  }

  private clearSlot(blogId?: string): void {
    const id = this.blog(blogId);
    const port = this.options.credentials;
    if (port.clearBlog) port.clearBlog(id);
    else if (id === MEANINGFULNESS_BLOG_ID) port.clear();
  }

  private blogRecord(blogId: string): BlogRecord | null {
    const listed = this.options.library.listBlogs?.() ?? [];
    for (const item of listed) {
      const parsed = parseBlogRecord(item.record);
      if (parsed?.id === blogId) return parsed;
    }
    return null;
  }

  private ensureMeaningfulness(): void {
    const library = this.options.library;
    if (!library.listBlogs || !library.writeBlog || !library.root()) return;
    if (this.blogRecord(MEANINGFULNESS_BLOG_ID)) return;
    const port = this.options.credentials;
    const slot = port.readBlog ? port.readBlog(MEANINGFULNESS_BLOG_ID) : port.read();
    let topics: string[] = [];
    let remixTargets: { id: string; label: string }[] = [];
    let timeOffset = slot.config.timeOffset;
    try {
      const settings = loadSettings();
      topics = settings.journalTopics ?? [];
      remixTargets = settings.journalRemixTargets ?? [];
      timeOffset = settings.journalTimeOffset || timeOffset;
    } catch {
      topics = [];
    }
    const saved = library.writeBlog(meaningfulnessBlogRecord({
      siteOrigin: slot.config.siteOrigin,
      endpoint: slot.config.endpoint,
      publicationBucket: slot.config.publicationBucket,
      mediaBucket: slot.config.mediaBucket,
      prefix: slot.config.prefix,
      mediaPrefix: slot.config.mediaPrefix,
      publicBaseUrl: slot.config.publicBaseUrl,
      publicPathPattern: slot.config.publicPathPattern,
      articleApiPattern: slot.config.articleApiPattern,
      topics,
      remixTargets,
      timeOffset,
      now: this.now().toISOString(),
    }) as unknown as Record<string, unknown>);
    if (!saved.ok) return;
  }

  private persistBlogRecord(blogId: string, config: JournalConfig, extra?: Partial<BlogSaveInput>): void {
    const library = this.options.library;
    if (!library.writeBlog) return;
    const existing = this.blogRecord(blogId);
    if (!existing) return;
    const topics = Array.isArray(extra?.topics) ? extra.topics.filter((topic) => topic.trim()) : existing.topics;
    const remixTargets = Array.isArray(extra?.remixTargets) ? extra.remixTargets : existing.remixTargets;
    const status = extra?.status === 'enabled' || extra?.status === 'disabled' || extra?.status === 'unavailable'
      ? extra.status
      : existing.status;
    const next: BlogRecord = {
      ...existing,
      title: extra?.title?.trim() || existing.title,
      slug: existing.slug || libraryFileSlug(extra?.title?.trim() || existing.title, 'blog'),
      status,
      siteOrigin: config.siteOrigin,
      publicPathPattern: config.publicPathPattern,
      articleApiPattern: config.articleApiPattern,
      endpoint: config.endpoint,
      publicationBucket: config.publicationBucket,
      mediaBucket: config.mediaBucket,
      prefix: config.prefix,
      mediaPrefix: config.mediaPrefix,
      publicBaseUrl: config.publicBaseUrl,
      topics,
      remixTargets,
      timeOffset: extra?.timeOffset?.trim() || config.timeOffset || existing.timeOffset,
      updatedAt: this.now().toISOString(),
    };
    const description = extra?.description !== undefined ? extra.description.trim() : existing.description;
    if (description) next.description = description;
    else delete next.description;
    const guidance = extra?.guidanceDocumentId !== undefined ? extra.guidanceDocumentId.trim() : existing.guidanceDocumentId;
    if (guidance) next.guidanceDocumentId = guidance;
    else delete next.guidanceDocumentId;
    if (extra?.defaultIpId !== undefined) {
      const defaultIpId = extra.defaultIpId.trim();
      if (defaultIpId) next.defaultIpId = defaultIpId;
      else delete next.defaultIpId;
    }
    if (extra?.defaultAssetIds !== undefined) {
      const defaultAssetIds = [...new Set(extra.defaultAssetIds.map((id) => id.trim()).filter(Boolean))];
      if (defaultAssetIds.length) next.defaultAssetIds = defaultAssetIds;
      else delete next.defaultAssetIds;
    }
    const saved = library.writeBlog(next as unknown as Record<string, unknown>);
    if (!saved.ok) throw new Error(saved.message);
  }

  private toStatus(resolved: ResolvedBlog): JournalConnectionStatusDto {
    const { config } = resolved;
    return {
      blogId: resolved.id,
      blogTitle: resolved.title,
      blogStatus: config.blogStatus,
      description: resolved.description,
      configured: config.configured,
      encryptionAvailable: this.options.credentials.encryptionAvailable(),
      endpoint: config.endpoint,
      publicationBucket: config.publicationBucket,
      mediaBucket: config.mediaBucket,
      prefix: config.prefix,
      mediaPrefix: config.mediaPrefix,
      publicBaseUrl: config.publicBaseUrl,
      siteOrigin: config.siteOrigin,
      publicPathPattern: config.publicPathPattern,
      articleApiPattern: config.articleApiPattern,
      topics: resolved.topics,
      remixTargets: resolved.remixTargets,
      timeOffset: resolved.config.timeOffset || this.publicationOffset(resolved.id),
      guidanceDocumentId: resolved.guidanceDocumentId,
      defaultIpId: resolved.record?.defaultIpId ?? '',
      defaultAssetIds: resolved.record?.defaultAssetIds ?? [],
      writesEnabled: config.writesEnabled,
      lastTestAt: config.lastTestAt,
      lastTestResult: config.lastTestResult,
      lastTestMessage: config.lastTestMessage,
    };
  }

  private toSummary(resolved: ResolvedBlog): BlogSummaryDto {
    const status = this.toStatus(resolved);
    return {
      id: status.blogId,
      title: status.blogTitle,
      description: status.description,
      status: status.blogStatus,
      siteOrigin: status.siteOrigin,
      publicPathPattern: status.publicPathPattern,
      articleApiPattern: status.articleApiPattern,
      endpoint: status.endpoint,
      publicationBucket: status.publicationBucket,
      mediaBucket: status.mediaBucket,
      prefix: status.prefix,
      mediaPrefix: status.mediaPrefix,
      publicBaseUrl: status.publicBaseUrl,
      guidanceDocumentId: status.guidanceDocumentId,
      defaultIpId: status.defaultIpId,
      defaultAssetIds: status.defaultAssetIds,
      topics: status.topics,
      remixTargets: status.remixTargets,
      timeOffset: status.timeOffset,
      configured: status.configured,
      writesEnabled: status.writesEnabled,
    };
  }

  private publicationOffset(blogId?: string): string {
    const resolved = this.readSlot(blogId);
    if (resolved.config.timeOffset) {
      try {
        return normalizeJournalTimeOffset(resolved.config.timeOffset);
      } catch {
        return resolved.config.timeOffset;
      }
    }
    try {
      return normalizeJournalTimeOffset(loadSettings().journalTimeOffset);
    } catch {
      return DEFAULT_JOURNAL_TIME_OFFSET;
    }
  }

  status(blogId?: string): JournalConnectionStatusDto {
    this.ensureMeaningfulness();
    return this.toStatus(this.readSlot(blogId));
  }

  listBlogs(): BlogListResultDto {
    this.ensureMeaningfulness();
    const listed = this.options.library.listBlogs?.() ?? [];
    const blogs = listed.flatMap((item) => {
      const parsed = parseBlogRecord(item.record);
      return parsed ? [this.toSummary(this.readSlot(parsed.id))] : [];
    });
    if (blogs.length === 0) blogs.push(this.toSummary(this.readSlot(MEANINGFULNESS_BLOG_ID)));
    return { ok: true, blogs };
  }

  createBlog(input: { title: string; description?: string }): BlogMutationResultDto {
    const library = this.options.library;
    if (!library.writeBlog || !library.root()) return { ok: false, message: 'Open a library before adding a blog.' };
    const title = input.title.trim();
    if (!title) return { ok: false, message: 'Enter a name for the blog.' };
    const now = this.now().toISOString();
    const record: BlogRecord = {
      ...meaningfulnessBlogRecord({ now }),
      id: generateEntityId('BLOG'),
      title,
      status: 'disabled',
      siteOrigin: '',
      endpoint: '',
      publicationBucket: '',
      mediaBucket: '',
      prefix: '',
      mediaPrefix: '',
      publicBaseUrl: '',
      topics: [],
      remixTargets: [],
      timeOffset: '',
    };
    if (input.description?.trim()) record.description = input.description.trim();
    const usedSlugs = new Set<string>();
    for (const item of library.listBlogs?.() ?? []) {
      const parsed = parseBlogRecord(item.record);
      if (parsed) usedSlugs.add(parsed.slug || libraryFileSlug(parsed.title, 'blog'));
    }
    record.slug = uniqueStableSlug(title, record.id, usedSlugs);
    const saved = library.writeBlog(record as unknown as Record<string, unknown>);
    if (!saved.ok) return saved;
    return { ok: true, blog: this.toSummary(this.readSlot(record.id)), message: 'Blog added. It stays disabled until you configure and enable it.' };
  }

  saveBlog(input: BlogSaveInput): BlogMutationResultDto {
    const id = this.blog(input.id);
    const existing = this.blogRecord(id);
    if (!existing || !this.options.library.writeBlog) return { ok: false, message: 'That blog is not in the open library.' };
    let config = this.readSlot(id).config;
    try {
      config = normaliseConfig(config, {
        endpoint: input.endpoint,
        publicationBucket: input.publicationBucket,
        mediaBucket: input.mediaBucket,
        prefix: input.prefix,
        mediaPrefix: input.mediaPrefix,
        publicBaseUrl: input.publicBaseUrl,
        siteOrigin: input.siteOrigin,
        publicPathPattern: input.publicPathPattern,
        articleApiPattern: input.articleApiPattern,
      }, { requireEndpoint: false });
    } catch (error) {
      return { ok: false, message: messageOf(error) };
    }
    if (input.timeOffset !== undefined) config.timeOffset = input.timeOffset.trim();
    this.persistBlogRecord(id, config, input);
    const slot = this.readSlot(id);
    if (slot.secrets || this.options.credentials.readBlog) {
      try {
        this.writeSlot(id, { ...slot.config, ...publicConfig(config), timeOffset: config.timeOffset }, slot.secrets);
      } catch (error) {
        return { ok: false, message: messageOf(error) };
      }
    }
    return { ok: true, blog: this.toSummary(this.readSlot(id)), message: 'Blog configuration saved. Credentials were not changed.' };
  }

  deleteBlog(id: string): BlogMutationResultDto {
    const blogId = id.trim();
    if (blogId === MEANINGFULNESS_BLOG_ID) {
      return { ok: false, message: 'Meaningfulness stays in the library. Disable it from its configuration page.' };
    }
    const existing = this.blogRecord(blogId);
    if (!existing) return { ok: false, message: 'That blog is not in the open library.' };
    const articles = this.readAll(blogId);
    if (articles.length > 0) {
      const count = articles.length;
      return {
        ok: false,
        message: `This blog still has ${count} local article${count === 1 ? '' : 's'}. Remove those articles before deleting the blog.`,
      };
    }
    const remove = this.options.library.deleteBlog;
    if (!remove) return { ok: false, message: 'Open a library before deleting a blog.' };
    try {
      this.clearSlot(blogId);
    } catch (error) {
      return { ok: false, message: messageOf(error) };
    }
    const summary = this.toSummary(this.readSlot(blogId));
    const removed = remove(blogId);
    if (!removed.ok) return removed;
    return { ok: true, blog: summary, message: 'Blog removed.' };
  }

  connect(input: JournalConnectInput): JournalConnectionResultDto {
    const id = this.blog(input.blogId);
    this.ensureMeaningfulness();
    const current = this.readSlot(id);
    let config: JournalConfig;
    try {
      config = normaliseConfig(current.config, input);
    } catch (error) {
      return { ok: false, status: this.status(id), message: messageOf(error) };
    }
    const accessKeyId = input.accessKeyId?.trim() || current.secrets?.accessKeyId || '';
    const secretAccessKey = input.secretAccessKey?.trim() || current.secrets?.secretAccessKey || '';
    if (!accessKeyId || !secretAccessKey) {
      return { ok: false, status: this.status(id), message: 'Enter the R2 access key ID and secret access key.' };
    }
    if ((input.accessKeyId?.trim() || input.secretAccessKey?.trim()) && !this.options.credentials.encryptionAvailable()) {
      return { ok: false, status: this.status(id), message: 'OS secure storage is unavailable. R2 credentials were not saved.' };
    }
    config.configured = true;
    config.writesEnabled = false;
    config.lastTestResult = 'untested';
    config.lastTestMessage = null;
    try {
      this.writeSlot(id, config, { accessKeyId, secretAccessKey });
      this.persistBlogRecord(id, config, input);
    } catch (error) {
      return { ok: false, status: this.status(id), message: messageOf(error) };
    }
    return { ok: true, status: this.status(id), message: 'R2 credentials stored with OS encryption. Test the connection before enabling publication.' };
  }

  disconnect(blogId?: string): JournalConnectionResultDto {
    const id = this.blog(blogId);
    this.clearSlot(id);
    return { ok: true, status: this.status(id), message: 'Cloudflare R2 disconnected for this blog. Local drafts were kept.' };
  }

  async test(blogId?: string): Promise<JournalConnectionResultDto> {
    const id = this.blog(blogId);
    const opened = this.openStores(id);
    if ('error' in opened) return { ok: false, status: this.status(id), message: opened.error };
    let result: JournalConfig['lastTestResult'] = 'failed';
    let message = 'The R2 connection test failed.';
    try {
      const manifest = await opened.publications.get(`${opened.config.prefix}/index.json`);
      await opened.media.list(`${opened.config.mediaPrefix}/`, { maxKeys: 1 });
      if (!manifest) {
        result = 'manifest_missing';
        message = 'The buckets are reachable, but the publication manifest was not found. Publication stays disabled.';
      } else {
        parseManifest(manifest.bytes);
        result = 'ok';
        message = 'R2 connection verified. Publication writes stay off until you enable them.';
      }
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
      result = code === 'access_denied' ? 'access_denied' : 'failed';
      message = code === 'access_denied' ? 'R2 denied access to one of the configured buckets.' : messageOf(error);
    }
    const next = { ...opened.config, configured: true, lastTestAt: this.now().toISOString(), lastTestResult: result, lastTestMessage: message, writesEnabled: result === 'ok' ? opened.config.writesEnabled : false };
    this.writeSlot(id, next, opened.secrets);
    return { ok: result === 'ok', status: this.status(id), message };
  }

  setWritesEnabled(enabled: boolean, blogId?: string): JournalConnectionResultDto {
    const id = this.blog(blogId);
    const current = this.readSlot(id);
    if (current.config.blogStatus !== 'enabled') {
      return { ok: false, status: this.status(id), message: 'Enable this blog before publication writes.' };
    }
    if (!current.secrets) return { ok: false, status: this.status(id), message: 'Connect R2 before enabling publication.' };
    if (enabled && current.config.lastTestResult !== 'ok') {
      return { ok: false, status: this.status(id), message: 'Run a successful connection test before enabling publication writes.' };
    }
    this.writeSlot(id, { ...current.config, writesEnabled: enabled }, current.secrets);
    return { ok: true, status: this.status(id), message: enabled ? 'Publication writes are enabled.' : 'Publication writes are disabled.' };
  }

  forEmployee(
    employee: BlogAccessEmployee | null | undefined,
    blogId: string,
    operation: 'list' | 'status' | 'open',
    localId?: string,
  ): Promise<
    | { ok: true; status: JournalConnectionStatusDto }
    | { ok: true; detail: JournalDetailDto }
    | JournalListResultDto
    | { ok: false; message: string }
  > {
    const decision = decideBlogAccess(employee, this.blog(blogId));
    if (!decision.ok) return Promise.resolve(decision);
    if (operation === 'status') return Promise.resolve({ ok: true, status: this.status(blogId) });
    if (operation === 'open') {
      return this.open(localId ?? '', blogId).then((detail) =>
        detail ? { ok: true as const, detail } : { ok: false as const, message: 'Article not found.' },
      );
    }
    return this.list(blogId);
  }

  list(blogId?: string): Promise<JournalListResultDto> {
    return this.inventory(false, blogId);
  }

  refresh(blogId?: string): Promise<JournalListResultDto> {
    return this.inventory(true, blogId);
  }

  async open(localId: string, blogId?: string): Promise<JournalDetailDto | null> {
    const loaded = this.read(localId);
    if (!loaded || articleBlogId(loaded.record) !== this.blog(blogId)) return null;
    return this.detail(loaded, true);
  }

  async openRemote(postId: string, blogId?: string): Promise<JournalMutationResultDto> {
    const id = this.blog(blogId);
    const existing = this.readAll(id).find((item) => item.record.article.postId === postId);
    if (existing) return { ok: true, detail: await this.detail(existing, true) };
    const imported = await this.importRemote(id, postId);
    if (!imported.ok) return imported;
    return { ok: true, detail: await this.detail(imported.loaded, true), message: 'Opened the published article as a local working copy.' };
  }

  async syncRemote(blogId?: string): Promise<JournalListResultDto> {
    const id = this.blog(blogId);
    const opened = this.openStores(id);
    if ('error' in opened) return { ...(await this.inventory(false, id)), ok: false, message: opened.error };
    let manifest: Awaited<ReturnType<JournalService['readManifest']>>;
    try {
      manifest = await this.readManifest(opened);
    } catch (error) {
      return { ...(await this.inventory(false, id)), ok: false, message: messageOf(error) };
    }
    if (!manifest.head || !manifest.manifest) {
      return { ...(await this.inventory(false, id)), ok: false, message: 'The publication manifest is missing.' };
    }
    const seen = new Set(this.readAll(id).map((item) => item.record.article.postId));
    let saved = 0;
    let failed = 0;
    for (const entry of manifest.manifest.entries) {
      if (seen.has(entry.summary.postId)) continue;
      const imported = await this.importRemoteEntry(id, opened, entry, manifest.head.etag, manifest.manifest.generation);
      if (!imported.ok) failed += 1;
      else {
        saved += 1;
        seen.add(entry.summary.postId);
      }
    }
    return { ...(await this.inventory(false, id)), message: syncRemoteMessage(saved, failed) };
  }

  async create(input: { title: string; slug?: string; blogId?: string }): Promise<JournalMutationResultDto> {
    const id = this.blog(input.blogId);
    const root = this.options.library.root();
    if (!root) return { ok: false, message: 'Open a library before creating an article.' };
    const title = input.title.trim() || 'Untitled article';
    const postId = this.options.randomId?.() ?? randomUUID();
    let article: JournalArticle;
    try {
      article = validateArticle({
        postId,
        slug: input.slug?.trim() || `draft-${postId.slice(0, 8)}`,
        title,
        publishedAt: formatIsoWithOffset(this.now(), this.publicationOffset(id)),
        description: '',
        markdown: '',
        migrated: false,
        categories: [],
        tags: [],
        featuredImage: '',
        coverAlt: '',
        imageSources: [],
        author: PUBLIC_AUTHOR,
        contentStatus: 'full',
      });
    } catch (error) {
      return { ok: false, message: messageOf(error) };
    }
    const blog = this.blogRecord(id);
    const links = defaultArticleLinks(blog);
    const record = createJournalRecord({
      title,
      article,
      blogId: id,
      links,
      remote: await this.captureBase(id),
      now: this.now().toISOString(),
    });
    const saved = this.persist(this.articleFile(id, article.slug, record.id), record);
    return saved.ok ? { ok: true, detail: await this.detail(saved.loaded, false) } : saved;
  }

  async save(input: JournalSaveInput): Promise<JournalMutationResultDto> {
    const id = this.blog(input.blogId);
    const loaded = this.expect(input.localId, input.expectedRevision, id);
    if ('ok' in loaded) return loaded;
    const links = cleanLinks(input.links);
    if (typeof links === 'string') return { ok: false, message: links };
    let article: JournalArticle;
    try {
      article = applyArticleEdits(loaded.record.article, input.article, loaded.record.identity.slugLocked, {
        publishedAtLocked: publicationDateLocked(loaded.record.article.publishedAt, loaded.record.identity.slugLocked, this.now()),
      });
    } catch (error) {
      return { ok: false, message: messageOf(error) };
    }
    const articleChanged = sha256(serializeRevision(article)) !== sha256(serializeRevision(loaded.record.article));
    const next: JournalRecord = {
      ...loaded.record,
      blogId: articleBlogId(loaded.record) === id ? id : articleBlogId(loaded.record),
      title: article.title,
      editorialStatus: input.editorialStatus,
      article,
      links,
      sync: articleChanged ? { state: loaded.record.identity.slugLocked ? 'locally_modified' : 'local_draft' } : syncAfterUnchangedSave(loaded.record),
      updatedAt: this.now().toISOString(),
    };
    if (input.notes?.trim()) next.notes = input.notes.trim();
    else delete next.notes;
    const remixes = normalizeRemixes(input.remixes ?? loaded.record.remixes);
    if (remixes.length > 0) next.remixes = remixes;
    else delete next.remixes;
    const target = this.articleFile(articleBlogId(next), next.article.slug, next.id);
    const previous = path.resolve(target) === path.resolve(loaded.absolutePath) ? undefined : loaded.absolutePath;
    const saved = this.persist(target, next, previous ? undefined : loaded.revision, previous);
    return saved.ok
      ? { ok: true, detail: await this.detail(saved.loaded, false), message: 'Draft saved locally. The public website was not changed.' }
      : saved;
  }

  async discardLocal(localId: string, expectedRevision: string, blogId?: string): Promise<JournalMutationResultDto> {
    const id = this.blog(blogId);
    const loaded = this.expect(localId, expectedRevision, id);
    if ('ok' in loaded) return loaded;
    const remote = await this.fetchRemote(loaded.record.article.postId, id);
    if (!remote) return { ok: false, message: 'There is no published revision to restore over this draft.' };
    const next: JournalRecord = {
      ...loaded.record,
      title: remote.article.title,
      article: remote.article,
      identity: { slugLocked: true, publishedAtLocked: publicationDateLocked(remote.article.publishedAt, true, this.now()) },
      remote: remote.remote,
      sync: { state: remote.entry.visibility === 'unpublished' ? 'unpublished' : 'synchronized', lastSyncAt: this.now().toISOString() },
      updatedAt: this.now().toISOString(),
    };
    const saved = this.persist(loaded.absolutePath, next, loaded.revision);
    return saved.ok ? { ok: true, detail: await this.detail(saved.loaded, true), message: 'Local edits were replaced with the published revision.' } : saved;
  }

  async rebase(localId: string, expectedRevision: string, blogId?: string): Promise<JournalMutationResultDto> {
    const id = this.blog(blogId);
    const loaded = this.expect(localId, expectedRevision, id);
    if ('ok' in loaded) return loaded;
    const opened = this.openStores(id);
    if ('error' in opened) return { ok: false, message: opened.error };
    const manifest = await this.readManifest(opened);
    if (!manifest.head || !manifest.manifest) return { ok: false, message: 'The publication manifest is missing.' };
    const entry = manifest.manifest.entries.find((item) => item.summary.postId === loaded.record.article.postId);
    if (entry && loaded.record.remote?.baseRevisionSha256 && entry.sha256 !== loaded.record.remote.baseRevisionSha256) {
      return { ok: false, code: 'conflict', message: 'The published article changed. Reload it and compare before retrying.' };
    }
    if (!entry && manifest.manifest.entries.some((item) => item.summary.slug === loaded.record.article.slug)) {
      return { ok: false, code: 'identity', message: 'That slug is already reserved.' };
    }
    const next: JournalRecord = {
      ...loaded.record,
      remote: {
        ...(loaded.record.remote ?? {}),
        baseManifestEtag: manifest.head.etag,
        observedManifestEtag: manifest.head.etag,
        ...(entry ? { visibility: entry.visibility } : {}),
      },
      sync: { ...loaded.record.sync, state: loaded.record.identity.slugLocked ? 'locally_modified' : 'local_draft' },
      updatedAt: this.now().toISOString(),
    };
    const saved = this.persist(loaded.absolutePath, next, loaded.revision);
    return saved.ok ? { ok: true, detail: await this.detail(saved.loaded, true), message: 'The article is ready to publish against the current manifest.' } : saved;
  }

  publish(localId: string, expectedRevision: string, blogId?: string) {
    return this.commit(localId, expectedRevision, undefined, 'publish', blogId);
  }

  unpublish(localId: string, expectedRevision: string, blogId?: string) {
    return this.commit(localId, expectedRevision, 'unpublished', 'unpublish', blogId);
  }

  republish(localId: string, expectedRevision: string, blogId?: string) {
    return this.commit(localId, expectedRevision, 'published', 'republish', blogId);
  }

  async deleteArticle(localId: string, expectedRevision: string, blogId?: string): Promise<{ ok: true; message: string } | { ok: false; message: string }> {
    const id = this.blog(blogId);
    const loaded = this.expect(localId, expectedRevision, id);
    if ('ok' in loaded) return { ok: false, message: loaded.message ?? 'Could not delete that article.' };
    const onRemote = loaded.record.identity.slugLocked || Boolean(loaded.record.remote?.baseRevisionKey);
    if (onRemote) {
      const gate = this.writeGate(id);
      if (gate) return { ok: false, message: gate };
      const opened = this.openStores(id);
      if ('error' in opened) return { ok: false, message: opened.error };
      const removed = await removePublishedArticle(opened.publications, loaded.record.article.postId, {
        prefix: opened.config.prefix,
        now: () => this.now(),
      });
      if (!removed.ok) return { ok: false, message: removed.message };
    }
    if (!this.options.library.remove) return { ok: false, message: 'This library cannot delete articles.' };
    const deleted = this.options.library.remove(loaded.record.id);
    if (!deleted.ok) {
      return {
        ok: false,
        message: onRemote ? `${deleted.message} The website copy was already removed.` : deleted.message,
      };
    }
    return {
      ok: true,
      message: onRemote ? 'Deleted from the website and from this library.' : 'Deleted from this library.',
    };
  }

  async restore(input: { blogId?: string; localId: string; expectedRevision: string; revisionKey: string; sha256: string }): Promise<JournalMutationResultDto> {
    const id = this.blog(input.blogId);
    const gate = this.writeGate(id);
    if (gate) return { ok: false, message: gate };
    const loaded = this.expect(input.localId, input.expectedRevision, id);
    if ('ok' in loaded) return loaded;
    const opened = this.openStores(id);
    if ('error' in opened) return { ok: false, message: opened.error };
    if (!input.revisionKey.startsWith(`${opened.config.prefix}/articles/`)) {
      return { ok: false, message: 'That revision is outside the configured journal prefix.' };
    }
    const historical = await readArticleRevision(opened.publications, input.revisionKey, input.sha256);
    const dateLocked = publicationDateLocked(loaded.record.article.publishedAt, loaded.record.identity.slugLocked, this.now());
    if (historical.postId !== loaded.record.article.postId || historical.slug !== loaded.record.article.slug || (dateLocked && historical.publishedAt !== loaded.record.article.publishedAt)) {
      return { ok: false, code: 'identity', message: 'The selected revision belongs to a different article identity.' };
    }
    return this.commitArticle(loaded, opened, withWordCount({ ...historical, publishedAt: loaded.record.article.publishedAt, updatedAt: formatIsoWithOffset(this.now(), this.publicationOffset(id)) }), undefined, 'restore');
  }

  async verify(localId: string, blogId?: string): Promise<JournalMutationResultDto> {
    const id = this.blog(blogId);
    const loaded = this.read(localId);
    if (!loaded || articleBlogId(loaded.record) !== id) return { ok: false, message: 'Article not found.' };
    const opened = this.openStores(id);
    if ('error' in opened) return { ok: false, message: opened.error };
    const visibility = loaded.record.remote?.visibility === 'unpublished' ? 'unpublished' : 'published';
    const verification = await this.verifySite(opened.config, loaded.record.article, visibility);
    const next: JournalRecord = {
      ...loaded.record,
      sync: {
        ...loaded.record.sync,
        state: verification.state === 'revision_verified' ? 'synchronized' : verification.state === 'hidden' ? 'unpublished' : 'verification_pending',
        lastVerifiedAt: verification.checkedAt,
        verification: verification.state === 'revision_verified' ? 'revision_verified' : verification.state === 'hidden' ? 'hidden' : 'pending',
      },
      receipts: appendReceipt(loaded.record, {
        at: this.now().toISOString(),
        operation: 'verify',
        postId: loaded.record.article.postId,
        slug: loaded.record.article.slug,
        publicUrl: publicArticleUrl(opened.config.siteOrigin, loaded.record.article.slug, opened.config.publicPathPattern),
        verification: verification.state,
        message: verification.message,
      }),
      updatedAt: this.now().toISOString(),
    };
    const saved = this.persist(loaded.absolutePath, next, loaded.revision);
    return saved.ok ? { ok: true, detail: await this.detail(saved.loaded, true), message: verification.message } : saved;
  }

  async history(localId: string, blogId?: string) {
    const id = this.blog(blogId);
    const loaded = this.read(localId);
    if (!loaded || articleBlogId(loaded.record) !== id) return { ok: false, items: [], message: 'Article not found.' };
    const opened = this.openStores(id);
    if ('error' in opened) return { ok: false, items: [], message: opened.error };
    try {
      return { ok: true, items: await revisionHistory(opened.publications, loaded.record.article.postId, opened.config.prefix) };
    } catch (error) {
      return { ok: false, items: [], message: messageOf(error) };
    }
  }

  async listMedia(input?: { blogId?: string; continuationToken?: string }): Promise<JournalMediaPageDto> {
    const id = this.blog(input?.blogId);
    const blogDir = this.blogDirectory(id);
    if (!blogDir) return { ok: false, items: [], nextToken: null, message: 'Open a library first.' };
    const shown = this.withoutThumbnails(id, scanMediaLibrary(blogDir));
    return this.mediaPage(id, shown, mediaLibraryMessage(shown));
  }

  async syncMedia(blogId?: string): Promise<JournalMediaPageDto> {
    const id = this.blog(blogId);
    const blogDir = this.blogDirectory(id);
    if (!blogDir) return { ok: false, items: [], nextToken: null, message: 'Open a library first.' };
    const opened = this.openStores(id);
    if ('error' in opened) {
      const local = this.mediaPage(id, scanMediaLibrary(blogDir));
      return { ...local, ok: local.items.length > 0, message: opened.error };
    }
    try {
      const remoteKeys: string[] = [];
      let token: string | undefined;
      do {
        const page = await opened.media.list(`${opened.config.mediaPrefix}/`, { continuationToken: token, maxKeys: 200 });
        for (const item of page.objects) {
          if (isAllowedMediaKey(item.key, opened.config.mediaPrefix)) remoteKeys.push(item.key);
        }
        token = page.nextToken;
      } while (token);
      const plan = reconcileMedia(scanMediaLibrary(blogDir), remoteKeys);
      for (const binding of plan.bind) rememberRemote(blogDir, binding.localName, binding.remoteKey, binding.remoteSha256);
      const copied: string[] = [];
      for (const key of plan.download) {
        const object = await opened.media.get(key);
        if (!object) continue;
        const saved = saveLocalMedia(blogDir, key.split('/').pop() ?? 'image', object.bytes);
        rememberRemote(blogDir, saved.localName, key, saved.sha256);
        copied.push(saved.localName);
      }
      const files = scanMediaLibrary(blogDir);
      const shown = this.withoutThumbnails(id, files);
      const visibleNames = new Set(shown.map((file) => file.localName));
      const downloaded = copied.filter((name) => visibleNames.has(name)).length;
      return this.mediaPage(id, shown, mediaLibraryMessage(shown, downloaded, true));
    } catch (error) {
      const local = this.mediaPage(id, scanMediaLibrary(blogDir));
      return { ...local, message: messageOf(error) };
    }
  }

  async pushMedia(input: { blogId?: string; localName?: string }): Promise<JournalMediaPageDto> {
    const id = this.blog(input.blogId);
    const blogDir = this.blogDirectory(id);
    if (!blogDir) return { ok: false, items: [], nextToken: null, message: 'Open a library first.' };
    const fail = (message: string) => ({ ...this.mediaPage(id, scanMediaLibrary(blogDir)), ok: false as const, message });
    const gate = this.writeGate(id);
    if (gate) return fail(gate);
    const opened = this.openStores(id);
    if ('error' in opened) return fail(opened.error);
    const articles = this.readAll(id).map((item) => item.record.article);
    let files = scanMediaLibrary(blogDir);
    const hidden = thumbnailLocalNames(articles, files);
    if (input.localName && hidden.has(input.localName)) {
      return fail('That file is a thumbnail. It is regenerated when its full image is pushed.');
    }
    const visible = files.filter((file) => !hidden.has(file.localName) && (!input.localName || file.localName === input.localName));
    if (input.localName && visible.length === 0) return fail('That image is not in the local media folder.');
    const refresh = visible.filter((file) => shouldRefreshThumbnail(file, articles, files));
    const regenerated = new Set<string>();
    try {
      for (const file of refresh) {
        for (const name of await regeneratePairedThumbnails(blogDir, file, articles)) regenerated.add(name);
      }
    } catch (error) {
      return fail(messageOf(error));
    }
    files = scanMediaLibrary(blogDir);
    const hiddenNow = thumbnailLocalNames(articles, files);
    const parents = files.filter((file) => !hiddenNow.has(file.localName) && file.syncState !== 'synced' && (!input.localName || file.localName === input.localName));
    const thumbs = files.filter((file) => hiddenNow.has(file.localName) && file.syncState !== 'synced' && (!input.localName || regenerated.has(file.localName)));
    let parentPushed = 0;
    let thumbPushed = 0;
    let failed = 0;
    let lastError = '';
    const rebinds: MediaRebind[] = [];
    for (const file of [...parents, ...thumbs]) {
      const pushed = await this.pushLocalFile(blogDir, opened, file);
      if (!pushed.ok) {
        failed += 1;
        lastError = pushed.message;
        continue;
      }
      rebinds.push(pushed.rebind);
      if (hiddenNow.has(file.localName)) thumbPushed += 1;
      else parentPushed += 1;
    }
    const updated = failed > 0 ? { updated: 0, warning: '' } : this.persistRetargetedArticles(id, scanMediaLibrary(blogDir), undefined, rebinds);
    const message = mediaPushMessage(parentPushed, thumbPushed, failed, lastError, updated.updated, updated.warning);
    return { ...this.mediaPage(id, scanMediaLibrary(blogDir)), ok: failed === 0, message };
  }

  async openMediaFolder(blogId?: string): Promise<{ ok: boolean; message?: string }> {
    const blogDir = this.blogDirectory(this.blog(blogId));
    if (!blogDir) return { ok: false, message: 'Open a library first.' };
    if (isRemoteCaller()) return { ok: false, message: FOLDER_STAYS_MESSAGE };
    const dir = path.join(blogDir, 'media');
    fs.mkdirSync(dir, { recursive: true });
    const error = await shell.openPath(dir);
    return error ? { ok: false, message: error } : { ok: true };
  }

  readMediaPreview(requestUrl: string): { bytes: Uint8Array; contentType: string } | null {
    const icon = parseListIconUrl(requestUrl);
    if (icon) {
      const blogDir = this.blogDirectory(icon.blogId);
      if (!blogDir) return null;
      const file = listIconPath(blogDir, icon.sha256);
      if (!fs.existsSync(file)) return null;
      return { bytes: new Uint8Array(fs.readFileSync(file)), contentType: 'image/webp' };
    }
    const parsed = parseMediaPreviewUrl(requestUrl);
    if (!parsed) return null;
    const blogDir = this.blogDirectory(parsed.blogId);
    if (!blogDir) return null;
    const file = resolveMediaFile(path.join(blogDir, 'media'), parsed.localName);
    if (!file) return null;
    return { bytes: new Uint8Array(fs.readFileSync(file)), contentType: contentTypeFor(parsed.localName) };
  }

  async materializeListIcon(requestUrl: string): Promise<{ bytes: Uint8Array; contentType: string } | null> {
    const icon = parseListIconUrl(requestUrl);
    if (!icon) return null;
    const blogDir = this.blogDirectory(icon.blogId);
    if (!blogDir) return null;
    const file = listIconPath(blogDir, icon.sha256);
    if (fs.existsSync(file) && fs.statSync(file).size > 0) {
      return { bytes: new Uint8Array(fs.readFileSync(file)), contentType: 'image/webp' };
    }
    const source = listIconSource(blogDir, icon.sha256);
    if (!source) return null;
    let parsed: URL;
    try {
      parsed = new URL(source);
    } catch {
      return null;
    }
    const blog = this.readSlot(icon.blogId);
    const allowed = featuredSourceUrl(source, blog.config.publicBaseUrl, blog.config.siteOrigin);
    if (parsed.protocol !== 'https:' || allowed !== source) return null;
    let job = this.iconJobs.get(file);
    if (!job) {
      job = this.withIconSlot(() => this.fetchListIcon(blogDir, icon.sha256, source)).finally(() => {
        this.iconJobs.delete(file);
      });
      this.iconJobs.set(file, job);
    }
    try {
      await job;
    } catch {
      return null;
    }
    if (!fs.existsSync(file)) return null;
    return { bytes: new Uint8Array(fs.readFileSync(file)), contentType: 'image/webp' };
  }

  async importMedia(input: { blogId?: string; source: string }) {
    const source = cleanMediaSource(input.source);
    if (!source) return { ok: false as const, message: 'Paste a local image path or an image URL.' };
    try {
      const loaded = await this.readMediaSource(source);
      return this.uploadMedia({
        blogId: input.blogId,
        fileName: loaded.fileName,
        bytesBase64: Buffer.from(loaded.bytes).toString('base64'),
      });
    } catch (error) {
      return { ok: false as const, message: messageOf(error) };
    }
  }

  async uploadMedia(input: { blogId?: string; fileName: string; bytesBase64: string }) {
    const id = this.blog(input.blogId);
    const bytes = new Uint8Array(Buffer.from(input.bytesBase64.replace(/^data:[^,]*,/, ''), 'base64'));
    try {
      validateImageBytes(bytes, input.fileName);
    } catch (error) {
      return { ok: false as const, message: messageOf(error) };
    }
    const blogDir = this.blogDirectory(id);
    if (!blogDir) return { ok: false as const, message: 'Open a library first.' };
    const articles = this.readAll(id).map((item) => item.record.article);
    const before = scanMediaLibrary(blogDir);
    const hidden = thumbnailLocalNames(articles, before);
    let saved: { localName: string; sha256: string; replaced: boolean };
    try {
      saved = saveOrReplaceLocalMedia(blogDir, input.fileName, bytes, { replaceable: (localName) => !hidden.has(localName) });
    } catch (error) {
      return { ok: false as const, message: messageOf(error) };
    }
    const gate = this.writeGate(id);
    if (gate) {
      let thumbs = 0;
      try {
        const file = scanMediaLibrary(blogDir).find((item) => item.localName === saved.localName);
        if (file && shouldRefreshThumbnail(file, articles, scanMediaLibrary(blogDir))) {
          thumbs = (await regeneratePairedThumbnails(blogDir, file, articles)).length;
        }
      } catch (error) {
        return { ok: false as const, message: messageOf(error) };
      }
      const file = scanMediaLibrary(blogDir).find((item) => item.localName === saved.localName);
      return {
        ok: true as const,
        sha256: saved.sha256,
        message: saved.replaced
          ? thumbs > 0
            ? 'Replaced the local image and rebuilt its thumbnail. Publication writes are off, so they were not pushed.'
            : 'Replaced the local image. Publication writes are off, so it was not pushed.'
          : 'Saved in the media folder. Publication writes are off, so it was not pushed.',
        item: file ? this.mediaDto(id, file) : mediaItem(id, this.readSlot(id).config, '', bytes.byteLength, this.now().toISOString(), new Map(), saved.localName, saved.sha256, 'local_only'),
      };
    }
    const pushed = await this.pushMedia({ blogId: id, localName: saved.localName });
    const file = scanMediaLibrary(blogDir).find((item) => item.localName === saved.localName);
    if (!pushed.ok) {
      return {
        ok: false as const,
        message: pushed.message || 'The image was saved locally, but pushing it failed.',
        ...(file ? { item: this.mediaDto(id, file), sha256: file.sha256 } : {}),
      };
    }
    return {
      ok: true as const,
      sha256: file?.sha256 ?? saved.sha256,
      message: pushed.message || (saved.replaced
        ? 'Replaced the local image and pushed it with its thumbnail.'
        : 'Image saved in the media folder and pushed to the server.'),
      item: file ? this.mediaDto(id, file) : mediaItem(id, this.readSlot(id).config, '', bytes.byteLength, this.now().toISOString(), new Map(), saved.localName, saved.sha256, 'local_only'),
    };
  }

  async deleteMedia(key: string, blogId?: string, localName?: string) {
    const id = this.blog(blogId);
    const blogDir = this.blogDirectory(id);
    const local = blogDir ? scanMediaLibrary(blogDir).find((file) => file.localName === localName || (key && file.remoteKey === key)) : null;
    if (key) {
      const gate = this.writeGate(id);
      if (gate) return { ok: false, message: gate };
      const opened = this.openStores(id);
      if ('error' in opened) return { ok: false, message: opened.error };
      if (!isAllowedMediaKey(key, opened.config.mediaPrefix)) return { ok: false, message: 'That object is outside this blog’s media prefix.' };
      const referencedBy = await this.referencesTo(opened, key, id);
      if (referencedBy.length > 0) {
        return { ok: false, referencedBy, message: `This image is still used by ${referencedBy.join(', ')}. Replace those references before deleting it.` };
      }
      try {
        await opened.media.delete(key);
      } catch (error) {
        return { ok: false, message: messageOf(error) };
      }
    }
    if (blogDir && local) removeLocalMedia(blogDir, local.localName);
    if (!key && !local) return { ok: false, message: 'That image is not in the local media folder.' };
    return { ok: true, message: key ? 'Image deleted from the server and the media folder.' : 'Image removed from the media folder.' };
  }

  async downloadMedia(key: string, blogId?: string, localName?: string) {
    const id = this.blog(blogId);
    const blogDir = this.blogDirectory(id);
    const local = blogDir
      ? resolveMediaFile(path.join(blogDir, 'media'), localName || '') ?? findLocalByKey(blogDir, key)
      : null;
    if (local) {
      const bytes = fs.readFileSync(local);
      const name = path.basename(local);
      return { ok: true as const, fileName: name, contentType: contentTypeFor(name), bytesBase64: Buffer.from(bytes).toString('base64') };
    }
    const opened = this.openStores(id);
    if ('error' in opened) return { ok: false as const, message: opened.error };
    if (!isAllowedMediaKey(key, opened.config.mediaPrefix)) return { ok: false as const, message: 'That object is outside this blog’s media prefix.' };
    const object = await opened.media.get(key);
    if (!object) return { ok: false as const, message: 'Image not found.' };
    return { ok: true as const, fileName: key.split('/').pop() ?? 'image', contentType: object.contentType ?? contentTypeFor(key), bytesBase64: Buffer.from(object.bytes).toString('base64') };
  }

  async rewriteRemix(input: JournalRemixRewriteInput): Promise<JournalRemixRewriteResultDto> {
    const settings = loadSettings();
    const result = await runBoundedAiTask({
      config: {
        enabled: settings.aiEnabled,
        kind: settings.aiProvider,
        baseUrl: settings.aiBaseUrl,
        model: settings.aiModel,
        apiKey: settings.aiApiKey || undefined,
      },
      task: 'rewrite_journal_remix',
      entityId: input.targetId || 'journal-remix',
      entityType: 'journal_article',
      context: {
        scope: 'excerpts',
        generatedAt: this.now().toISOString(),
        bounded: true,
        summary: { libraryId: null, entityCount: 0, includedIds: [] },
        entities: [],
        markdownExcerpts: [],
        relationships: [],
        notes: [],
      },
      journalRemix: input,
      disclosureAccepted: true,
    });
    if (!result.ok) return result;
    return {
      ok: true,
      title: String(result.proposal.payload.title ?? ''),
      description: String(result.proposal.payload.description ?? ''),
      markdown: String(result.proposal.payload.markdown ?? ''),
    };
  }

  private async commit(localId: string, expectedRevision: string, visibility: JournalVisibility | undefined, operation: 'publish' | 'unpublish' | 'republish', blogId?: string) {
    const id = this.blog(blogId);
    const gate = this.writeGate(id);
    if (gate) return { ok: false as const, message: gate };
    const loaded = this.expect(localId, expectedRevision, id);
    if ('ok' in loaded) return loaded;
    const opened = this.openStores(id);
    if ('error' in opened) return { ok: false as const, message: opened.error };
    let article = withWordCount(loaded.record.identity.slugLocked ? { ...loaded.record.article, updatedAt: formatIsoWithOffset(this.now(), this.publicationOffset(id)) } : loaded.record.article);
    let pushed = 0;
    if (operation !== 'unpublish') {
      const prepared = await this.pushLinkedMedia(id, opened, article);
      if (!prepared.ok) return prepared;
      article = prepared.article;
      pushed = prepared.pushed;
    }
    const result = await this.commitArticle(loaded, opened, article, visibility, operation);
    if (result.ok && pushed > 0) {
      const note = `Pushed ${pushed} linked image${pushed === 1 ? '' : 's'} with this article.`;
      result.message = result.message ? `${result.message} ${note}` : note;
    }
    return result;
  }

  private async commitArticle(
    loaded: Loaded,
    opened: Opened,
    article: JournalArticle,
    visibility: JournalVisibility | undefined,
    operation: 'publish' | 'update' | 'unpublish' | 'republish' | 'restore',
  ): Promise<JournalMutationResultDto> {
    if (!loaded.record.remote?.baseManifestEtag) return { ok: false, message: 'Load the current publication manifest before publishing.' };
    const mediaError = await this.verifyReferencedMedia(opened, article);
    if (mediaError) return { ok: false, message: mediaError };
    const publish = isEchoPublicationPrefix(opened.config.prefix) ? publishEchoRevision : publishRevision;
    const published = await publish(opened.publications, article, {
      expectedEtag: loaded.record.remote.baseManifestEtag,
      visibility,
      prefix: opened.config.prefix,
      now: () => this.now(),
    });
    if (!published.ok) {
      // A sibling revision that cannot be read is not a failure of this article.
      if (!published.message.startsWith('Could not read ')) {
        this.persist(loaded.absolutePath, { ...loaded.record, sync: { state: published.code === 'conflict' ? 'conflict' : 'failed', lastError: published.message }, updatedAt: this.now().toISOString() }, loaded.revision);
      }
      return { ok: false, code: published.code, message: published.message };
    }
    const verification = await this.verifySite(opened.config, published.article, published.visibility);
    const pending = published.verificationPending || (verification.state !== 'revision_verified' && verification.state !== 'hidden');
    const next: JournalRecord = {
      ...loaded.record,
      title: published.article.title,
      article: published.article,
      identity: { slugLocked: true, publishedAtLocked: publicationDateLocked(published.article.publishedAt, true, this.now()) },
      remote: {
        visibility: published.visibility,
        baseManifestEtag: published.manifestEtag,
        baseRevisionKey: published.revisionKey,
        baseRevisionSha256: published.sha256,
        observedManifestEtag: published.manifestEtag,
        observedRevisionSha256: published.sha256,
        publicUrl: publicArticleUrl(opened.config.siteOrigin, published.article.slug, opened.config.publicPathPattern),
        manifestGeneration: published.generation,
      },
      sync: {
        state: published.visibility === 'unpublished'
          ? verification.state === 'hidden' ? 'unpublished' : 'verification_pending'
          : pending ? 'verification_pending' : 'synchronized',
        lastSyncAt: this.now().toISOString(),
        lastVerifiedAt: verification.checkedAt,
        verification: verification.state === 'revision_verified' ? 'revision_verified' : verification.state === 'site_visible' ? 'site_visible' : verification.state === 'hidden' ? 'hidden' : 'pending',
      },
      receipts: appendReceipt(loaded.record, {
        at: this.now().toISOString(),
        operation: operation === 'publish' && loaded.record.identity.slugLocked ? 'update' : operation,
        postId: published.article.postId,
        slug: published.article.slug,
        publicUrl: publicArticleUrl(opened.config.siteOrigin, published.article.slug, opened.config.publicPathPattern),
        revisionKey: published.revisionKey,
        sha256: published.sha256,
        manifestGeneration: published.generation,
        manifestEtag: published.manifestEtag,
        verification: verification.state,
        message: verification.message,
      }),
      updatedAt: this.now().toISOString(),
    };
    const saved = this.persist(loaded.absolutePath, next, loaded.revision);
    if (!saved.ok) return { ok: false, message: saved.message };
    const detail = await this.detail(saved.loaded, false);
    return {
      ok: true,
      detail: {
        ...detail,
        remoteArticle: published.article,
        observedManifestEtag: published.manifestEtag,
        remoteChanged: false,
      },
      message: verification.message,
    };
  }

  private async inventory(persistChanges: boolean, blogId?: string): Promise<JournalListResultDto> {
    const id = this.blog(blogId);
    this.ensureMeaningfulness();
    let local = this.readAll(id);
    let manifest: JournalManifest | null = null;
    let etag: string | null = null;
    let message: string | undefined;
    const resolved = this.readSlot(id);
    const opened = this.openStores(id);
    const siteOrigin = resolved.config.siteOrigin;
    const pattern = resolved.config.publicPathPattern;
    if ('error' in opened) message = opened.error;
    else {
      try {
        const read = await this.readManifest(opened);
        manifest = read.manifest;
        etag = read.head?.etag ?? null;
      } catch (error) {
        message = messageOf(error);
      }
    }
    local = local.map((item) => this.repairFalseAuthorFailure(item));
    if (persistChanges && manifest && etag) {
      for (const item of local) this.noteRemote(item, manifest, etag);
      local = this.readAll(id).map((item) => this.repairFalseAuthorFailure(item));
    }
    const featured = new Map<string, string>();
    for (const item of local) {
      if (item.record.article.featuredImage) featured.set(item.record.article.postId, item.record.article.featuredImage);
    }
    for (const entry of manifest?.entries ?? []) {
      if (!featured.has(entry.summary.postId) && entry.summary.featuredImage) featured.set(entry.summary.postId, entry.summary.featuredImage);
    }
    const covers = await this.listCoverUrls(id, featured, resolved.config.publicBaseUrl, resolved.config.siteOrigin);
    const rows: JournalArticleRowDto[] = [];
    const seen = new Set<string>();
    for (const item of local) {
      seen.add(item.record.article.postId);
      rows.push(toRow(item, manifest?.entries.find((entry) => entry.summary.postId === item.record.article.postId), siteOrigin, pattern, this.now(), covers.get(item.record.article.postId) ?? null));
    }
    for (const entry of manifest?.entries ?? []) {
      if (seen.has(entry.summary.postId)) continue;
      rows.push({
        localId: null,
        postId: entry.summary.postId,
        title: entry.summary.title,
        slug: entry.summary.slug,
        publishedAt: entry.summary.publishedAt,
        updatedAt: entry.summary.updatedAt ?? null,
        categories: entry.summary.categories,
        tags: entry.summary.tags,
        editorialStatus: null,
        publicationState: listingState(entry.visibility, entry.summary.publishedAt, this.now()),
        syncState: 'remote_only',
        publicUrl: publicArticleUrl(siteOrigin, entry.summary.slug, pattern),
        revision: null,
        remixCount: 0,
        coverUrl: covers.get(entry.summary.postId) ?? null,
      });
    }
    return { ok: true, articles: rows, message, manifestEtag: etag, manifestGeneration: manifest?.generation ?? null };
  }

  private repairFalseAuthorFailure(item: Loaded): Loaded {
    if (!isFalseAuthorFailure(item.record)) return item;
    const saved = this.persist(
      item.absolutePath,
      { ...item.record, sync: syncAfterUnchangedSave(item.record) },
      item.revision,
    );
    return saved.ok ? saved.loaded : item;
  }

  private noteRemote(item: Loaded, manifest: JournalManifest, etag: string): void {
    const entry = manifest.entries.find((candidate) => candidate.summary.postId === item.record.article.postId);
    const base = item.record.remote?.baseRevisionSha256;
    let state = item.record.sync.state;
    if (entry && base && entry.sha256 !== base) state = state === 'locally_modified' || state === 'conflict' ? 'conflict' : 'remote_newer';
    else if (entry && base && entry.sha256 === base && state === 'remote_newer') state = entry.visibility === 'unpublished' ? 'unpublished' : 'synchronized';
    if ((item.record.remote?.observedManifestEtag ?? '') === etag && item.record.sync.state === state && (item.record.remote?.observedRevisionSha256 ?? '') === (entry?.sha256 ?? '')) return;
    this.persist(item.absolutePath, {
      ...item.record,
      remote: { ...(item.record.remote ?? {}), observedManifestEtag: etag, ...(entry ? { observedRevisionSha256: entry.sha256, visibility: entry.visibility } : {}) },
      sync: { ...item.record.sync, state },
    }, item.revision);
  }

  private async detail(loaded: Loaded, includeRemote: boolean): Promise<JournalDetailDto> {
    const remote = includeRemote ? await this.fetchRemote(loaded.record.article.postId, articleBlogId(loaded.record)) : null;
    return {
      localId: loaded.record.id,
      revision: loaded.revision,
      record: loaded.record,
      remoteArticle: remote?.article ?? null,
      observedManifestEtag: remote?.etag ?? loaded.record.remote?.observedManifestEtag ?? null,
      remoteChanged: Boolean(remote && loaded.record.remote?.baseRevisionSha256 && remote.entry.sha256 !== loaded.record.remote.baseRevisionSha256),
    };
  }

  private async fetchRemote(postId: string, blogId?: string) {
    const opened = this.openStores(blogId);
    if ('error' in opened) return null;
    try {
      const manifest = await this.readManifest(opened);
      const entry = manifest.manifest?.entries.find((item) => item.summary.postId === postId);
      if (!entry || !manifest.head || !manifest.manifest) return null;
      return {
        article: await readArticleRevision(opened.publications, entry.key, entry.sha256),
        entry,
        etag: manifest.head.etag,
        remote: remoteFrom(entry, manifest.head.etag, manifest.manifest.generation, opened.config.siteOrigin, opened.config.publicPathPattern),
      };
    } catch {
      return null;
    }
  }

  private async captureBase(blogId?: string): Promise<JournalRecord['remote']> {
    const opened = this.openStores(blogId);
    if ('error' in opened) return undefined;
    try {
      const manifest = await this.readManifest(opened);
      if (!manifest.head) return undefined;
      return { baseManifestEtag: manifest.head.etag, observedManifestEtag: manifest.head.etag, visibility: 'none' };
    } catch {
      return undefined;
    }
  }

  private async verifyReferencedMedia(opened: Opened, article: JournalArticle): Promise<string | null> {
    for (const reference of collectMediaReferences(article)) {
      if (reference.startsWith('data:')) return 'Upload images before publishing. The article still contains a local data URL.';
      const key = mediaKeyFromReference(reference, opened.config.mediaPrefix);
      if (!key) continue;
      const object = await opened.media.get(key);
      if (!object) return `Image ${key} was not found in R2.`;
      const digest = sha256(object.bytes);
      const namedSha = contentAddressedMediaSha(key);
      // Content-addressed uploads encode the digest in the object name. Legacy library
      // keys (human filenames) are already in R2 — verify the live bytes instead.
      if (namedSha && namedSha !== digest) {
        return `Image ${key} is not in R2 with the expected checksum.`;
      }
      const verified = await verifyPublicImage({
        publicBaseUrl: opened.config.publicBaseUrl,
        key,
        expectedSha: namedSha ?? digest,
        fetchImpl: this.options.fetchImpl,
      });
      if (!verified.ok) return verified.message;
    }
    return null;
  }

  private verifySite(config: JournalConfig, article: JournalArticle, visibility: JournalVisibility) {
    return verifyWebsitePublication({
      siteOrigin: config.siteOrigin,
      slug: article.slug,
      expect: isPubliclyEligible(visibility, article.publishedAt, this.now()) ? 'visible' : 'hidden',
      postId: article.postId,
      title: article.title,
      markdown: article.markdown,
      fetchImpl: this.options.fetchImpl,
      now: () => this.now(),
      budgetMs: 0,
      intervalMs: 0,
      publicPathPattern: config.publicPathPattern,
      articleApiPattern: config.articleApiPattern,
    });
  }

  private async referencesTo(opened: Opened, key: string, blogId?: string): Promise<string[]> {
    const articles = this.readAll(blogId).map((item) => item.record.article);
    try {
      const manifest = await this.readManifest(opened);
      for (const entry of manifest.manifest?.entries ?? []) {
        const object = await opened.publications.get(entry.key);
        if (object) articles.push(parseRevision(object.bytes));
      }
    } catch {
      return ['unreadable publication manifest'];
    }
    return [...new Set(articlesReferencing(articles, key))];
  }

  private referenceIndex(prefix: string, blogId?: string): Map<string, string[]> {
    const map = new Map<string, string[]>();
    for (const item of this.readAll(blogId)) {
      for (const reference of collectMediaReferences(item.record.article)) {
        const key = mediaKeyFromReference(reference, prefix);
        if (!key) continue;
        map.set(key, [...(map.get(key) ?? []), item.record.article.postId]);
      }
    }
    return map;
  }

  private async importRemote(blogId: string, postId: string): Promise<{ ok: true; loaded: Loaded } | { ok: false; message: string }> {
    const opened = this.openStores(blogId);
    if ('error' in opened) return { ok: false, message: opened.error };
    const manifest = await this.readManifest(opened);
    const entry = manifest.manifest?.entries.find((item) => item.summary.postId === postId);
    if (!entry || !manifest.head || !manifest.manifest) return { ok: false, message: 'That article is not in the publication manifest.' };
    return this.importRemoteEntry(blogId, opened, entry, manifest.head.etag, manifest.manifest.generation);
  }

  private async importRemoteEntry(
    blogId: string,
    opened: Opened,
    entry: JournalManifest['entries'][number],
    etag: string,
    generation: number,
  ): Promise<{ ok: true; loaded: Loaded } | { ok: false; message: string }> {
    const root = this.options.library.root();
    if (!root) return { ok: false, message: 'Open a library first.' };
    let article: JournalArticle;
    try {
      article = await readArticleRevision(opened.publications, entry.key, entry.sha256);
    } catch (error) {
      return { ok: false, message: messageOf(error) };
    }
    const record = createJournalRecord({
      title: article.title,
      article,
      editorialStatus: 'ready',
      blogId,
      slugLocked: true,
      publishedAtLocked: publicationDateLocked(article.publishedAt, true, this.now()),
      remote: remoteFrom(entry, etag, generation, opened.config.siteOrigin, opened.config.publicPathPattern),
      sync: { state: entry.visibility === 'unpublished' ? 'unpublished' : 'synchronized' },
      now: this.now().toISOString(),
    });
    return this.persist(this.articleFile(blogId, article.slug, record.id), record);
  }

  private readManifest(opened: Opened) {
    return opened.publications.get(`${opened.config.prefix}/index.json`).then((head) => ({ head, manifest: head ? parseManifest(head.bytes) : null }));
  }

  private openStores(blogId?: string): Opened | { error: string } {
    const current = this.readSlot(blogId);
    if (!current.secrets) return { error: 'Connect Cloudflare R2 for this blog before using its remote store.' };
    if (!current.config.publicationBucket || !current.config.mediaBucket || !current.config.prefix) {
      return { error: 'This blog does not have a publication store yet.' };
    }
    return {
      config: current.config,
      secrets: current.secrets,
      publications: this.options.createStore(current.config, current.secrets, current.config.publicationBucket),
      media: this.options.createStore(current.config, current.secrets, current.config.mediaBucket),
    };
  }

  private writeGate(blogId?: string): string | null {
    const current = this.readSlot(blogId);
    if (current.config.blogStatus !== 'enabled') return 'This blog is disabled. Local drafts stay available.';
    if (!current.secrets) return 'Connect Cloudflare R2 for this blog before publishing.';
    if (!current.config.writesEnabled) return 'Publication writes are disabled. Enable them after a successful connection test.';
    return null;
  }

  private readAll(blogId?: string): Loaded[] {
    const id = this.blog(blogId);
    return this.options.library.list().flatMap((item) => {
      try {
        const record = parseJournalRecord(structuredClone(item.record));
        if (articleBlogId(record) !== id) return [];
        return [{ record, revision: item.revision, absolutePath: item.absolutePath }];
      } catch {
        return [];
      }
    });
  }

  private read(id: string): Loaded | null {
    const item = this.options.library.read(id);
    if (!item) return null;
    try {
      return { record: parseJournalRecord(structuredClone(item.record)), revision: item.revision, absolutePath: item.absolutePath };
    } catch {
      return null;
    }
  }

  private expect(id: string, revision: string, blogId?: string): Loaded | JournalMutationResultDto {
    const loaded = this.read(id);
    if (!loaded || articleBlogId(loaded.record) !== this.blog(blogId)) return { ok: false, message: 'Article not found.' };
    if (loaded.revision !== revision) return { ok: false, code: 'stale_revision', message: 'This article changed on disk. Reload it before saving.' };
    return loaded;
  }

  private blogDirectory(blogId: string): string | null {
    const root = this.options.library.root();
    if (!root || !path.isAbsolute(root)) return null;
    const blog = this.blogRecord(blogId);
    const slug = libraryFileSlug(blog?.slug || blog?.title || 'meaningfulness-journal', 'blog');
    return path.join(root, 'blogs', slug);
  }

  private async readMediaSource(source: string): Promise<{ fileName: string; bytes: Uint8Array }> {
    if (/^https?:\/\//i.test(source)) {
      const fetchImpl = this.options.fetchImpl ?? (globalThis.fetch as FetchLike | undefined);
      if (!fetchImpl) throw new Error('Image downloads are unavailable in this session.');
      const response = await fetchImpl(source, { redirect: 'follow' });
      if (response.status < 200 || response.status >= 300) {
        throw new Error(`The image URL returned HTTP ${response.status}.`);
      }
      const type = response.headers?.get('content-type') ?? '';
      if (type && !type.startsWith('image/') && !type.startsWith('application/octet-stream')) {
        throw new Error('That URL did not return an image.');
      }
      const buffer = response.arrayBuffer
        ? new Uint8Array(await response.arrayBuffer())
        : new TextEncoder().encode(await response.text());
      if (buffer.byteLength === 0 || buffer.byteLength > MAX_MEDIA_BYTES) {
        throw new Error('Images must be non-empty and at most 32 MiB.');
      }
      validateImageBytes(buffer, fileNameFromUrl(source, type));
      return { fileName: fileNameFromUrl(source, type), bytes: buffer };
    }
    const absolute = source.startsWith('file:')
      ? fileURLToPath(source)
      : path.resolve(source);
    if (!path.isAbsolute(absolute)) throw new Error('Use a full local path to the image file.');
    if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) {
      throw new Error('That local image file was not found.');
    }
    const bytes = new Uint8Array(fs.readFileSync(absolute));
    const fileName = path.basename(absolute);
    validateImageBytes(bytes, fileName);
    return { fileName, bytes };
  }

  private async listCoverUrls(
    blogId: string,
    featuredByPost: Map<string, string>,
    publicBaseUrl: string,
    siteOrigin: string,
  ): Promise<Map<string, string>> {
    const urls = new Map<string, string>();
    const blogDir = this.blogDirectory(blogId);
    if (!blogDir || featuredByPost.size === 0) return urls;
    let files: LocalMediaFile[] = [];
    try {
      files = scanMediaLibrary(blogDir);
    } catch {
      files = [];
    }
    const wanted = new Map<string, { file: LocalMediaFile; posts: string[] }>();
    const remoteSources: Record<string, string> = {};
    for (const [postId, featured] of featuredByPost) {
      const file = files.find((item) => mediaReferenceMatches(featured, item));
      if (file) {
        const group = wanted.get(file.sha256) ?? { file, posts: [] };
        group.posts.push(postId);
        wanted.set(file.sha256, group);
        continue;
      }
      const remote = featuredSourceUrl(featured, publicBaseUrl, siteOrigin);
      if (!remote) continue;
      const key = listIconKeyForUrl(remote);
      remoteSources[key] = remote;
      urls.set(postId, listIconUrl(blogId, key));
    }
    rememberListIconSources(blogDir, remoteSources);
    const pending = [...wanted.values()];
    let cursor = 0;
    const workers = Array.from({ length: Math.min(4, pending.length) }, async () => {
      while (cursor < pending.length) {
        const group = pending[cursor];
        cursor += 1;
        if (!group) continue;
        try {
          await ensureListIcon(blogDir, group.file);
          const url = listIconUrl(blogId, group.file.sha256);
          for (const postId of group.posts) urls.set(postId, url);
        } catch {
          // A missing icon leaves the cell empty. The article list still loads.
        }
      }
    });
    await Promise.all(workers);
    return urls;
  }

  private async withIconSlot<T>(work: () => Promise<T>): Promise<T> {
    if (this.iconSlots >= 4) {
      await new Promise<void>((resolve) => {
        this.iconWaiters.push(resolve);
      });
    }
    this.iconSlots += 1;
    try {
      return await work();
    } finally {
      this.iconSlots -= 1;
      this.iconWaiters.shift()?.();
    }
  }

  private async fetchListIcon(blogDir: string, sha256: string, source: string): Promise<void> {
    const target = listIconPath(blogDir, sha256);
    if (fs.existsSync(target) && fs.statSync(target).size > 0) return;
    const fetchImpl = this.options.fetchImpl ?? (globalThis.fetch as FetchLike | undefined);
    if (!fetchImpl) throw new Error('Image downloads are unavailable in this session.');
    const response = await fetchImpl(source, { redirect: 'follow' });
    if (response.status < 200 || response.status >= 300) throw new Error(`The cover image returned HTTP ${response.status}.`);
    const bytes = response.arrayBuffer
      ? new Uint8Array(await response.arrayBuffer())
      : new TextEncoder().encode(await response.text());
    const name = new URL(source).pathname.split('/').pop() || 'cover.jpg';
    validateImageBytes(bytes, name);
    await writeListIcon(blogDir, sha256, bytes);
  }

  private withoutThumbnails(blogId: string, files: LocalMediaFile[]): LocalMediaFile[] {
    const hidden = thumbnailLocalNames(this.readAll(blogId).map((item) => item.record.article), files);
    return files.filter((file) => !hidden.has(file.localName));
  }

  private async pushLinkedMedia(
    blogId: string,
    opened: Opened,
    article: JournalArticle,
  ): Promise<{ ok: true; article: JournalArticle; pushed: number } | { ok: false; message: string }> {
    const blogDir = this.blogDirectory(blogId);
    if (!blogDir) return { ok: true, article, pushed: 0 };
    const articles = this.readAll(blogId).map((item) => item.record.article.postId === article.postId ? article : item.record.article);
    if (!articles.some((item) => item.postId === article.postId)) articles.push(article);
    let files = scanMediaLibrary(blogDir);
    const hidden = thumbnailLocalNames(articles, files);
    const linked = (list: LocalMediaFile[]) => list.filter((file) => collectMediaReferences(article).some((reference) => mediaReferenceMatches(reference, file)));
    const refresh = linked(files).filter((file) => !hidden.has(file.localName) && shouldRefreshThumbnail(file, articles, files));
    try {
      for (const file of refresh) await regeneratePairedThumbnails(blogDir, file, articles);
    } catch (error) {
      return { ok: false, message: messageOf(error) };
    }
    files = scanMediaLibrary(blogDir);
    const toPush = linked(files).filter((file) => file.syncState !== 'synced');
    let pushed = 0;
    const rebinds: MediaRebind[] = [];
    for (const file of toPush) {
      const result = await this.pushLocalFile(blogDir, opened, file);
      if (!result.ok) return { ok: false, message: `Could not push ${file.localName}. ${result.message}` };
      rebinds.push(result.rebind);
      pushed += 1;
    }
    files = scanMediaLibrary(blogDir);
    const retargeted = retargetArticleMedia(article, files, rebinds);
    const next = articleMediaChanged(article, retargeted) ? withWordCount(retargeted) : article;
    this.persistRetargetedArticles(blogId, files, article.postId, rebinds);
    return { ok: true, article: next, pushed };
  }

  private async pushLocalFile(
    blogDir: string,
    opened: Opened,
    file: LocalMediaFile,
  ): Promise<{ ok: true; rebind: MediaRebind } | { ok: false; message: string }> {
    try {
      const previousKey = file.remoteKey;
      const bytes = new Uint8Array(fs.readFileSync(file.absolutePath));
      const checked = validateImageBytes(bytes, file.localName);
      const digest = sha256(bytes);
      const key = mediaFileObjectKey(file.localName, opened.config.mediaPrefix);
      // Keep the library file name on the server. Overwrite is allowed when the
      // local bytes changed; publish must not rename images to content hashes.
      await opened.media.put(key, bytes, {
        contentType: checked.contentType,
        cacheControl: 'public, max-age=31536000',
      });
      const stored = await opened.media.get(key);
      if (!stored || sha256(stored.bytes) !== digest) {
        return { ok: false, message: `Uploaded image ${key} does not match the local file.` };
      }
      const verified = await verifyPublicImage({ publicBaseUrl: opened.config.publicBaseUrl, key, expectedSha: digest, fetchImpl: this.options.fetchImpl });
      if (!verified.ok) return verified;
      rememberRemote(blogDir, file.localName, key, digest);
      return { ok: true, rebind: { localName: file.localName, previousKey, remoteKey: key } };
    } catch (error) {
      return { ok: false, message: messageOf(error) };
    }
  }

  private persistRetargetedArticles(blogId: string, files: LocalMediaFile[], exceptPostId?: string, rebinds: MediaRebind[] = []): { updated: number; warning: string } {
    let updated = 0;
    let warning = '';
    for (const loaded of this.readAll(blogId)) {
      if (exceptPostId && loaded.record.article.postId === exceptPostId) continue;
      const nextArticle = retargetArticleMedia(loaded.record.article, files, rebinds);
      if (!articleMediaChanged(loaded.record.article, nextArticle)) continue;
      const saved = this.persist(loaded.absolutePath, {
        ...loaded.record,
        title: nextArticle.title,
        article: nextArticle,
        sync: {
          ...loaded.record.sync,
          state: loaded.record.sync.state === 'conflict'
            ? 'conflict'
            : loaded.record.identity.slugLocked ? 'locally_modified' : 'local_draft',
        },
        updatedAt: this.now().toISOString(),
      }, loaded.revision);
      if (!saved.ok) warning = saved.message;
      else updated += 1;
    }
    return { updated, warning };
  }

  private mediaPage(blogId: string, files: LocalMediaFile[], message = ''): JournalMediaPageDto {
    const config = this.readSlot(blogId).config;
    const refs = this.referenceIndex(config.mediaPrefix, blogId);
    const shown = this.withoutThumbnails(blogId, files);
    return {
      ok: true,
      nextToken: null,
      items: shown.map((file) => mediaItem(blogId, config, file.remoteKey ?? '', file.size, new Date(file.mtimeMs).toISOString(), refs, file.localName, file.sha256, file.syncState)),
      ...(message ? { message } : {}),
    };
  }

  private mediaDto(blogId: string, file: LocalMediaFile): JournalMediaItemDto {
    const config = this.readSlot(blogId).config;
    return mediaItem(
      blogId,
      config,
      file.remoteKey ?? '',
      file.size,
      new Date(file.mtimeMs).toISOString(),
      this.referenceIndex(config.mediaPrefix, blogId),
      file.localName,
      file.sha256,
      file.syncState,
    );
  }

  private articleFile(blogId: string, articleSlug: string, articleId: string): string {
    const root = this.options.library.root() ?? '';
    const blog = this.blogRecord(blogId);
    const blogSlug = libraryFileSlug(blog?.slug || blog?.title || 'meaningfulness-journal', 'blog');
    const taken = new Set(
      this.readAll(blogId)
        .filter((item) => item.record.id !== articleId)
        .map((item) => path.basename(item.absolutePath, '.json')),
    );
    return journalArticlePath(root, blogSlug, uniqueStableSlug(articleSlug || articleId, articleId, taken));
  }

  private persist(
    absolutePath: string,
    record: JournalRecord,
    expectedRevision?: string,
    previousPath?: string,
  ): { ok: true; loaded: Loaded } | { ok: false; message: string } {
    const result = this.options.library.write(absolutePath, record as unknown as Record<string, unknown>, expectedRevision, previousPath);
    if (!result.ok) return result;
    const loaded = this.read(record.id);
    return loaded ? { ok: true, loaded } : { ok: false, message: 'Saved article could not be reloaded.' };
  }

  private now(): Date {
    return this.options.now?.() ?? new Date();
  }
}

function cleanMediaSource(value: string): string {
  return value.trim().replace(/^['"]+|['"]+$/g, '').trim();
}

function fileNameFromUrl(source: string, contentType: string): string {
  try {
    const name = path.basename(new URL(source).pathname);
    if (name && name.includes('.')) return decodeURIComponent(name);
  } catch {
    // Fall through to a content-type default.
  }
  if (contentType.includes('png')) return 'image.png';
  if (contentType.includes('webp')) return 'image.webp';
  if (contentType.includes('gif')) return 'image.gif';
  if (contentType.includes('avif')) return 'image.avif';
  return 'image.jpg';
}

function mediaPushMessage(images: number, thumbnails: number, failed: number, lastError: string, updated: number, warning: string): string {
  if (failed > 0) {
    const pushed = images + thumbnails;
    return `Pushed ${pushed} image${pushed === 1 ? '' : 's'}. ${failed} could not be pushed. ${lastError}`;
  }
  const parts: string[] = [];
  if (images > 0 && thumbnails > 0) parts.push(`Pushed ${images} image${images === 1 ? '' : 's'} and ${thumbnails} thumbnail${thumbnails === 1 ? '' : 's'} to the server.`);
  else if (images > 0) parts.push(`Pushed ${images} image${images === 1 ? '' : 's'} to the server.`);
  else if (thumbnails > 0) parts.push(`Pushed ${thumbnails} thumbnail${thumbnails === 1 ? '' : 's'} to the server.`);
  else parts.push('Every local image is already on the server.');
  if (updated === 1) parts.push('1 article now points at the new files and needs to be published.');
  else if (updated > 1) parts.push(`${updated} articles now point at the new files and need to be published.`);
  if (warning) parts.push(warning);
  return parts.join(' ');
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Journal operation failed.';
}

const FALSE_AUTHOR_SYNC_ERROR = 'author must be a string.';

function isFalseAuthorFailure(record: JournalRecord): boolean {
  return record.sync.state === 'failed' && record.sync.lastError === FALSE_AUTHOR_SYNC_ERROR;
}

/** The publish failed while reading another article. This article's own revision was not replaced. */
function syncAfterUnchangedSave(record: JournalRecord): JournalRecord['sync'] {
  if (!isFalseAuthorFailure(record)) return record.sync;
  const remote = record.remote;
  if (remote?.observedRevisionSha256 && remote.baseRevisionSha256 && remote.observedRevisionSha256 !== remote.baseRevisionSha256) {
    return record.sync;
  }
  const matchesPublished = Boolean(remote?.baseRevisionSha256) && sha256(serializeRevision(record.article)) === remote?.baseRevisionSha256;
  if (matchesPublished) return { state: remote?.visibility === 'unpublished' ? 'unpublished' : 'synchronized' };
  return { state: record.identity.slugLocked ? 'locally_modified' : 'local_draft' };
}

function toRow(item: Loaded, entry: JournalManifest['entries'][number] | undefined, siteOrigin: string, pattern: string, now: Date, coverUrl: string | null): JournalArticleRowDto {
  const article = item.record.article;
  let syncState = item.record.sync.state;
  if (entry && item.record.remote?.baseRevisionSha256 && entry.sha256 !== item.record.remote.baseRevisionSha256) {
    syncState = syncState === 'locally_modified' || syncState === 'conflict' ? 'conflict' : 'remote_newer';
  }
  return {
    localId: item.record.id,
    postId: article.postId,
    title: article.title,
    slug: article.slug,
    publishedAt: article.publishedAt,
    updatedAt: article.updatedAt ?? null,
    categories: article.categories,
    tags: article.tags,
    remixCount: item.record.remixes?.length ?? 0,
    editorialStatus: item.record.editorialStatus,
    publicationState: entry ? listingState(entry.visibility, entry.summary.publishedAt, now) : 'local_only',
    syncState,
    publicUrl: publicArticleUrl(siteOrigin, article.slug, pattern),
    revision: item.revision,
    coverUrl,
  };
}

function syncRemoteMessage(saved: number, failed: number): string {
  if (saved === 0 && failed === 0) return 'Every remote article is already in the library.';
  const savedText = failed > 0 && saved === 0
    ? 'No remote articles were saved.'
    : `Saved ${saved} remote article${saved === 1 ? '' : 's'} into the library.`;
  if (failed === 0) return savedText;
  return `${savedText} ${failed} could not be read.`;
}

function remoteFrom(entry: JournalManifest['entries'][number], etag: string, generation: number, siteOrigin: string, pattern: string): NonNullable<JournalRecord['remote']> {
  return {
    visibility: entry.visibility,
    baseManifestEtag: etag,
    baseRevisionKey: entry.key,
    baseRevisionSha256: entry.sha256,
    observedManifestEtag: etag,
    observedRevisionSha256: entry.sha256,
    publicUrl: publicArticleUrl(siteOrigin, entry.summary.slug, pattern),
    manifestGeneration: generation,
  };
}

function defaultArticleLinks(blog: BlogRecord | null): JournalRecord['links'] {
  if (!blog) return undefined;
  const next: NonNullable<JournalRecord['links']> = {};
  const ipId = blog.defaultIpId?.trim();
  if (ipId) next.ipId = ipId;
  const assetIds = [...new Set((blog.defaultAssetIds ?? []).map((id) => id.trim()).filter(Boolean))];
  if (assetIds.length) next.assetIds = assetIds;
  return Object.keys(next).length ? next : undefined;
}

function cleanLinks(links: JournalRecord['links']): JournalRecord['links'] | string {
  if (!links) return undefined;
  const next: NonNullable<JournalRecord['links']> = {};
  if (links.ipId) {
    if (!isValidEntityId(links.ipId, 'IP')) return 'The linked IP id is not valid.';
    next.ipId = links.ipId;
  }
  for (const [key, values] of [['assetIds', links.assetIds], ['publicationIds', links.publicationIds], ['campaignIds', links.campaignIds]] as const) {
    if (!values?.length) continue;
    if (values.some((id) => !isValidEntityId(id))) return 'One of the linked record ids is not a valid MMG id.';
    next[key] = values;
  }
  return Object.keys(next).length ? next : undefined;
}

function appendReceipt(record: JournalRecord, receipt: NonNullable<JournalRecord['receipts']>[number]): JournalRecord['receipts'] {
  return [...(record.receipts ?? []), receipt].slice(-50);
}

function mediaKeyFromReference(reference: string, mediaPrefix: string): string | null {
  const marker = `${mediaPrefix}/`;
  const index = reference.indexOf(marker);
  if (index < 0) return null;
  const key = reference.slice(index).split(/[?#]/)[0] ?? '';
  return isAllowedMediaKey(key, mediaPrefix) ? key : null;
}

/** SHA-256 stem from a content-addressed media object key, else null for human filenames. */
function contentAddressedMediaSha(key: string): string | null {
  const match = key.match(/\/([a-f0-9]{64})\.[a-z0-9]+$/i);
  return match?.[1]?.toLowerCase() ?? null;
}

/** Remote object key that preserves the local media file name under the blog media prefix. */
function mediaFileObjectKey(localName: string, mediaPrefix: string): string {
  const base = localName.replace(/\\/g, '/').split('/').pop()?.trim() ?? '';
  if (!base || base.includes('..')) throw new Error('The media file name is not valid for upload.');
  const key = `${mediaPrefix.replace(/\/+$/, '')}/${base}`;
  if (!isAllowedMediaKey(key, mediaPrefix)) throw new Error('The media object key is outside this blog’s media prefix.');
  return key;
}

function mediaItem(
  blogId: string,
  config: JournalConfig,
  key: string,
  size: number,
  lastModified: string | undefined,
  refs: Map<string, string[]>,
  localName = key.split('/').pop() ?? key,
  contentSha = '',
  syncState: JournalMediaItemDto['syncState'] = key ? 'synced' : 'local_only',
): JournalMediaItemDto {
  return {
    key,
    localName,
    fileName: localName,
    publicUrl: key ? publicMediaUrl(config.publicBaseUrl, key) : '',
    previewUrl: localName ? mediaPreviewUrl(blogId, localName, contentSha || '0') : '',
    contentType: contentTypeFor(localName || key),
    size,
    lastModified: lastModified ?? null,
    referencedBy: key ? refs.get(key) ?? [] : [],
    syncState,
  };
}

function findLocalByKey(blogDir: string, key: string): string | null {
  if (!key) return null;
  const match = scanMediaLibrary(blogDir).find((file) => file.remoteKey === key);
  return match?.absolutePath ?? null;
}

function contentTypeFor(key: string): string {
  const extension = key.split('.').pop()?.toLowerCase();
  if (extension === 'png') return 'image/png';
  if (extension === 'webp') return 'image/webp';
  if (extension === 'gif') return 'image/gif';
  if (extension === 'avif') return 'image/avif';
  return 'image/jpeg';
}

function publicConfig(config: JournalConfig): Pick<JournalConfig, 'endpoint' | 'publicationBucket' | 'mediaBucket' | 'prefix' | 'mediaPrefix' | 'publicBaseUrl' | 'siteOrigin' | 'publicPathPattern' | 'articleApiPattern' | 'blogStatus'> {
  return {
    endpoint: config.endpoint,
    publicationBucket: config.publicationBucket,
    mediaBucket: config.mediaBucket,
    prefix: config.prefix,
    mediaPrefix: config.mediaPrefix,
    publicBaseUrl: config.publicBaseUrl,
    siteOrigin: config.siteOrigin,
    publicPathPattern: config.publicPathPattern,
    articleApiPattern: config.articleApiPattern,
    blogStatus: config.blogStatus,
  };
}

function normaliseConfig(current: JournalConfig, input: JournalConnectInput, options?: { requireEndpoint?: boolean }): JournalConfig {
  const required = options?.requireEndpoint !== false;
  const endpoint = (input.endpoint ?? current.endpoint).trim();
  if (endpoint) {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== 'https:') throw new Error('The R2 endpoint must be an https URL.');
  } else if (required) {
    throw new Error('Enter the S3 endpoint, for example https://<accountid>.r2.cloudflarestorage.com.');
  }
  return {
    ...current,
    endpoint,
    publicationBucket: optionalBucket(input.publicationBucket ?? current.publicationBucket, 'publication bucket', required),
    mediaBucket: optionalBucket(input.mediaBucket ?? current.mediaBucket, 'media bucket', required),
    prefix: optionalPrefix(input.prefix ?? current.prefix, required),
    mediaPrefix: optionalPrefix(input.mediaPrefix ?? current.mediaPrefix, required),
    publicBaseUrl: (input.publicBaseUrl ?? current.publicBaseUrl).replace(/\/$/, ''),
    siteOrigin: (input.siteOrigin ?? current.siteOrigin).replace(/\/$/, ''),
    publicPathPattern: cleanPattern(input.publicPathPattern || current.publicPathPattern),
    articleApiPattern: cleanPattern(input.articleApiPattern || current.articleApiPattern),
  };
}

function cleanPattern(value: string): string {
  const pattern = value.trim();
  applyArticlePathPattern(pattern, 'example');
  return pattern;
}

function optionalPrefix(value: string, required: boolean): string {
  const prefix = value.trim();
  if (!prefix) {
    if (required) throw new Error('The storage prefix is invalid.');
    return '';
  }
  return cleanPrefix(prefix);
}

function optionalBucket(value: string, label: string, required: boolean): string {
  const name = value.trim();
  if (!name) {
    if (required) throw new Error(`The ${label} name is invalid.`);
    return '';
  }
  return bucketName(name, label);
}

function cleanPrefix(value: string): string {
  const prefix = value.trim().replace(/^\/+|\/+$/g, '');
  if (!prefix || prefix.includes('..') || prefix.includes('\\')) throw new Error('The storage prefix is invalid.');
  return prefix;
}

function bucketName(value: string, label: string): string {
  const name = value.trim();
  if (!/^[a-z0-9][a-z0-9.-]{1,62}$/i.test(name)) throw new Error(`The ${label} name is invalid.`);
  return name;
}

export const journalService = new JournalService({
  library: createDesktopLibraryPort(),
  credentials: createFileCredentialStore({
    filePath: () => path.join(app.getPath('userData'), 'journal-r2.v1.json'),
    secrets: safeStorage,
  }),
  createStore: (config, secrets, bucket) => createR2ObjectStore({
    endpoint: config.endpoint,
    bucket,
    accessKeyId: secrets.accessKeyId,
    secretAccessKey: secrets.secretAccessKey,
  }),
});
