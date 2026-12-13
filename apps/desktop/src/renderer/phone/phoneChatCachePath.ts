import {
  formatPhoneCacheAge,
  PHONE_CACHE_MAX_AGE_MS,
  PHONE_CACHE_WORKFORCE,
  readPhoneCachePayloadIfFresh,
  readPhoneCacheSavedAt,
} from './phoneCache';

/** Initial Chat desk paint from last successful fetch (TTL-gated) + age cue. */
export function phoneWorkforceDeskFromCache(now = Date.now()): {
  desk: unknown | null;
  staleAge: string;
} {
  const desk = readPhoneCachePayloadIfFresh<unknown>(PHONE_CACHE_WORKFORCE, PHONE_CACHE_MAX_AGE_MS, now);
  if (!desk) return { desk: null, staleAge: '' };
  const staleAge = formatPhoneCacheAge(readPhoneCacheSavedAt(PHONE_CACHE_WORKFORCE), now);
  return { desk, staleAge };
}

/** Age label while Chat is still showing cache (empty when live / no cache). */
export function phoneWorkforceCacheAgeLabel(now = Date.now()): string {
  return formatPhoneCacheAge(readPhoneCacheSavedAt(PHONE_CACHE_WORKFORCE), now);
}
