import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_ARTICLE_API_PATTERN,
  DEFAULT_PUBLIC_PATH_PATTERN,
  JOURNAL_MEDIA_PREFIX,
  JOURNAL_PREFIX,
  MEANINGFULNESS_BLOG_ID,
} from '@mmg/domain';
import { renameSyncWithRetry } from '@mmg/domain';

export const DEFAULT_R2_ENDPOINT = '';
export const DEFAULT_PUBLICATION_BUCKET = '';
export const DEFAULT_MEDIA_BUCKET = '';
export const DEFAULT_PUBLIC_BASE_URL = '';
export const DEFAULT_SITE_ORIGIN = '';

export type JournalTestResult = 'untested' | 'ok' | 'access_denied' | 'manifest_missing' | 'failed';
export type JournalBlogStatus = 'enabled' | 'disabled' | 'unavailable';

export type JournalConfig = {
  endpoint: string;
  publicationBucket: string;
  mediaBucket: string;
  prefix: string;
  mediaPrefix: string;
  publicBaseUrl: string;
  siteOrigin: string;
  publicPathPattern: string;
  articleApiPattern: string;
  blogStatus: JournalBlogStatus;
  timeOffset: string;
  writesEnabled: boolean;
  lastTestAt: string | null;
  lastTestResult: JournalTestResult;
  lastTestMessage: string | null;
  configured: boolean;
};

export type JournalSecrets = {
  accessKeyId: string;
  secretAccessKey: string;
};

export interface JournalSecretStorage {
  isEncryptionAvailable(): boolean;
  encryptString(value: string): Buffer;
  decryptString(value: Buffer): string;
}

export interface JournalCredentialPort {
  encryptionAvailable(): boolean;
  read(): { config: JournalConfig; secrets: JournalSecrets | null };
  write(config: JournalConfig, secrets: JournalSecrets | null): void;
  clear(): void;
  readBlog?(blogId: string): { config: JournalConfig; secrets: JournalSecrets | null };
  writeBlog?(blogId: string, config: JournalConfig, secrets: JournalSecrets | null): void;
  clearBlog?(blogId: string): void;
}

type StoredSlot = {
  endpoint?: string;
  publicationBucket?: string;
  mediaBucket?: string;
  prefix?: string;
  mediaPrefix?: string;
  publicBaseUrl?: string;
  siteOrigin?: string;
  publicPathPattern?: string;
  articleApiPattern?: string;
  blogStatus?: JournalBlogStatus;
  timeOffset?: string;
  writesEnabled?: boolean;
  lastTestAt?: string | null;
  lastTestResult?: JournalTestResult;
  lastTestMessage?: string | null;
  accessKeyIdEnc?: string;
  secretAccessKeyEnc?: string;
};

type StoredFile =
  | (StoredSlot & { storeVersion: 1 })
  | { storeVersion: 2; blogs: Record<string, StoredSlot> };

export function defaultJournalConfig(): JournalConfig {
  return {
    endpoint: DEFAULT_R2_ENDPOINT,
    publicationBucket: DEFAULT_PUBLICATION_BUCKET,
    mediaBucket: DEFAULT_MEDIA_BUCKET,
    prefix: JOURNAL_PREFIX,
    mediaPrefix: JOURNAL_MEDIA_PREFIX,
    publicBaseUrl: DEFAULT_PUBLIC_BASE_URL,
    siteOrigin: DEFAULT_SITE_ORIGIN,
    publicPathPattern: DEFAULT_PUBLIC_PATH_PATTERN,
    articleApiPattern: DEFAULT_ARTICLE_API_PATTERN,
    blogStatus: 'enabled',
    timeOffset: '',
    writesEnabled: false,
    lastTestAt: null,
    lastTestResult: 'untested',
    lastTestMessage: null,
    configured: false,
  };
}

export function createFileCredentialStore(options: {
  filePath: () => string;
  secrets: JournalSecretStorage;
}): JournalCredentialPort {
  const readRaw = (): StoredFile | null => {
    const file = options.filePath();
    if (!fs.existsSync(file)) return null;
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8')) as StoredFile;
    } catch {
      return null;
    }
  };
  const loadSlots = (): Record<string, StoredSlot> => {
    const raw = readRaw();
    if (!raw) return {};
    if (raw.storeVersion === 2) {
      const blogs = (raw as { blogs?: Record<string, StoredSlot> }).blogs;
      return blogs ? { ...blogs } : {};
    }
    const { storeVersion: _storeVersion, ...slot } = raw;
    return { [MEANINGFULNESS_BLOG_ID]: slot };
  };
  const persist = (slots: Record<string, StoredSlot>) => {
    const file = options.filePath();
    const ids = Object.keys(slots);
    if (ids.length === 0) {
      if (fs.existsSync(file)) fs.rmSync(file, { force: true });
      return;
    }
    const next = { storeVersion: 2 as const, blogs: slots };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temp, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
    renameSyncWithRetry(temp, file);
  };
  const readBlog = (blogId: string) => {
    const stored = loadSlots()[blogId];
    const config = defaultJournalConfig();
    if (!stored) return { config, secrets: null };
    config.endpoint = stored.endpoint || config.endpoint;
    config.publicationBucket = stored.publicationBucket || config.publicationBucket;
    config.mediaBucket = stored.mediaBucket || config.mediaBucket;
    config.prefix = stored.prefix || config.prefix;
    config.mediaPrefix = stored.mediaPrefix || config.mediaPrefix;
    config.publicBaseUrl = stored.publicBaseUrl || config.publicBaseUrl;
    config.siteOrigin = stored.siteOrigin || config.siteOrigin;
    config.publicPathPattern = stored.publicPathPattern || config.publicPathPattern;
    config.articleApiPattern = stored.articleApiPattern || config.articleApiPattern;
    config.blogStatus = stored.blogStatus === 'disabled' || stored.blogStatus === 'unavailable' ? stored.blogStatus : 'enabled';
    config.timeOffset = stored.timeOffset || '';
    config.writesEnabled = stored.writesEnabled === true;
    config.lastTestAt = stored.lastTestAt ?? null;
    config.lastTestResult = stored.lastTestResult ?? 'untested';
    config.lastTestMessage = stored.lastTestMessage ?? null;
    const secrets = decryptPair(options.secrets, stored.accessKeyIdEnc, stored.secretAccessKeyEnc);
    config.configured = Boolean(secrets);
    if (!secrets) config.writesEnabled = false;
    return { config, secrets };
  };
  const writeBlog = (blogId: string, config: JournalConfig, secrets: JournalSecrets | null) => {
    const slots = loadSlots();
    const previous = slots[blogId];
    const next: StoredSlot = {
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
      timeOffset: config.timeOffset,
      writesEnabled: config.writesEnabled,
      lastTestAt: config.lastTestAt,
      lastTestResult: config.lastTestResult,
      lastTestMessage: config.lastTestMessage,
    };
    if (secrets) {
      if (!options.secrets.isEncryptionAvailable()) {
        throw new Error('OS secure storage is unavailable. R2 credentials were not saved.');
      }
      next.accessKeyIdEnc = options.secrets.encryptString(secrets.accessKeyId).toString('base64');
      next.secretAccessKeyEnc = options.secrets.encryptString(secrets.secretAccessKey).toString('base64');
    } else if (previous) {
      next.accessKeyIdEnc = previous.accessKeyIdEnc;
      next.secretAccessKeyEnc = previous.secretAccessKeyEnc;
    }
    slots[blogId] = next;
    persist(slots);
  };
  return {
    encryptionAvailable: () => options.secrets.isEncryptionAvailable(),
    read: () => readBlog(MEANINGFULNESS_BLOG_ID),
    write: (config, secrets) => writeBlog(MEANINGFULNESS_BLOG_ID, config, secrets),
    clear: () => {
      const slots = loadSlots();
      delete slots[MEANINGFULNESS_BLOG_ID];
      persist(slots);
    },
    readBlog,
    writeBlog,
    clearBlog: (blogId) => {
      const slots = loadSlots();
      delete slots[blogId];
      persist(slots);
    },
  };
}

export function readSharedAdminSecrets(options: {
  filePath: string;
  secrets: JournalSecretStorage;
}): JournalSecrets | null {
  if (!fs.existsSync(options.filePath)) return null;
  let raw: StoredFile;
  try {
    raw = JSON.parse(fs.readFileSync(options.filePath, 'utf8')) as StoredFile;
  } catch {
    return null;
  }
  const slots = raw.storeVersion === 2
    ? raw.blogs ?? {}
    : { [MEANINGFULNESS_BLOG_ID]: (({ storeVersion: _storeVersion, ...slot }) => slot)(raw) };
  for (const slot of Object.values(slots)) {
    const secrets = decryptPair(options.secrets, slot.accessKeyIdEnc, slot.secretAccessKeyEnc);
    if (secrets) return secrets;
  }
  return null;
}

function decryptPair(
  secrets: JournalSecretStorage,
  accessEnc: string | undefined,
  secretEnc: string | undefined,
): JournalSecrets | null {
  if (!accessEnc || !secretEnc || !secrets.isEncryptionAvailable()) return null;
  try {
    const accessKeyId = secrets.decryptString(Buffer.from(accessEnc, 'base64'));
    const secretAccessKey = secrets.decryptString(Buffer.from(secretEnc, 'base64'));
    if (!accessKeyId || !secretAccessKey) return null;
    return { accessKeyId, secretAccessKey };
  } catch {
    return null;
  }
}
