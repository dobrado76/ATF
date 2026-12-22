import type { WorkforceExecution, WorkforceSnapshot, WorkforceTask } from './engine.js';
import { isOpenAssignmentForEmployee, objectiveHash } from './engine.js';

export type IntentKind = 'intervene' | 'follow_up' | 'future_assignment' | 'amendment';
export type IntentState = 'pending' | 'dispatched' | 'withdrawn' | 'delivered' | 'superseded';

export type AgentIntent = {
  id: string;
  title: string;
  organizationId: string;
  employeeId: string;
  kind: IntentKind;
  state: IntentState;
  sortOrder: number;
  text: string;
  assignmentTaskId?: string;
  mode?: 'agent' | 'plan' | 'ask';
  createdAt: string;
  updatedAt: string;
  providerReceivedAt?: string;
  note?: string;
};

export type IntentResult =
  | { ok: true; intent: AgentIntent; task?: WorkforceTask; message: string }
  | { ok: false; message: string };

export function employeeIsExecuting(snapshot: WorkforceSnapshot, employeeId: string): WorkforceExecution | undefined {
  return snapshot.executions.find((execution) =>
    execution.employeeId === employeeId && execution.processState === 'working' && execution.cancelConfirmed !== true,
  );
}

function openAssignment(snapshot: WorkforceSnapshot, employeeId: string, taskId?: string): WorkforceTask | undefined {
  if (taskId) return snapshot.tasks.find((task) => task.id === taskId);
  return snapshot.tasks.find((task) => isOpenAssignmentForEmployee(task, employeeId));
}

function nextOrder(intents: readonly AgentIntent[], employeeId: string): number {
  const orders = intents.filter((intent) => intent.employeeId === employeeId).map((intent) => intent.sortOrder);
  return orders.length ? Math.max(...orders) + 1 : 1;
}

function duplicate(intents: readonly AgentIntent[], employeeId: string, kind: IntentKind, text: string): boolean {
  return intents.some((intent) =>
    intent.employeeId === employeeId && intent.kind === kind && intent.text === text && intent.state === 'pending',
  );
}

function base(input: {
  id: string;
  organizationId: string;
  employeeId: string;
  kind: IntentKind;
  text: string;
  sortOrder: number;
  now: string;
  assignmentTaskId?: string;
  mode?: 'agent' | 'plan' | 'ask';
  note: string;
}): AgentIntent {
  return {
    id: input.id,
    title: input.text.slice(0, 120),
    organizationId: input.organizationId,
    employeeId: input.employeeId,
    kind: input.kind,
    state: 'pending',
    sortOrder: input.sortOrder,
    text: input.text,
    ...(input.assignmentTaskId ? { assignmentTaskId: input.assignmentTaskId } : {}),
    ...(input.mode ? { mode: input.mode } : {}),
    createdAt: input.now,
    updatedAt: input.now,
    note: input.note,
  };
}

export function submitIntent(input: {
  snapshot: WorkforceSnapshot;
  id: string;
  organizationId: string;
  employeeId: string;
  kind: IntentKind;
  text: string;
  taskId?: string;
  newTaskId?: string;
  mode?: 'agent' | 'plan' | 'ask';
  acceptanceCriteria?: string;
  now?: string;
}): IntentResult {
  const text = input.text.trim();
  if (!text) return { ok: false, message: 'Write the instruction first.' };
  if (!input.snapshot.employees.some((employee) => employee.id === input.employeeId)) {
    return { ok: false, message: 'Select a person first.' };
  }
  if (duplicate(input.snapshot.intents, input.employeeId, input.kind, text)) {
    return { ok: false, message: 'That instruction is already pending. It was not queued twice.' };
  }
  const now = input.now ?? new Date().toISOString();
  const executing = employeeIsExecuting(input.snapshot, input.employeeId);
  const assignment = openAssignment(input.snapshot, input.employeeId, input.taskId);

  if (input.kind === 'intervene') {
    if (!executing) {
      return { ok: false, message: 'Nothing is executing, so there is nothing to interrupt. Queue a follow-up, or create a separate assignment.' };
    }
    return {
      ok: true,
      message: 'Intervention is stored. No provider session is attached, so the running execution was not steered and the provider has not received this.',
      intent: base({
        id: input.id,
        organizationId: input.organizationId,
        employeeId: input.employeeId,
        kind: 'intervene',
        text,
        sortOrder: nextOrder(input.snapshot.intents, input.employeeId),
        now,
        assignmentTaskId: executing.assignmentTaskId,
        mode: input.mode,
        note: 'Pending. The provider has not received this interrupt.',
      }),
    };
  }

  if (input.kind === 'follow_up') {
    return {
      ok: true,
      message: executing
        ? 'Follow-up is queued. It stays here until the current execution reaches a safe boundary. The provider has not received it.'
        : 'Follow-up is queued. Nothing is executing, and the provider has not received it.',
      intent: base({
        id: input.id,
        organizationId: input.organizationId,
        employeeId: input.employeeId,
        kind: 'follow_up',
        text,
        sortOrder: nextOrder(input.snapshot.intents, input.employeeId),
        now,
        assignmentTaskId: assignment?.id,
        mode: input.mode,
        note: 'Pending. The provider has not received this follow-up.',
      }),
    };
  }

  if (input.kind === 'future_assignment') {
    const hash = objectiveHash('', input.employeeId, text);
    const openDuplicate = input.snapshot.tasks.find(
      (task) => task.assignment?.objectiveHash === hash && isOpenAssignmentForEmployee(task, input.employeeId),
    );
    if (openDuplicate) {
      return {
        ok: false,
        message: `An open assignment already has that objective (TaskId: ${openDuplicate.id}). No second assignment was created.`,
      };
    }
    if (!input.newTaskId) return { ok: false, message: 'A new assignment id is required.' };
    const task: WorkforceTask = {
      id: input.newTaskId,
      title: text,
      status: 'backlog',
      assignment: {
        lifecycle: 'accepted',
        assigneeEmployeeId: input.employeeId,
        ...(input.acceptanceCriteria ? { acceptanceCriteria: input.acceptanceCriteria } : {}),
        objectiveHash: hash,
      },
    };
    return {
      ok: true,
      task,
      message: executing
        ? 'A separate assignment was created. The running execution was left alone.'
        : 'A separate assignment was created. Nothing was sent to a provider.',
      intent: {
        ...base({
          id: input.id,
          organizationId: input.organizationId,
          employeeId: input.employeeId,
          kind: 'future_assignment',
          text,
          sortOrder: nextOrder(input.snapshot.intents, input.employeeId),
          now,
          mode: input.mode,
        assignmentTaskId: input.newTaskId,
        note: 'Delivered into the assignment record. The provider has not received it.',
      }),
      state: 'delivered',
    },
  };
  }

  if (!assignment?.assignment) return { ok: false, message: 'There is no open assignment to amend.' };
  if (executing && executing.assignmentTaskId === assignment.id) {
    return {
      ok: true,
      message: 'Amendment is pending. The running execution still uses the current assignment, and the provider has not received this change.',
      intent: base({
        id: input.id,
        organizationId: input.organizationId,
        employeeId: input.employeeId,
        kind: 'amendment',
        text,
        sortOrder: nextOrder(input.snapshot.intents, input.employeeId),
        now,
        assignmentTaskId: assignment.id,
        mode: input.mode,
        note: 'Pending revision. Not applied to the running execution.',
      }),
    };
  }
  const revised: WorkforceTask = {
    ...assignment,
    title: text,
    assignment: {
      ...assignment.assignment,
      instructionRevision: now,
      ...(input.acceptanceCriteria ? { acceptanceCriteria: input.acceptanceCriteria } : {}),
    },
  };
  return {
    ok: true,
    task: revised,
    message: 'Assignment revised. Nothing was executing, so the change is on the record and was not sent to a provider.',
    intent: {
      ...base({
        id: input.id,
        organizationId: input.organizationId,
        employeeId: input.employeeId,
        kind: 'amendment',
        text,
        sortOrder: nextOrder(input.snapshot.intents, input.employeeId),
        now,
        assignmentTaskId: assignment.id,
        mode: input.mode,
        note: 'Applied to the assignment record. The provider has not received it.',
      }),
      state: 'delivered',
    },
  };
}

export function editIntent(intents: readonly AgentIntent[], intentId: string, text: string, now = new Date().toISOString()): IntentResult {
  const current = intents.find((intent) => intent.id === intentId);
  if (!current) return { ok: false, message: 'Queue entry not found.' };
  if (current.state !== 'pending') return { ok: false, message: 'Only a pending instruction can be edited.' };
  const next = text.trim();
  if (!next) return { ok: false, message: 'Write the instruction first.' };
  return {
    ok: true,
    message: 'Pending instruction updated. The provider has not received it.',
    intent: { ...current, text: next, title: next.slice(0, 120), updatedAt: now },
  };
}

export function withdrawIntent(intents: readonly AgentIntent[], intentId: string, now = new Date().toISOString()): IntentResult {
  const current = intents.find((intent) => intent.id === intentId);
  if (!current) return { ok: false, message: 'Queue entry not found.' };
  if (current.state !== 'pending') return { ok: false, message: 'Only a pending instruction can be withdrawn.' };
  return {
    ok: true,
    message: 'Pending instruction withdrawn. The provider never received it.',
    intent: { ...current, state: 'withdrawn', updatedAt: now, note: 'Withdrawn before dispatch.' },
  };
}

export function reorderIntent(intents: readonly AgentIntent[], intentId: string, direction: 'up' | 'down'): { ok: true; intents: AgentIntent[] } | { ok: false; message: string } {
  const current = intents.find((intent) => intent.id === intentId);
  if (!current || current.state !== 'pending') return { ok: false, message: 'Only a pending instruction can be reordered.' };
  const pending = pendingIntentsForQueue(intents, current.employeeId);
  const index = pending.findIndex((intent) => intent.id === intentId);
  const swapWith = direction === 'up' ? index - 1 : index + 1;
  if (swapWith < 0 || swapWith >= pending.length) return { ok: true, intents: [...intents] };
  const other = pending[swapWith];
  if (!other) return { ok: true, intents: [...intents] };
  return {
    ok: true,
    intents: intents.map((intent) => {
      if (intent.id === current.id) return { ...intent, sortOrder: other.sortOrder };
      if (intent.id === other.id) return { ...intent, sortOrder: current.sortOrder };
      return intent;
    }),
  };
}

/** Actionable Queue rows only — never delivered / withdrawn / superseded history. */
export function pendingIntentsForQueue(intents: readonly AgentIntent[], employeeId: string): AgentIntent[] {
  return intents
    .filter((intent) => intent.employeeId === employeeId && intent.state === 'pending')
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

/** Pending follow-ups due when Softeng’s turn ends for this assignment. */
export function dueFollowUpsAtTurnEnd(
  intents: readonly AgentIntent[],
  input: { employeeId: string; assignmentTaskId: string },
): AgentIntent[] {
  return intents
    .filter((intent) =>
      intent.employeeId === input.employeeId
      && intent.kind === 'follow_up'
      && intent.state === 'pending'
      && (!intent.assignmentTaskId || intent.assignmentTaskId === input.assignmentTaskId))
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

/**
 * Marks due pending follow-ups as delivered in place.
 * A second call with the same intents returns [] — delivered rows are never re-injected.
 */
export function deliverDueFollowUps(
  intents: AgentIntent[],
  input: { employeeId: string; assignmentTaskId: string; now: string },
): AgentIntent[] {
  const due = dueFollowUpsAtTurnEnd(intents, input);
  for (const intent of due) {
    intent.state = 'delivered';
    intent.providerReceivedAt = input.now;
    intent.updatedAt = input.now;
    intent.note = 'Delivered to the GitHub Copilot agent when its turn ended.';
  }
  return due;
}
