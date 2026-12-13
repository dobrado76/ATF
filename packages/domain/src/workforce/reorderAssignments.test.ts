import { describe, expect, it } from 'vitest';
import { assignmentQueueBand, clampOrderedTaskIdsToBands } from './assignmentQueueBands.js';
import type { WorkforceTask } from './engine.js';
import { nextAssignmentQueueOrder } from './engine.js';
import {
  executingAssignmentIds,
  reorderAssignments,
  sortEngineerQueueByOrder,
} from './reorderAssignments.js';

function task(
  id: string,
  title: string,
  assigneeEmployeeId: string,
  extras?: Partial<WorkforceTask> & { lifecycle?: string; queueOrder?: number },
): WorkforceTask {
  const { lifecycle = 'accepted', queueOrder, ...rest } = extras ?? {};
  return {
    id,
    title,
    status: 'backlog',
    ...rest,
    assignment: {
      lifecycle,
      assigneeEmployeeId,
      ...(typeof queueOrder === 'number' ? { queueOrder } : {}),
    },
  };
}

describe('assignmentQueueBand', () => {
  it('classifies executing, active, and failed', () => {
    expect(assignmentQueueBand({ id: 'a', lifecycle: 'executing' })).toBe(0);
    expect(assignmentQueueBand({ id: 'a', runningTaskIds: ['a'] })).toBe(0);
    expect(assignmentQueueBand({ id: 'a', lifecycle: 'accepted' })).toBe(1);
    expect(assignmentQueueBand({ id: 'a', lifecycle: 'awaiting_review' })).toBe(1);
    expect(assignmentQueueBand({ id: 'a', lifecycle: 'failed' })).toBe(2);
    expect(assignmentQueueBand({ id: 'a', status: 'failed' })).toBe(2);
  });
});

describe('nextAssignmentQueueOrder', () => {
  it('starts at 0 when the employee has no open active assignments', () => {
    expect(nextAssignmentQueueOrder([], 'eng')).toBe(0);
    expect(nextAssignmentQueueOrder([
      task('done', 'Done', 'eng', { lifecycle: 'completed', queueOrder: 9 }),
    ], 'eng')).toBe(0);
  });

  it('appends after the current max among active-band items only', () => {
    const tasks = [
      task('a', 'Alpha', 'eng', { queueOrder: 0 }),
      task('b', 'Bravo', 'eng', { lifecycle: 'executing', queueOrder: 1 }),
      task('c', 'Charlie', 'eng', { lifecycle: 'awaiting_review', queueOrder: 2 }),
      task('fail', 'Failed', 'eng', { lifecycle: 'failed', queueOrder: 99 }),
      task('other', 'Other', 'cos', { queueOrder: 99 }),
    ];
    // Active band max is 2 (Charlie); executing and failed are excluded.
    expect(nextAssignmentQueueOrder(tasks, 'eng')).toBe(3);
  });

  it('places Resume from Failed at the next active-band slot', () => {
    const tasks = [
      task('exec', 'Executing', 'eng', { lifecycle: 'executing', queueOrder: 0 }),
      task('active', 'Active', 'eng', { queueOrder: 1 }),
      task('fail', 'Failed', 'eng', { lifecycle: 'failed', queueOrder: 0 }),
    ];
    const resumedOrder = nextAssignmentQueueOrder(
      tasks.filter((item) => item.id !== 'fail'),
      'eng',
    );
    expect(resumedOrder).toBe(2);
    const afterResume = tasks.map((item) => {
      if (item.id !== 'fail' || !item.assignment) return item;
      return {
        ...item,
        status: 'backlog',
        assignment: { ...item.assignment, lifecycle: 'accepted' as const, queueOrder: resumedOrder },
      };
    });
    const bands = afterResume
      .filter((item) => item.assignment?.assigneeEmployeeId === 'eng')
      .sort((a, b) => {
        const bandA = assignmentQueueBand({
          id: a.id,
          status: a.status,
          lifecycle: a.assignment?.lifecycle,
        });
        const bandB = assignmentQueueBand({
          id: b.id,
          status: b.status,
          lifecycle: b.assignment?.lifecycle,
        });
        return bandA - bandB || (a.assignment?.queueOrder ?? 0) - (b.assignment?.queueOrder ?? 0);
      })
      .map((item) => item.id);
    expect(bands).toEqual(['exec', 'active', 'fail']);
  });
});

describe('reorderAssignments', () => {
  it('writes dense queueOrder from orderedTaskIds within status bands', () => {
    const tasks = [
      task('a', 'Alpha', 'eng', { queueOrder: 2 }),
      task('b', 'Bravo', 'eng', { queueOrder: 0 }),
      task('c', 'Charlie', 'eng'),
      task('run', 'Running', 'eng', { lifecycle: 'executing', queueOrder: 3 }),
      task('other', 'Other', 'cos'),
    ];
    const result = reorderAssignments({
      tasks,
      employeeId: 'eng',
      orderedTaskIds: ['run', 'c', 'a', 'b'],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.tasks.find((item) => item.id === 'run')?.assignment?.queueOrder).toBe(0);
    expect(result.tasks.find((item) => item.id === 'c')?.assignment?.queueOrder).toBe(1);
    expect(result.tasks.find((item) => item.id === 'a')?.assignment?.queueOrder).toBe(2);
    expect(result.tasks.find((item) => item.id === 'b')?.assignment?.queueOrder).toBe(3);
    expect(result.tasks.find((item) => item.id === 'other')?.assignment?.queueOrder).toBeUndefined();
  });

  it('clamps so Backlog cannot sit above Executing', () => {
    const tasks = [
      task('run', 'Running', 'eng', { lifecycle: 'executing', queueOrder: 0 }),
      task('open', 'Open', 'eng', { queueOrder: 1 }),
    ];
    const result = reorderAssignments({
      tasks,
      employeeId: 'eng',
      orderedTaskIds: ['open', 'run'],
      runningTaskIds: ['run'],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Clamp restores Executing first; relative within-band order kept.
    expect(result.tasks.find((item) => item.id === 'run')?.assignment?.queueOrder).toBe(0);
    expect(result.tasks.find((item) => item.id === 'open')?.assignment?.queueOrder).toBe(1);
  });

  it('clamps so Failed cannot sit above Backlog', () => {
    const tasks = [
      task('open', 'Open', 'eng', { queueOrder: 0 }),
      task('fail', 'Fail', 'eng', { lifecycle: 'failed', queueOrder: 1 }),
    ];
    const result = reorderAssignments({
      tasks,
      employeeId: 'eng',
      orderedTaskIds: ['fail', 'open'],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.tasks.find((item) => item.id === 'open')?.assignment?.queueOrder).toBe(0);
    expect(result.tasks.find((item) => item.id === 'fail')?.assignment?.queueOrder).toBe(1);
  });

  it('allows reordering within the active band only', () => {
    const tasks = [
      task('run', 'Running', 'eng', { lifecycle: 'executing', queueOrder: 0 }),
      task('a', 'Alpha', 'eng', { queueOrder: 1 }),
      task('b', 'Bravo', 'eng', { queueOrder: 2 }),
      task('fail', 'Fail', 'eng', { lifecycle: 'failed', queueOrder: 3 }),
    ];
    const result = reorderAssignments({
      tasks,
      employeeId: 'eng',
      orderedTaskIds: ['run', 'b', 'a', 'fail'],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.tasks.find((item) => item.id === 'run')?.assignment?.queueOrder).toBe(0);
    expect(result.tasks.find((item) => item.id === 'b')?.assignment?.queueOrder).toBe(1);
    expect(result.tasks.find((item) => item.id === 'a')?.assignment?.queueOrder).toBe(2);
    expect(result.tasks.find((item) => item.id === 'fail')?.assignment?.queueOrder).toBe(3);
  });

  it('refuses unknown or foreign tasks', () => {
    const tasks = [
      task('run', 'Running', 'eng', { lifecycle: 'executing', queueOrder: 0 }),
      task('open', 'Open', 'eng'),
    ];
    expect(reorderAssignments({
      tasks,
      employeeId: 'eng',
      orderedTaskIds: ['missing'],
    }).ok).toBe(false);
    expect(reorderAssignments({
      tasks,
      employeeId: 'cos',
      orderedTaskIds: ['open'],
    }).ok).toBe(false);
  });

  it('lists executing ids from live runs and lifecycle', () => {
    const tasks = [
      task('live', 'Live', 'eng'),
      task('life', 'Lifecycle', 'eng', { lifecycle: 'executing' }),
      task('open', 'Open', 'eng'),
      task('other', 'Other', 'cos', { lifecycle: 'executing' }),
    ];
    expect(executingAssignmentIds(tasks, 'eng', ['live'])).toEqual(['live', 'life']);
  });

  it('refuses empty employee, empty list, and duplicates', () => {
    const tasks = [task('a', 'A', 'eng'), task('b', 'B', 'eng')];
    expect(reorderAssignments({ tasks, employeeId: '', orderedTaskIds: ['a'] }).ok).toBe(false);
    expect(reorderAssignments({ tasks, employeeId: 'eng', orderedTaskIds: [] }).ok).toBe(false);
    expect(reorderAssignments({ tasks, employeeId: 'eng', orderedTaskIds: ['a', 'a'] }).ok).toBe(false);
  });

  it('clampOrderedTaskIdsToBands restores Executing / Active / Failed priority', () => {
    const bandById = new Map([
      ['fail', 2 as const],
      ['open', 1 as const],
      ['run', 0 as const],
    ]);
    expect(clampOrderedTaskIdsToBands(['fail', 'open', 'run'], bandById)).toEqual(['run', 'open', 'fail']);
  });

  it('sortEngineerQueueByOrder sorts queued jobs by persisted queueOrder ascending with stable FIFO tie-breaker', () => {
    const tasks = [
      task('a', 'Alpha', 'eng', { queueOrder: 2 }),
      task('b', 'Bravo', 'eng', { queueOrder: 0 }),
      task('c', 'Charlie', 'eng', { queueOrder: 1 }),
      task('d', 'Delta', 'eng'),
      task('e', 'Echo', 'eng'),
    ];
    const sorted = sortEngineerQueueByOrder(
      [{ taskId: 'a' }, { taskId: 'd' }, { taskId: 'c' }, { taskId: 'e' }, { taskId: 'b' }],
      tasks,
    );
    expect(sorted.map((j) => j.taskId)).toEqual(['b', 'c', 'a', 'd', 'e']);
  });

  it('sortEngineerQueueByOrder keeps frontPriority revision jobs ahead of normal queued jobs', () => {
    const tasks = [
      task('a', 'Alpha', 'eng', { queueOrder: 0 }),
      task('b', 'Bravo', 'eng', { queueOrder: 1 }),
      task('c', 'Charlie', 'eng', { queueOrder: 2 }),
    ];
    const sorted = sortEngineerQueueByOrder(
      [
        { taskId: 'a' },
        { taskId: 'b', frontPriority: 1 },
        { taskId: 'c', frontPriority: 2 },
      ],
      tasks,
    );
    expect(sorted.map((j) => j.taskId)).toEqual(['c', 'b', 'a']);
  });
});
