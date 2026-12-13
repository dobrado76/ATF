import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppStore } from '../state/appStore';
import { readPhoneLibraryId } from '../phone/phoneBridge';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const STORAGE_PREFIX = 'bcc.ui.v1';

/** In-memory fallback when localStorage is unavailable (e.g. SSR or restricted Node tests). */
const fallbackMemory = new Map<string, string>();

const FALLBACK_STORAGE: StorageLike = {
  getItem: (key) => fallbackMemory.get(key) ?? null,
  setItem: (key, value) => {
    fallbackMemory.set(key, value);
  },
  removeItem: (key) => {
    fallbackMemory.delete(key);
  },
};

function isUsableStorage(candidate: unknown): candidate is StorageLike {
  if (!candidate || typeof candidate !== 'object') return false;
  const s = candidate as Partial<StorageLike>;
  return (
    typeof s.getItem === 'function' &&
    typeof s.setItem === 'function' &&
    typeof s.removeItem === 'function'
  );
}

export function resolveStorage(explicit?: StorageLike | null): StorageLike {
  if (explicit && isUsableStorage(explicit)) return explicit;
  try {
    if (typeof window !== 'undefined' && isUsableStorage(window.localStorage)) {
      return window.localStorage;
    }
  } catch {
    // Ignore restricted storage access.
  }
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && isUsableStorage(globalThis.localStorage)) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore restricted storage access.
  }
  return FALLBACK_STORAGE;
}

/** Clear the in-memory fallback store (useful in unit tests). */
export function clearFallbackModuleMemory(): void {
  fallbackMemory.clear();
}

export function sanitizeLibraryScope(libraryId?: string | null): string {
  const trimmed = typeof libraryId === 'string' ? libraryId.trim() : '';
  return trimmed || 'default';
}

/**
 * Synchronously resolve the active library scope for Desktop and Phone.
 * Desktop reads from Zustand `useAppStore`; Phone falls back to `readPhoneLibraryId()`.
 */
export function getActiveLibraryScope(explicitLibraryId?: string | null): string {
  if (explicitLibraryId && explicitLibraryId.trim()) {
    return explicitLibraryId.trim();
  }
  try {
    const storeLib = useAppStore.getState().status?.libraryId;
    if (storeLib && storeLib.trim()) return storeLib.trim();
  } catch {
    // Ignore store access errors in isolated tests.
  }
  const phoneLib = readPhoneLibraryId();
  if (phoneLib) return phoneLib;
  return 'default';
}

/** Reactive active library scope hook for Desktop and Phone components. */
export function useActiveLibraryScope(explicitLibraryId?: string | null): string {
  const storeLibraryId = useAppStore((s) => s.status?.libraryId ?? null);
  if (explicitLibraryId && explicitLibraryId.trim()) {
    return explicitLibraryId.trim();
  }
  const liveLibraryId = storeLibraryId || useAppStore.getState().status?.libraryId || null;
  if (liveLibraryId && liveLibraryId.trim()) {
    return liveLibraryId.trim();
  }
  return readPhoneLibraryId() ?? 'default';
}

export function moduleMemoryKey(moduleKey: string, libraryId?: string | null): string {
  const scope = sanitizeLibraryScope(libraryId ?? getActiveLibraryScope());
  return `${STORAGE_PREFIX}.${scope}.module.${moduleKey}`;
}

export function persistedViewCacheKey(viewKey: string, libraryId?: string | null): string {
  const scope = sanitizeLibraryScope(libraryId ?? getActiveLibraryScope());
  return `${STORAGE_PREFIX}.${scope}.view.${viewKey}`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readModuleMemory<T extends Record<string, unknown>>(
  moduleKey: string,
  defaults: T,
  options?: { libraryId?: string | null; storage?: StorageLike },
): T {
  const storage = resolveStorage(options?.storage);
  const key = moduleMemoryKey(moduleKey, options?.libraryId);
  try {
    const raw = storage.getItem(key);
    if (!raw) return { ...defaults };
    const parsed = JSON.parse(raw);
    if (!isPlainObject(parsed)) return { ...defaults };
    return { ...defaults, ...(parsed as Partial<T>) };
  } catch {
    return { ...defaults };
  }
}

export function writeModuleMemory<T extends Record<string, unknown>>(
  moduleKey: string,
  value: T,
  options?: { libraryId?: string | null; storage?: StorageLike },
): void {
  const storage = resolveStorage(options?.storage);
  const key = moduleMemoryKey(moduleKey, options?.libraryId);
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota / storage errors.
  }
}

export function patchModuleMemory<T extends Record<string, unknown>>(
  moduleKey: string,
  patch: Partial<T>,
  defaults: T,
  options?: { libraryId?: string | null; storage?: StorageLike },
): T {
  const current = readModuleMemory(moduleKey, defaults, options);
  const next = { ...current, ...patch };
  writeModuleMemory(moduleKey, next, options);
  return next;
}

export function clearModuleMemory(
  moduleKey: string,
  options?: { libraryId?: string | null; storage?: StorageLike },
): void {
  const storage = resolveStorage(options?.storage);
  const key = moduleMemoryKey(moduleKey, options?.libraryId);
  try {
    storage.removeItem(key);
  } catch {
    // Ignore storage errors.
  }
}

/**
 * Resolve the active tab with explicit deep-link precedence and stale-value fallback.
 *
 * Precedence:
 * 1. Explicit `queryValue` (URL deep-link) if valid in `allowed`
 * 2. Stored `persistedValue` if valid in `allowed`
 * 3. `fallback`
 */
export function resolvePersistedTab<T extends string>(options: {
  queryValue?: string | null;
  persistedValue?: unknown;
  allowed: readonly T[];
  fallback: T;
}): T {
  const { queryValue, persistedValue, allowed, fallback } = options;
  const normalizedQuery = typeof queryValue === 'string' ? queryValue.trim() : '';
  if (normalizedQuery && (allowed as readonly string[]).includes(normalizedQuery)) {
    return normalizedQuery as T;
  }
  if (typeof persistedValue === 'string' && (allowed as readonly string[]).includes(persistedValue)) {
    return persistedValue as T;
  }
  return fallback;
}

/**
 * Resolve an entity selection ID with explicit deep-link precedence and graceful stale-ID fallback.
 * Never overwrites a valid user selection during background refreshes.
 */
export function resolvePersistedSelection<T extends { id: string }>(options: {
  queryId?: string | null;
  persistedId?: string | null;
  items: readonly T[];
  fallback?: string;
}): string {
  const { queryId, persistedId, items, fallback = '' } = options;
  const normalizedQuery = typeof queryId === 'string' ? queryId.trim() : '';
  const normalizedPersisted = typeof persistedId === 'string' ? persistedId.trim() : '';

  if (items.length === 0) {
    return normalizedQuery || normalizedPersisted || fallback;
  }
  if (normalizedQuery && items.some((item) => item.id === normalizedQuery)) {
    return normalizedQuery;
  }
  if (normalizedPersisted && items.some((item) => item.id === normalizedPersisted)) {
    return normalizedPersisted;
  }
  if (fallback && items.some((item) => item.id === fallback)) {
    return fallback;
  }
  return items[0]?.id ?? '';
}

/**
 * Library-scoped, synchronous localStorage-backed state hook for module UI memory
 * (tabs, sub-tabs, active selections, view modes).
 *
 * Reads synchronously in `useState` so first paint has zero flash to default tab.
 */
export function useModuleMemory<T extends Record<string, unknown>>(
  moduleKey: string,
  defaults: T,
  options?: { libraryId?: string | null },
): [
  T,
  (patch: Partial<T> | null | ((prev: T) => Partial<T> | null)) => void,
  () => void,
] {
  const scope = useActiveLibraryScope(options?.libraryId);
  const defaultsRef = useRef(defaults);
  defaultsRef.current = defaults;

  const [state, setState] = useState<T>(() =>
    readModuleMemory(moduleKey, defaults, { libraryId: scope }),
  );
  const stateRef = useRef(state);
  stateRef.current = state;

  // Re-hydrate when switching libraries or module keys.
  const scopeRef = useRef(`${scope}:${moduleKey}`);
  useEffect(() => {
    const nextScopeKey = `${scope}:${moduleKey}`;
    if (scopeRef.current === nextScopeKey) return;
    scopeRef.current = nextScopeKey;
    const hydrated = readModuleMemory(moduleKey, defaultsRef.current, { libraryId: scope });
    stateRef.current = hydrated;
    setState(hydrated);
  }, [moduleKey, scope]);

  const update = useCallback(
    (patch: Partial<T> | null | ((prev: T) => Partial<T> | null)) => {
      const prev = stateRef.current;
      const resolved = typeof patch === 'function' ? patch(prev) : patch;
      if (resolved == null) return;
      const next = { ...prev, ...resolved };
      const keys = Object.keys(resolved) as Array<keyof T>;
      if (keys.every((k) => Object.is(prev[k], next[k]))) return;
      stateRef.current = next;
      // Merge only the patched keys into current storage so sibling hooks sharing
      // the same moduleKey (e.g. usePersistedTab + useModuleMemory) never clobber each other.
      patchModuleMemory(moduleKey, resolved, defaultsRef.current, { libraryId: scope });
      setState(next);
    },
    [moduleKey, scope],
  );

  const clear = useCallback(() => {
    const reset = { ...defaultsRef.current };
    stateRef.current = reset;
    setState(reset);
    clearModuleMemory(moduleKey, { libraryId: scope });
  }, [moduleKey, scope]);

  return [state, update, clear];
}

/**
 * Convenience hook for a single persisted tab/sub-tab field with deep-link precedence.
 *
 * `allowed` is stabilized via a ref so inline array literals never re-trigger the
 * deep-link effect. `queryValue` is applied on initial mount (synchronously) and
 * only re-applied when `queryValue` itself changes to a new valid value — subsequent
 * user tab clicks are never snapped back to an unchanged URL query param.
 */
export function usePersistedTab<T extends string>(
  moduleKey: string,
  fieldKey: string,
  allowed: readonly T[],
  defaultTab: T,
  options?: { queryValue?: string | null; libraryId?: string | null },
): [T, (next: T) => void] {
  const scope = useActiveLibraryScope(options?.libraryId);
  const normalizedQuery = typeof options?.queryValue === 'string' ? options.queryValue.trim() : '';
  const allowedRef = useRef(allowed);
  allowedRef.current = allowed;

  const [tab, setTabState] = useState<T>(() => {
    const stored = readModuleMemory<Record<string, unknown>>(moduleKey, {}, { libraryId: scope });
    return resolvePersistedTab({
      queryValue: normalizedQuery,
      persistedValue: stored[fieldKey],
      allowed,
      fallback: defaultTab,
    });
  });

  // Track the last queryValue that was applied so unchanged URL params never snap back user clicks.
  const appliedQueryRef = useRef<string | null>(null);

  // Re-hydrate on library switch.
  const scopeRef = useRef(`${scope}:${moduleKey}:${fieldKey}`);
  useEffect(() => {
    const nextScopeKey = `${scope}:${moduleKey}:${fieldKey}`;
    if (scopeRef.current === nextScopeKey) return;
    scopeRef.current = nextScopeKey;
    appliedQueryRef.current = null;
    const stored = readModuleMemory<Record<string, unknown>>(moduleKey, {}, { libraryId: scope });
    setTabState(
      resolvePersistedTab({
        queryValue: normalizedQuery,
        persistedValue: stored[fieldKey],
        allowed: allowedRef.current,
        fallback: defaultTab,
      }),
    );
  }, [scope, moduleKey, fieldKey, normalizedQuery, defaultTab]);

  // Explicit deep-link takes precedence when it arrives or changes, then persists once.
  useEffect(() => {
    if (appliedQueryRef.current === normalizedQuery) return;
    appliedQueryRef.current = normalizedQuery;
    if (!normalizedQuery || !(allowedRef.current as readonly string[]).includes(normalizedQuery)) return;
    const next = normalizedQuery as T;
    setTabState(next);
    patchModuleMemory<Record<string, unknown>>(
      moduleKey,
      { [fieldKey]: next },
      {},
      { libraryId: scope },
    );
  }, [normalizedQuery, moduleKey, fieldKey, scope]);

  const setTab = useCallback(
    (next: T) => {
      if (!(allowedRef.current as readonly string[]).includes(next)) return;
      setTabState(next);
      patchModuleMemory<Record<string, unknown>>(
        moduleKey,
        { [fieldKey]: next },
        {},
        { libraryId: scope },
      );
    },
    [moduleKey, fieldKey, scope],
  );

  return [tab, setTab];
}
