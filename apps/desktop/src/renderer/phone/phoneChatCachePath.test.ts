import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  clearPhoneCaches,
  PHONE_CACHE_MAX_AGE_MS,
  PHONE_CACHE_WORKFORCE,
  writePhoneCache,
} from './phoneCache';
import { phoneWorkforceDeskFromCache } from './phoneChatCachePath';

const root = path.dirname(fileURLToPath(import.meta.url));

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

describe('phone chat cache paint + refresh path', () => {
  beforeAll(() => {
    installLocalStorage();
  });

  afterEach(() => {
    clearPhoneCaches();
    localStorage.removeItem('mmg.phone.libraryId');
  });

  it('paints last successful workforce desk with an age cue when within TTL', () => {
    localStorage.setItem('mmg.phone.libraryId', 'lib-chat');
    const now = Date.parse('2026-12-08T12:00:00.000Z');
    writePhoneCache(PHONE_CACHE_WORKFORCE, { snapshot: { employees: [{ id: 'cos' }] } });
    const key = `mmg.phone.cache.lib-chat.${PHONE_CACHE_WORKFORCE}`;
    const savedAt = new Date(now - 7 * 60_000).toISOString();
    clearPhoneCaches();
    localStorage.setItem(key, JSON.stringify({
      savedAt,
      payload: { snapshot: { employees: [{ id: 'cos' }] } },
    }));
    localStorage.setItem('mmg.phone.libraryId', 'lib-chat');

    const painted = phoneWorkforceDeskFromCache(now);
    expect(painted.desk).toEqual({ snapshot: { employees: [{ id: 'cos' }] } });
    expect(painted.staleAge).toBe('Updated 7m ago');
  });

  it('skips multi-session-old workforce cache so Chat shows loading until snapshot', () => {
    localStorage.setItem('mmg.phone.libraryId', 'lib-chat');
    const now = Date.now();
    const key = `mmg.phone.cache.lib-chat.${PHONE_CACHE_WORKFORCE}`;
    localStorage.setItem(key, JSON.stringify({
      savedAt: new Date(now - PHONE_CACHE_MAX_AGE_MS - 3_600_000).toISOString(),
      payload: { snapshot: { employees: [{ id: 'ancient' }] } },
    }));

    const painted = phoneWorkforceDeskFromCache(now);
    expect(painted.desk).toBeNull();
    expect(painted.staleAge).toBe('');
  });

  it('PhoneConversation refreshes on open, employee switch, visibility resume, and home recover', () => {
    const source = readFileSync(path.join(root, 'PhoneConversation.tsx'), 'utf8');
    expect(source).toMatch(/phoneWorkforceDeskFromCache/);
    expect(source).toMatch(/phone-chat-cache-age/);
    expect(source).toMatch(/formatPhoneCacheAge|phoneWorkforceCacheAgeLabel|staleAge/);
    expect(source).toMatch(/visibilitychange/);
    expect(source).toMatch(/pageshow/);
    expect(source).toMatch(/PHONE_HOME_RECOVERED_EVENT/);
    expect(source).toMatch(/prevEmployeeIdRef/);
    expect(source).toMatch(/activeEmployeeId/);
    expect(source).toMatch(/adoptDesk/);
    expect(source).toMatch(/writePhoneCache\(PHONE_CACHE_WORKFORCE/);
    expect(source).toMatch(/setStaleAge\(''\)/);
    // Immediate open fetch (not only the presence poll interval).
    expect(source).toMatch(/void load\(\)/);
    expect(source).toMatch(/load\(\{\s*preserveThread:\s*true\s*\}\)/);
  });

  it('keeps home-recover and all hooks before the loading early-return', () => {
    const source = readFileSync(path.join(root, 'PhoneConversation.tsx'), 'utf8');
    const earlyReturn = source.indexOf("if (!desk || !activeEmployee)");
    expect(earlyReturn).toBeGreaterThan(-1);
    const recoverListener = source.indexOf('PHONE_HOME_RECOVERED_EVENT');
    const visibilityListener = source.indexOf('visibilitychange');
    const employeeSwitch = source.indexOf('prevEmployeeIdRef');
    expect(recoverListener).toBeGreaterThan(-1);
    expect(recoverListener).toBeLessThan(earlyReturn);
    expect(visibilityListener).toBeGreaterThan(-1);
    expect(visibilityListener).toBeLessThan(earlyReturn);
    expect(employeeSwitch).toBeGreaterThan(-1);
    expect(employeeSwitch).toBeLessThan(earlyReturn);
    // No useEffect after the loading gate (stable hooks for TTL-skip → live).
    const afterGate = source.slice(earlyReturn);
    expect(afterGate).not.toMatch(/\buseEffect\s*\(/);
  });
});
