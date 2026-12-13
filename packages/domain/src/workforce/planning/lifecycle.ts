import type { PlanningAuditEvent, PlanningProposal, PlanningProposalState } from './types.js';

const ALLOWED: Record<PlanningProposalState, PlanningProposalState[]> = {
  draft: ['under_review', 'proposed', 'rejected'],
  under_review: ['proposed', 'draft', 'rejected', 'deferred'],
  proposed: ['approved', 'rejected', 'deferred', 'draft'],
  approved: ['executing', 'failed', 'rejected'],
  rejected: [],
  deferred: ['proposed', 'draft', 'rejected'],
  executing: ['completed', 'failed'],
  completed: [],
  failed: ['draft'],
};

export function transitionPlanningProposal(
  proposal: PlanningProposal,
  to: PlanningProposalState,
  input: { at?: string; actorEmployeeId?: string; note?: string; authorisedAction?: string; rejectionReason?: string; deferredUntil?: string; linkedTaskId?: string } = {},
): { ok: true; proposal: PlanningProposal } | { ok: false; message: string } {
  if (!ALLOWED[proposal.state].includes(to)) {
    return { ok: false, message: `Cannot move a ${proposal.state} planning proposal to ${to}.` };
  }
  if (to === 'approved' && !(input.authorisedAction ?? proposal.authorisedAction)?.trim()) {
    return { ok: false, message: 'Approval must name the authorised next action.' };
  }
  if (to === 'rejected' && !input.rejectionReason?.trim() && !proposal.rejectionReason?.trim()) {
    return { ok: false, message: 'Rejection requires a reason.' };
  }
  const at = input.at ?? new Date().toISOString();
  const event: PlanningAuditEvent = {
    at,
    from: proposal.state,
    to,
    ...(input.actorEmployeeId ? { actorEmployeeId: input.actorEmployeeId } : {}),
    ...(input.note ? { note: input.note } : {}),
  };
  return {
    ok: true,
    proposal: {
      ...proposal,
      state: to,
      updatedAt: at,
      history: [...proposal.history, event],
      ...(to === 'approved' ? { authorisedAction: (input.authorisedAction ?? proposal.authorisedAction)!.trim() } : {}),
      ...(to === 'rejected' ? { rejectionReason: (input.rejectionReason ?? proposal.rejectionReason)!.trim() } : {}),
      ...(to === 'deferred' && input.deferredUntil ? { deferredUntil: input.deferredUntil } : {}),
      ...(input.linkedTaskId ? { linkedTaskId: input.linkedTaskId } : {}),
    },
  };
}

export function attachAdvisorChallenge(
  proposal: PlanningProposal,
  note: string,
  at = new Date().toISOString(),
): PlanningProposal {
  return {
    ...proposal,
    advisorNote: note.trim(),
    updatedAt: at,
    history: [
      ...proposal.history,
      { at, from: proposal.state, to: proposal.state, note: `Advisor challenge: ${note.trim()}` },
    ],
  };
}
