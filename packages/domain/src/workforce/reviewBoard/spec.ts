import { stableHash } from '../workEngine/intake.js';
import { WORK_SPEC_SCHEMA, WORK_SPEC_SCHEMA_VERSION } from '../workEngine/types.js';
import type { AcceptanceCriterion, VerificationProcedure, WorkSpecification, WorkStep } from '../workEngine/types.js';
import type { AudienceReview } from './types.js';

export const HAT_SERVICE_KIND = 'audience_review.hat';
export const CONSOLIDATE_SERVICE_KIND = 'audience_review.consolidate';
export const ANALYST_ROLE = 'audience_review_analyst';

/** A hat counts only once MCC itself has checked its output; the model's word is not evidence. */
const HAT_VALIDATED: VerificationProcedure = {
  method: 'requirements_checked',
  requiredEvidence: ['review'],
  acceptedProducers: ['deterministic'],
  description: 'MCC checked the reviewer output: right hat, every criterion scored, anchors found in the reviewed text, no other reviewer’s feedback.',
};

const REPORT_BUILT: VerificationProcedure = {
  method: 'artefact_exists',
  requiredEvidence: ['document'],
  acceptedProducers: ['deterministic'],
  description: 'MCC built the consolidated report from the individual reviews.',
};

export function hatServiceRef(reviewId: string, runId: string): string {
  return `${reviewId}:${runId}`;
}

export function parseHatServiceRef(ref: string): { reviewId: string; runId: string } | undefined {
  const index = ref.lastIndexOf(':');
  return index > 0 ? { reviewId: ref.slice(0, index), runId: ref.slice(index + 1) } : undefined;
}

/**
 * One Work Engine specification per review. Every hat is its own `service_call` step with
 * its own budget estimate, so the engine's budget, cancellation, retry and restart recovery
 * apply to each reviewer. Nothing in the spec can publish or approve anything.
 */
export function buildReviewWorkSpec(input: {
  review: AudienceReview;
  specId: string;
  organizationId: string;
  analystEmployeeId?: string;
  requesterId: string;
  estimatedCostPerHat: number;
  passesPerHat: number;
  newId: (prefix: string) => string;
  now: string;
}): WorkSpecification {
  const { review, now } = input;
  const base = (over: Partial<WorkStep> & Pick<WorkStep, 'id' | 'title' | 'description' | 'purpose' | 'executor'>): WorkStep => ({
    role: ANALYST_ROLE,
    ...(input.analystEmployeeId ? { employeeId: input.analystEmployeeId } : {}),
    actions: ['analyse'],
    dependsOn: [],
    requiredSkills: [],
    tools: [],
    expectedArtefacts: [],
    acceptanceCriterionIds: [],
    workKind: 'writing',
    state: 'pending',
    attempts: 0,
    maxAttempts: 2,
    estimatedCostUsd: 0,
    costUsd: 0,
    modelCalls: 0,
    evidence: [],
    artefacts: [],
    handoffs: [],
    ...over,
  });

  const criteria: AcceptanceCriterion[] = [];
  const hatSteps = review.runs.map((run) => {
    const hat = review.hats.find((item) => item.id === run.hatId);
    const criterionId = input.newId('WCRIT');
    criteria.push({ id: criterionId, text: `${hat?.name ?? run.hatId} produced a validated review of the exact version.`, verification: HAT_VALIDATED, status: 'unverified', evidenceRefs: [] });
    return base({
      id: input.newId('WSTEP'),
      title: `Review as ${hat?.name ?? run.hatId}`,
      description: `${hat?.mode === 'informed' ? 'Informed' : 'Cold'} reading of “${review.source.title}” (version ${review.source.versionHash.slice(0, 12)}). Sees no other reviewer’s feedback.`,
      purpose: 'review',
      executor: 'service_call',
      service: { kind: HAT_SERVICE_KIND, ref: hatServiceRef(review.id, run.id) },
      acceptanceCriterionIds: [criterionId],
      estimatedCostUsd: input.estimatedCostPerHat,
    });
  });

  const reportCriterion = input.newId('WCRIT');
  criteria.push({ id: reportCriterion, text: 'The consolidated report keeps individual, minority and polarising views and states its coverage.', verification: REPORT_BUILT, status: 'unverified', evidenceRefs: [] });
  const consolidate = base({
    id: input.newId('WSTEP'),
    title: 'Consolidate the panel',
    description: 'Aggregate scores per hat and criterion, find consensus, disagreement and minority findings, and prioritise recommendations. Deterministic; no model call.',
    purpose: 'work',
    executor: 'service_call',
    service: { kind: CONSOLIDATE_SERVICE_KIND, ref: review.id },
    dependsOn: hatSteps.map((step) => step.id),
    acceptanceCriterionIds: [reportCriterion],
    expectedArtefacts: ['Consolidated audience report'],
  });
  const deliver = base({
    id: input.newId('WSTEP'),
    title: 'Verify and deliver the result',
    description: 'Check every acceptance criterion against recorded evidence.',
    purpose: 'deliver',
    executor: 'deterministic',
    actions: ['read'],
    dependsOn: [consolidate.id],
  });

  const steps = [...hatSteps, consolidate, deliver];
  const request = `Audience review of “${review.source.title}” with ${review.hats.length} reviewer hat(s). Objective: ${review.config.objective || 'general reader response'}.`;
  return {
    schema: WORK_SPEC_SCHEMA,
    schemaVersion: WORK_SPEC_SCHEMA_VERSION,
    id: input.specId,
    organizationId: input.organizationId,
    revision: 1,
    revisions: [{ revision: 1, at: now, actor: input.requesterId, reason: 'Created by the Audience Review Board.' }],
    title: `Audience review: ${review.source.title}`.slice(0, 90),
    request,
    objective: review.config.objective || 'Simulated reader response from a panel of reviewer hats.',
    workKind: 'writing',
    mode: 'full',
    policy: 'bounded_autonomous',
    state: 'specified',
    requesterId: input.requesterId,
    ...(input.analystEmployeeId ? { coordinatorEmployeeId: input.analystEmployeeId } : {}),
    context: {
      summary: review.config.informedContext ? `Informed reviewers get background up to: ${review.config.informedContext.boundary ?? 'the stated context'}.` : 'Cold reading only.',
      refs: (review.config.informedContext?.refs ?? []).map((ref) => ({ kind: 'record' as const, ref })),
      snapshotHash: stableHash(`${review.source.versionHash}:${review.config.informedContext?.summary ?? ''}`),
      retrievedAt: now,
    },
    requirements: ['Every hat reviews the same exact version independently.', 'Simulated feedback is never presented as real reader research.'],
    constraints: ['Analyse only. No publishing, sending, approval or rewriting of the work.', `Budget ceiling $${review.config.maxBudgetUsd.toFixed(2)}.`],
    approach: `${review.hats.length} independent reader steps, then deterministic consolidation.`,
    alternatives: [],
    steps,
    acceptanceCriteria: criteria,
    deliverables: [{ id: input.newId('WDELIV'), title: 'Consolidated audience report', kind: 'report', stepId: consolidate.id, produced: false }],
    risks: [{ text: 'Simulated readers can be more agreeable or more articulate than real ones.', level: 'medium' }],
    approvals: [],
    limits: {
      maxCostUsd: review.config.maxBudgetUsd,
      maxModelCalls: Math.max(1, review.runs.length * input.passesPerHat + 2),
      maxSteps: steps.length,
      maxAttemptsPerStep: 2,
      maxRepairRounds: 0,
      maxDelegationDepth: 0,
      permittedActions: [],
    },
    usage: { costUsd: 0, modelCalls: 0, stepsExecuted: 0 },
    repairRounds: 0,
    audit: [{ at: now, actor: input.requesterId, event: 'specified', detail: request }],
    createdAt: now,
    updatedAt: now,
  };
}
