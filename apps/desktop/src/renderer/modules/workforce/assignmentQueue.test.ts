import { describe, expect, it } from 'vitest';
import {
  isExecutingAssignment,
  isFailedAssignment,
  isOpenWork,
  openAssignmentsFor,
  statusBandForAssignment,
  workRank,
  workState,
} from './assignmentQueue';

const idle = { running: [], queued: [] };

describe('assignment queue', () => {
  it('owns work by task assignee or assignment assignee', () => {
    expect(isOpenWork({ assignee: 'eng' }, 'eng')).toBe(true);
    expect(isOpenWork({ assignment: { assigneeEmployeeId: 'eng' } }, 'eng')).toBe(true);
    expect(isOpenWork({ assignment: { assigneeEmployeeId: 'eng' } }, 'cos')).toBe(false);
    expect(isOpenWork({ assignee: 'eng' }, '')).toBe(false);
  });

  it('drops finished work by status or lifecycle', () => {
    for (const status of ['completed', 'cancelled', 'archived', 'rejected']) {
      expect(isOpenWork({ status, assignee: 'eng' }, 'eng'), status).toBe(false);
    }
    for (const lifecycle of ['completed', 'canceled']) {
      expect(isOpenWork({ assignment: { lifecycle, assigneeEmployeeId: 'eng' } }, 'eng'), lifecycle).toBe(false);
    }
  });

  it('shows lifecycle once it says more than the status', () => {
    expect(workState('in_progress', 'delegated')).toBe('In progress');
    expect(workState(undefined, 'awaiting_review')).toBe('Awaiting review');
    expect(workState(undefined, undefined)).toBe('Inbox');
  });

  it('ranks executing above active above failed', () => {
    const engineering = { running: ['a'], queued: ['b'] };
    expect(workRank({ id: 'a' }, engineering)).toBe(0);
    expect(statusBandForAssignment({ id: 'life', assignment: { lifecycle: 'executing' } }, engineering)).toBe(0);
    expect(workRank({ id: 'b' }, engineering)).toBe(1);
    expect(statusBandForAssignment({ id: 'fail', assignment: { lifecycle: 'failed' } }, engineering)).toBe(2);
    expect(isExecutingAssignment({ id: 'a' }, engineering)).toBe(true);
    expect(isExecutingAssignment({ id: 'life', assignment: { lifecycle: 'executing' } }, { running: [] })).toBe(true);
    expect(isFailedAssignment({ assignment: { lifecycle: 'failed' } })).toBe(true);
  });

  it('gives a delegated task to the engineer and not to the delegating chief of staff', () => {
    const deskTasks = [
      { id: 't1', title: 'Fix login', assignment: { lifecycle: 'delegated', assigneeEmployeeId: 'eng' } },
    ];
    expect(openAssignmentsFor({ employeeId: 'eng', libraryTasks: [], deskTasks, engineering: idle })).toEqual([
      { id: 't1', title: 'Fix login', state: 'Inbox' },
    ]);
    expect(openAssignmentsFor({ employeeId: 'cos', libraryTasks: [], deskTasks, engineering: idle })).toEqual([]);
  });

  it('prefers the library task file over the snapshot copy of the same task', () => {
    const libraryTasks = [{ id: 't1', record: { title: 'From disk', status: 'in_progress', assignee: 'eng' } }];
    const deskTasks = [{ id: 't1', title: 'From snapshot', assignee: 'eng' }];
    expect(openAssignmentsFor({ employeeId: 'eng', libraryTasks, deskTasks, engineering: idle })).toEqual([
      { id: 't1', title: 'From disk', state: 'In progress' },
    ]);
  });

  it('keeps Executing above Backlog regardless of queueOrder', () => {
    const deskTasks = [
      { id: 'queued', title: 'Queued', assignment: { lifecycle: 'accepted', assigneeEmployeeId: 'eng', queueOrder: 0 } },
      { id: 'exec', title: 'Executing', assignment: { lifecycle: 'executing', assigneeEmployeeId: 'eng', queueOrder: 1 } },
    ];
    const ids = openAssignmentsFor({
      employeeId: 'eng',
      libraryTasks: [],
      deskTasks,
      engineering: idle,
    }).map((item) => item.id);
    expect(ids).toEqual(['exec', 'queued']);
  });

  it('orders within the active band by queueOrder FIFO', () => {
    const deskTasks = [
      { id: 'plain-b', title: 'B plain', assignee: 'eng', assignment: { assigneeEmployeeId: 'eng', queueOrder: 0 } },
      { id: 'plain-a', title: 'A plain', assignee: 'eng', assignment: { assigneeEmployeeId: 'eng', queueOrder: 1 } },
      { id: 'plain-c', title: 'C plain', assignee: 'eng' },
      { id: 'review', title: 'Z review', assignment: { lifecycle: 'awaiting_review', assigneeEmployeeId: 'eng', queueOrder: 2 } },
      { id: 'run', title: 'Y running', assignee: 'eng', assignment: { assigneeEmployeeId: 'eng', queueOrder: 3 } },
    ];
    const ids = openAssignmentsFor({
      employeeId: 'eng',
      libraryTasks: [],
      deskTasks,
      engineering: { running: ['run'], queued: [] },
    }).map((item) => item.id);
    expect(ids).toEqual(['run', 'plain-b', 'plain-a', 'review', 'plain-c']);
  });

  it('keeps Failed below all active and Executing', () => {
    const deskTasks = [
      { id: 'fail', title: 'Failed early', assignment: { lifecycle: 'failed', assigneeEmployeeId: 'eng', queueOrder: 0 } },
      { id: 'backlog', title: 'Backlog', assignment: { lifecycle: 'accepted', assigneeEmployeeId: 'eng', queueOrder: 1 } },
      { id: 'exec', title: 'Executing', assignment: { lifecycle: 'executing', assigneeEmployeeId: 'eng', queueOrder: 2 } },
      { id: 'later-fail', title: 'Failed later', assignment: { lifecycle: 'failed', assigneeEmployeeId: 'eng', queueOrder: 3 } },
    ];
    expect(openAssignmentsFor({
      employeeId: 'eng',
      libraryTasks: [],
      deskTasks,
      engineering: idle,
    }).map((item) => item.id)).toEqual(['exec', 'backlog', 'fail', 'later-fail']);
  });

  it('moves a failed item to the Failed band (bottom) without removing it', () => {
    const before = [
      { id: 'one', title: 'One', assignment: { lifecycle: 'executing', assigneeEmployeeId: 'eng', queueOrder: 0 } },
      { id: 'two', title: 'Two', assignment: { lifecycle: 'accepted', assigneeEmployeeId: 'eng', queueOrder: 1 } },
      { id: 'three', title: 'Three', assignment: { lifecycle: 'accepted', assigneeEmployeeId: 'eng', queueOrder: 2 } },
    ];
    const afterFail = [
      { id: 'one', title: 'One', assignment: { lifecycle: 'failed', assigneeEmployeeId: 'eng', queueOrder: 0 } },
      { id: 'two', title: 'Two', assignment: { lifecycle: 'accepted', assigneeEmployeeId: 'eng', queueOrder: 1 } },
      { id: 'three', title: 'Three', assignment: { lifecycle: 'accepted', assigneeEmployeeId: 'eng', queueOrder: 2 } },
    ];
    const order = (rows: typeof before) => openAssignmentsFor({
      employeeId: 'eng',
      libraryTasks: [],
      deskTasks: rows,
      engineering: idle,
    }).map((item) => item.id);
    expect(order(before)).toEqual(['one', 'two', 'three']);
    expect(order(afterFail)).toEqual(['two', 'three', 'one']);
  });

  it('places Resume from Failed at the bottom of the active band', () => {
    const afterResume = [
      { id: 'exec', title: 'Executing', assignment: { lifecycle: 'executing', assigneeEmployeeId: 'eng', queueOrder: 0 } },
      { id: 'active', title: 'Active', assignment: { lifecycle: 'accepted', assigneeEmployeeId: 'eng', queueOrder: 1 } },
      { id: 'resumed', title: 'Resumed', assignment: { lifecycle: 'accepted', assigneeEmployeeId: 'eng', queueOrder: 2 } },
    ];
    expect(openAssignmentsFor({
      employeeId: 'eng',
      libraryTasks: [],
      deskTasks: afterResume,
      engineering: { running: ['exec'], queued: [] },
    }).map((item) => item.id)).toEqual(['exec', 'active', 'resumed']);
  });

  it('appends a new assignment at the bottom of the active band (under Executing, above Failed)', () => {
    const deskTasks = [
      { id: 'a', title: 'A', assignment: { lifecycle: 'accepted', assigneeEmployeeId: 'eng', queueOrder: 0 } },
      { id: 'b', title: 'B', assignment: { lifecycle: 'executing', assigneeEmployeeId: 'eng', queueOrder: 1 } },
      { id: 'c', title: 'C', assignment: { lifecycle: 'awaiting_review', assigneeEmployeeId: 'eng', queueOrder: 2 } },
      { id: 'fail', title: 'Fail', assignment: { lifecycle: 'failed', assigneeEmployeeId: 'eng', queueOrder: 3 } },
      { id: 'd', title: 'D', assignment: { lifecycle: 'accepted', assigneeEmployeeId: 'eng', queueOrder: 4 } },
    ];
    expect(openAssignmentsFor({
      employeeId: 'eng',
      libraryTasks: [],
      deskTasks,
      engineering: { running: ['b'], queued: [] },
    }).map((item) => item.id)).toEqual(['b', 'a', 'c', 'd', 'fail']);
  });

  it('does not reshuffle active rows when executing becomes awaiting_review', () => {
    const before = [
      { id: 'one', title: 'One', assignment: { lifecycle: 'executing', assigneeEmployeeId: 'eng', queueOrder: 0 } },
      { id: 'two', title: 'Two', assignment: { lifecycle: 'accepted', assigneeEmployeeId: 'eng', queueOrder: 1 } },
      { id: 'three', title: 'Three', assignment: { lifecycle: 'accepted', assigneeEmployeeId: 'eng', queueOrder: 2 } },
    ];
    const after = [
      { id: 'one', title: 'One', assignment: { lifecycle: 'awaiting_review', assigneeEmployeeId: 'eng', queueOrder: 0 } },
      { id: 'two', title: 'Two', assignment: { lifecycle: 'accepted', assigneeEmployeeId: 'eng', queueOrder: 1 } },
      { id: 'three', title: 'Three', assignment: { lifecycle: 'accepted', assigneeEmployeeId: 'eng', queueOrder: 2 } },
    ];
    const order = (rows: typeof before) => openAssignmentsFor({
      employeeId: 'eng',
      libraryTasks: [],
      deskTasks: rows,
      engineering: idle,
    }).map((item) => item.id);
    expect(order(before)).toEqual(['one', 'two', 'three']);
    expect(order(after)).toEqual(['one', 'two', 'three']);
  });
});
