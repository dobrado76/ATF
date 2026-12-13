import {
  getActiveLibraryScope,
  resolveStorage,
  sanitizeLibraryScope,
  type StorageLike,
} from './useModuleMemory';

export type RouteSurface = 'desktop' | 'phone';

const STORAGE_PREFIX = 'bcc.ui.v1';

/** Transient creation forms should not be remembered as the module's last visited view. */
const TRANSIENT_PATH_PATTERNS = [
  /^\/ip\/new(?:\/|$)/,
  /^\/assets\/new(?:\/|$)/,
  /^\/blogs\/new(?:\/|$)/,
];

const PHONE_ROUTE_PREFIXES: Array<{ prefix: string; moduleId: string; rootRoute: string }> = [
  { prefix: '/phone/dashboard', moduleId: 'dashboard', rootRoute: '/phone/dashboard' },
  { prefix: '/phone/tasks', moduleId: 'tasks', rootRoute: '/phone/tasks' },
  { prefix: '/phone/sprints', moduleId: 'sprints', rootRoute: '/phone/sprints' },
  { prefix: '/phone/boards', moduleId: 'boards', rootRoute: '/phone/boards' },
  { prefix: '/phone/gantt', moduleId: 'gantt', rootRoute: '/phone/gantt' },
  { prefix: '/phone/news', moduleId: 'news', rootRoute: '/phone/news' },
  { prefix: '/phone/wiki', moduleId: 'wiki', rootRoute: '/phone/wiki' },
  { prefix: '/phone/projects', moduleId: 'projects', rootRoute: '/phone/projects' },
  { prefix: '/phone/memory', moduleId: 'memory', rootRoute: '/phone/memory' },
  { prefix: '/phone/approvals', moduleId: 'approvals', rootRoute: '/phone/approvals' },
  { prefix: '/phone/deliverables', moduleId: 'deliverables', rootRoute: '/phone/deliverables' },
  { prefix: '/phone/blogs', moduleId: 'blogs', rootRoute: '/phone/blogs' },
  { prefix: '/phone/calendar', moduleId: 'calendar', rootRoute: '/phone/calendar' },
  { prefix: '/phone/search', moduleId: 'search', rootRoute: '/phone/search' },
  { prefix: '/phone/jarvis', moduleId: 'jarvis', rootRoute: '/phone/jarvis' },
  { prefix: '/phone/daily-checks', moduleId: 'daily-checks', rootRoute: '/phone/daily-checks' },
  { prefix: '/phone/jobs', moduleId: 'jobs', rootRoute: '/phone/jobs' },
  { prefix: '/phone/review-board', moduleId: 'review-board', rootRoute: '/phone/review-board' },
  { prefix: '/phone/campaigns', moduleId: 'campaigns', rootRoute: '/phone/campaigns' },
  { prefix: '/phone/channels', moduleId: 'channels', rootRoute: '/phone/channels' },
  { prefix: '/phone/coverage', moduleId: 'coverage', rootRoute: '/phone/coverage' },
  { prefix: '/phone/metrics', moduleId: 'metrics', rootRoute: '/phone/metrics' },
  { prefix: '/phone/reports', moduleId: 'reports', rootRoute: '/phone/reports' },
  { prefix: '/phone/media', moduleId: 'media', rootRoute: '/phone/media' },
  { prefix: '/phone/video-studio', moduleId: 'video-studio', rootRoute: '/phone/video-studio' },
];

export function phoneModuleIdForRoute(pathname: string): string | null {
  const clean = pathname.trim();
  if (clean === '/phone' || clean === '/phone/') return 'chat';
  const hit = PHONE_ROUTE_PREFIXES.find(
    (entry) => clean === entry.prefix || clean.startsWith(`${entry.prefix}/`),
  );
  return hit?.moduleId ?? null;
}

export function routeMemoryStorageKey(
  surface: RouteSurface,
  libraryId?: string | null,
): string {
  const scope = sanitizeLibraryScope(libraryId ?? getActiveLibraryScope());
  return `${STORAGE_PREFIX}.${scope}.routes.${surface}`;
}

export function normalizeRememberedRoute(pathname: string, search = ''): string {
  let cleanPath = pathname.trim();
  if (!cleanPath.startsWith('/')) cleanPath = `/${cleanPath}`;
  if (cleanPath.length > 1 && cleanPath.endsWith('/')) {
    cleanPath = cleanPath.slice(0, -1);
  }
  const cleanSearch = search.trim();
  if (!cleanSearch || cleanSearch === '?') return cleanPath || '/';
  return `${cleanPath}${cleanSearch.startsWith('?') ? cleanSearch : `?${cleanSearch}`}`;
}

function readRouteMap(
  surface: RouteSurface,
  options?: { libraryId?: string | null; storage?: StorageLike },
): Record<string, string> {
  const storage = resolveStorage(options?.storage);
  const key = routeMemoryStorageKey(surface, options?.libraryId);
  try {
    const raw = storage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string' && v.startsWith('/')) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function writeRouteMap(
  surface: RouteSurface,
  map: Record<string, string>,
  options?: { libraryId?: string | null; storage?: StorageLike },
): void {
  const storage = resolveStorage(options?.storage);
  const key = routeMemoryStorageKey(surface, options?.libraryId);
  try {
    storage.setItem(key, JSON.stringify(map));
  } catch {
    // Ignore storage errors.
  }
}

export function recordModuleRoute(
  surface: RouteSurface,
  moduleId: string,
  fullRoute: string,
  options?: { libraryId?: string | null; storage?: StorageLike },
): void {
  const id = moduleId.trim();
  if (!id) return;
  const qIndex = fullRoute.indexOf('?');
  const pathPart = qIndex >= 0 ? fullRoute.slice(0, qIndex) : fullRoute;
  const searchPart = qIndex >= 0 ? fullRoute.slice(qIndex) : '';
  const normalized = normalizeRememberedRoute(pathPart, searchPart);
  if (TRANSIENT_PATH_PATTERNS.some((pattern) => pattern.test(pathPart))) return;
  const map = readRouteMap(surface, options);
  if (map[id] === normalized) return;
  map[id] = normalized;
  writeRouteMap(surface, map, options);
}

export function getRememberedModuleRoute(
  surface: RouteSurface,
  moduleId: string,
  fallbackRoute: string,
  options?: { libraryId?: string | null; storage?: StorageLike },
): string {
  const id = moduleId.trim();
  if (!id) return fallbackRoute;
  const map = readRouteMap(surface, options);
  const saved = map[id];
  if (!saved || !saved.startsWith('/')) return fallbackRoute;
  if (surface === 'phone' && !saved.startsWith('/phone')) return fallbackRoute;
  return saved;
}

export function clearRememberedModuleRoute(
  surface: RouteSurface,
  moduleId: string,
  options?: { libraryId?: string | null; storage?: StorageLike },
): void {
  const id = moduleId.trim();
  if (!id) return;
  const map = readRouteMap(surface, options);
  if (!(id in map)) return;
  delete map[id];
  writeRouteMap(surface, map, options);
}

/**
 * Resolve what route a sidebar / bottom-nav / drawer click should navigate to.
 *
 * - Clicking a DIFFERENT module returns its last remembered sub-route + query string
 *   (or `rootRoute` if never visited).
 * - Clicking the ALREADY-ACTIVE module clears its remembered sub-route and resets
 *   to `rootRoute` (`reset: true`).
 */
export function resolveSidebarNavigationTarget(input: {
  surface: RouteSurface;
  moduleId: string;
  rootRoute: string;
  currentModuleId: string | null;
  libraryId?: string | null;
  storage?: StorageLike;
}): { target: string; reset: boolean } {
  const { surface, moduleId, rootRoute, currentModuleId, libraryId, storage } = input;
  if (currentModuleId && currentModuleId === moduleId) {
    clearRememberedModuleRoute(surface, moduleId, { libraryId, storage });
    return { target: rootRoute, reset: true };
  }
  const remembered = getRememberedModuleRoute(surface, moduleId, rootRoute, {
    libraryId,
    storage,
  });
  return { target: remembered, reset: false };
}
