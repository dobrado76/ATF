import { deriveBoardStatus, type WorkforceSnapshot, type WorkforceTask } from '../engine.js';
import { transitionPlanningProposal } from './lifecycle.js';
import type { PlanningProposal } from './types.js';

/**
 * Turns an approved planning proposal into a workforce assignment.
 * Does not dispatch/execute — caller must use existing Dispatch when appropriate.
 */
export function materializeApprovedProposal(input: {
  snapshot: WorkforceSnapshot;
  proposal: PlanningProposal;
  taskId: string;
  actorEmployeeId?: string;
  now?: string;
}): { ok: true; snapshot: WorkforceSnapshot; proposal: PlanningProposal; task: WorkforceTask }
  | { ok: false; message: string } {
  if (input.proposal.state !== 'approved') {
    return { ok: false, message: 'Only an approved planning proposal can be materialised.' };
  }
  if (!input.proposal.authorisedAction?.trim()) {
    return { ok: false, message: 'Approved proposal is missing authorisedAction.' };
  }
  if (input.proposal.linkedTaskId) {
    return { ok: false, message: 'Proposal already linked to an assignment.' };
  }
  const assignee = input.proposal.recommendedEmployeeId
    ?? input.snapshot.employees.find((employee) => employee.positionId === input.proposal.recommendedPositionId)?.id;
  if (!assignee) {
    return { ok: false, message: 'No recommended employee or position holder to assign.' };
  }
  const now = input.now ?? new Date().toISOString();
  const task: WorkforceTask = {
    id: input.taskId,
    title: input.proposal.title,
    status: deriveBoardStatus('accepted'),
    projectId: input.proposal.strategicObjectiveRef?.startsWith('proj')
      ? input.proposal.strategicObjectiveRef
      : undefined,
    assignment: {
      lifecycle: 'accepted',
      workKind: input.proposal.type === 'conduct_research' ? 'research'
        : input.proposal.type === 'update_documentation' ? 'writing'
          : input.proposal.type === 'improve_mcc_capability' ? 'software'
            : 'general',
      requesterEmployeeId: input.proposal.cosEmployeeId ?? input.actorEmployeeId,
      assigneeEmployeeId: assignee,
      supervisorEmployeeId: input.proposal.cosEmployeeId,
      acceptanceCriteria: [
        input.proposal.acceptanceCriteria,
        `Authorised action only: ${input.proposal.authorisedAction}`,
        `Source planning proposal: ${input.proposal.id}`,
      ].join('\n'),
      inputRefs: input.proposal.evidence.map((item) => item.ref),
      outputRefs: [],
    },
  };
  const executing = transitionPlanningProposal(input.proposal, 'executing', {
    at: now,
    actorEmployeeId: input.actorEmployeeId,
    linkedTaskId: task.id,
    note: 'Materialised as workforce assignment. Dispatch remains a separate action.',
  });
  if (!executing.ok) return executing;
  const snapshot: WorkforceSnapshot = {
    ...input.snapshot,
    tasks: [...input.snapshot.tasks, task],
    events: [
      ...input.snapshot.events,
      {
        id: `evt-plan-${input.proposal.id}`,
        title: `Planning proposal materialised: ${input.proposal.title}`,
        organizationId: input.proposal.organizationId,
        at: now,
        category: 'planning',
        actorEmployeeId: input.actorEmployeeId,
        assignmentTaskId: task.id,
        description: input.proposal.authorisedAction,
      },
    ],
  };
  return { ok: true, snapshot, proposal: executing.proposal, task };
}

export function markPlanningFromTask(
  proposal: PlanningProposal,
  lifecycle: string | undefined,
  at = new Date().toISOString(),
): PlanningProposal {
  if (proposal.state !== 'executing') return proposal;
  if (lifecycle === 'completed') {
    const next = transitionPlanningProposal(proposal, 'completed', { at, note: 'Linked assignment completed.' });
    return next.ok ? next.proposal : proposal;
  }
  if (lifecycle === 'failed' || lifecycle === 'canceled') {
    const next = transitionPlanningProposal(proposal, 'failed', { at, note: `Linked assignment ${lifecycle}.` });
    return next.ok ? next.proposal : proposal;
  }
  return proposal;
}
