const PREFIX = 'mmg.phone.cache.';
const LIB_KEY = 'mmg.phone.libraryId';

/** Skip painting phone surface caches older than this (multi-session stale). */
export const PHONE_CACHE_MAX_AGE_MS = 12 * 60 * 60 * 1000;

/** In-process cache so remounts within a phone session paint instantly. */
const memory = new Map<string, unknown>();

function libraryScope(): string {
  try {
    return localStorage.getItem(LIB_KEY)?.trim() || 'default';
  } catch {
    return 'default';
  }
}

function cacheKey(surface: string, scope = libraryScope()): string {
  return `${PREFIX}${scope}.${surface}`;
}

type CacheEnvelope = { savedAt?: string; payload: unknown };

function readEnvelope(key: string): CacheEnvelope | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) {
      if (memory.has(key)) return { payload: memory.get(key) };
      return null;
    }
    const wrapped = JSON.parse(raw) as CacheEnvelope | unknown;
    if (wrapped && typeof wrapped === 'object' && 'payload' in (wrapped as object)
      && (wrapped as CacheEnvelope).payload !== undefined) {
      const env = wrapped as CacheEnvelope;
      memory.set(key, env.payload);
      return env;
    }
    memory.set(key, wrapped);
    return { payload: wrapped };
  } catch {
    if (memory.has(key)) return { payload: memory.get(key) };
    return null;
  }
}

function readStore(key: string): unknown | null {
  if (memory.has(key)) return memory.get(key) ?? null;
  return readEnvelope(key)?.payload ?? null;
}

/** Last successful phone payload for a surface (stale-while-revalidate). */
export function readPhoneCachePayload<T>(surface: string): T | null {
  const scoped = readStore(cacheKey(surface));
  if (scoped != null) return scoped as T;
  // Older writes may have used "default" before the library id was set.
  if (libraryScope() !== 'default') {
    const fallback = readStore(cacheKey(surface, 'default'));
    if (fallback != null) return fallback as T;
  }
  return null;
}

/** savedAt ISO string for stale age labels (null when never cached). */
export function readPhoneCacheSavedAt(surface: string): string | null {
  const env = readEnvelope(cacheKey(surface));
  if (env?.savedAt) return env.savedAt;
  if (libraryScope() !== 'default') {
    const fallback = readEnvelope(cacheKey(surface, 'default'));
    if (fallback?.savedAt) return fallback.savedAt;
  }
  return null;
}

/** Age in ms for a cache savedAt, or null when unknown/invalid. */
export function phoneCacheAgeMs(savedAt: string | null, now = Date.now()): number | null {
  if (!savedAt) return null;
  const ms = now - Date.parse(savedAt);
  if (!Number.isFinite(ms) || ms < 0) return null;
  return ms;
}

/** True when savedAt is present and not older than maxAgeMs. */
export function isPhoneCacheWithinTtl(
  savedAt: string | null,
  maxAgeMs = PHONE_CACHE_MAX_AGE_MS,
  now = Date.now(),
): boolean {
  const age = phoneCacheAgeMs(savedAt, now);
  return age != null && age <= maxAgeMs;
}

/**
 * Last successful payload only when still within TTL for this library scope.
 * Use for Chat paint so multi-session-old threads are not shown as live.
 */
export function readPhoneCachePayloadIfFresh<T>(
  surface: string,
  maxAgeMs = PHONE_CACHE_MAX_AGE_MS,
  now = Date.now(),
): T | null {
  const savedAt = readPhoneCacheSavedAt(surface);
  if (!isPhoneCacheWithinTtl(savedAt, maxAgeMs, now)) return null;
  return readPhoneCachePayload<T>(surface);
}

export function formatPhoneCacheAge(savedAt: string | null, now = Date.now()): string {
  const ms = phoneCacheAgeMs(savedAt, now);
  if (ms == null) return '';
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `Updated ${Math.max(1, seconds)}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `Updated ${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `Updated ${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `Updated ${days}d ago`;
}

export function writePhoneCache(surface: string, value: unknown): void {
  const key = cacheKey(surface);
  memory.set(key, value);
  try {
    localStorage.setItem(key, JSON.stringify({
      savedAt: new Date().toISOString(),
      payload: value,
    }));
  } catch {
    /* quota / private mode — memory still holds it for this session */
  }
}

/** Drop all phone surface caches (e.g. on disconnect). */
export function clearPhoneCaches(): void {
  memory.clear();
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key?.startsWith(PREFIX)) keys.push(key);
    }
    for (const key of keys) localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export const PHONE_CACHE_DASHBOARD = 'dashboard';
export const PHONE_CACHE_WORKFORCE = 'workforce-desk';
export const PHONE_CACHE_TASKS = 'tasks';
export const PHONE_CACHE_NEWS = 'news-folio';
export const PHONE_CACHE_CALENDAR = 'calendar-agenda';
export const PHONE_CACHE_JARVIS = 'jarvis-threads';
export const PHONE_CACHE_WIKI = 'wiki';
export const PHONE_CACHE_PROJECTS = 'projects-ips';
