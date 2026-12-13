import type {
  AcceptanceCriterion,
  WorkRosterEntry,
  WorkSpecification,
  WorkStep,
  WorkStepExecutor,
  VerificationProcedure,
} from '../types.js';
import { complexitySignalCount, selectIndependentReviewPolicy } from './policy.js';
import type { IndependentReviewLevel, IndependentReviewPlan } from './types.js';
import { INDEPENDENT_REVIEW_LEVEL_LABELS } from './types.js';

function reviewedProcedure(description: string): VerificationProcedure {
  return {
    method: 'reviewed',
    requiredEvidence: ['review'],
    acceptedProducers: ['employee', 'human'],
    description,
  };
}

function resolveReviewer(
  roster: readonly WorkRosterEntry[],
  implementerIds: Set<string>,
  prefer: Array<'critical_reviewer' | 'independent_reviewer' | 'qa_engineer' | 'advisor'>,
): WorkRosterEntry | undefined {
  const active = roster.filter((item) => item.status === 'active');
  for (const key of prefer) {
    const found = active.find((item) => item.templateKey === key && !implementerIds.has(item.id));
    if (found) return found;
  }
  return active.find((item) => /review|qa|advisor/i.test(`${item.templateKey ?? ''} ${item.title}`) && !implementerIds.has(item.id));
}

function makeStep(input: {
  id: string;
  title: string;
  description: string;
  purpose: WorkStep['purpose'];
  role: string;
  executor: WorkStepExecutor;
  employeeId?: string;
  dependsOn: string[];
  criterionIds: string[];
  maxAttempts: number;
  estimatedCostUsd: number;
}): WorkStep {
  return {
    id: input.id,
    title: input.title,
    description: input.description,
    purpose: input.purpose,
    role: input.role,
    ...(input.employeeId ? { employeeId: input.employeeId } : {}),
    executor: input.executor,
    actions: input.purpose === 'advise' ? ['advise'] : ['analyse'],
    dependsOn: input.dependsOn,
    requiredSkills: input.purpose === 'advise' ? ['work-execution', 'jev-decision'] : ['work-execution'],
    tools: [],
    expectedArtefacts: ['Review notes'],
    acceptanceCriterionIds: input.criterionIds,
    workKind: 'general',
    state: 'pending',
    attempts: 0,
    maxAttempts: input.maxAttempts,
    estimatedCostUsd: input.estimatedCostUsd,
    costUsd: 0,
    modelCalls: 0,
    evidence: [],
    artefacts: [],
    handoffs: [],
  };
}

/**
 * Attach Independent Verification & Adversarial Review to a freshly specified WorkSpecification.
 * Injects review steps before deliver/apply when policy requires them, without a parallel task system.
 */
export function attachIndependentReview(
  spec: WorkSpecification,
  input: {
    roster: readonly WorkRosterEntry[];
    previousFailures?: number;
    newId: (prefix: string) => string;
    now: string;
    userRequiresHuman?: boolean;
  },
): WorkSpecification {
  const implementerIds = new Set(
    spec.steps
      .filter((step) => step.purpose === 'work' && step.executor !== 'deterministic')
      .map((step) => step.employeeId)
      .filter((id): id is string => Boolean(id)),
  );
  const hasIndependentReviewer = Boolean(resolveReviewer(input.roster, implementerIds, ['critical_reviewer', 'independent_reviewer', 'qa_engineer']));
  const hasAdvisor = input.roster.some((item) => item.status === 'active' && item.templateKey === 'advisor');
  const hasHuman = input.roster.some((item) => item.status === 'active' && item.actorKind === 'human');
  const deterministicCoverage = spec.acceptanceCriteria.some((item) =>
    ['tests_pass', 'build_passes', 'state_persisted', 'plan_complete', 'delegation_confirmed'].includes(item.verification.method));

  const selected = selectIndependentReviewPolicy({
    workKind: spec.workKind,
    mode: spec.mode,
    policy: spec.policy,
    risks: spec.risks,
    complexitySignals: complexitySignalCount(spec.request),
    previousFailures: input.previousFailures,
    deterministicCoverage,
    hasIndependentReviewer,
    hasAdvisor,
    hasHuman,
    costCeilingUsd: spec.limits.maxCostUsd,
    userRequiresHuman: input.userRequiresHuman,
  });

  const deliver = spec.steps.find((step) => step.purpose === 'deliver');
  const apply = spec.steps.find((step) => step.purpose === 'apply');
  const existingReview = spec.steps.some((step) => step.purpose === 'review');
  const workStepIds = spec.steps
    .filter((step) => step.purpose === 'work' || step.purpose === 'advise')
    .map((step) => step.id);
  const anchorDepends = apply
    ? spec.steps.filter((step) => step.purpose === 'work').map((step) => step.id)
    : workStepIds.length
      ? workStepIds
      : spec.steps.filter((step) => step.id !== deliver?.id).map((step) => step.id);

  let steps = [...spec.steps];
  let criteria = [...spec.acceptanceCriteria];
  const insertedIds: string[] = [];
  const assignedReviewerIds: string[] = [];

  const insertBeforeTerminal = (step: WorkStep) => {
    const terminalKeys = new Set(steps.filter((item) => ['apply', 'deploy', 'deliver', 'confirm'].includes(item.purpose) || item.purpose === 'deliver').map((item) => item.id));
    // Prefer inserting before apply when present; else before deliver.
    const beforeId = apply?.id ?? deliver?.id;
    const index = beforeId ? steps.findIndex((item) => item.id === beforeId) : steps.length;
    steps = [...steps.slice(0, Math.max(0, index)), step, ...steps.slice(Math.max(0, index))];
    insertedIds.push(step.id);
    // Terminal steps should depend on the new review.
    steps = steps.map((item) => {
      if (!beforeId || item.id !== beforeId) return item;
      if (item.dependsOn.includes(step.id)) return item;
      return { ...item, dependsOn: [...item.dependsOn, step.id] };
    });
    void terminalKeys;
  };

  // Level 1 self-review: only as its own criterion when higher review levels are not already planned.
  // Complex work relies on independent/adversarial review instead of an extra self-check gate.
  if (
    selected.requiredLevels.includes(1)
    && !selected.requiredLevels.includes(2)
    && !selected.requiredLevels.includes(3)
    && !spec.steps.some((step) => /self-review/i.test(step.title))
  ) {
    const implementerIndex = steps.findIndex((step) => step.purpose === 'work' && step.executor !== 'deterministic');
    const cid = input.newId('WCRIT');
    criteria.push({
      id: cid,
      text: 'The executor checked the result against the acceptance criteria and recorded what remains uncertain.',
      verification: reviewedProcedure('Self-review against acceptance criteria (low-risk). Not independent.'),
      status: 'unverified',
      evidenceRefs: [],
    });
    // Proportionate: attach self-review to the implementer step rather than adding another assignment.
    if (implementerIndex >= 0) {
      const implementer = steps[implementerIndex]!;
      steps[implementerIndex] = {
        ...implementer,
        acceptanceCriterionIds: [...implementer.acceptanceCriterionIds, cid],
        description: `${implementer.description}\n\nBefore finishing, check each acceptance criterion yourself and state remaining uncertainties. Self-review is not independent verification.`,
      };
    }
  }

  if (selected.requiredLevels.includes(2) && !existingReview) {
    const reviewer = resolveReviewer(input.roster, implementerIds, ['qa_engineer', 'independent_reviewer', 'critical_reviewer']);
    if (reviewer) {
      assignedReviewerIds.push(reviewer.id);
      const cid = input.newId('WCRIT');
      criteria.push({
        id: cid,
        text: 'An employee other than the implementer reviewed the deliverable against the Work Specification.',
        verification: reviewedProcedure('Independent peer review. The implementer’s confidence claims are not authoritative evidence.'),
        status: 'unverified',
        evidenceRefs: [],
      });
      const step = makeStep({
        id: input.newId('WSTEP'),
        title: 'Independent review',
        description: [
          'Examine the deliverable against the original objective, approved Work Specification and acceptance criteria.',
          'Use recorded evidence and artefacts. Do not treat the implementer’s unsupported confidence as proof.',
          'Report specific defects with location and recommended action. Vague criticism is not a finding.',
        ].join(' '),
        purpose: 'review',
        role: reviewer.templateKey ?? 'reviewer',
        executor: reviewer.actorKind === 'human' ? 'human' : 'employee',
        employeeId: reviewer.id,
        dependsOn: insertedIds.length ? [insertedIds.at(-1)!] : anchorDepends.slice(-1),
        criterionIds: [cid],
        maxAttempts: 1,
        estimatedCostUsd: 0.05,
      });
      insertBeforeTerminal(step);
    }
  }

  if (selected.requiredLevels.includes(3)) {
    const adversarial = resolveReviewer(input.roster, implementerIds, ['advisor', 'critical_reviewer', 'independent_reviewer'])
      ?? (hasAdvisor ? input.roster.find((item) => item.templateKey === 'advisor' && item.status === 'active') : undefined);
    if (adversarial) {
      assignedReviewerIds.push(adversarial.id);
      const cid = input.newId('WCRIT');
      criteria.push({
        id: cid,
        text: 'An adversarial review challenged assumptions, missing requirements, failure cases and unintended consequences.',
        verification: reviewedProcedure('Adversarial review. Findings must be specific; Advisor remains advisory-only.'),
        status: 'unverified',
        evidenceRefs: [],
      });
      const asAdvisor = adversarial.templateKey === 'advisor';
      const step = makeStep({
        id: input.newId('WSTEP'),
        title: asAdvisor ? 'Advisor adversarial challenge' : 'Adversarial review',
        description: [
          'Actively try to break the result: incorrect assumptions, missing requirements, contradictory evidence,',
          'security and architectural weaknesses, failure cases and unintended consequences.',
          'Assess reasoning and trade-offs, not merely surface implementation details.',
          'Emit FINDING [severity|blocking] location: … — description — action: … lines for each verified defect.',
          'You do not execute repairs or rewrite approvals.',
        ].join(' '),
        purpose: asAdvisor ? 'advise' : 'review',
        role: asAdvisor ? 'advisor' : (adversarial.templateKey ?? 'critical_reviewer'),
        executor: asAdvisor ? 'advisor' : (adversarial.actorKind === 'human' ? 'human' : 'employee'),
        employeeId: adversarial.id,
        dependsOn: insertedIds.length ? [insertedIds.at(-1)!] : anchorDepends.slice(-1),
        criterionIds: [cid],
        maxAttempts: 1,
        estimatedCostUsd: 0.08,
      });
      insertBeforeTerminal(step);
    }
  }

  if (selected.requiredLevels.includes(4)) {
    const human = input.roster.find((item) => item.status === 'active' && item.actorKind === 'human');
    const cid = input.newId('WCRIT');
    criteria.push({
      id: cid,
      text: 'A human principal reviewed the consequential result before acceptance.',
      verification: {
        method: 'reviewed',
        requiredEvidence: ['review'],
        acceptedProducers: ['human'],
        description: 'Human review for consequential or restricted work.',
      },
      status: 'unverified',
      evidenceRefs: [],
    });
    const step = makeStep({
      id: input.newId('WSTEP'),
      title: 'Human review',
      description: 'Principal judgment required. Confirm the result is acceptable given the risks, or reject with reasons.',
      purpose: 'review',
      role: 'human',
      executor: 'human',
      employeeId: human?.id,
      dependsOn: insertedIds.length ? [insertedIds.at(-1)!] : anchorDepends.slice(-1),
      criterionIds: [cid],
      maxAttempts: 1,
      estimatedCostUsd: 0,
    });
    insertBeforeTerminal(step);
    if (human) assignedReviewerIds.push(human.id);
  }

  const baselineCriterionIds = criteria
    .filter((item) => ['tests_pass', 'build_passes', 'state_persisted'].includes(item.verification.method))
    .map((item) => item.id);

  const plan: IndependentReviewPlan = {
    requiredLevels: selected.requiredLevels,
    rationale: selected.rationale,
    ...(assignedReviewerIds[0] ? { reviewerEmployeeId: assignedReviewerIds[0] } : {}),
    ...(assignedReviewerIds[1] ? { adversarialReviewerEmployeeId: assignedReviewerIds[1] } : {}),
    humanRequired: selected.humanRequired,
    maxRepairRounds: Math.max(spec.limits.maxRepairRounds, selected.maxRepairRounds),
    costBudgetUsd: selected.costBudgetUsd,
    baselineCriterionIds,
    disposition: 'pending',
    assignedReviewerIds: [...new Set(assignedReviewerIds)],
    openBlockingCount: 0,
    repairAttempts: 0,
  };

  const levelLabel = selected.requiredLevels.map((level) => `${level}:${INDEPENDENT_REVIEW_LEVEL_LABELS[level as IndependentReviewLevel]}`).join(', ');

  return {
    ...spec,
    steps,
    acceptanceCriteria: criteria,
    limits: { ...spec.limits, maxRepairRounds: plan.maxRepairRounds },
    independentReview: plan,
    reviewFindings: spec.reviewFindings ?? [],
    approach: `${spec.approach} Independent verification levels: ${levelLabel}.`,
    audit: [
      ...spec.audit,
      {
        at: input.now,
        actor: 'work-engine',
        event: 'independent_review_planned',
        detail: `${levelLabel}. ${selected.rationale[0] ?? ''}`.trim(),
      },
    ],
    updatedAt: input.now,
  };
}

/** Refuse revisions that drop or strip baseline verification criteria. */
export function guardBaselineCriteria(
  before: WorkSpecification,
  after: WorkSpecification,
): { ok: true } | { ok: false; message: string } {
  const baseline = before.independentReview?.baselineCriterionIds ?? [];
  if (!baseline.length) return { ok: true };
  for (const id of baseline) {
    const prev = before.acceptanceCriteria.find((item) => item.id === id);
    const next = after.acceptanceCriteria.find((item) => item.id === id);
    if (!prev) continue;
    if (!next) return { ok: false, message: 'Baseline verification criteria cannot be removed to satisfy acceptance.' };
    if (next.verification.method !== prev.verification.method) {
      return { ok: false, message: 'Baseline verification methods cannot be weakened by the implementer.' };
    }
    if (next.verification.acceptedProducers.every((producer) => producer === 'employee')
      && prev.verification.acceptedProducers.some((producer) => producer === 'supervisor' || producer === 'deterministic')) {
      return { ok: false, message: 'Baseline criteria cannot be rewritten to accept only employee self-reports.' };
    }
  }
  return { ok: true };
}

export function summarizeIndependentReview(spec: WorkSpecification): string {
  const plan = spec.independentReview;
  if (!plan) return 'No independent review plan.';
  const levels = plan.requiredLevels.map((level) => INDEPENDENT_REVIEW_LEVEL_LABELS[level]).join(' + ');
  const open = (spec.reviewFindings ?? []).filter((item) => item.status === 'open').length;
  const blocking = plan.openBlockingCount;
  return `${levels} · disposition ${plan.disposition} · ${open} open finding(s) (${blocking} blocking) · repair ${plan.repairAttempts}/${plan.maxRepairRounds}`;
}

export type { AcceptanceCriterion };
