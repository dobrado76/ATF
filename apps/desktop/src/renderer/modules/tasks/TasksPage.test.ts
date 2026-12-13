import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { TaskRecordDto } from '../../../shared/contracts';
import { TASK_STATUSES, formatTaskStatusLabel } from '@mmg/domain/tasks/workflow';
import { TaskTable } from './TasksPage';

function makeTask(id: string, overrides: Record<string, unknown> = {}): TaskRecordDto {
  return {
    id,
    path: `tasks/${id}.json`,
    revision: 'rev-1',
    record: {
      id,
      entityType: 'task',
      title: `Task ${id}`,
      status: 'in_progress',
      priority: 'high',
      rank: 0,
      ...overrides,
    },
  };
}

function findElements(
  node: ReactNode,
  predicate: (el: ReactElement<Record<string, unknown>>) => boolean,
  acc: Array<ReactElement<Record<string, unknown>>> = [],
): Array<ReactElement<Record<string, unknown>>> {
  if (Array.isArray(node)) {
    for (const child of node) findElements(child, predicate, acc);
    return acc;
  }
  if (!isValidElement<Record<string, unknown>>(node)) return acc;
  if (predicate(node)) acc.push(node);
  if (node.props && 'children' in node.props) {
    findElements(node.props.children as ReactNode, predicate, acc);
  }
  return acc;
}

describe('TasksPage / TaskTable', () => {
  it('omits the Change status column, renders inline Status select, and omits the redundant Edit button', () => {
    const task = makeTask('task-1', { title: 'Ship clickable rows', status: 'in_progress' });
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(TaskTable, {
          rows: [task],
          orderedTasks: [task],
          selected: new Set<string>(),
          sortColumn: 'rank',
          sortDir: 'asc',
          onSort: vi.fn(),
          onToggle: vi.fn(),
          onTransition: vi.fn(),
          onMove: vi.fn(),
          onEdit: vi.fn(),
          reorderBusy: false,
          onChanged: vi.fn(),
          onRemoved: vi.fn(),
          assigneeLabel: () => 'Engineer',
        }),
      ),
    );

    expect(html).not.toContain('Change status');
    expect(html).not.toContain('Change…');
    expect(html).toContain('data-testid="task-row-task-1"');
    expect(html).toContain('class="task-row"');
    expect(html).toContain('data-testid="task-status-select-task-1"');
    expect(html).toContain('class="task-status-select"');
    // Redundant pencil/Edit button is removed; Archive and Delete remain
    expect(html).not.toContain('aria-label="Edit"');
    expect(html).toContain('aria-label="Archive"');
    expect(html).toContain('aria-label="Delete"');
  });

  it('opens TaskEditorDialog on row click and transitions status inline without triggering row click', () => {
    const task = makeTask('task-2', { title: 'Inline status transition', status: 'planned' });
    const onEdit = vi.fn();
    const onTransition = vi.fn();
    const onToggle = vi.fn();
    const onMove = vi.fn();

    const tree = TaskTable({
      rows: [task],
      orderedTasks: [task, makeTask('task-3', { rank: 10 })],
      selected: new Set(),
      sortColumn: 'rank',
      sortDir: 'asc',
      onSort: vi.fn(),
      onToggle,
      onTransition,
      onMove,
      onEdit,
      reorderBusy: false,
      onChanged: vi.fn(),
      onRemoved: vi.fn(),
      assigneeLabel: () => 'Engineer',
    });

    // 1. Clicking the task row opens TaskEditorDialog via onEdit(id)
    const rows = findElements(tree, (el) => el.props['data-testid'] === 'task-row-task-2');
    expect(rows).toHaveLength(1);
    const rowOnClick = rows[0]!.props.onClick as (() => void) | undefined;
    expect(typeof rowOnClick).toBe('function');
    rowOnClick!();
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledWith('task-2');

    // 2. Clicking and changing the inline Status select stops propagation and calls onTransition without calling onEdit
    onEdit.mockClear();
    const selects = findElements(tree, (el) => el.props['data-testid'] === 'task-status-select-task-2');
    expect(selects).toHaveLength(1);
    const selectEl = selects[0]!;
    expect(selectEl.props.value).toBe('planned');

    const stopProp = vi.fn();
    (selectEl.props.onClick as (e: { stopPropagation: () => void }) => void)({ stopPropagation: stopProp });
    expect(stopProp).toHaveBeenCalledTimes(1);

    (selectEl.props.onChange as (e: { target: { value: string } }) => void)({ target: { value: 'completed' } });
    expect(onTransition).toHaveBeenCalledTimes(1);
    expect(onTransition).toHaveBeenCalledWith('task-2', 'completed');
    expect(onEdit).not.toHaveBeenCalled();

    // 3. Reorder button click stops propagation and does not call onEdit
    const moveDownBtns = findElements(tree, (el) => el.props['aria-label'] === 'Move down');
    expect(moveDownBtns).toHaveLength(1);
    const moveStopProp = vi.fn();
    (moveDownBtns[0]!.props.onClick as (e: { stopPropagation: () => void }) => void)({
      stopPropagation: moveStopProp,
    });
    expect(moveStopProp).toHaveBeenCalledTimes(1);
    expect(onMove).toHaveBeenCalledWith('task-2', 1);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('styles clickable task rows with pointer cursor and hover highlight, and inline status select with dark-theme tokens', () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const css = readFileSync(path.join(dir, '../../styles/app.css'), 'utf8');

    expect(css).toMatch(/\.task-table\s+tbody\s+tr\.task-row\s*\{[^}]*cursor:\s*pointer/);
    expect(css).toMatch(/\.task-table\s+tbody\s+tr\.task-row:hover\s*\{[^}]*background:/);
    expect(css).toMatch(/\.task-table\s+\.task-status-select\s*\{[^}]*var\(--color-surface\)/);
  });

  it('collapses Completed by default (no rows) while active groups stay expanded, and toggle expands Completed', () => {
    const active = makeTask('active-1', { title: 'Ship feature', status: 'in_progress', rank: 0 });
    const done = makeTask('done-1', { title: 'Finished work', status: 'completed', rank: 10 });
    const onToggleGroupCollapsed = vi.fn();
    const collapsedStatusIds = ['completed', 'rejected', 'cancelled', 'archived'];

    const htmlCollapsed = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(TaskTable, {
          rows: [active, done],
          groups: [
            { id: 'in_progress', label: 'In progress', rows: [active] },
            { id: 'completed', label: 'Completed', rows: [done] },
          ],
          collapsedStatusIds,
          onToggleGroupCollapsed,
          orderedTasks: [active, done],
          selected: new Set<string>(),
          sortColumn: 'rank',
          sortDir: 'asc',
          onSort: vi.fn(),
          onToggle: vi.fn(),
          onTransition: vi.fn(),
          onMove: vi.fn(),
          onEdit: vi.fn(),
          reorderBusy: false,
          onChanged: vi.fn(),
          onRemoved: vi.fn(),
          assigneeLabel: () => 'Engineer',
        }),
      ),
    );

    expect(htmlCollapsed).toContain('data-testid="task-group-toggle-completed"');
    expect(htmlCollapsed).toContain('aria-expanded="false"');
    expect(htmlCollapsed).toContain('Completed');
    expect(htmlCollapsed).toContain('(1)');
    expect(htmlCollapsed).toContain('data-testid="task-row-active-1"');
    expect(htmlCollapsed).not.toContain('data-testid="task-row-done-1"');

    const tree = TaskTable({
      rows: [active, done],
      groups: [
        { id: 'in_progress', label: 'In progress', rows: [active] },
        { id: 'completed', label: 'Completed', rows: [done] },
      ],
      collapsedStatusIds,
      onToggleGroupCollapsed,
      orderedTasks: [active, done],
      selected: new Set(),
      sortColumn: 'rank',
      sortDir: 'asc',
      onSort: vi.fn(),
      onToggle: vi.fn(),
      onTransition: vi.fn(),
      onMove: vi.fn(),
      onEdit: vi.fn(),
      reorderBusy: false,
      onChanged: vi.fn(),
      onRemoved: vi.fn(),
      assigneeLabel: () => 'Engineer',
    });
    const toggles = findElements(tree, (el) => el.props['data-testid'] === 'task-group-toggle-completed');
    expect(toggles).toHaveLength(1);
    (toggles[0]!.props.onClick as () => void)();
    expect(onToggleGroupCollapsed).toHaveBeenCalledWith('completed');

    const htmlExpanded = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(TaskTable, {
          rows: [active, done],
          groups: [
            { id: 'in_progress', label: 'In progress', rows: [active] },
            { id: 'completed', label: 'Completed', rows: [done] },
          ],
          collapsedStatusIds: collapsedStatusIds.filter((id) => id !== 'completed'),
          onToggleGroupCollapsed,
          orderedTasks: [active, done],
          selected: new Set<string>(),
          sortColumn: 'rank',
          sortDir: 'asc',
          onSort: vi.fn(),
          onToggle: vi.fn(),
          onTransition: vi.fn(),
          onMove: vi.fn(),
          onEdit: vi.fn(),
          reorderBusy: false,
          onChanged: vi.fn(),
          onRemoved: vi.fn(),
          assigneeLabel: () => 'Engineer',
        }),
      ),
    );
    expect(htmlExpanded).toContain('data-testid="task-row-done-1"');
    expect(htmlExpanded).toContain('aria-expanded="true"');
  });

  it('uses the shared canonical TASK_STATUSES and formatTaskStatusLabel for Desktop row status selects (parity with Phone)', () => {
    const task = makeTask('task-legacy-done', { title: 'Legacy done task', status: 'done' });
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(TaskTable, {
          rows: [task],
          orderedTasks: [task],
          selected: new Set<string>(),
          sortColumn: 'rank',
          sortDir: 'asc',
          onSort: vi.fn(),
          onToggle: vi.fn(),
          onTransition: vi.fn(),
          onMove: vi.fn(),
          onEdit: vi.fn(),
          reorderBusy: false,
          onChanged: vi.fn(),
          onRemoved: vi.fn(),
          assigneeLabel: () => 'Engineer',
        }),
      ),
    );
    for (const status of TASK_STATUSES) {
      const label = formatTaskStatusLabel(status);
      expect(html).toContain(
        status === 'completed'
          ? `<option value="completed" selected="">${label}</option>`
          : `<option value="${status}">${label}</option>`,
      );
    }
    expect(html).not.toContain('>Done<');
  });
});
