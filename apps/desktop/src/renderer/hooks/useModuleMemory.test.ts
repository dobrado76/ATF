import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearFallbackModuleMemory,
  clearModuleMemory,
  patchModuleMemory,
  readModuleMemory,
  resolvePersistedSelection,
  resolvePersistedTab,
  useModuleMemory,
  usePersistedTab,
  writeModuleMemory,
  type StorageLike,
} from './useModuleMemory';
import {
  clearRememberedModuleRoute,
  getRememberedModuleRoute,
  normalizeRememberedRoute,
  phoneModuleIdForRoute,
  recordModuleRoute,
  resolveSidebarNavigationTarget,
} from './routeMemory';
import { normalizePersistedRoute, useAppStore } from '../state/appStore';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

describe('useModuleMemory & shared persistence helpers', () => {
  beforeEach(() => {
    clearFallbackModuleMemory();
    useAppStore.setState({ status: null });
  });

  it('scopes module memory strictly by libraryId with zero cross-library leakage', () => {
    const storage = createMemoryStorage();
    const defaults = { tab: 'workspace', selectedEmployee: '' };

    writeModuleMemory('workforce', { tab: 'organization', selectedEmployee: 'emp-a' }, {
      libraryId: 'lib-alpha',
      storage,
    });
    writeModuleMemory('workforce', { tab: 'work', selectedEmployee: 'emp-b' }, {
      libraryId: 'lib-beta',
      storage,
    });

    expect(readModuleMemory('workforce', defaults, { libraryId: 'lib-alpha', storage })).toEqual({
      tab: 'organization',
      selectedEmployee: 'emp-a',
    });
    expect(readModuleMemory('workforce', defaults, { libraryId: 'lib-beta', storage })).toEqual({
      tab: 'work',
      selectedEmployee: 'emp-b',
    });
    expect(readModuleMemory('workforce', defaults, { libraryId: 'lib-gamma', storage })).toEqual(defaults);

    clearModuleMemory('workforce', { libraryId: 'lib-alpha', storage });
    expect(readModuleMemory('workforce', defaults, { libraryId: 'lib-alpha', storage })).toEqual(defaults);
    expect(readModuleMemory('workforce', defaults, { libraryId: 'lib-beta', storage })).toEqual({
      tab: 'work',
      selectedEmployee: 'emp-b',
    });
  });

  it('restores persisted tab and state synchronously on first paint (zero flash)', () => {
    useAppStore.setState({
      status: {
        open: true,
        libraryId: 'lib-sync',
        name: 'Sync Lib',
        entityCount: 0,
        availability: 'ready',
      } as ReturnType<typeof useAppStore.getState>['status'],
    });
    patchModuleMemory('projects', { tab: 'timeline' }, { tab: 'portfolio' }, { libraryId: 'lib-sync' });
    writeModuleMemory('custom', { selectedId: 'item-42' }, { libraryId: 'lib-sync' });

    function Harness() {
      const [tab] = usePersistedTab('projects', 'tab', ['portfolio', 'board', 'review', 'timeline'] as const, 'portfolio');
      const [mem] = useModuleMemory('custom', { selectedId: '' });
      return createElement('div', null, `${tab}|${mem.selectedId}`);
    }

    const html = renderToStaticMarkup(createElement(Harness));
    expect(html).toContain('timeline|item-42');
  });

  it('does not clobber persisted tab when usePersistedTab and useModuleMemory share a moduleKey', () => {
    useAppStore.setState({
      status: {
        open: true,
        libraryId: 'lib-shared-key',
        name: 'Shared Key Lib',
        entityCount: 0,
        availability: 'ready',
      } as ReturnType<typeof useAppStore.getState>['status'],
    });

    const TABS = ['leads', 'relationships', 'deadlines'] as const;
    let setTabFn!: (next: (typeof TABS)[number]) => void;
    let updateMemFn!: (patch: { selectedId: string }) => void;

    function SharedKeyHarness() {
      const [tab, setTab] = usePersistedTab('businessOperations', 'tab', TABS, 'leads');
      const [mem, updateMem] = useModuleMemory('businessOperations', { selectedId: '' });
      setTabFn = setTab;
      updateMemFn = updateMem;
      return createElement('div', null, `${tab}|${mem.selectedId}`);
    }

    // 1. Initial mount renders defaults
    expect(renderToStaticMarkup(createElement(SharedKeyHarness))).toContain('leads|');

    // 2. User switches tab via usePersistedTab
    setTabFn('relationships');

    // 3. User selects an item via useModuleMemory (same moduleKey!)
    updateMemFn({ selectedId: 'party-7' });

    // 4. Verify storage preserved BOTH tab and selectedId (tab was NOT clobbered)
    expect(
      readModuleMemory('businessOperations', { tab: 'leads', selectedId: '' }, { libraryId: 'lib-shared-key' }),
    ).toEqual({
      tab: 'relationships',
      selectedId: 'party-7',
    });

    // 5. Remount renders both restored values synchronously
    expect(renderToStaticMarkup(createElement(SharedKeyHarness))).toContain('relationships|party-7');
  });

  it('gives explicit deep-link query values precedence over persisted tabs and falls back on stale values', () => {
    const allowed = ['workspace', 'organization', 'institution', 'work', 'dashboard'] as const;

    // Deep-link wins over persisted tab
    expect(
      resolvePersistedTab({
        queryValue: 'work',
        persistedValue: 'organization',
        allowed,
        fallback: 'workspace',
      }),
    ).toBe('work');

    // Valid persisted tab used when no deep-link
    expect(
      resolvePersistedTab({
        queryValue: null,
        persistedValue: 'institution',
        allowed,
        fallback: 'workspace',
      }),
    ).toBe('institution');

    // Stale/unknown persisted tab falls back gracefully
    expect(
      resolvePersistedTab({
        queryValue: 'removed_tab',
        persistedValue: 'legacy_tab',
        allowed,
        fallback: 'workspace',
      }),
    ).toBe('workspace');
  });

  it('resolves entity selections with deep-link precedence, stale-ID fallback, and refresh stability', () => {
    const employees = [{ id: 'emp-1' }, { id: 'emp-2' }, { id: 'emp-3' }];

    // Explicit deep-link takes precedence
    expect(
      resolvePersistedSelection({
        queryId: 'emp-3',
        persistedId: 'emp-2',
        items: employees,
        fallback: 'emp-1',
      }),
    ).toBe('emp-3');

    // Valid persisted selection is preserved (never overwritten on refresh)
    expect(
      resolvePersistedSelection({
        queryId: '',
        persistedId: 'emp-2',
        items: employees,
        fallback: 'emp-1',
      }),
    ).toBe('emp-2');

    // Deleted / stale ID falls back gracefully to fallback (e.g. Chief of Staff) or first item
    expect(
      resolvePersistedSelection({
        queryId: '',
        persistedId: 'emp-deleted',
        items: employees,
        fallback: 'emp-1',
      }),
    ).toBe('emp-1');

    // While items have not loaded yet, keeps persisted ID without clearing it
    expect(
      resolvePersistedSelection({
        queryId: '',
        persistedId: 'emp-2',
        items: [],
        fallback: '',
      }),
    ).toBe('emp-2');
  });
});

describe('routeMemory (Desktop + Phone sidebar/nav route persistence)', () => {
  it('remembers last visited sub-route + query string per module and library', () => {
    const storage = createMemoryStorage();

    recordModuleRoute('desktop', 'ip', '/ip/ip-123', { libraryId: 'lib-1', storage });
    recordModuleRoute('desktop', 'boards', '/boards?projectId=proj-7&sprintId=sp-2', {
      libraryId: 'lib-1',
      storage,
    });
    recordModuleRoute('desktop', 'ip', '/ip/ip-999', { libraryId: 'lib-2', storage });

    expect(getRememberedModuleRoute('desktop', 'ip', '/ip', { libraryId: 'lib-1', storage })).toBe('/ip/ip-123');
    expect(getRememberedModuleRoute('desktop', 'boards', '/boards', { libraryId: 'lib-1', storage })).toBe(
      '/boards?projectId=proj-7&sprintId=sp-2',
    );
    expect(getRememberedModuleRoute('desktop', 'ip', '/ip', { libraryId: 'lib-2', storage })).toBe('/ip/ip-999');
    expect(getRememberedModuleRoute('desktop', 'gantt', '/gantt', { libraryId: 'lib-1', storage })).toBe('/gantt');
  });

  it('skips transient /new creation forms when recording module routes', () => {
    const storage = createMemoryStorage();
    recordModuleRoute('desktop', 'ip', '/ip/ip-42', { libraryId: 'lib-1', storage });
    recordModuleRoute('desktop', 'ip', '/ip/new', { libraryId: 'lib-1', storage });

    expect(getRememberedModuleRoute('desktop', 'ip', '/ip', { libraryId: 'lib-1', storage })).toBe('/ip/ip-42');
  });

  it('returns remembered route when switching modules, and resets to root when clicking the active module', () => {
    const storage = createMemoryStorage();
    recordModuleRoute('desktop', 'tasks', '/tasks/task-55', { libraryId: 'lib-1', storage });

    // Switching from dashboard -> tasks restores /tasks/task-55
    expect(
      resolveSidebarNavigationTarget({
        surface: 'desktop',
        moduleId: 'tasks',
        rootRoute: '/tasks',
        currentModuleId: 'dashboard',
        libraryId: 'lib-1',
        storage,
      }),
    ).toEqual({ target: '/tasks/task-55', reset: false });

    // Clicking already-active tasks resets to /tasks and clears remembered route
    expect(
      resolveSidebarNavigationTarget({
        surface: 'desktop',
        moduleId: 'tasks',
        rootRoute: '/tasks',
        currentModuleId: 'tasks',
        libraryId: 'lib-1',
        storage,
      }),
    ).toEqual({ target: '/tasks', reset: true });

    expect(getRememberedModuleRoute('desktop', 'tasks', '/tasks', { libraryId: 'lib-1', storage })).toBe('/tasks');
  });

  it('supports Phone route-memory and active-tab reset with full parity', () => {
    const storage = createMemoryStorage();

    expect(phoneModuleIdForRoute('/phone')).toBe('chat');
    expect(phoneModuleIdForRoute('/phone/')).toBe('chat');
    expect(phoneModuleIdForRoute('/phone/boards')).toBe('boards');
    expect(phoneModuleIdForRoute('/phone/tasks')).toBe('tasks');

    recordModuleRoute('phone', 'boards', '/phone/boards?projectId=p1', { libraryId: 'lib-1', storage });

    expect(
      resolveSidebarNavigationTarget({
        surface: 'phone',
        moduleId: 'boards',
        rootRoute: '/phone/boards',
        currentModuleId: 'chat',
        libraryId: 'lib-1',
        storage,
      }),
    ).toEqual({ target: '/phone/boards?projectId=p1', reset: false });

    expect(
      resolveSidebarNavigationTarget({
        surface: 'phone',
        moduleId: 'boards',
        rootRoute: '/phone/boards',
        currentModuleId: 'boards',
        libraryId: 'lib-1',
        storage,
      }),
    ).toEqual({ target: '/phone/boards', reset: true });

    clearRememberedModuleRoute('phone', 'boards', { libraryId: 'lib-1', storage });
  });

  it('normalizes routes while preserving query strings and stripping hashes', () => {
    expect(normalizeRememberedRoute('/workforce/', '?tab=organization')).toBe('/workforce?tab=organization');
    expect(normalizePersistedRoute('#/boards/?projectId=p1#section')).toBe('/boards?projectId=p1');
    expect(normalizePersistedRoute('/gantt?sprintId=s1')).toBe('/gantt?sprintId=s1');
  });
});
