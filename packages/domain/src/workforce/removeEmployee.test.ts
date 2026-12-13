import { describe, expect, it } from 'vitest';
import { emptySnapshot, type Employee, type WorkforceTask } from './engine.js';
import { formerEmployeeLabel } from './labels.js';
import {
  assertEmployeeRemovable,
  removeEmployeeFromSnapshot,
} from './removeEmployee.js';

function humanRoot(id: string): Employee {
  return {
    id,
    title: 'Owner',
    name: 'Owner',
    actorKind: 'human',
    unitId: 'u1',
    positionId: 'p1',
    status: 'active',
  };
}

function virtual(id: string): Employee {
  return {
    id,
    title: 'Engineer',
    actorKind: 'virtual',
    unitId: 'u1',
    positionId: 'p2',
    status: 'active',
    reportsToEmployeeId: 'owner',
  };
}

function openTask(id: string, employeeId: string): WorkforceTask {
  return {
    id,
    title: 'Open work',
    status: 'in_progress',
    assignment: { lifecycle: 'executing', assigneeEmployeeId: employeeId },
  };
}

describe('removeEmployee', () => {
  it('removes the employee and clears reporting and team membership', () => {
    const snapshot = emptySnapshot();
    snapshot.employees = [
      humanRoot('owner'),
      virtual('eng'),
      { ...virtual('peer'), id: 'peer', reportsToEmployeeId: 'eng' },
    ];
    snapshot.teams = [{
      id: 'team',
      title: 'Squad',
      organizationId: 'org',
      objectiveTaskId: 'task',
      members: [
        { employeeId: 'eng', responsibility: 'implementer' },
        { employeeId: 'peer', responsibility: 'reviewer' },
      ],
    }];

    const next = removeEmployeeFromSnapshot(snapshot, 'eng');
    expect(next.employees.map((item) => item.id)).toEqual(['owner', 'peer']);
    expect(next.employees.find((item) => item.id === 'peer')?.reportsToEmployeeId).toBeUndefined();
    expect(next.teams[0]?.members.map((item) => item.employeeId)).toEqual(['peer']);
  });

  it('refuses when the employee has open assignments', () => {
    const snapshot = emptySnapshot();
    snapshot.employees = [humanRoot('owner'), virtual('eng')];
    snapshot.tasks = [openTask('t1', 'eng')];
    const result = assertEmployeeRemovable({ snapshot, employeeId: 'eng' });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toMatch(/Reassign or finish/i);
    expect(result.blockers?.openAssignmentIds).toEqual(['t1']);
  });

  it('refuses when a live run or queued job is theirs', () => {
    const snapshot = emptySnapshot();
    snapshot.employees = [humanRoot('owner'), virtual('eng')];
    snapshot.tasks = [{
      id: 't-live',
      title: 'Live',
      status: 'in_progress',
      assignment: { lifecycle: 'completed', assigneeEmployeeId: 'eng' },
    }, {
      id: 't-queue',
      title: 'Queued',
      status: 'completed',
      assignment: { lifecycle: 'completed', assigneeEmployeeId: 'eng' },
    }];
    // Finished lifecycle alone would allow removal; live/queued still blocks.
    expect(assertEmployeeRemovable({
      snapshot,
      employeeId: 'eng',
      liveRunTaskIds: ['t-live'],
    }).ok).toBe(false);
    expect(assertEmployeeRemovable({
      snapshot,
      employeeId: 'eng',
      queuedTaskIds: ['t-queue'],
    }).ok).toBe(false);
  });

  it('refuses when they are the sole human root owner', () => {
    const snapshot = emptySnapshot();
    snapshot.employees = [humanRoot('owner'), virtual('eng')];
    const result = assertEmployeeRemovable({ snapshot, employeeId: 'owner' });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toMatch(/sole human root owner/i);
  });

  it('allows removal when another approving human exists and work is clear', () => {
    const snapshot = emptySnapshot();
    snapshot.employees = [humanRoot('owner'), humanRoot('co-owner'), virtual('eng')];
    expect(assertEmployeeRemovable({ snapshot, employeeId: 'owner' }).ok).toBe(true);
    expect(assertEmployeeRemovable({ snapshot, employeeId: 'eng' }).ok).toBe(true);
  });

  it('labels missing employees as former', () => {
    expect(formerEmployeeLabel('MMG-EMP-gone')).toBe('Former employee');
  });
});
