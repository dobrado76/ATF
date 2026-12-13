import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  formatTaskStatusLabel,
} from '@mmg/domain/tasks/workflow';
import { clearFallbackModuleMemory } from '../hooks/useModuleMemory';
import { PHONE_CACHE_TASKS, writePhoneCache } from './phoneCache';
import { PhoneTasks } from './PhoneTasks';
import {
  DEFAULT_PHONE_TASKS_TAB,
  PHONE_TASKS_STATUS_FILTER_OPTIONS,
  isClosedTaskStatus,
  nextPhoneTaskSelection,
  normalizePhoneTasksFilter,
  phoneTaskMatchesTab,
  resolvePhoneTaskSelectedId,
} from './phoneTasksFilter';

describe('phoneTasksFilter', () => {
  beforeEach(() => {
    clearFallbackModuleMemory();
  });

  it('defaults to Active so completed history is not the initial scroll', () => {
    expect(DEFAULT_PHONE_TASKS_TAB).toBe('active');
    expect(phoneTaskMatchesTab('completed', DEFAULT_PHONE_TASKS_TAB)).toBe(false);
    expect(phoneTaskMatchesTab('cancelled', DEFAULT_PHONE_TASKS_TAB)).toBe(false);
    expect(phoneTaskMatchesTab('rejected', DEFAULT_PHONE_TASKS_TAB)).toBe(false);
    expect(phoneTaskMatchesTab('in_progress', DEFAULT_PHONE_TASKS_TAB)).toBe(true);
    expect(phoneTaskMatchesTab('backlog', DEFAULT_PHONE_TASKS_TAB)).toBe(true);
    expect(phoneTaskMatchesTab('planned', DEFAULT_PHONE_TASKS_TAB)).toBe(true);
  });

  it('matches Planned, Completed (including legacy done), and All filters', () => {
    expect(phoneTaskMatchesTab('planned', 'planned')).toBe(true);
    expect(phoneTaskMatchesTab('in_progress', 'planned')).toBe(false);
    expect(phoneTaskMatchesTab('completed', 'completed')).toBe(true);
    expect(phoneTaskMatchesTab('done', 'completed')).toBe(true);
    expect(phoneTaskMatchesTab('in_progress', 'completed')).toBe(false);
    expect(phoneTaskMatchesTab('completed', 'all')).toBe(true);
  });

  it('treats closed statuses and legacy aliases as closed', () => {
    expect(isClosedTaskStatus('completed')).toBe(true);
    expect(isClosedTaskStatus('done')).toBe(true);
    expect(isClosedTaskStatus('rejected')).toBe(true);
    expect(isClosedTaskStatus('archived')).toBe(true);
    expect(isClosedTaskStatus('canceled')).toBe(true);
    expect(isClosedTaskStatus('cancelled')).toBe(true);
    expect(isClosedTaskStatus('planned')).toBe(false);
    expect(isClosedTaskStatus('in_progress')).toBe(false);
  });

  it('exposes Active, All, and every canonical status with identical Desktop labels (no Done/Complete drift)', () => {
    expect(PHONE_TASKS_STATUS_FILTER_OPTIONS.map((o) => o.id)).toEqual([
      'active',
      'all',
      ...TASK_STATUSES,
    ]);
    const canonicalOptions = PHONE_TASKS_STATUS_FILTER_OPTIONS.slice(2);
    expect(canonicalOptions.map((o) => o.label)).toEqual(
      TASK_STATUSES.map((s) => formatTaskStatusLabel(s)),
    );
    expect(canonicalOptions.find((o) => o.id === 'planned')?.label).toBe('Planned');
    expect(canonicalOptions.find((o) => o.id === 'completed')?.label).toBe('Completed');
    expect(canonicalOptions.some((o) => o.label === 'Done' || o.label === 'Complete')).toBe(false);
  });

  it('normalizes persisted filter values including legacy done', () => {
    expect(normalizePhoneTasksFilter('active')).toBe('active');
    expect(normalizePhoneTasksFilter('all')).toBe('all');
    expect(normalizePhoneTasksFilter('planned')).toBe('planned');
    expect(normalizePhoneTasksFilter('done')).toBe('completed');
    expect(normalizePhoneTasksFilter('canceled')).toBe('cancelled');
    expect(normalizePhoneTasksFilter('unknown-status')).toBe('active');
    expect(normalizePhoneTasksFilter(null)).toBe('active');
  });

  it('resolves single-click Back (closeDetail) immediately even while ?taskId= has not flushed yet', () => {
    // 1. Opened via deep link ?taskId=t-42
    expect(
      resolvePhoneTaskSelectedId({
        deepTaskId: 't-42',
        consumedDeepTaskId: null,
        memorySelectedId: null,
      }),
    ).toBe('t-42');

    // 2. Single click on "← Tasks" calls closeDetail -> nextPhoneTaskSelection('t-42', null)
    const afterClose = nextPhoneTaskSelection('t-42', null);
    expect(afterClose).toEqual({ consumedDeepTaskId: 't-42', memorySelectedId: null });

    // Even BEFORE React Router finishes removing ?taskId=t-42 from searchParams,
    // selectedId resolves to null on the very first render (no double-click, no flash).
    expect(
      resolvePhoneTaskSelectedId({
        deepTaskId: 't-42',
        consumedDeepTaskId: afterClose.consumedDeepTaskId,
        memorySelectedId: afterClose.memorySelectedId,
      }),
    ).toBeNull();

    // 3. After React Router flushes ?taskId= removal, selectedId stays null.
    expect(
      resolvePhoneTaskSelectedId({
        deepTaskId: '',
        consumedDeepTaskId: '',
        memorySelectedId: null,
      }),
    ).toBeNull();

    // 4. Opened from list (openDetail) -> sets memory + URL -> single click closeDetail returns null immediately.
    const afterOpen = nextPhoneTaskSelection('', 't-99');
    expect(afterOpen).toEqual({ consumedDeepTaskId: 't-99', memorySelectedId: 't-99' });
    expect(
      resolvePhoneTaskSelectedId({
        deepTaskId: 't-99',
        consumedDeepTaskId: afterOpen.consumedDeepTaskId,
        memorySelectedId: afterOpen.memorySelectedId,
      }),
    ).toBe('t-99');

    const afterListClose = nextPhoneTaskSelection('t-99', null);
    expect(
      resolvePhoneTaskSelectedId({
        deepTaskId: 't-99',
        consumedDeepTaskId: afterListClose.consumedDeepTaskId,
        memorySelectedId: afterListClose.memorySelectedId,
      }),
    ).toBeNull();
  });

  it('renders PhoneTasks list status dropdown and detail status select with canonical labels matching Desktop', () => {
    writePhoneCache(PHONE_CACHE_TASKS, [
      { id: 'task-planned', title: 'Plan Q3 roadmap', status: 'planned', priority: 'medium' },
      { id: 'task-done', title: 'Legacy completed', status: 'done', priority: 'low' },
    ]);

    const listHtml = renderToStaticMarkup(
      createElement(MemoryRouter, { initialEntries: ['/phone/tasks'] }, createElement(PhoneTasks)),
    );
    expect(listHtml).toContain('data-testid="phone-tasks-status-select"');
    expect(listHtml).toContain('aria-label="Task status filter"');
    expect(listHtml).not.toContain('phone-filter-strip');
    expect(listHtml).toContain('<option value="active" selected="">Active</option>');
    expect(listHtml).toContain('<option value="all">All</option>');
    for (const status of TASK_STATUSES) {
      expect(listHtml).toContain(`<option value="${status}">${TASK_STATUS_LABELS[status]}</option>`);
    }
    expect(listHtml).not.toContain('>Done<');
    expect(listHtml).toContain('Plan Q3 roadmap');

    const detailHtml = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/phone/tasks?taskId=task-planned'] },
        createElement(PhoneTasks),
      ),
    );
    expect(detailHtml).toContain('data-testid="phone-task-detail"');
    expect(detailHtml).toContain('data-testid="phone-tasks-back-btn"');
    expect(detailHtml).toContain('data-testid="phone-task-detail-status-select"');
    for (const status of TASK_STATUSES) {
      expect(detailHtml).toContain(
        status === 'planned'
          ? `<option value="planned" selected="">Planned</option>`
          : `<option value="${status}">${TASK_STATUS_LABELS[status]}</option>`,
      );
    }
  });
});
