import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { TaskRecordDto } from '../../shared/contracts';
import {
  BOARD_HIDE_COMPLETED_STORAGE_KEY,
  writeBoardHideCompleted,
} from '../modules/boards/boardPrefs';
import { PhoneBoards } from './PhoneBoards';

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => [...store.keys()][index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
  return storage;
}

function makeTask(id: string, status: string, extra: Record<string, unknown> = {}): TaskRecordDto {
  return {
    id,
    path: `tasks/${id}.json`,
    revision: 'rev-1',
    record: {
      id,
      entityType: 'task',
      title: `Task ${id}`,
      status,
      priority: 'medium',
      ...extra,
    },
  };
}

const SAMPLE_TASKS: TaskRecordDto[] = [
  makeTask('p-1', 'in_progress', { title: 'Active mobile card' }),
  ...Array.from({ length: 17 }, (_, i) =>
    makeTask(`pdone-${String(i + 1).padStart(2, '0')}`, 'completed', {
      title: `Done ${i + 1}`,
      completedAt: `2026-12-${String(i + 1).padStart(2, '0')}T10:00:00.000Z`,
    }),
  ),
];

function renderPhoneBoards(tasks: TaskRecordDto[] = SAMPLE_TASKS) {
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: ['/phone/boards'] },
      createElement(PhoneBoards, { initialTasks: tasks }),
    ),
  );
}

describe('PhoneBoards — Completed column toggle', () => {
  const originalStorage = globalThis.localStorage;

  beforeEach(() => {
    installMemoryLocalStorage();
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: originalStorage,
      configurable: true,
      writable: true,
    });
  });

  it('shows the Completed column with cap controls and Tasks link by default', () => {
    const html = renderPhoneBoards();
    expect(html).toContain('data-testid="phone-board-toggle-completed"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('title="Hide Completed column"');
    expect(html).toContain('data-testid="phone-board-column-completed"');
    expect(html).toContain('data-testid="phone-board-completed-expand"');
    expect(html).toContain('View all in Tasks');
  });

  it('hides the Completed column across remount when persisted while keeping Completed in card status select', () => {
    writeBoardHideCompleted(true);
    expect(globalThis.localStorage.getItem(BOARD_HIDE_COMPLETED_STORAGE_KEY)).toBe('1');

    const hiddenHtml = renderPhoneBoards();
    expect(hiddenHtml).toContain('data-testid="phone-board-toggle-completed"');
    expect(hiddenHtml).toContain('aria-pressed="true"');
    expect(hiddenHtml).toContain('title="Show Completed column"');
    expect(hiddenHtml).toContain('data-testid="phone-board-column-in_progress"');
    expect(hiddenHtml).not.toContain('data-testid="phone-board-column-completed"');
    expect(hiddenHtml).not.toContain('data-testid="phone-board-jump-completed"');
    // Card status select still includes Completed so mobile users can mark tasks done
    expect(hiddenHtml).toContain('<option value="completed">Completed</option>');

    // Toggle back on and remount
    writeBoardHideCompleted(false);
    const restoredHtml = renderPhoneBoards();
    expect(restoredHtml).toContain('aria-pressed="false"');
    expect(restoredHtml).toContain('data-testid="phone-board-column-completed"');
    expect(restoredHtml).toContain('data-testid="phone-board-jump-completed"');
  });
});

describe('PhoneBoards — Compact mobile layout & cards', () => {
  const originalStorage = globalThis.localStorage;

  beforeEach(() => {
    installMemoryLocalStorage();
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: originalStorage,
      configurable: true,
      writable: true,
    });
  });

  it('uses compact phone-screen header without redundant Board heading or kf-toolbar wrapper', () => {
    const html = renderPhoneBoards();
    expect(html).toContain('class="phone-screen phone-boards" data-testid="phone-boards"');
    expect(html).not.toContain('phone-page-head');
    expect(html).not.toContain('<h1>Board</h1>');
    expect(html).not.toContain('class="kf-toolbar"');

    // Single compact toolbar combines navigation, Completed toggle, and Refresh
    const toolbarMatch = html.match(/data-testid="phone-board-toolbar"[\s\S]*?data-testid="phone-board-filters"/);
    expect(toolbarMatch).not.toBeNull();
    const toolbarHtml = toolbarMatch?.[0] ?? '';
    expect(toolbarHtml).toContain('aria-label="Open Gantt with same filters"');
    expect(toolbarHtml).toContain('aria-label="Open Sprints"');
    expect(toolbarHtml).toContain('aria-label="Open Agenda with same filters"');
    expect(toolbarHtml).toContain('data-testid="phone-board-toggle-completed"');
    expect(toolbarHtml).toContain('aria-label="Refresh Board"');

    // Slim 2-column filters and column jump pills with counts
    expect(html).toContain('data-testid="phone-board-project-filter"');
    expect(html).toContain('data-testid="phone-board-sprint-filter"');
    expect(html).toContain('data-testid="phone-board-jump-bar"');
    expect(html).toContain('data-testid="phone-board-jump-in_progress"');
    expect(html).toContain('<span>In progress</span><span class="phone-board-jump-count">(1)</span>');
    expect(html).toContain('<span>Completed</span><span class="phone-board-jump-count">(17)</span>');
  });

  it('omits empty card meta placeholder and renders tappable card titles', () => {
    const tasks: TaskRecordDto[] = [
      makeTask('no-meta', 'inbox', { title: 'Bare task', priority: '', dueAt: '' }),
      makeTask('due-only', 'inbox', { title: 'Due only task', priority: undefined, dueAt: '2026-12-20T00:00:00.000Z' }),
      makeTask('full-meta', 'inbox', { title: 'Full meta task', priority: 'high', dueAt: '2026-12-25T00:00:00.000Z' }),
    ];
    const html = renderPhoneBoards(tasks);

    const noMetaCard = html.match(/data-testid="phone-board-card-no-meta"[\s\S]*?<\/article>/)?.[0] ?? '';
    expect(noMetaCard).toContain('<button type="button" class="phone-board-card-title">Bare task</button>');
    expect(noMetaCard).not.toContain('phone-board-card-meta');

    const dueOnlyCard = html.match(/data-testid="phone-board-card-due-only"[\s\S]*?<\/article>/)?.[0] ?? '';
    expect(dueOnlyCard).toContain('<div class="phone-board-card-meta">due 2026-12-20</div>');
    expect(dueOnlyCard).not.toContain('— · due');

    const fullMetaCard = html.match(/data-testid="phone-board-card-full-meta"[\s\S]*?<\/article>/)?.[0] ?? '';
    expect(fullMetaCard).toContain('<div class="phone-board-card-meta">High · due 2026-12-25</div>');
  });

  it('styles phone board columns with flex-start alignment and mandatory horizontal snap', () => {
    const css = fs.readFileSync(
      path.resolve(process.cwd(), 'apps/desktop/src/renderer/styles/app.css'),
      'utf8',
    );
    expect(css).toMatch(/\.phone-board-columns\s*\{[^}]*align-items:\s*flex-start[^}]*scroll-snap-type:\s*x mandatory/s);
    expect(css).toMatch(/\.phone-board-column\s*\{[^}]*flex:\s*0 0 min\(82vw,\s*300px\)[^}]*scroll-snap-align:\s*start/s);
  });
});
