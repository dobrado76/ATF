import { ANALYST_ROLE } from '../reviewBoard/index.js';
import { stableHash } from '../workEngine/intake.js';
import { WORK_SPEC_SCHEMA, WORK_SPEC_SCHEMA_VERSION } from '../workEngine/types.js';
import type { AcceptanceCriterion, VerificationProcedure, WorkSpecification, WorkStep } from '../workEngine/types.js';
import { CHIEF_EDITOR_ROLE, WRITER_ROLE, type EditorialCycle } from './types.js';

export const EDITORIAL_REVIEW_SERVICE_KIND = 'editorial.review';
export const EDITORIAL_CHIEF_EDITOR_SERVICE_KIND = 'editorial.chief_editor';
export const EDITORIAL_WRITER_SERVICE_KIND = 'editorial.writer';
export const EDITORIAL_HANDOFF_SERVICE_KIND = 'editorial.handoff';

export function editorialStepRef(cycleId: string, round: number): string {
  return `${cycleId}:${round}`;
}

export function parseEditorialStepRef(ref: string): { cycleId: string; round: number } | undefined {
  const index = ref.lastIndexOf(':');
  if (index <= 0) return undefined;
  const round = Number(ref.slice(index + 1));
  if (!Number.isInteger(round) || round < 1) return undefined;
  return { cycleId: ref.slice(0, index), round };
}

const STEP_VERIFIED: VerificationProcedure = {
  method: 'requirements_checked',
  requiredEvidence: ['review'],
  acceptedProducers: ['deterministic'],
  description: 'Editorial loop step recorded deterministic evidence without approving or triggering publication.',
};

const HANDOFF_VERIFIED: VerificationProcedure = {
  method: 'artefact_exists',
  requiredEvidence: ['document'],
  acceptedProducers: ['deterministic'],
  description: 'Chief Editor produced an owner publication hand-off pinned to the exact final versionHash.',
};

/**
 * Build one Work Engine specification for an Editorial revision cycle.
 *
 * Rounds are strictly bounded by `cycle.maxRevisionRounds` (default 3).
 * When the Chief Editor marks the piece ready in an earlier round, remaining
 * revision steps short-circuit cleanly to the owner hand-off.
 * Nothing in this spec can publish, send, or approve outbound publication.
 */
export function buildEditorialWorkSpec(input: {
  cycle: EditorialCycle;
  specId: string;
  organizationId: string;
  requesterId: string;
  maxBudgetUsd?: number;
  newId: (prefix: string) => string;
  now: string;
}): WorkSpecification {
  const { cycle, now } = input;
  const maxRounds = cycle.maxRevisionRounds;
  const base = (over: Partial<WorkStep> & Pick<WorkStep, 'id' | 'title' | 'description' | 'purpose' | 'executor' | 'role'>): WorkStep => ({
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

  const steps: WorkStep[] = [];
  const criteria: AcceptanceCriterion[] = [];
  let previousStepId: string | undefined;

  for (let round = 1; round <= maxRounds; round += 1) {
    const reviewStep = base({
      id: input.newId('WSTEP'),
      role: ANALYST_ROLE,
      employeeId: cycle.analystEmployeeId ?? cycle.chiefEditorEmployeeId ?? input.requesterId,
      title: `Round ${round}: Audience Review Board`,
      description: `Run Audience Review Board on the pinned draft for round ${round}.`,
      purpose: 'review',
      executor: 'service_call',
      service: { kind: EDITORIAL_REVIEW_SERVICE_KIND, ref: editorialStepRef(cycle.id, round) },
      dependsOn: previousStepId ? [previousStepId] : [],
    });
    const briefStep = base({
      id: input.newId('WSTEP'),
      role: CHIEF_EDITOR_ROLE,
      employeeId: cycle.chiefEditorEmployeeId ?? input.requesterId,
      title: `Round ${round}: Chief Editor revision brief`,
      description: 'Synthesise panel findings into one concrete brief, flag polarising views, and decide whether to revise or hand off.',
      purpose: 'review',
      executor: 'service_call',
      service: { kind: EDITORIAL_CHIEF_EDITOR_SERVICE_KIND, ref: editorialStepRef(cycle.id, round) },
      dependsOn: [reviewStep.id],
    });
    steps.push(reviewStep, briefStep);
    previousStepId = briefStep.id;

    if (round < maxRounds) {
      const writerStep = base({
        id: input.newId('WSTEP'),
        role: WRITER_ROLE,
        employeeId: cycle.writerEmployeeId ?? cycle.chiefEditorEmployeeId ?? input.requesterId,
        title: `Round ${round}: Writer revision`,
        description: 'Revise the pinned draft against the Chief Editor brief (skipped if already marked ready).',
        purpose: 'work',
        actions: ['draft'],
        executor: 'service_call',
        service: { kind: EDITORIAL_WRITER_SERVICE_KIND, ref: editorialStepRef(cycle.id, round) },
        dependsOn: [briefStep.id],
      });
      steps.push(writerStep);
      previousStepId = writerStep.id;
    }
  }

  const loopCriterion = input.newId('WCRIT');
  criteria.push({
    id: loopCriterion,
    text: 'Every executed review round was pinned to the exact draft versionHash and never approved publication.',
    verification: STEP_VERIFIED,
    status: 'unverified',
    evidenceRefs: [],
  });
  const handoffCriterion = input.newId('WCRIT');
  criteria.push({
    id: handoffCriterion,
    text: 'Chief Editor handed the final piece to the owner for HITL publication review.',
    verification: HANDOFF_VERIFIED,
    status: 'unverified',
    evidenceRefs: [],
  });

  const handoffStep = base({
    id: input.newId('WSTEP'),
    role: CHIEF_EDITOR_ROLE,
    employeeId: cycle.chiefEditorEmployeeId ?? input.requesterId,
    title: 'Hand off to owner for publication review',
    description: 'Mark editorial readiness and prepare owner hand-off. Outbound publication remains strictly HITL.',
    purpose: 'work',
    executor: 'service_call',
    service: { kind: EDITORIAL_HANDOFF_SERVICE_KIND, ref: cycle.id },
    dependsOn: previousStepId ? [previousStepId] : [],
    acceptanceCriterionIds: [loopCriterion, handoffCriterion],
    expectedArtefacts: ['Owner publication hand-off'],
  });
  const deliverStep = base({
    id: input.newId('WSTEP'),
    role: CHIEF_EDITOR_ROLE,
    employeeId: cycle.chiefEditorEmployeeId ?? input.requesterId,
    title: 'Verify and deliver editorial hand-off',
    description: 'Verify acceptance criteria against recorded evidence.',
    purpose: 'deliver',
    executor: 'deterministic',
    actions: ['read'],
    dependsOn: [handoffStep.id],
  });

  steps.push(handoffStep, deliverStep);

  const initialHash = cycle.versions[0]?.versionHash ?? '';
  const request = `Editorial revision loop for “${cycle.title}” (up to ${maxRounds} round(s), Graphic Designer visual review deferred past v1).`;
  return {
    schema: WORK_SPEC_SCHEMA,
    schemaVersion: WORK_SPEC_SCHEMA_VERSION,
    id: input.specId,
    organizationId: input.organizationId,
    revision: 1,
    revisions: [{ revision: 1, at: now, actor: input.requesterId, reason: 'Created by the Editorial revision loop.' }],
    title: `Editorial loop: ${cycle.title}`.slice(0, 90),
    request,
    objective: cycle.objective || 'Review, revise against Chief Editor brief, re-review, and hand off to owner for HITL publication review.',
    workKind: 'writing',
    mode: 'full',
    policy: 'bounded_autonomous',
    state: 'specified',
    requesterId: input.requesterId,
    ...(cycle.chiefEditorEmployeeId ? { coordinatorEmployeeId: cycle.chiefEditorEmployeeId } : {}),
    context: {
      summary: `Editorial cycle ${cycle.id} starting at version ${initialHash.slice(0, 12)}.`,
      refs: [],
      snapshotHash: stableHash(`${cycle.id}:${initialHash}`),
      retrievedAt: now,
    },
    requirements: [
      'Chief Editor synthesises one concrete brief and never rewrites the draft directly.',
      'Writer revises against the Chief Editor brief; every review round is pinned to the exact versionHash.',
      'Panel feedback and editorial readiness never approve or trigger outbound publication.',
    ],
    constraints: [
      `Bounded to at most ${maxRounds} revision round(s).`,
      'Outbound publication remains strictly HITL.',
      'Graphic Designer visual review is out of scope for v1.',
    ],
    approach: 'Audience Review Board → Chief Editor brief → Writer revision → re-review → Owner publication hand-off.',
    alternatives: [],
    steps,
    acceptanceCriteria: criteria,
    deliverables: [{ id: input.newId('WDELIV'), title: 'Owner publication hand-off', kind: 'document', stepId: handoffStep.id, produced: false }],
    risks: [{ text: 'Simulated reader feedback is not empirical market research.', level: 'medium' }],
    approvals: [],
    limits: {
      maxCostUsd: Math.max(0, input.maxBudgetUsd ?? 2),
      maxModelCalls: Math.max(4, maxRounds * 12),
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
