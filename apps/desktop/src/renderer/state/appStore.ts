import { create } from 'zustand';
import type {
  CoverageRow,
  EntitySummary,
  FindingRow,
  LibraryStatus,
} from '../../shared/contracts';
import { setEditorSaveDelayMs } from '../components/diskEdit';
import { hasMmg, subscribeDataChanged } from '../mmg/api';
import { flashStatus } from './statusBar';

type AppState = {
  ready: boolean;
  /** True after boot has restored (or decided not to restore) the last route. */
  routeHydrated: boolean;
  status: LibraryStatus | null;
  theme: 'dark' | 'light';
  ips: EntitySummary[];
  assets: EntitySummary[];
  projects: EntitySummary[];
  tasks: EntitySummary[];
  campaigns: EntitySummary[];
  publications: EntitySummary[];
  promotions: EntitySummary[];
  coverage: CoverageRow[];
  findings: FindingRow[];
  boot: () => Promise<string | null>;
  refresh: () => Promise<void>;
  markRouteHydrated: () => void;
  persistRoute: (route: string) => Promise<void>;
  setTheme: (theme: 'dark' | 'light') => Promise<void>;
  openLibrary: (root: string) => Promise<boolean>;
  selectLibrary: (id: string) => Promise<boolean>;
  rebuild: () => Promise<void>;
  validate: () => Promise<void>;
  /** Apply display order immediately so a reorder paints before the files are saved. */
  patchDisplayOrders: (updates: { id: string; displayOrder: number }[]) => void;
};

/** While a reorder is writing, skip the full library reload so it cannot snap the list back. */
let displayOrderRefreshHold = 0;

export function holdCollectionRefresh(): void {
  displayOrderRefreshHold += 1;
}

export function releaseCollectionRefresh(): void {
  displayOrderRefreshHold = Math.max(0, displayOrderRefreshHold - 1);
}

/** Normalize a stored route to a pathname + optional query string (`/tracker`, `/boards?projectId=p1`). */
export function normalizePersistedRoute(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let route = raw.trim();
  if (!route) return null;
  if (route.startsWith('#')) route = route.slice(1);
  if (!route.startsWith('/')) route = `/${route}`;
  const h = route.indexOf('#');
  if (h >= 0) route = route.slice(0, h);
  const q = route.indexOf('?');
  const pathPart = q >= 0 ? route.slice(0, q) : route;
  const searchPart = q >= 0 ? route.slice(q) : '';
  const cleanPath = (pathPart.length > 1 && pathPart.endsWith('/') ? pathPart.slice(0, -1) : pathPart) || '/';
  return searchPart && searchPart !== '?' ? `${cleanPath}${searchPart}` : cleanPath;
}

function emptyCollections() {
  return {
    ips: [] as EntitySummary[],
    assets: [] as EntitySummary[],
    projects: [] as EntitySummary[],
    tasks: [] as EntitySummary[],
    campaigns: [] as EntitySummary[],
    publications: [] as EntitySummary[],
    promotions: [] as EntitySummary[],
    coverage: [] as CoverageRow[],
    findings: [] as FindingRow[],
  };
}

function hasMmgApi(): boolean {
  return hasMmg();
}

async function loadCollections() {
  if (!hasMmgApi()) return emptyCollections();
  const [ips, assets, projects, tasks, campaigns, publications, promotions, coverage, findings] =
    await Promise.all([
      window.mmg.entities.query({ entityType: 'ip' }).catch(() => []),
      window.mmg.entities.query({ entityType: 'asset' }).catch(() => []),
      window.mmg.entities.query({ entityType: 'project' }).catch(() => []),
      window.mmg.entities.query({ entityType: 'task' }).catch(() => []),
      window.mmg.entities.query({ entityType: 'campaign' }).catch(() => []),
      window.mmg.entities.query({ entityType: 'publication' }).catch(() => []),
      window.mmg.entities.query({ entityType: 'promotion' }).catch(() => []),
      window.mmg.coverage.list().catch(() => []),
      window.mmg.findings.list().catch(() => []),
    ]);
  return { ips, assets, projects, tasks, campaigns, publications, promotions, coverage, findings };
}

export const useAppStore = create<AppState>((set, get) => ({
  ready: false,
  routeHydrated: false,
  status: null,
  theme: 'dark',
  ips: [],
  assets: [],
  projects: [],
  tasks: [],
  campaigns: [],
  publications: [],
  promotions: [],
  coverage: [],
  findings: [],

  boot: async () => {
    if (!hasMmgApi()) {
      set({ ready: true, status: null, theme: 'dark', ...emptyCollections() });
      return null;
    }

    let theme: 'dark' | 'light' = 'dark';
    let lastRoute: string | null = null;
    try {
      const settings = await window.mmg.settings.get();
      theme = settings.theme;
      setEditorSaveDelayMs(settings.editorSaveDelayMs);
      document.documentElement.setAttribute('data-theme', settings.theme);

      const ui = await window.mmg.uiState.get().catch(() => ({ lastRoute: undefined }));
      lastRoute = normalizePersistedRoute(ui.lastRoute);
    } catch {
      // Settings/status unavailable — still boot into an empty shell.
    }

    const nextStatus = await window.mmg.library.getStatus().catch(() => null);
    const collections = nextStatus?.open ? await loadCollections() : emptyCollections();
    set({
      ready: true,
      status: nextStatus,
      theme,
      ...collections,
    });

    subscribeDataChanged((payload) => {
      // Workforce telemetry/chat ticks do not mutate IP library collections; avoid
      // reloading the entire library on every agent event while a run is active.
      if (payload?.reason === 'workforce') return;
      void get().refresh();
    });

    return lastRoute;
  },

  markRouteHydrated: () => {
    if (!get().routeHydrated) set({ routeHydrated: true });
  },

  refresh: async () => {
    if (!hasMmgApi()) return;
    if (displayOrderRefreshHold > 0) return;
    const status = await window.mmg.library.getStatus();
    if (!status?.open) {
      const sameLibrary = get().status?.libraryId === status?.libraryId;
      set(sameLibrary ? { status } : { status, ...emptyCollections() });
      return;
    }
    const collections = await loadCollections();
    if (displayOrderRefreshHold > 0) return;
    set({ status, ...collections });
  },

  patchDisplayOrders: (updates) => {
    if (updates.length === 0) return;
    const orders = new Map(updates.map((update) => [update.id, update.displayOrder]));
    const apply = (list: EntitySummary[]) => {
      let changed = false;
      const next = list.map((row) => {
        const order = orders.get(row.id);
        if (order === undefined || row.displayOrder === order) return row;
        changed = true;
        return { ...row, displayOrder: order };
      });
      return changed ? next : list;
    };
    const ips = apply(get().ips);
    const assets = apply(get().assets);
    if (ips !== get().ips || assets !== get().assets) set({ ips, assets });
  },

  persistRoute: async (route) => {
    if (!hasMmgApi() || !get().routeHydrated) return;
    const normalized = normalizePersistedRoute(route);
    if (!normalized) return;
    await window.mmg.uiState.set({ lastRoute: normalized });
  },

  setTheme: async (theme) => {
    // DOM data-theme is applied by applyLibraryBrand using this store value.
    if (hasMmgApi()) await window.mmg.settings.set({ theme });
    set({ theme });
  },

  openLibrary: async (root) => {
    if (!hasMmgApi()) return false;
    if (!root) {
      flashStatus('Select a library path.');
      return false;
    }
    if (root.startsWith('remote:')) return get().selectLibrary(root.slice('remote:'.length));
    if (root.startsWith('mmg-path:')) {
      try {
        const parsed = JSON.parse(decodeURIComponent(root.slice('mmg-path:'.length))) as { libraryId?: string };
        if (parsed.libraryId) return get().selectLibrary(parsed.libraryId);
      } catch {
        /* A token that cannot be read falls through to the local opener. */
      }
    }
    const result = await window.mmg.library.open(root);
    if (!result.ok) {
      if (result.error && !/cancelled/i.test(result.error)) {
        flashStatus(result.error);
      }
      return false;
    }
    await get().refresh();
    return true;
  },

  selectLibrary: async (id) => {
    if (!hasMmgApi()) return false;
    const result = await window.mmg.library.select(id);
    if (!result.ok) {
      flashStatus(result.error);
      return false;
    }
    await get().refresh();
    return true;
  },

  rebuild: async () => {
    if (!hasMmgApi()) return;
    await window.mmg.library.rebuildIndex();
    await get().refresh();
  },

  validate: async () => {
    if (!hasMmgApi()) return;
    await window.mmg.library.validate();
    await get().refresh();
  },
}));
