import { describe, expect, it } from 'vitest';
import { DEFAULT_TASKS_VIEW } from '../../hooks/usePersistedView';
import {
  DEFAULT_COLLAPSED_TASK_STATUS_IDS,
  isTaskStatusGroupCollapsed,
  toggleCollapsedStatus,
} from './taskGroupCollapse';

describe('taskGroupCollapse', () => {
  it('defaults terminal/history statuses collapsed and active statuses expanded', () => {
    expect(DEFAULT_COLLAPSED_TASK_STATUS_IDS).toEqual([
      'completed',
      'rejected',
      'cancelled',
      'archived',
    ]);
    expect(DEFAULT_TASKS_VIEW.collapsedStatusIds).toEqual([...DEFAULT_COLLAPSED_TASK_STATUS_IDS]);

    for (const status of DEFAULT_COLLAPSED_TASK_STATUS_IDS) {
      expect(isTaskStatusGroupCollapsed(DEFAULT_TASKS_VIEW.collapsedStatusIds, status)).toBe(true);
    }
    for (const status of ['inbox', 'backlog', 'planned', 'in_progress', 'blocked', 'scheduled', 'founder_review']) {
      expect(isTaskStatusGroupCollapsed(DEFAULT_TASKS_VIEW.collapsedStatusIds, status)).toBe(false);
    }
  });

  it('toggles collapsed status ids for persistence round-trip', () => {
    const afterExpand = toggleCollapsedStatus(DEFAULT_TASKS_VIEW.collapsedStatusIds, 'completed');
    expect(afterExpand).not.toContain('completed');
    expect(isTaskStatusGroupCollapsed(afterExpand, 'completed')).toBe(false);

    const afterCollapse = toggleCollapsedStatus(afterExpand, 'completed');
    expect(afterCollapse).toContain('completed');
    expect(isTaskStatusGroupCollapsed(afterCollapse, 'completed')).toBe(true);

    // Active group can be collapsed then restored
    const collapsedBacklog = toggleCollapsedStatus(afterCollapse, 'backlog');
    expect(collapsedBacklog).toContain('backlog');
    expect(toggleCollapsedStatus(collapsedBacklog, 'backlog')).not.toContain('backlog');
  });

  it('shows a status band when the status filter is locked to that status', () => {
    expect(
      isTaskStatusGroupCollapsed(DEFAULT_TASKS_VIEW.collapsedStatusIds, 'completed', 'completed'),
    ).toBe(false);
    expect(
      isTaskStatusGroupCollapsed(DEFAULT_TASKS_VIEW.collapsedStatusIds, 'completed', 'backlog'),
    ).toBe(true);
  });
});
