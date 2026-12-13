import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  clearPhoneShellCacheReadyMarker,
  collectPhoneShellAssetUrls,
  markPhoneShellCacheReady,
  phoneShellCacheReadyAt,
  PHONE_SHELL_FIRST_SETUP_HINT,
  warmPhoneOfflineData,
  warmPhoneShellCache,
} from './phoneShellBoot';

/** Vitest node env has no DOM storage — phone shell boot reads localStorage. */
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

function attrEl(attrs: Record<string, string>) {
  return {
    getAttribute(name: string) {
      return attrs[name] ?? null;
    },
  };
}

function fakeDocument(scripts: string[], links: Array<{ href: string; rel: string }>): Document {
  return {
    querySelectorAll(selector: string) {
      if (selector === 'script[src]') {
        return scripts.map((src) => attrEl({ src })) as unknown as NodeListOf<Element>;
      }
      if (selector === 'link[href]') {
        return links.map((link) => attrEl(link)) as unknown as NodeListOf<Element>;
      }
      return [] as unknown as NodeListOf<Element>;
    },
  } as unknown as Document;
}

describe('phoneShellBoot', () => {
  beforeAll(() => {
    installLocalStorage();
    Object.defineProperty(globalThis, 'window', {
      value: {
        location: { origin: 'http://100.64.0.1:47321', hash: '#/phone' },
        setTimeout: globalThis.setTimeout.bind(globalThis),
        clearTimeout: globalThis.clearTimeout.bind(globalThis),
      },
      configurable: true,
    });
    Object.defineProperty(globalThis, 'document', {
      value: {
        querySelector: (sel: string) =>
          String(sel).includes('mmg-surface') ? attrEl({ content: 'phone', name: 'mmg-surface' }) : null,
        querySelectorAll: () => [],
      },
      configurable: true,
    });
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('collects same-origin shell and asset URLs from the document', () => {
    const doc = fakeDocument(
      ['/assets/index-a1b2c3d4.js', '/v1/script.js', '/branch-preview/task-1/assets/index.js'],
      [
        { href: '/assets/app-deadbeef.css', rel: 'stylesheet' },
        { href: 'https://cdn.example/x.js', rel: 'stylesheet' },
      ],
    );
    const urls = collectPhoneShellAssetUrls(doc);
    expect(urls).toContain('/');
    expect(urls).toContain('/index.html');
    expect(urls).not.toContain('/phone-sw.js');
    expect(urls).toContain('/assets/index-a1b2c3d4.js');
    expect(urls).toContain('/assets/app-deadbeef.css');
    expect(urls.some((u) => u.includes('cdn.example'))).toBe(false);
    expect(urls.some((u) => u.startsWith('/v1/'))).toBe(false);
    expect(urls.some((u) => u.startsWith('/branch-preview/'))).toBe(false);
  });

  it('clears legacy shell-cache ready markers (online-only)', () => {
    localStorage.setItem('mmg.phone.shellCacheReadyAt', new Date().toISOString());
    expect(phoneShellCacheReadyAt()).toMatch(/^\d{4}-/);
    markPhoneShellCacheReady();
    expect(phoneShellCacheReadyAt()).toBeNull();
    localStorage.setItem('mmg.phone.shellCacheReadyAt', 'x');
    clearPhoneShellCacheReadyMarker();
    expect(phoneShellCacheReadyAt()).toBeNull();
  });

  it('exposes online-only first-setup hint', () => {
    expect(PHONE_SHELL_FIRST_SETUP_HINT.toLowerCase()).toContain('online-only');
    expect(PHONE_SHELL_FIRST_SETUP_HINT.toLowerCase()).toContain('awake');
  });

  it('disables leftover service workers instead of precaching', async () => {
    const unregister = vi.fn(async () => true);
    const fakeSw = {
      ready: Promise.resolve({ active: null }),
      getRegistrations: async () => [{ unregister }, { unregister }],
      getRegistration: async () => null,
      controller: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    } as unknown as ServiceWorkerContainer;

    const result = await warmPhoneShellCache({
      serviceWorker: fakeSw,
      document: fakeDocument(['/assets/index-a1b2c3d4.js'], []),
    });
    expect(result.ok).toBe(true);
    expect(result.urlCount).toBe(0);
    expect(unregister).toHaveBeenCalledTimes(2);
    expect(phoneShellCacheReadyAt()).toBeNull();
  });

  it('does NOT call BccPhoneShell.clearShellCaches() on normal boot', async () => {
    const win = globalThis.window as Window & { BccPhoneShell?: { clearShellCaches?: () => void } };
    win.BccPhoneShell = { clearShellCaches: vi.fn() };
    try {
      const result = await warmPhoneShellCache({
        serviceWorker: undefined,
        document: fakeDocument(['/assets/index-a1b2c3d4.js'], []),
      });
      expect(result.ok).toBe(true);
      expect(win.BccPhoneShell.clearShellCaches).not.toHaveBeenCalled();
      expect(phoneShellCacheReadyAt()).toBeNull();
    } finally {
      delete win.BccPhoneShell;
    }
  });

  it('runs legacy SW cleanup at most once per device and skips subsequent mounts', async () => {
    const getRegistrations = vi.fn(async () => []);
    const fakeSw = {
      ready: Promise.resolve({ active: null }),
      getRegistrations,
      getRegistration: async () => null,
      controller: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    } as unknown as ServiceWorkerContainer;

    await warmPhoneShellCache({ serviceWorker: fakeSw });
    await warmPhoneShellCache({ serviceWorker: fakeSw });
    expect(getRegistrations).toHaveBeenCalledTimes(1);
  });

  it('does not warm offline commute data caches', async () => {
    await expect(warmPhoneOfflineData()).resolves.toBeUndefined();
  });
});
