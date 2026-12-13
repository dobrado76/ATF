import { useEffect, useRef, useState } from 'react';
import type {
  CoverageViewState,
  DailyChecksViewState,
  DashboardViewState,
  DocumentsViewState,
  IpExplorerViewState,
  JournalViewState,
  MarketingViewState,
  MemoryExplorerViewState,
  OrganizationViewState,
  SkillsViewState,
  TasksViewState,
  UiState,
  WikiViewState,
  WorkspaceViewState,
} from '../../shared/contracts';
import { DEFAULT_COLLAPSED_TASK_STATUS_IDS } from '../modules/tasks/taskGroupCollapse';
import {
  persistedViewCacheKey,
  resolveStorage,
  useActiveLibraryScope,
} from './useModuleMemory';

export {
  useModuleMemory,
  usePersistedTab,
  resolvePersistedTab,
  resolvePersistedSelection,
  readModuleMemory,
  writeModuleMemory,
  patchModuleMemory,
  clearModuleMemory,
} from './useModuleMemory';

export const DEFAULT_IP_EXPLORER_VIEW: IpExplorerViewState = {
  showArchived: false,
  ipFilter: '',
  ipStatus: '',
  assetQ: '',
  assetStatus: '',
  assetType: '',
  collapsedIpIds: [],
};

export const DEFAULT_COVERAGE_VIEW: CoverageViewState = {
  showPublication: false,
  assetQ: '',
  ipId: '',
  kind: '',
  state: '',
  sortColumn: 'rank',
  sortDir: 'desc',
};

export const DEFAULT_DASHBOARD_VIEW: DashboardViewState = {
  severity: 'all',
  category: '',
  assetQ: '',
  ipId: '',
  showPublication: false,
  sortColumn: 'asset',
  sortDir: 'asc',
};

export const DEFAULT_TASKS_VIEW: TasksViewState = {
  showArchived: false,
  titleFilter: '',
  taskTypeFilter: '',
  tagsFilter: '',
  statusFilter: '',
  view: 'grouped',
  sortColumn: 'rank',
  sortDir: 'asc',
  // Terminal / history bands start collapsed so Completed does not dominate scroll.
  collapsedStatusIds: [...DEFAULT_COLLAPSED_TASK_STATUS_IDS],
};

export const DEFAULT_DOCUMENTS_VIEW: DocumentsViewState = {
  collapsedFolderPaths: [],
  seenFolderPaths: [],
  folderDiscoveryPrimed: false,
  splitListPercent: 42,
  selectedCategoryId: null,
  showHidden: false,
  markdownViewMode: 'preview',
  htmlViewMode: 'preview',
  selectedRelativePath: null,
  wordWrap: true,
};

export const DEFAULT_DAILY_CHECKS_VIEW: DailyChecksViewState = {
  splitListPercent: 62,
};

export const DEFAULT_MARKETING_VIEW: MarketingViewState = {
  tab: 'overview',
  lastCampaignId: '',
  campaignStatusFilter: 'current',
  promotionCampaignFilter: '',
  promotionApprovalFilter: '',
  promotionDeliveryFilter: '',
  promotionChannelFilter: '',
  promotionAssetFilter: '',
  promotionScheduleFilter: 'all',
  promotionGroupBy: 'approval',
  contentView: 'promotions',
  ideaCampaignFilter: '',
  ideaTagFilter: '',
  ideaStatusFilter: 'current',
  promotionTagFilter: '',
};

export const DEFAULT_WIKI_VIEW: WikiViewState = {
  markdownViewMode: 'preview',
  expandedFolderPaths: [],
  selectedPath: '',
  readFilter: 'all',
};

export const DEFAULT_JOURNAL_VIEW: JournalViewState = {
  editorMode: 'split',
  mediaView: 'grid',
  panel: 'edit',
  fieldsPercent: 28,
  sourcePercent: 50,
  blogId: '',
  topic: '',
  editorial: '',
  visibility: '',
  sortKey: 'updatedAt',
  sortDir: 'desc',
  pageSize: 25,
  mediaPageSize: 25,
};

export const DEFAULT_ORGANIZATION_VIEW: OrganizationViewState = {
  splitMidPercent: 58,
  employeeBudgetOpen: false,
};

export const DEFAULT_WORKSPACE_VIEW: WorkspaceViewState = {
  chatPercent: 64,
  sideTab: 'session',
  sessionHiddenTypes: [],
  railWidthPx: 256,
  collapsedUnitIds: [],
  sidebarDetail: 'minimal',
};

export const DEFAULT_SKILLS_VIEW: SkillsViewState = {
  splitListPercent: 34,
};

export const DEFAULT_MEMORY_EXPLORER_VIEW: MemoryExplorerViewState = {
  lens: 'business',
  viewMode: 'table',
  sortBy: 'connections',
  sortDir: 'desc',
  kindFilter: 'all',
  graphLayout: 'yifan_hu',
};

type ViewKey =
  | 'ipExplorerView'
  | 'coverageView'
  | 'dashboardView'
  | 'tasksView'
  | 'documentsView'
  | 'dailyChecksView'
  | 'marketingView'
  | 'journalView'
  | 'wikiView'
  | 'organizationView'
  | 'workspaceView'
  | 'skillsView'
  | 'memoryExplorerView';

type ViewMap = {
  ipExplorerView: IpExplorerViewState;
  coverageView: CoverageViewState;
  dashboardView: DashboardViewState;
  tasksView: TasksViewState;
  documentsView: DocumentsViewState;
  dailyChecksView: DailyChecksViewState;
  marketingView: MarketingViewState;
  journalView: JournalViewState;
  wikiView: WikiViewState;
  organizationView: OrganizationViewState;
  workspaceView: WorkspaceViewState;
  skillsView: SkillsViewState;
  memoryExplorerView: MemoryExplorerViewState;
};

function readCachedView<T>(viewKey: string, defaults: T, libraryId: string): T | null {
  try {
    const raw = resolveStorage().getItem(persistedViewCacheKey(viewKey, libraryId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { ...defaults, ...(parsed as Partial<T>) };
    }
  } catch {
    // Ignore storage read errors.
  }
  return null;
}

function writeCachedView<T>(viewKey: string, value: T, libraryId: string): void {
  try {
    resolveStorage().setItem(persistedViewCacheKey(viewKey, libraryId), JSON.stringify(value));
  } catch {
    // Ignore storage write errors.
  }
}

/**
 * Persist filter-bar / view state in library-scoped localStorage (instant synchronous
 * paint on mount — zero flash to default tab) and sync with ui-state.json.
 */
export function usePersistedView<K extends ViewKey>(
  viewKey: K,
  defaults: ViewMap[K],
): [ViewMap[K], (patch: Partial<ViewMap[K]> | null | ((prev: ViewMap[K]) => Partial<ViewMap[K]> | null)) => void, () => void, boolean] {
  const scope = useActiveLibraryScope();
  const defaultsRef = useRef(defaults);
  defaultsRef.current = defaults;
  const localDirtyRef = useRef(false);

  const [state, setState] = useState<ViewMap[K]>(
    () => readCachedView(viewKey, defaults, scope) ?? defaults,
  );
  const [ready, setReady] = useState(() => readCachedView(viewKey, defaults, scope) !== null);

  useEffect(() => {
    localDirtyRef.current = false;
    const cached = readCachedView(viewKey, defaultsRef.current, scope);
    if (cached) {
      setState(cached);
      setReady(true);
    } else {
      setState(defaultsRef.current);
    }
    let cancelled = false;
    const uiApi = typeof window !== 'undefined' ? window.mmg?.uiState : undefined;
    if (!uiApi?.get) {
      setReady(true);
      return;
    }
    void uiApi.get().then((ui) => {
      if (cancelled || localDirtyRef.current) return;
      const stored = ui?.[viewKey] as ViewMap[K] | undefined;
      if (stored && typeof stored === 'object') {
        const merged = { ...defaultsRef.current, ...stored };
        // Only overwrite local cache if no local cached value existed yet,
        // so synchronous local writes are never clobbered by a stale uiState read.
        if (!cached) {
          setState(merged);
          writeCachedView(viewKey, merged, scope);
        }
      }
      setReady(true);
    }).catch(() => {
      if (!cancelled) setReady(true);
    });
    return () => {
      cancelled = true;
    };
    // defaults are module constants — load once per key/library scope
  }, [viewKey, scope]);

  const update = (patch: Partial<ViewMap[K]> | null | ((prev: ViewMap[K]) => Partial<ViewMap[K]> | null)) => {
    localDirtyRef.current = true;
    setState((prev) => {
      const resolved = typeof patch === 'function' ? patch(prev) : patch;
      if (resolved == null) return prev;
      const next = { ...prev, ...resolved };
      const keys = Object.keys(resolved) as Array<keyof ViewMap[K]>;
      if (keys.every((item) => Object.is(prev[item], next[item]))) return prev;
      writeCachedView(viewKey, next, scope);
      if (typeof window !== 'undefined' && window.mmg?.uiState?.set) {
        void window.mmg.uiState.set({ [viewKey]: next } as Partial<UiState>);
      }
      return next;
    });
  };

  const clear = () => {
    localDirtyRef.current = true;
    const reset = defaultsRef.current;
    setState(reset);
    writeCachedView(viewKey, reset, scope);
    if (typeof window !== 'undefined' && window.mmg?.uiState?.set) {
      void window.mmg.uiState.set({ [viewKey]: reset } as Partial<UiState>);
    }
  };

  return [state, update, clear, ready];
}
