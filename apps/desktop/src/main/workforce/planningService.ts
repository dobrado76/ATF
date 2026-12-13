import { generateEntityId } from '@mmg/schemas';
import {
  advisorChallengeProposal,
  buildOrgContextSnapshot,
  listDecisionRecords,
  listPlanningProposals,
  listPlanningReviews,
  markPlanningFromTask,
  readPlanningSchedule,
  runOrganisationalReview,
  transitionPlanningProposal,
  writePlanningProposal,
  writePlanningReview,
  writePlanningSchedule,
  type PlanningProposal,
  type PlanningReview,
  type PlanningReviewMode,
  type PlanningScheduleConfig,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';
import { workforceService } from './workforceService.js';

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

type DeskView = {
  organizationId: string;
  employees: Array<{
    id: string;
    title: string;
    name?: string;
    unitId: string;
    positionId: string;
    status: string;
    reportsToEmployeeId?: string;
    allowedCapabilities?: string[];
    allowedProjectIds?: string[];
    knowledgeScope?: { organization?: boolean; projectIds?: string[]; restricted?: boolean };
  }>;
  positions: Array<{ id: string; templateKey?: string; unitId: string }>;
  tasks: Array<{
    id: string;
    title: string;
    status: string;
    projectId?: string;
    assignment?: { lifecycle?: string; assigneeEmployeeId?: string };
  }>;
  events: Array<{
    id: string;
    title: string;
    category: string;
    at: string;
    actorEmployeeId?: string;
    description?: string;
    organizationId: string;
  }>;
  gaps: Array<{
    id: string;
    title: string;
    organizationId: string;
    observedNeed: string;
    status: string;
    reviewerEmployeeId?: string;
    expectedBenefit?: string;
    affectedAssignmentIds?: string[];
  }>;
  units: Array<{ id: string }>;
};

function deskView(): DeskView | undefined {
  const snap = workforceService.snapshot();
  if (!snap.ok) return undefined;
  const desk = snap.desk as {
    organizationId?: string | null;
    snapshot: Omit<DeskView, 'organizationId'>;
  };
  const organizationId = desk.organizationId ?? libraryService.query({ entityType: 'company' })[0]?.id;
  if (!organizationId) return undefined;
  return { organizationId, ...desk.snapshot };
}

/** Campaign, project and task records from the library index, shaped for organisational queries. */
export function libraryWorkRecords() {
  const out: Array<{
    id: string;
    entityType: string;
    title: string;
    status?: string;
    projectId?: string;
    objective?: string;
    health?: string;
    priority?: string;
    dueAt?: string;
    endsAt?: string;
    path?: string;
  }> = [];
  for (const entityType of ['campaign', 'project', 'task'] as const) {
    for (const summary of libraryService.query({ entityType })) {
      const detail = libraryService.get(summary.id);
      const record = (detail?.record ?? {}) as Record<string, unknown>;
      out.push({
        id: summary.id,
        entityType,
        title: String(record.title ?? summary.title ?? summary.id),
        status: typeof record.status === 'string' ? record.status : summary.status,
        projectId: typeof record.projectId === 'string' ? record.projectId : summary.projectId,
        objective: typeof record.objective === 'string' ? record.objective : undefined,
        health: typeof record.health === 'string' ? record.health : summary.health,
        priority: typeof record.priority === 'string' ? record.priority : summary.priority,
        dueAt: typeof record.dueAt === 'string' ? record.dueAt : summary.dueAt,
        endsAt: typeof record.endsAt === 'string' ? record.endsAt : summary.endsAt,
        path: summary.path,
      });
    }
  }
  return out;
}

function newPlanId(): string {
  try {
    return generateEntityId('WFPROP');
  } catch {
    return `WFPROP_${Date.now().toString(36)}`;
  }
}

export const planningService = {
  list(): { ok: true; proposals: PlanningProposal[]; schedule: PlanningScheduleConfig } | { ok: false; message: string } {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    return { ok: true, proposals: listPlanningProposals(root), schedule: readPlanningSchedule(root) };
  },

  listReviews(): { ok: true; reviews: PlanningReview[] } | { ok: false; message: string } {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    return { ok: true, reviews: listPlanningReviews(root) };
  },

  setSchedule(config: PlanningScheduleConfig): { ok: true; schedule: PlanningScheduleConfig; message: string } | { ok: false; message: string } {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const schedule = writePlanningSchedule(root, { enabled: Boolean(config.enabled), ...(config.intervalHours ? { intervalHours: config.intervalHours } : {}) });
    return {
      ok: true,
      schedule,
      message: schedule.enabled
        ? 'Scheduled review flag enabled. MCC does not continuously poll models; start reviews explicitly.'
        : 'Scheduled organisational review disabled (default).',
    };
  },

  runReview(input: {
    mode: PlanningReviewMode;
    unitId?: string;
    projectId?: string;
    cosEmployeeId?: string;
    submitForApproval?: boolean;
    allowScheduled?: boolean;
  }): { ok: true; review: PlanningReview; proposals: PlanningProposal[]; message: string } | { ok: false; message: string } {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const desk = deskView();
    if (!desk) return { ok: false, message: 'Workforce snapshot unavailable.' };
    const cos = desk.employees.find((item) => item.id === input.cosEmployeeId)
      ?? desk.employees.find((item) => /chief of staff/i.test(item.title));
    if (!cos) return { ok: false, message: 'Hire a Chief of Staff before running an organisational review.' };

    const orgContext = buildOrgContextSnapshot({
      libraryRoot: root,
      libraryName: libraryService.status().name ?? undefined,
      employee: cos,
      snapshot: desk as never,
      records: libraryWorkRecords(),
      decisions: listDecisionRecords(root).map((record) => ({
        id: record.id,
        title: record.problem.slice(0, 120) || record.id,
        summary: record.recommendation,
        status: record.outcome,
        at: record.updatedAt ?? record.createdAt,
        sourceRef: `workforce/decisions/${record.id}.json`,
      })),
    });

    const result = runOrganisationalReview({
      reviewId: newPlanId(),
      organizationId: desk.organizationId,
      mode: input.mode,
      snapshot: desk as never,
      records: libraryWorkRecords(),
      existingProposals: listPlanningProposals(root),
      newIds: newPlanId,
      orgContext,
      unitId: input.unitId,
      projectId: input.projectId,
      cosEmployeeId: cos.id,
      submitForApproval: input.submitForApproval !== false,
      allowScheduled: input.allowScheduled,
    });
    if (!result.ok) return result;
    writePlanningReview(root, result.review);
    for (const proposal of result.proposals) writePlanningProposal(root, proposal);
    return { ok: true, review: result.review, proposals: result.proposals, message: result.review.summary };
  },

  transition(input: {
    proposalId: string;
    to: PlanningProposal['state'];
    actorEmployeeId?: string;
    note?: string;
    authorisedAction?: string;
    rejectionReason?: string;
    deferredUntil?: string;
  }): { ok: true; proposal: PlanningProposal; message: string } | { ok: false; message: string } {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const current = listPlanningProposals(root).find((item) => item.id === input.proposalId);
    if (!current) return { ok: false, message: 'Planning proposal not found.' };
    const next = transitionPlanningProposal(current, input.to, {
      actorEmployeeId: input.actorEmployeeId,
      note: input.note,
      authorisedAction: input.authorisedAction,
      rejectionReason: input.rejectionReason,
      deferredUntil: input.deferredUntil,
    });
    if (!next.ok) return next;
    writePlanningProposal(root, next.proposal);
    return { ok: true, proposal: next.proposal, message: `Marked ${input.to}.` };
  },

  advisorChallenge(input: {
    proposalId: string;
    advisorEmployeeId: string;
    note: string;
  }): { ok: true; proposal: PlanningProposal; message: string } | { ok: false; message: string } {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const desk = deskView();
    const proposal = listPlanningProposals(root).find((item) => item.id === input.proposalId);
    if (!proposal) return { ok: false, message: 'Planning proposal not found.' };
    const advisor = desk?.employees.find((item) => item.id === input.advisorEmployeeId);
    const challenged = advisorChallengeProposal(proposal, advisor as never, input.note);
    if (!challenged.ok) return challenged;
    writePlanningProposal(root, challenged.proposal);
    return { ok: true, proposal: challenged.proposal, message: 'Advisor challenge recorded. No execution started.' };
  },

  approveAndAssign(input: {
    proposalId: string;
    actorEmployeeId?: string;
    authorisedAction: string;
    asOwner?: boolean;
  }): { ok: true; proposal: PlanningProposal; taskId: string; message: string } | { ok: false; message: string } {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const current = listPlanningProposals(root).find((item) => item.id === input.proposalId);
    if (!current) return { ok: false, message: 'Planning proposal not found.' };
    if (!input.authorisedAction.trim()) return { ok: false, message: 'Approval must name the authorised next action.' };

    const approved = current.state === 'approved'
      ? { ok: true as const, proposal: { ...current, authorisedAction: input.authorisedAction.trim() } }
      : transitionPlanningProposal(current, 'approved', {
        actorEmployeeId: input.actorEmployeeId,
        authorisedAction: input.authorisedAction,
        note: input.asOwner ? 'Approved by library owner.' : 'Approved by human principal.',
      });
    if (!approved.ok) return approved;

    const assignee = approved.proposal.recommendedEmployeeId;
    const created = workforceService.command({
      action: 'objective',
      title: approved.proposal.title,
      managerId: assignee,
      acceptanceCriteria: [
        approved.proposal.acceptanceCriteria,
        `Authorised action only: ${approved.proposal.authorisedAction}`,
        `Source planning proposal: ${approved.proposal.id}`,
      ].join('\n'),
      workKind: approved.proposal.type === 'conduct_research' ? 'research'
        : approved.proposal.type === 'update_documentation' ? 'writing'
          : approved.proposal.type === 'improve_mcc_capability' ? 'software'
            : 'general',
    });
    if (!created.ok) return created;
    const taskId = created.desk.snapshot.tasks.at(-1)?.id;
    if (!taskId) return { ok: false, message: 'Assignment was not created.' };

    const executing = transitionPlanningProposal(approved.proposal, 'executing', {
      actorEmployeeId: input.actorEmployeeId,
      linkedTaskId: taskId,
      note: 'Materialised as workforce assignment. Dispatch remains a separate action.',
    });
    if (!executing.ok) return executing;
    writePlanningProposal(root, executing.proposal);
    return {
      ok: true,
      proposal: executing.proposal,
      taskId,
      message: `Approved and recorded assignment “${approved.proposal.title}”. Dispatch remains a separate action.`,
    };
  },

  syncFromTasks(): { ok: true; updated: number } | { ok: false; message: string } {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const desk = deskView();
    if (!desk) return { ok: false, message: 'Workforce snapshot unavailable.' };
    let updated = 0;
    for (const proposal of listPlanningProposals(root)) {
      if (!proposal.linkedTaskId || proposal.state !== 'executing') continue;
      const task = desk.tasks.find((item) => item.id === proposal.linkedTaskId);
      const next = markPlanningFromTask(proposal, task?.assignment?.lifecycle);
      if (next.state !== proposal.state) {
        writePlanningProposal(root, next);
        updated += 1;
      }
    }
    return { ok: true, updated };
  },
};
