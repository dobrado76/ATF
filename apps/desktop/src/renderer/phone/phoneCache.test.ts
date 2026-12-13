import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  clearPhoneCaches,
  formatPhoneCacheAge,
  isPhoneCacheWithinTtl,
  PHONE_CACHE_CALENDAR,
  PHONE_CACHE_DASHBOARD,
  PHONE_CACHE_MAX_AGE_MS,
  PHONE_CACHE_WORKFORCE,
  readPhoneCachePayload,
  readPhoneCachePayloadIfFresh,
  readPhoneCacheSavedAt,
  writePhoneCache,
} from './phoneCache';

/** Vitest node env has no DOM storage — phone cache reads/writes localStorage. */
function installLocalStorage(): void {
  if (typeof globalThis.localStorage !== 'undefined') return;
  const store = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return [...store.keys()][index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
}

describe('phoneCache', () => {
  beforeAll(() => {
    installLocalStorage();
  });

  afterEach(() => {
    clearPhoneCaches();
    localStorage.removeItem('mmg.phone.libraryId');
  });

  it('round-trips a dashboard payload scoped by library', () => {
    localStorage.setItem('mmg.phone.libraryId', 'lib-a');
    writePhoneCache(PHONE_CACHE_DASHBOARD, { metrics: { pendingApprovals: 3 } });
    expect(readPhoneCachePayload<{ metrics: { pendingApprovals: number } }>(PHONE_CACHE_DASHBOARD)).toEqual({
      metrics: { pendingApprovals: 3 },
    });

    clearPhoneCaches();
    localStorage.setItem('mmg.phone.libraryId', 'lib-b');
    expect(readPhoneCachePayload(PHONE_CACHE_DASHBOARD)).toBeNull();
  });

  it('falls back to the default library scope when the id was set later', () => {
    localStorage.removeItem('mmg.phone.libraryId');
    writePhoneCache(PHONE_CACHE_DASHBOARD, { metrics: { pendingApprovals: 2 } });
    localStorage.setItem('mmg.phone.libraryId', 'lib-later');
    expect(readPhoneCachePayload<{ metrics: { pendingApprovals: number } }>(PHONE_CACHE_DASHBOARD)).toEqual({
      metrics: { pendingApprovals: 2 },
    });
  });

  it('clears all phone caches', () => {
    localStorage.setItem('mmg.phone.libraryId', 'lib-a');
    writePhoneCache(PHONE_CACHE_DASHBOARD, { ok: true });
    clearPhoneCaches();
    expect(readPhoneCachePayload(PHONE_CACHE_DASHBOARD)).toBeNull();
  });

  it('round-trips calendar agenda cache', () => {
    localStorage.setItem('mmg.phone.libraryId', 'lib-a');
    writePhoneCache(PHONE_CACHE_CALENDAR, [{ id: 't1', title: 'Ship', kind: 'task', date: '2026-12-01', route: '/phone/tasks' }]);
    expect(readPhoneCachePayload<Array<{ id: string }>>(PHONE_CACHE_CALENDAR)?.[0]?.id).toBe('t1');
  });

  it('formats cache age including hours and days', () => {
    const now = Date.parse('2026-12-08T12:00:00.000Z');
    expect(formatPhoneCacheAge(new Date(now - 45_000).toISOString(), now)).toBe('Updated 45s ago');
    expect(formatPhoneCacheAge(new Date(now - 5 * 60_000).toISOString(), now)).toBe('Updated 5m ago');
    expect(formatPhoneCacheAge(new Date(now - 3 * 60 * 60_000).toISOString(), now)).toBe('Updated 3h ago');
    expect(formatPhoneCacheAge(new Date(now - 72 * 60 * 60_000).toISOString(), now)).toBe('Updated 3d ago');
    expect(formatPhoneCacheAge(null, now)).toBe('');
  });

  it('gates fresh workforce cache by TTL and library scope', () => {
    localStorage.setItem('mmg.phone.libraryId', 'lib-a');
    writePhoneCache(PHONE_CACHE_WORKFORCE, { snapshot: { employees: [{ id: 'e1' }] } });
    const savedAt = readPhoneCacheSavedAt(PHONE_CACHE_WORKFORCE);
    expect(savedAt).toBeTruthy();
    expect(isPhoneCacheWithinTtl(savedAt)).toBe(true);
    expect(readPhoneCachePayloadIfFresh(PHONE_CACHE_WORKFORCE)).toEqual({
      snapshot: { employees: [{ id: 'e1' }] },
    });

    const ancient = new Date(Date.now() - PHONE_CACHE_MAX_AGE_MS - 60_000).toISOString();
    const key = `mmg.phone.cache.lib-a.${PHONE_CACHE_WORKFORCE}`;
    localStorage.setItem(key, JSON.stringify({
      savedAt: ancient,
      payload: { snapshot: { employees: [{ id: 'ancient' }] } },
    }));
    // Bypass in-memory map so the aged envelope is what we read.
    clearPhoneCaches();
    localStorage.setItem(key, JSON.stringify({
      savedAt: ancient,
      payload: { snapshot: { employees: [{ id: 'ancient' }] } },
    }));
    localStorage.setItem('mmg.phone.libraryId', 'lib-a');
    expect(isPhoneCacheWithinTtl(ancient)).toBe(false);
    expect(readPhoneCachePayloadIfFresh(PHONE_CACHE_WORKFORCE)).toBeNull();
    expect(readPhoneCachePayload(PHONE_CACHE_WORKFORCE)).toEqual({
      snapshot: { employees: [{ id: 'ancient' }] },
    });

    localStorage.setItem('mmg.phone.libraryId', 'lib-b');
    expect(readPhoneCachePayloadIfFresh(PHONE_CACHE_WORKFORCE)).toBeNull();
  });
});
