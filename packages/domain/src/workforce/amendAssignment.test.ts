import { describe, expect, it } from 'vitest';
import type { WorkforceSnapshot } from './engine.js';
import {
  amendPendingAssignment,
  findAmendTargetTask,
  parseChatAmendCommand,
} from './amendAssignment.js';

function makeSnapshot(tasks: WorkforceSnapshot['tasks'], executions: WorkforceSnapshot['executions'] = []): WorkforceSnapshot {
  return {
    organizationId: 'ORG-1',
    units: [],
    positions: [],
    employees: [
      { id: 'EMP-1', title: 'Engineer', organizationId: 'ORG-1', positionId: 'POS-1', unitId: 'UNIT-1', status: 'active' },
    ],
    teams: [],
    tasks,
    executions,
    events: [],
    intents: [],
    budgets: [],
    proposals: [],
    decisions: [],
    templates: [],
    authorities: [],
    conversations: [],
  } as unknown as WorkforceSnapshot;
}

describe('amendPendingAssignment', () => {
  it('amends a delegated task in place with the same ID and before/after event payload', () => {
    const snapshot = makeSnapshot([
      {
        id: 'TASK-1',
        title: 'Add button X',
        status: 'todo',
        assignment: { lifecycle: 'delegated', assigneeEmployeeId: 'EMP-1', acceptanceCriteria: 'Button X renders' },
      },
    ]);

    const result = amendPendingAssignment({
      snapshot,
      taskId: 'TASK-1',
      title: 'Add button Y',
      criteria: 'Button Y renders',
      now: '2026-12-04T08:00:00.000Z',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.task.id).toBe('TASK-1');
    expect(result.task.title).toBe('Add button Y');
    expect(result.task.assignment?.acceptanceCriteria).toBe('Button Y renders');
    expect(result.beforeTitle).toBe('Add button X');
    expect(result.afterTitle).toBe('Add button Y');
    expect(result.eventTitle).toContain('Add button X');
    expect(result.eventTitle).toContain('Add button Y');
    expect(JSON.parse(result.eventDetail)).toMatchObject({
      kind: 'assignment_amended',
      taskId: 'TASK-1',
      beforeTitle: 'Add button X',
      afterTitle: 'Add button Y',
      beforeCriteria: 'Button X renders',
      afterCriteria: 'Button Y renders',
    });
  });

  it('amends an accepted task in place', () => {
    const snapshot = makeSnapshot([
      {
        id: 'TASK-2',
        title: 'Add button X',
        status: 'backlog',
        assignment: { lifecycle: 'accepted', assigneeEmployeeId: 'EMP-1' },
      },
    ]);

    const result = amendPendingAssignment({ snapshot, taskId: 'TASK-2', title: 'Add button Y' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.task.id).toBe('TASK-2');
    expect(result.task.title).toBe('Add button Y');
  });

  it('amends a planned Softeng lifecycle in place', () => {
    const snapshot = makeSnapshot([
      {
        id: 'TASK-PLANNED',
        title: 'Add drag-handle reorder',
        status: 'planned',
        assignment: { lifecycle: 'planned', assigneeEmployeeId: 'EMP-1', workKind: 'software' },
      },
    ]);
    const result = amendPendingAssignment({
      snapshot,
      taskId: 'TASK-PLANNED',
      title: 'Add drag-handle reorder (executing pinned)',
      criteria: 'Pin executing at queue head.',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.task.id).toBe('TASK-PLANNED');
    expect(result.task.title).toContain('executing pinned');
  });

  it('refuses amendment while running and offers Stop and amend', () => {
    const snapshot = makeSnapshot([
      {
        id: 'TASK-3',
        title: 'Add button X',
        status: 'in_progress',
        assignment: { lifecycle: 'executing', assigneeEmployeeId: 'EMP-1' },
      },
    ]);

    const result = amendPendingAssignment({ snapshot, taskId: 'TASK-3', title: 'Add button Y' });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('task_running');
    expect(result.offerStopAndAmend).toBe(true);
    expect(result.message).toMatch(/Stop and amend/i);
  });

  it('refuses amendment when a working execution exists even if lifecycle lags', () => {
    const snapshot = makeSnapshot(
      [
        {
          id: 'TASK-4',
          title: 'Add button X',
          status: 'todo',
          assignment: { lifecycle: 'delegated', assigneeEmployeeId: 'EMP-1' },
        },
      ],
      [
        {
          id: 'EXEC-1',
          title: 'Add button X',
          organizationId: 'ORG-1',
          assignmentTaskId: 'TASK-4',
          employeeId: 'EMP-1',
          providerId: 'copilot',
          processState: 'working',
        },
      ],
    );

    const result = amendPendingAssignment({ snapshot, taskId: 'TASK-4', title: 'Add button Y' });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('task_running');
    expect(result.offerStopAndAmend).toBe(true);
  });

  it('refuses amendment after completion or discard', () => {
    const snapshot = makeSnapshot([
      { id: 'TASK-DONE', title: 'Add button X', status: 'done', assignment: { lifecycle: 'completed', assigneeEmployeeId: 'EMP-1' } },
      { id: 'TASK-CANC', title: 'Add button Z', status: 'done', assignment: { lifecycle: 'canceled', assigneeEmployeeId: 'EMP-1' } },
    ]);

    const doneRes = amendPendingAssignment({ snapshot, taskId: 'TASK-DONE', title: 'Add button Y' });
    expect(doneRes.ok).toBe(false);
    if (!doneRes.ok) {
      expect(doneRes.code).toBe('task_terminal');
      expect(doneRes.message).toMatch(/new assignment/i);
    }

    const cancRes = amendPendingAssignment({ snapshot, taskId: 'TASK-CANC', title: 'Add button Y' });
    expect(cancRes.ok).toBe(false);
    if (!cancRes.ok) {
      expect(cancRes.code).toBe('task_terminal');
      expect(cancRes.message).toMatch(/discarded/i);
    }
  });
});

describe('parseChatAmendCommand & findAmendTargetTask', () => {
  it('parses unquoted and quoted chat amend messages', () => {
    expect(parseChatAmendCommand('amend Add button X to Add button Y')).toEqual({
      target: 'Add button X',
      nextText: 'Add button Y',
    });
    expect(parseChatAmendCommand('Amend "Add button X" to "Add button Y"')).toEqual({
      target: 'Add button X',
      nextText: 'Add button Y',
    });
    expect(parseChatAmendCommand('amend assignment Add button X to Add button Y')).toEqual({
      target: 'Add button X',
      nextText: 'Add button Y',
    });
    expect(parseChatAmendCommand('Add button X')).toBeNull();
  });

  it('prefers pending task for the target employee when matching by title', () => {
    const snapshot = makeSnapshot([
      { id: 'TASK-OLD', title: 'Add button X', status: 'done', assignment: { lifecycle: 'completed', assigneeEmployeeId: 'EMP-1' } },
      { id: 'TASK-NEW', title: 'Add button X', status: 'todo', assignment: { lifecycle: 'delegated', assigneeEmployeeId: 'EMP-1' } },
    ]);
    const found = findAmendTargetTask(snapshot, 'EMP-1', 'Add button X');
    expect(found?.id).toBe('TASK-NEW');
  });
});
