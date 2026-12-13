/**
 * Phone shell boot helpers — online-only.
 * Older builds registered a caching service worker and warmed an offline shell;
 * current Phone always loads the live UI from home and only clears leftovers.
 */

import { isPhoneSurfaceDocument } from './phoneLocation';

const READY_KEY = 'mmg.phone.shellCacheReadyAt';
const LEGACY_CLEANUP_KEY = 'mmg.phone.legacySwCleaned';

type PhoneGlobals = typeof globalThis & {
  window?: Window & { BccPhoneShell?: { shellCacheReady?: () => void; clearShellCaches?: () => void } };
  document?: Document;
  navigator?: Navigator;
  localStorage?: Storage;
  caches?: CacheStorage;
};

function g(): PhoneGlobals {
  return globalThis as PhoneGlobals;
}

/** Legacy timestamp — cleared when disabling offline shell; kept for Connect UI migration. */
export function phoneShellCacheReadyAt(): string | null {
  try {
    return g().localStorage?.getItem(READY_KEY)?.trim() || null;
  } catch {
    return null;
  }
}

export function clearPhoneShellCacheReadyMarker(): void {
  try {
    g().localStorage?.removeItem(READY_KEY);
  } catch {
    /* ignore */
  }
}

/** @deprecated Online-only — no longer marks an offline shell as ready. */
export function markPhoneShellCacheReady(): void {
  clearPhoneShellCacheReadyMarker();
}

/** Collect same-origin script/link URLs (diagnostics / tests only). */
export function collectPhoneShellAssetUrls(doc?: Document): string[] {
  const documentRef = doc ?? g().document;
  const urls = new Set<string>(['/', '/index.html']);
  if (!documentRef) return [...urls];
  const origin = g().window?.location?.origin ?? '';
  const add = (raw: string | null | undefined) => {
    if (!raw || raw.startsWith('data:') || raw.startsWith('blob:')) return;
    try {
      const abs = new URL(raw, origin || undefined);
      if (origin && abs.origin !== origin) return;
      if (abs.pathname.startsWith('/v1/') || abs.pathname.startsWith('/branch-preview/')) return;
      urls.add(abs.pathname + abs.search);
    } catch {
      /* ignore */
    }
  };
  documentRef.querySelectorAll('script[src]').forEach((el) => add(el.getAttribute('src')));
  documentRef.querySelectorAll('link[href]').forEach((el) => {
    const rel = (el.getAttribute('rel') || '').toLowerCase();
    if (rel.includes('stylesheet') || rel.includes('modulepreload') || rel.includes('preload')) {
      add(el.getAttribute('href'));
    }
  });
  return [...urls];
}

/**
 * One-time cleanup of leftover legacy Service Worker / `mmg-phone-shell-*` Cache Storage
 * entries from older offline-shell builds.
 *
 * IMPORTANT: Never calls `BccPhoneShell.clearShellCaches()` on normal boot — wiping the
 * Android disk mirror and WebView HTTP cache on every mount forces a full cold download
 * of every hashed JS/CSS bundle. `clearShellCaches()` is reserved for explicit recovery
 * paths (`phoneBootFailFastSnippet` when `#root` stays empty, and Android `⋮ → Reload`).
 */
export async function warmPhoneShellCache(options?: {
  document?: Document;
  serviceWorker?: ServiceWorkerContainer;
}): Promise<{ ok: boolean; urlCount: number }> {
  const win = g().window;
  if (!win) return { ok: false, urlCount: 0 };
  const hash = (win.location?.hash ?? '').replace(/^#/, '');
  if (!isPhoneSurfaceDocument() && !hash.startsWith('/phone')) {
    return { ok: false, urlCount: 0 };
  }

  try {
    if (g().localStorage?.getItem(LEGACY_CLEANUP_KEY) === '1') {
      return { ok: true, urlCount: 0 };
    }
  } catch {
    /* ignore */
  }

  const container = options?.serviceWorker ?? g().navigator?.serviceWorker;
  const pending: Promise<unknown>[] = [];
  try {
    if (container?.getRegistrations) {
      pending.push(
        container.getRegistrations().then((regs) => {
          if (regs.length === 0) return;
          return Promise.all(regs.map((r) => r.unregister()));
        }),
      );
    }
  } catch {
    /* ignore */
  }
  try {
    const cacheApi = g().caches;
    if (cacheApi?.keys) {
      pending.push(
        cacheApi.keys().then((keys) => {
          const legacyKeys = keys.filter((key) => key.startsWith('mmg-phone-shell-'));
          if (legacyKeys.length === 0) return;
          return Promise.all(legacyKeys.map((key) => cacheApi.delete(key)));
        }),
      );
    }
  } catch {
    /* ignore */
  }
  if (phoneShellCacheReadyAt() !== null) {
    clearPhoneShellCacheReadyMarker();
  }
  await Promise.all(pending).catch(() => undefined);
  try {
    g().localStorage?.setItem(LEGACY_CLEANUP_KEY, '1');
  } catch {
    /* ignore */
  }
  return { ok: true, urlCount: 0 };
}

/** Online-only Connect hint — Phone needs home BCC awake. */
export const PHONE_SHELL_FIRST_SETUP_HINT =
  'Phone is online-only. Leave home BCC awake with Start server on Tailscale; open Phone when that live link is up.';

/**
 * No-op: Phone no longer pre-warms offline surface caches for commute mode.
 * Kept so callers can stay stable across the online-only pivot.
 */
export async function warmPhoneOfflineData(): Promise<void> {
  /* online-only — do not seed commute caches */
}
