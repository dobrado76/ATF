import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { TaskRecordDto } from '../../../shared/contracts';
import { BoardsPage } from './BoardsPage';
import {
  BOARD_HIDE_COMPLETED_STORAGE_KEY,
  readBoardHideCompleted,
  writeBoardHideCompleted,
} from './boardPrefs';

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
  makeTask('t-1', 'in_progress', { title: 'Active card' }),
  ...Array.from({ length: 17 }, (_, i) =>
    makeTask(`done-${String(i + 1).padStart(2, '0')}`, 'completed', {
      title: `Done ${i + 1}`,
      completedAt: `2026-12-${String(i + 1).padStart(2, '0')}T10:00:00.000Z`,
    }),
  ),
];

function renderBoards(props?: { initialTasks?: TaskRecordDto[]; initialDragId?: string | null }) {
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: ['/boards'] },
      createElement(BoardsPage, { initialTasks: SAMPLE_TASKS, ...props }),
    ),
  );
}

describe('BoardsPage — Completed column toggle', () => {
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
    const html = renderBoards();
    expect(html).toContain('data-testid="board-toggle-completed"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('title="Hide Completed column"');
    expect(html).toContain('data-testid="board-column-completed"');
    expect(html).toContain('data-testid="board-completed-expand"');
    expect(html).toContain('View all in Tasks');
    expect(html).not.toContain('data-testid="board-completed-drop-rail"');
  });

  it('hides the Completed column across remount when persisted and restores when toggled back on', () => {
    writeBoardHideCompleted(true);
    expect(globalThis.localStorage.getItem(BOARD_HIDE_COMPLETED_STORAGE_KEY)).toBe('1');
    expect(readBoardHideCompleted()).toBe(true);

    // Remount reads persisted hidden state
    const hiddenHtml = renderBoards();
    expect(hiddenHtml).toContain('data-testid="board-toggle-completed"');
    expect(hiddenHtml).toContain('aria-pressed="true"');
    expect(hiddenHtml).toContain('title="Show Completed column"');
    expect(hiddenHtml).toContain('data-testid="board-column-in_progress"');
    expect(hiddenHtml).not.toContain('data-testid="board-column-completed"');
    // Idle view stays uncluttered — no drop-rail unless dragging
    expect(hiddenHtml).not.toContain('data-testid="board-completed-drop-rail"');

    // Toggle back on and remount
    writeBoardHideCompleted(false);
    const restoredHtml = renderBoards();
    expect(restoredHtml).toContain('aria-pressed="false"');
    expect(restoredHtml).toContain('data-testid="board-column-completed"');
  });

  it('renders a slim Drop to Complete rail while dragging a card when Completed is hidden', () => {
    writeBoardHideCompleted(true);
    const draggingHtml = renderBoards({ initialDragId: 't-1' });
    expect(draggingHtml).not.toContain('data-testid="board-column-completed"');
    expect(draggingHtml).toContain('data-testid="board-completed-drop-rail"');
    expect(draggingHtml).toContain('Drop to Complete');
  });
});
