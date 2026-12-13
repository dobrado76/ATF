import type { Employee } from '../engine.js';
import { evaluateJevDecisionFit, type JevDecisionFit } from '../jevDecision.js';
import { productFingerprint, validateDesignGate } from './discover.js';
import type {
  ProductDiscoverySeed,
  ProductEvolutionStage,
  ProductOutcomeMetrics,
  ProductProposal,
} from './types.js';

const ALLOWED: Record<ProductEvolutionStage, ProductEvolutionStage[]> = {
  discovery: ['proposal', 'rejected', 'deferred'],
  proposal: ['approval', 'rejected', 'deferred'],
  approval: ['implementation', 'rejected', 'deferred'],
  implementation: ['testing', 'rolled_back', 'rejected'],
  testing: ['review', 'implementation', 'rolled_back'],
  review: ['deployment', 'implementation', 'rolled_back', 'rejected'],
  deployment: ['outcome_evaluation', 'rolled_back'],
  outcome_evaluation: ['rolled_back'],
  rejected: [],
  deferred: ['proposal', 'rejected'],
  rolled_back: ['proposal'],
};

export function createProductProposal(input: {
  id: string;
  organizationId: string;
  seed: ProductDiscoverySeed;
  stage?: 'discovery' | 'proposal';
  now?: string;
}): { ok: true; proposal: ProductProposal } | { ok: false; message: string } {
  const gate = validateDesignGate(input.seed.designGate);
  if (!gate.ok) {
    return { ok: false, message: `Anti-bloat design gate incomplete: ${gate.missing.join(', ')}.` };
  }
  const now = input.now ?? new Date().toISOString();
  const stage = input.stage ?? 'proposal';
  const proposal: ProductProposal = {
    id: input.id,
    organizationId: input.organizationId,
    title: input.seed.title,
    stage,
    scope: input.seed.scope,
    discoverySource: input.seed.discoverySource,
    evidenceKind: input.seed.evidenceKind,
    unmetOrAnticipatedNeed: input.seed.unmetOrAnticipatedNeed,
    evidence: input.seed.evidence,
    expectedBenefits: input.seed.expectedBenefits,
    proposedUxAndFunctionality: input.seed.proposedUxAndFunctionality,
    architecturalImplications: input.seed.architecturalImplications,
    estimatedEffort: input.seed.estimatedEffort,
    risks: input.seed.risks,
    alternatives: input.seed.alternatives,
    acceptanceCriteria: input.seed.acceptanceCriteria,
    designGate: input.seed.designGate,
    roleAssessments: {},
    ...(input.seed.linkedGapId ? { linkedGapId: input.seed.linkedGapId } : {}),
    fingerprint: productFingerprint(input.seed.fingerprintSeed),
    createdAt: now,
    updatedAt: now,
    history: [
      { at: now, to: 'discovery', note: `Discovered via ${input.seed.discoverySource} (${input.seed.evidenceKind}).` },
      ...(stage === 'proposal' ? [{ at: now, from: 'discovery' as const, to: 'proposal' as const, note: 'Packaged for review.' }] : []),
    ],
  };
  return { ok: true, proposal };
}

export function coordinateProductProposal(
  proposal: ProductProposal,
  cos: Pick<Employee, 'id' | 'title'>,
  summary: string,
  at = new Date().toISOString(),
): ProductProposal {
  return {
    ...proposal,
    updatedAt: at,
    roleAssessments: {
      ...proposal.roleAssessments,
      cosCoordination: { employeeId: cos.id, summary: summary.trim(), at },
    },
  };
}

export function assessTechnicalFeasibility(
  proposal: ProductProposal,
  cto: Pick<Employee, 'id' | 'title'>,
  input: { feasible: boolean; architecturalImplications: string; estimatedEffort: string; at?: string },
): ProductProposal {
  const at = input.at ?? new Date().toISOString();
  return {
    ...proposal,
    architecturalImplications: input.architecturalImplications.trim() || proposal.architecturalImplications,
    estimatedEffort: input.estimatedEffort.trim() || proposal.estimatedEffort,
    updatedAt: at,
    roleAssessments: {
      ...proposal.roleAssessments,
      ctoFeasibility: {
        employeeId: cto.id,
        feasible: input.feasible,
        architecturalImplications: input.architecturalImplications.trim(),
        estimatedEffort: input.estimatedEffort.trim(),
        at,
      },
    },
  };
}

export function planProductImplementation(
  proposal: ProductProposal,
  pm: Pick<Employee, 'id' | 'title'>,
  input: { acceptanceCriteria: string[]; milestoneNote: string; at?: string },
): ProductProposal {
  const at = input.at ?? new Date().toISOString();
  return {
    ...proposal,
    acceptanceCriteria: input.acceptanceCriteria.length ? input.acceptanceCriteria : proposal.acceptanceCriteria,
    updatedAt: at,
    roleAssessments: {
      ...proposal.roleAssessments,
      pmAcceptance: {
        employeeId: pm.id,
        acceptanceCriteria: input.acceptanceCriteria,
        milestoneNote: input.milestoneNote.trim(),
        at,
      },
    },
  };
}

export function advisorEvaluateProductProposal(
  proposal: ProductProposal,
  advisor: Pick<Employee, 'id' | 'title'>,
  input: {
    assessment: string;
    alternativesConsidered: string[];
    risks: string[];
    jevFit?: JevDecisionFit;
    jevSummary?: string;
    at?: string;
  },
): { ok: true; proposal: ProductProposal; jevFitOk?: boolean } | { ok: false; message: string } {
  if (!/advisor/i.test(advisor.title)) {
    return { ok: false, message: 'Independent product evaluation requires the Advisor role.' };
  }
  let jevFitOk: boolean | undefined;
  let jevSummary = input.jevSummary;
  if (input.jevFit) {
    const gate = evaluateJevDecisionFit(input.jevFit);
    jevFitOk = gate.ok;
    if (!gate.ok) {
      jevSummary = `JEV skipped (${gate.reasons[0] ?? 'fit policy'})`;
    }
  }
  const at = input.at ?? new Date().toISOString();
  return {
    ok: true,
    jevFitOk,
    proposal: {
      ...proposal,
      updatedAt: at,
      roleAssessments: {
        ...proposal.roleAssessments,
        advisorEvaluation: {
          employeeId: advisor.id,
          assessment: input.assessment.trim(),
          alternativesConsidered: input.alternativesConsidered,
          risks: input.risks,
          ...(jevSummary ? { jevSummary } : {}),
          at,
        },
      },
    },
  };
}

export function recordCuratorDecisionRef(
  proposal: ProductProposal,
  curator: Pick<Employee, 'id' | 'title'>,
  decisionRecordId: string,
  at = new Date().toISOString(),
): ProductProposal {
  return {
    ...proposal,
    updatedAt: at,
    roleAssessments: {
      ...proposal.roleAssessments,
      curatorDecisionRef: { employeeId: curator.id, decisionRecordId, at },
    },
  };
}

export function transitionProductProposal(
  proposal: ProductProposal,
  to: ProductEvolutionStage,
  input: {
    at?: string;
    actorEmployeeId?: string;
    note?: string;
    authorisedScope?: string;
    confirmSpeculativeHypothesis?: boolean;
    rejectionReason?: string;
    deferredUntil?: string;
    linkedGapId?: string;
    linkedTaskId?: string;
    supervisorBranch?: string;
    regressionPassed?: boolean;
    independentReviewPassed?: boolean;
    deploymentMode?: ProductProposal['deploymentMode'];
    supervisorRestartRequired?: boolean;
  } = {},
): { ok: true; proposal: ProductProposal } | { ok: false; message: string } {
  if (!ALLOWED[proposal.stage].includes(to)) {
    return { ok: false, message: `Cannot move a ${proposal.stage} product proposal to ${to}.` };
  }
  if (to === 'approval') {
    if (proposal.evidenceKind === 'speculative_hypothesis' && !input.confirmSpeculativeHypothesis && !proposal.hypothesisConfirmedByHuman) {
      return {
        ok: false,
        message: 'Speculative or inferred preferences cannot be approved as requirements without explicit owner confirmation.',
      };
    }
    if (!(input.authorisedScope ?? proposal.authorisedScope)?.trim()) {
      return { ok: false, message: 'Approval must name the authorised scope.' };
    }
    if (!input.actorEmployeeId) {
      return { ok: false, message: 'Approval requires an explicit human principal id.' };
    }
  }
  if (to === 'implementation') {
    if (!proposal.authorisedScope?.trim()) {
      return { ok: false, message: 'Cannot start implementation without an approved scope.' };
    }
    if (!(input.linkedTaskId ?? proposal.linkedTaskId) || !(input.linkedGapId ?? proposal.linkedGapId)) {
      return { ok: false, message: 'Supervised implementation requires a linked CapabilityGap and WorkforceTask.' };
    }
  }
  if (to === 'review' && !input.regressionPassed && !proposal.regressionPassed) {
    return { ok: false, message: 'Regression tests must pass before review.' };
  }
  if (to === 'deployment') {
    if (!input.independentReviewPassed && !proposal.independentReviewPassed) {
      return { ok: false, message: 'Independent review is required before supervised deployment.' };
    }
  }
  if (to === 'rejected' && !input.rejectionReason?.trim() && !proposal.rejectionReason) {
    return { ok: false, message: 'Rejection requires a reason.' };
  }
  const at = input.at ?? new Date().toISOString();
  return {
    ok: true,
    proposal: {
      ...proposal,
      stage: to,
      updatedAt: at,
      ...(to === 'approval' ? {
        authorisedScope: (input.authorisedScope ?? proposal.authorisedScope)!.trim(),
        ...(input.confirmSpeculativeHypothesis ? { hypothesisConfirmedByHuman: true } : {}),
      } : {}),
      ...(to === 'rejected' ? { rejectionReason: (input.rejectionReason ?? proposal.rejectionReason)!.trim() } : {}),
      ...(to === 'deferred' && input.deferredUntil ? { deferredUntil: input.deferredUntil } : {}),
      ...(input.linkedGapId ? { linkedGapId: input.linkedGapId } : {}),
      ...(input.linkedTaskId ? { linkedTaskId: input.linkedTaskId } : {}),
      ...(input.supervisorBranch ? { supervisorBranch: input.supervisorBranch } : {}),
      ...(typeof input.regressionPassed === 'boolean' ? { regressionPassed: input.regressionPassed } : {}),
      ...(typeof input.independentReviewPassed === 'boolean' ? { independentReviewPassed: input.independentReviewPassed } : {}),
      ...(input.deploymentMode ? { deploymentMode: input.deploymentMode } : {}),
      ...(typeof input.supervisorRestartRequired === 'boolean' ? { supervisorRestartRequired: input.supervisorRestartRequired } : {}),
      history: [...proposal.history, { at, from: proposal.stage, to, actorEmployeeId: input.actorEmployeeId, note: input.note }],
    },
  };
}

export function evaluateProductOutcome(
  proposal: ProductProposal,
  metrics: Omit<ProductOutcomeMetrics, 'netPositive' | 'evaluatedAt'> & { evaluatedAt?: string },
  actorEmployeeId?: string,
): { ok: true; proposal: ProductProposal; outcome: ProductOutcomeMetrics } | { ok: false; message: string } {
  if (proposal.stage !== 'deployment' && proposal.stage !== 'outcome_evaluation') {
    return { ok: false, message: 'Evaluate outcomes only after supervised deployment.' };
  }
  if (!metrics.operationalEvidence.trim()) {
    return { ok: false, message: 'Operational evidence is required to evaluate a product change.' };
  }
  const evaluatedAt = metrics.evaluatedAt ?? new Date().toISOString();
  // Never reward code/feature count; require real problem/reliability/time gain without bloat.
  const netPositive = (metrics.problemsResolved > 0 || metrics.reliabilityImproved || metrics.timeSavedMinutes > 0)
    && metrics.complexityDelta <= 2;
  const outcome: ProductOutcomeMetrics = {
    ...metrics,
    evaluatedAt,
    netPositive,
  };
  if (proposal.stage === 'deployment') {
    const moved = transitionProductProposal(proposal, 'outcome_evaluation', {
      at: evaluatedAt,
      actorEmployeeId,
      note: netPositive ? 'Outcome evaluation positive.' : 'Outcome evaluation did not demonstrate net improvement; consider rollback.',
    });
    if (!moved.ok) return moved;
    return { ok: true, proposal: { ...moved.proposal, outcome }, outcome };
  }
  return { ok: true, proposal: { ...proposal, updatedAt: evaluatedAt, outcome }, outcome };
}
