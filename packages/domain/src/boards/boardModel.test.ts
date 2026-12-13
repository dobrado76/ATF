import { describe, expect, it } from 'vitest';
import {
  BOARD_COLUMNS,
  DEFAULT_BOARD_COMPLETED_CAP,
  boardWipBadge,
  capBoardColumnTasks,
  groupTasksByBoardColumn,
  phoneBoardDeepLink,
  sortCompletedTasksMostRecentFirst,
  visibleBoardColumns,
} from './boardModel.js';

function task(id: string, status: string, extra: Record<string, unknown> = {}) {
  return { id, record: { status, title: id, ...extra } };
}

describe('boardModel', () => {
  it('exposes workflow columns without closed archive lanes', () => {
    expect(BOARD_COLUMNS).toContain('inbox');
    expect(BOARD_COLUMNS).toContain('in_progress');
    expect(BOARD_COLUMNS).toContain('completed');
    expect(BOARD_COLUMNS).not.toContain('archived');
    expect(BOARD_COLUMNS).not.toContain('cancelled');
  });

  it('groups fixture tasks into columns with project/sprint scope', () => {
    const tasks = [
      task('a', 'inbox', { projectId: 'p1', sprintId: 's1' }),
      task('b', 'in_progress', { projectId: 'p1', sprintId: 's1' }),
      task('c', 'in_progress', { projectId: 'p2', sprintId: 's1' }),
      task('d', 'completed', { projectId: 'p1' }),
    ];
    const groups = groupTasksByBoardColumn(tasks, { projectId: 'p1', sprintId: 's1' });
    expect(groups.inbox.map((t) => t.id)).toEqual(['a']);
    expect(groups.in_progress.map((t) => t.id)).toEqual(['b']);
    expect(groups.completed).toEqual([]);
  });

  it('builds advisory WIP badges', () => {
    expect(boardWipBadge(2, 'in_progress')).toEqual({
      label: '2/3 WIP',
      overLimit: false,
      title: '2 tasks · advisory WIP limit 3',
    });
    expect(boardWipBadge(4, 'in_progress').overLimit).toBe(true);
    expect(boardWipBadge(1, 'inbox').label).toBe('1');
  });

  it('builds Phone Board deep links', () => {
    expect(phoneBoardDeepLink()).toBe('/phone/boards');
    expect(phoneBoardDeepLink({ projectId: 'p1', sprintId: 's1' })).toBe(
      '/phone/boards?projectId=p1&sprintId=s1',
    );
  });

  it('caps the Completed column to the most recently completed tasks by default', () => {
    const completed = Array.from({ length: 20 }, (_, i) =>
      task(`c-${String(i + 1).padStart(2, '0')}`, 'completed', {
        completedAt: `2026-11-${String(i + 1).padStart(2, '0')}T12:00:00.000Z`,
      }),
    );
    const capped = capBoardColumnTasks(completed, 'completed');
    expect(capped.visible).toHaveLength(DEFAULT_BOARD_COMPLETED_CAP);
    expect(capped.hiddenCount).toBe(5);
    expect(capped.totalCount).toBe(20);
    expect(capped.isCapped).toBe(true);
    // Most recently completed first
    expect(capped.visible[0]?.id).toBe('c-20');
    expect(capped.visible[14]?.id).toBe('c-06');

    const expanded = capBoardColumnTasks(completed, 'completed', { showAllCompleted: true });
    expect(expanded.visible).toHaveLength(20);
    expect(expanded.isCapped).toBe(false);
    expect(expanded.visible[0]?.id).toBe('c-20');

    // Non-completed columns pass through uncapped
    const inProgress = completed.map((t) => task(t.id, 'in_progress'));
    const uncapped = capBoardColumnTasks(inProgress, 'in_progress');
    expect(uncapped.visible).toHaveLength(20);
    expect(uncapped.isCapped).toBe(false);

    expect(sortCompletedTasksMostRecentFirst([completed[0]!, completed[19]!]).map((t) => t.id)).toEqual([
      'c-20',
      'c-01',
    ]);
  });

  it('omits Completed column when hideCompleted is enabled', () => {
    expect(visibleBoardColumns()).toEqual(BOARD_COLUMNS);
    expect(visibleBoardColumns({ hideCompleted: false })).toEqual(BOARD_COLUMNS);
    const hidden = visibleBoardColumns({ hideCompleted: true });
    expect(hidden).not.toContain('completed');
    expect(hidden).toContain('inbox');
    expect(hidden).toContain('in_progress');
    expect(hidden.length).toBe(BOARD_COLUMNS.length - 1);
  });
});
