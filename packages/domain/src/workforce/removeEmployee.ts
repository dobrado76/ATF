import { isApprovingHuman, type Employee, type WorkforceSnapshot } from './engine.js';

const FINISHED_LIFECYCLE = new Set(['completed', 'canceled']);

export type EmployeeRemovalBlockers = {
  openAssignmentIds: string[];
  liveRunTaskIds: string[];
  queuedTaskIds: string[];
};

/** Open (non-terminal) assignments owned by this employee. */
export function openAssignmentsForEmployee(
  snapshot: WorkforceSnapshot,
  employeeId: string,
): Array<{ id: string; title: string }> {
  return snapshot.tasks
    .filter((task) => {
      if (task.assignment?.assigneeEmployeeId !== employeeId) return false;
      const life = task.assignment?.lifecycle ?? '';
      if (FINISHED_LIFECYCLE.has(life)) return false;
      const status = task.status ?? '';
      if (status === 'completed' || status === 'cancelled' || status === 'archived' || status === 'rejected') {
        return false;
      }
      return true;
    })
    .map((task) => ({ id: task.id, title: task.title }));
}

/**
 * Refuse permanent removal when work is still in flight or the person is the
 * sole active human root owner. Callers pass live/queued task ids from the desk.
 */
export function assertEmployeeRemovable(input: {
  snapshot: WorkforceSnapshot;
  employeeId: string;
  liveRunTaskIds?: readonly string[];
  queuedTaskIds?: readonly string[];
}): { ok: true; employee: Employee } | { ok: false; message: string; blockers?: EmployeeRemovalBlockers } {
  const employee = input.snapshot.employees.find((item) => item.id === input.employeeId);
  if (!employee) return { ok: false, message: 'Employee not found.' };

  const open = openAssignmentsForEmployee(input.snapshot, employee.id);
  const live = (input.liveRunTaskIds ?? []).filter((taskId) => {
    const task = input.snapshot.tasks.find((item) => item.id === taskId);
    return task?.assignment?.assigneeEmployeeId === employee.id;
  });
  const queued = (input.queuedTaskIds ?? []).filter((taskId) => {
    const task = input.snapshot.tasks.find((item) => item.id === taskId);
    return task?.assignment?.assigneeEmployeeId === employee.id;
  });

  if (open.length || live.length || queued.length) {
    return {
      ok: false,
      message: 'Reassign or finish their open assignments, live runs, and queued engineering work first.',
      blockers: {
        openAssignmentIds: open.map((item) => item.id),
        liveRunTaskIds: live,
        queuedTaskIds: queued,
      },
    };
  }

  if (isApprovingHuman(employee)) {
    const otherRoots = input.snapshot.employees.filter(
      (item) => item.id !== employee.id && isApprovingHuman(item),
    );
    if (otherRoots.length === 0) {
      return {
        ok: false,
        message: 'Cannot permanently remove the sole human root owner. Add another approving human first.',
      };
    }
  }

  return { ok: true, employee };
}

/**
 * Drop the employee from the snapshot and clear reporting / team memberships.
 * Does not rewrite historical tasks or events.
 */
export function removeEmployeeFromSnapshot(
  snapshot: WorkforceSnapshot,
  employeeId: string,
): WorkforceSnapshot {
  const employees = snapshot.employees
    .filter((item) => item.id !== employeeId)
    .map((item) => {
      if (item.reportsToEmployeeId !== employeeId) return item;
      const next = { ...item };
      delete next.reportsToEmployeeId;
      return next;
    });
  const teams = snapshot.teams.map((team) => ({
    ...team,
    members: team.members.filter((member) => member.employeeId !== employeeId),
  }));
  return { ...snapshot, employees, teams };
}
