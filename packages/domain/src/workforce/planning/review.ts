import type { Employee, WorkforceSnapshot } from '../engine.js';
import type { LibraryWorkRecord, OrgContextSnapshot } from '../orgContext/types.js';
import { evaluateJevDecisionFit, type JevDecisionFit, type JevQuestion } from '../jevDecision.js';
import { identifyPlanningCandidates } from './identifyCandidates.js';
import { attachAdvisorChallenge, transitionPlanningProposal } from './lifecycle.js';
import { isDuplicateFingerprint, matchesPriorRejection, planningFingerprint, qualityGate } from './qualityGate.js';
import type {
  PlanningCandidate,
  PlanningPriority,
  PlanningProposal,
  PlanningReview,
  PlanningReviewMode,
} from './types.js';

const PRIORITY_RANK: Record<PlanningPriority, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

export function prioritiseProposals(proposals: readonly PlanningProposal[]): PlanningProposal[] {
  return [...proposals].sort((left, right) => {
    const byPriority = PRIORITY_RANK[left.priority] - PRIORITY_RANK[right.priority];
    if (byPriority !== 0) return byPriority;
    return left.title.localeCompare(right.title);
  });
}

export function candidateToProposal(input: {
  id: string;
  organizationId: string;
  candidate: PlanningCandidate;
  now?: string;
  reviewId?: string;
  orgContextRevisionKey?: string;
}): PlanningProposal {
  const now = input.now ?? new Date().toISOString();
  const fingerprint = planningFingerprint(input.candidate.fingerprintSeed);
  return {
    ...input.candidate,
    id: input.id,
    organizationId: input.organizationId,
    state: 'draft',
    fingerprint,
    createdAt: now,
    updatedAt: now,
    history: [{ at: now, to: 'draft', note: 'Identified from organisational state.' }],
    ...(input.reviewId ? { reviewId: input.reviewId } : {}),
    ...(input.orgContextRevisionKey ? { orgContextRevisionKey: input.orgContextRevisionKey } : {}),
  };
}

export function runOrganisationalReview(input: {
  reviewId: string;
  organizationId: string;
  mode: PlanningReviewMode;
  snapshot: Pick<WorkforceSnapshot, 'employees' | 'tasks' | 'events' | 'gaps' | 'positions'>;
  records?: readonly LibraryWorkRecord[];
  existingProposals: readonly PlanningProposal[];
  newIds: () => string;
  orgContext?: OrgContextSnapshot;
  unitId?: string;
  projectId?: string;
  cosEmployeeId?: string;
  submitForApproval?: boolean;
  now?: string;
  /** Scheduled mode is refused unless the caller opts in after reading disabled-by-default config. */
  allowScheduled?: boolean;
}): { ok: true; review: PlanningReview; proposals: PlanningProposal[] } | { ok: false; message: string } {
  if (input.mode === 'scheduled' && !input.allowScheduled) {
    return { ok: false, message: 'Scheduled organisational review is disabled by default.' };
  }
  const now = input.now ?? new Date().toISOString();
  const cos = input.cosEmployeeId
    ? input.snapshot.employees.find((employee) => employee.id === input.cosEmployeeId)
    : input.snapshot.employees.find((employee) => /chief of staff/i.test(employee.title));

  const pool = identifyPlanningCandidates({
    snapshot: input.snapshot,
    records: input.records,
    goalGraph: input.orgContext?.goalGraph,
    unitId: input.unitId,
    projectId: input.projectId,
    cosEmployeeId: cos?.id,
  });

  let skippedDuplicates = 0;
  let skippedRejected = 0;
  const proposals: PlanningProposal[] = [];
  for (const candidate of pool) {
    const fingerprint = planningFingerprint(candidate.fingerprintSeed);
    if (isDuplicateFingerprint(fingerprint, input.existingProposals)) {
      skippedDuplicates += 1;
      continue;
    }
    const prior = matchesPriorRejection(fingerprint, input.existingProposals);
    if (prior.rejected) {
      skippedRejected += 1;
      continue;
    }
    let proposal = candidateToProposal({
      id: input.newIds(),
      organizationId: input.organizationId,
      candidate,
      now,
      reviewId: input.reviewId,
      orgContextRevisionKey: input.orgContext?.revisionKey,
    });
    const gate = qualityGate(proposal);
    if (!gate.ok) continue;
    if (input.submitForApproval) {
      const submitted = transitionPlanningProposal(proposal, 'under_review', { at: now, actorEmployeeId: cos?.id, note: 'CoS consolidated review.' });
      if (!submitted.ok) continue;
      const proposed = transitionPlanningProposal(submitted.proposal, 'proposed', {
        at: now,
        actorEmployeeId: cos?.id,
        note: 'Awaiting human principal.',
      });
      if (!proposed.ok) continue;
      proposal = proposed.proposal;
    }
    proposals.push(proposal);
  }

  const ranked = prioritiseProposals(proposals);
  const review: PlanningReview = {
    id: input.reviewId,
    mode: input.mode,
    organizationId: input.organizationId,
    cosEmployeeId: cos?.id,
    unitId: input.unitId,
    projectId: input.projectId,
    startedAt: now,
    completedAt: now,
    summary: ranked.length
      ? `CoS review (${input.mode}): ${ranked.length} proposal(s) prioritised from MCC state.`
      : `CoS review (${input.mode}): no new actionable proposals after dedupe and quality gates.`,
    proposalIds: ranked.map((item) => item.id),
    candidateCount: pool.length,
    skippedDuplicates,
    skippedRejected,
    orgContextRevisionKey: input.orgContext?.revisionKey,
    costUsd: 0,
    usedModel: false,
  };
  return { ok: true, review, proposals: ranked };
}

/** Optional JEV helpers — fit must pass before any external call. */
export function planningJevFit(input: {
  evidenceReady: boolean;
  valueJustifiesCost: boolean;
  dataExportAuthorized: boolean;
}): { ok: true; fit: JevDecisionFit; questions: Record<string, JevQuestion> } | { ok: false; reasons: string[] } {
  const fit: JevDecisionFit = {
    hasSemanticJudgment: true,
    evidenceReady: input.evidenceReady,
    boundedAnswerSpace: true,
    hasFallbackPolicy: true,
    dataExportAuthorized: input.dataExportAuthorized,
    valueJustifiesCost: input.valueJustifiesCost,
    exactDeterministic: false,
    openEnded: false,
    trivialOrAlreadyResolved: false,
  };
  const gate = evaluateJevDecisionFit(fit);
  if (!gate.ok) return gate;
  return {
    ok: true,
    fit,
    questions: {
      priority: {
        type: 'choice',
        instructions: 'Which proposal should the human consider first?',
        criteria: { options: ['highest_evidence', 'nearest_deadline', 'strategic_objective', 'defer_all'] },
      },
      risk: {
        type: 'score',
        instructions: 'Score residual risk if the top proposal is deferred (0=none, 1=severe).',
      },
    },
  };
}

export function advisorChallengeProposal(proposal: PlanningProposal, advisor: Employee | undefined, note: string): {
  ok: true; proposal: PlanningProposal;
} | { ok: false; message: string } {
  if (!advisor) return { ok: false, message: 'Advisor employee not found.' };
  if (!/advisor/i.test(advisor.title)) {
    return { ok: false, message: 'Only the Advisor role may attach an independent challenge note.' };
  }
  return { ok: true, proposal: attachAdvisorChallenge(proposal, note) };
}
