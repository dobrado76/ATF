import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION } from '@mmg/schemas';
import { validateRecord } from '../validateRecord.js';
import { emptySnapshot, objectiveHash, type WorkforceSnapshot } from './engine.js';
import {
  deliverDueFollowUps,
  dueFollowUpsAtTurnEnd,
  editIntent,
  pendingIntentsForQueue,
  reorderIntent,
  submitIntent,
  withdrawIntent,
} from './intents.js';
import type { AgentIntent } from './intents.js';

const now = '2026-11-03T04:00:00.000Z';

function desk(): WorkforceSnapshot {
  const snapshot = emptySnapshot();
  snapshot.employees.push({
    id: 'MMG-EMP-01ARZ3NDEKTSV4RRFFQ69G5FAV',
    title: 'Engineer',
    organizationId: 'MMG-ORG-01ARZ3NDEKTSV4RRFFQ69G5FAV',
    positionId: 'MMG-POSITION-01ARZ3NDEKTSV4RRFFQ69G5FAV',
    unitId: 'MMG-UNIT-01ARZ3NDEKTSV4RRFFQ69G5FAV',
    actorKind: 'virtual',
    status: 'active',
  });
  return snapshot;
}

describe('agent intents', () => {
  it('matches the agent intent schema', () => {
    const snapshot = desk();
    const queued = submitIntent({
      snapshot,
      id: 'MMG-WFINT-01ARZ3NDEKTSV4RRFFQ69G5FAV',
      organizationId: 'MMG-ORG-01ARZ3NDEKTSV4RRFFQ69G5FAV',
      employeeId: snapshot.employees[0]!.id,
      kind: 'follow_up',
      text: 'Have QA review the migrations.',
      mode: 'plan',
      now,
    });
    if (!queued.ok) throw new Error(queued.message);
    const result = validateRecord({
      $schema: 'mmg://schemas/agent_intent/1.0.0',
      schemaVersion: SCHEMA_VERSION,
      entityType: 'agent_intent',
      ...queued.intent,
    });
    expect(result.ok).toBe(true);
  });

  it('keeps a follow-up pending and refuses to interrupt when nothing is executing', () => {
    const snapshot = desk();
    const followUp = submitIntent({
      snapshot,
      id: 'MMG-WFINT-01ARZ3NDEKTSV4RRFFQ69G5FAV',
      organizationId: snapshot.employees[0]!.organizationId,
      employeeId: snapshot.employees[0]!.id,
      kind: 'follow_up',
      text: 'Have QA review the migrations.',
      now,
    });
    expect(followUp.ok).toBe(true);
    if (followUp.ok) {
      expect(followUp.intent.state).toBe('pending');
      expect(followUp.intent.providerReceivedAt).toBeUndefined();
      snapshot.intents.push(followUp.intent);
    }
    const intervene = submitIntent({
      snapshot,
      id: 'MMG-WFINT-01ARZ3NDEKTSV4RRFFQ69G5FAW',
      organizationId: snapshot.employees[0]!.organizationId,
      employeeId: snapshot.employees[0]!.id,
      kind: 'intervene',
      text: 'Stop editing the schema.',
      now,
    });
    expect(intervene.ok).toBe(false);
  });

  it('does not change a running assignment when the amendment is only pending', () => {
    const snapshot = desk();
    snapshot.tasks.push({
      id: 'MMG-TASK-01ARZ3NDEKTSV4RRFFQ69G5FAV',
      title: 'Add the dashboard',
      status: 'in_progress',
      assignment: { lifecycle: 'executing', assigneeEmployeeId: snapshot.employees[0]!.id },
    });
    snapshot.executions.push({
      id: 'MMG-WFEXEC-01ARZ3NDEKTSV4RRFFQ69G5FAV',
      title: 'Add the dashboard',
      organizationId: snapshot.employees[0]!.organizationId,
      assignmentTaskId: 'MMG-TASK-01ARZ3NDEKTSV4RRFFQ69G5FAV',
      employeeId: snapshot.employees[0]!.id,
      providerId: 'copilot',
      processState: 'working',
    });
    const amended = submitIntent({
      snapshot,
      id: 'MMG-WFINT-01ARZ3NDEKTSV4RRFFQ69G5FAX',
      organizationId: snapshot.employees[0]!.organizationId,
      employeeId: snapshot.employees[0]!.id,
      kind: 'amendment',
      text: 'Remove the dashboard and keep the API.',
      now,
    });
    expect(amended.ok).toBe(true);
    if (amended.ok) {
      expect(amended.intent.state).toBe('pending');
      expect(amended.task).toBeUndefined();
    }
    expect(snapshot.tasks[0]?.title).toBe('Add the dashboard');
    const separate = submitIntent({
      snapshot,
      id: 'MMG-WFINT-01ARZ3NDEKTSV4RRFFQ69G5FAY',
      organizationId: snapshot.employees[0]!.organizationId,
      employeeId: snapshot.employees[0]!.id,
      kind: 'future_assignment',
      text: 'Write the migration report tomorrow.',
      newTaskId: 'MMG-TASK-01ARZ3NDEKTSV4RRFFQ69G5FAW',
      now,
    });
    expect(separate.ok).toBe(true);
    if (separate.ok) {
      expect(separate.task?.id).toBe('MMG-TASK-01ARZ3NDEKTSV4RRFFQ69G5FAW');
      expect(separate.intent.state).toBe('delivered');
    }
    expect(snapshot.tasks[0]?.title).toBe('Add the dashboard');
  });

  it('edits, reorders, and withdraws only pending instructions', () => {
    const snapshot = desk();
    const first = submitIntent({
      snapshot,
      id: 'MMG-WFINT-01ARZ3NDEKTSV4RRFFQ69G5FAZ',
      organizationId: snapshot.employees[0]!.organizationId,
      employeeId: snapshot.employees[0]!.id,
      kind: 'follow_up',
      text: 'First',
      now,
    });
    if (!first.ok) throw new Error('queue failed');
    snapshot.intents.push(first.intent);
    const second = submitIntent({
      snapshot,
      id: 'MMG-WFINT-01ARZ3NDEKTSV4RRFFQ69G5FB0',
      organizationId: snapshot.employees[0]!.organizationId,
      employeeId: snapshot.employees[0]!.id,
      kind: 'follow_up',
      text: 'Second',
      now,
    });
    if (!second.ok) throw new Error('queue failed');
    snapshot.intents.push(second.intent);
    const edited = editIntent(snapshot.intents, first.intent.id, 'First, revised', now);
    expect(edited.ok).toBe(true);
    const reordered = reorderIntent(snapshot.intents, second.intent.id, 'up');
    expect(reordered.ok).toBe(true);
    if (reordered.ok) {
      const moved = reordered.intents.find((intent) => intent.id === second.intent.id);
      const other = reordered.intents.find((intent) => intent.id === first.intent.id);
      expect(moved && other && moved.sortOrder < other.sortOrder).toBe(true);
    }
    const withdrawn = withdrawIntent(snapshot.intents, first.intent.id, now);
    expect(withdrawn.ok).toBe(true);
    if (withdrawn.ok) {
      const again = withdrawIntent([withdrawn.intent], withdrawn.intent.id, now);
      expect(again.ok).toBe(false);
    }
  });

  it('future_assignment allows re-create after completed/canceled; blocks open duplicate with TaskId', () => {
    const snapshot = desk();
    const employeeId = snapshot.employees[0]!.id;
    const text = 'Write the Softeng reorder probe again.';
    const hash = objectiveHash('', employeeId, text);
    const closedId = 'MMG-TASK-01ARZ3NDEKTSV4RRFFQ69G5FB3';
    snapshot.tasks.push({
      id: closedId,
      title: text,
      status: 'completed',
      assignment: {
        lifecycle: 'completed',
        assigneeEmployeeId: employeeId,
        objectiveHash: hash,
      },
    });
    const afterCompleted = submitIntent({
      snapshot,
      id: 'MMG-WFINT-01ARZ3NDEKTSV4RRFFQ69G5FB4',
      organizationId: snapshot.employees[0]!.organizationId,
      employeeId,
      kind: 'future_assignment',
      text,
      newTaskId: 'MMG-TASK-01ARZ3NDEKTSV4RRFFQ69G5FB5',
      now,
    });
    expect(afterCompleted.ok).toBe(true);

    snapshot.tasks.length = 0;
    snapshot.tasks.push({
      id: closedId,
      title: text,
      status: 'cancelled',
      assignment: {
        lifecycle: 'canceled',
        assigneeEmployeeId: employeeId,
        objectiveHash: hash,
      },
    });
    const afterCanceled = submitIntent({
      snapshot,
      id: 'MMG-WFINT-01ARZ3NDEKTSV4RRFFQ69G5FB6',
      organizationId: snapshot.employees[0]!.organizationId,
      employeeId,
      kind: 'future_assignment',
      text,
      newTaskId: 'MMG-TASK-01ARZ3NDEKTSV4RRFFQ69G5FB7',
      now,
    });
    expect(afterCanceled.ok).toBe(true);

    snapshot.tasks.length = 0;
    snapshot.tasks.push({
      id: closedId,
      title: text,
      status: 'done',
      assignment: {
        lifecycle: 'executing',
        assigneeEmployeeId: employeeId,
        objectiveHash: hash,
      },
    });
    const afterDoneStatus = submitIntent({
      snapshot,
      id: 'MMG-WFINT-01ARZ3NDEKTSV4RRFFQ69G5FBB',
      organizationId: snapshot.employees[0]!.organizationId,
      employeeId,
      kind: 'future_assignment',
      text,
      newTaskId: 'MMG-TASK-01ARZ3NDEKTSV4RRFFQ69G5FBC',
      now,
    });
    expect(afterDoneStatus.ok).toBe(true);

    const openId = 'MMG-TASK-01ARZ3NDEKTSV4RRFFQ69G5FB8';
    snapshot.tasks.length = 0;
    snapshot.tasks.push({
      id: openId,
      title: text,
      status: 'planned',
      assignment: {
        lifecycle: 'accepted',
        assigneeEmployeeId: employeeId,
        objectiveHash: hash,
      },
    });
    const openDuplicate = submitIntent({
      snapshot,
      id: 'MMG-WFINT-01ARZ3NDEKTSV4RRFFQ69G5FB9',
      organizationId: snapshot.employees[0]!.organizationId,
      employeeId,
      kind: 'future_assignment',
      text,
      newTaskId: 'MMG-TASK-01ARZ3NDEKTSV4RRFFQ69G5FBA',
      now,
    });
    expect(openDuplicate.ok).toBe(false);
    if (!openDuplicate.ok) {
      expect(openDuplicate.message).toContain(openId);
      expect(openDuplicate.message).toMatch(/open assignment/i);
    }
  });

  it('delivers pending follow-ups once and never requeues them as pending', () => {
    const snapshot = desk();
    const employeeId = snapshot.employees[0]!.id;
    const taskId = 'MMG-TASK-01ARZ3NDEKTSV4RRFFQ69G5FAV';
    const pending = submitIntent({
      snapshot,
      id: 'MMG-WFINT-01ARZ3NDEKTSV4RRFFQ69G5FB1',
      organizationId: snapshot.employees[0]!.organizationId,
      employeeId,
      kind: 'follow_up',
      text: 'Why is Microphone recording not available in this window?',
      taskId,
      now,
    });
    if (!pending.ok) throw new Error('queue failed');
    snapshot.intents.push(pending.intent);

    const alreadyDelivered: AgentIntent = {
      ...pending.intent,
      id: 'MMG-WFINT-01ARZ3NDEKTSV4RRFFQ69G5FB2',
      state: 'delivered',
      sortOrder: 0,
      text: 'Prior delivered follow-up',
      providerReceivedAt: '2026-03-05T11:00:00.000Z',
      note: 'Delivered earlier.',
    };
    snapshot.intents.push(alreadyDelivered);

    expect(dueFollowUpsAtTurnEnd(snapshot.intents, { employeeId, assignmentTaskId: taskId }).map((row) => row.id))
      .toEqual([pending.intent.id]);
    expect(pendingIntentsForQueue(snapshot.intents, employeeId).map((row) => row.id))
      .toEqual([pending.intent.id]);

    const delivered = deliverDueFollowUps(snapshot.intents, {
      employeeId,
      assignmentTaskId: taskId,
      now: '2026-03-05T12:00:00.000Z',
    });
    expect(delivered.map((row) => row.id)).toEqual([pending.intent.id]);
    expect(delivered[0]?.state).toBe('delivered');
    expect(delivered[0]?.providerReceivedAt).toBe('2026-03-05T12:00:00.000Z');

    expect(pendingIntentsForQueue(snapshot.intents, employeeId)).toEqual([]);
    expect(dueFollowUpsAtTurnEnd(snapshot.intents, { employeeId, assignmentTaskId: taskId })).toEqual([]);
    expect(deliverDueFollowUps(snapshot.intents, {
      employeeId,
      assignmentTaskId: taskId,
      now: '2026-03-05T12:05:00.000Z',
    })).toEqual([]);
  });
});
