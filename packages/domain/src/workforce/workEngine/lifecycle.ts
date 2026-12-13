import { authorizeStep, checkBudget, consumeApprovals, requestApproval } from './policy.js';
import {
  guardBaselineCriteria,
  openBlockingFindings,
  parseFindingsFromReviewOutput,
  planFindingRepair,
  recordReviewFinding,
  shouldEscalateReview,
  syncReviewDisposition,
} from './independentReview/index.js';
import type {
  AcceptanceCriterion,
  CriterionStatus,
  WorkArtefact,
  WorkEvidence,
  WorkOutcome,
  WorkResult,
  WorkSpecification,
  WorkSpecState,
  WorkStep,
  WorkStepState,
} from './types.js';

export type WorkExecutionReport = {
  state: 'done' | 'running' | 'awaiting_review' | 'failed' | 'blocked';
  evidence?: Array<Omit<WorkEvidence, 'at' | 'stepId'>>;
  artefacts?: WorkArtefact[];
  costUsd?: number;
  modelCalls?: number;
  output?: string;
  error?: string;
};

export type MaterializeResult =
  | { ok: true; taskId: string; delivered: boolean; note: string }
  | { ok: false; message: string };

/**
 * The engine owns lifecycle, permissions and persistence. Adapters do the work:
 * the desktop wires them to Workforce tasks and the supervisor, tests use fakes,
 * live tests use a real model and a real git worktree.
 */
export type WorkEngineAdapters = {
  now(): string;
  newId(prefix: string): string;
  persist(spec: WorkSpecification): void | Promise<void>;
  /** Create or find the assignment for a step, then confirm it reached its employee. */
  materialize?(spec: WorkSpecification, step: WorkStep): Promise<MaterializeResult>;
  execute(spec: WorkSpecification, step: WorkStep): Promise<WorkExecutionReport>;
  /** Re-read an asynchronous step (engineer queue, human assignee). Undefined means no change. */
  observe?(spec: WorkSpecification, step: WorkStep): Promise<WorkExecutionReport | undefined>;
  cancelStep?(spec: WorkSpecification, step: WorkStep): Promise<void>;
  recordLearning?(spec: WorkSpecification): void | Promise<void>;
  /** Optional Institutional Constitution for enforceable governance checks. */
  constitution?: import('../constitution/types.js').ConstitutionDocument;
};

const TERMINAL_STEP: ReadonlySet<WorkStepState> = new Set(['done', 'failed', 'blocked', 'skipped', 'canceled']);
const ASYNC_STEP: ReadonlySet<WorkStepState> = new Set(['running', 'delegated', 'awaiting_review']);
export const TERMINAL_SPEC: ReadonlySet<WorkSpecState> = new Set(['delivered', 'failed', 'canceled']);

const LEASE_MS = 10 * 60 * 1000;

function audit(spec: WorkSpecification, at: string, actor: string, event: string, detail?: string): WorkSpecification {
  return { ...spec, audit: [...spec.audit, { at, actor, event, ...(detail ? { detail } : {}) }].slice(-400), updatedAt: at };
}

function withStep(spec: WorkSpecification, stepId: string, change: (step: WorkStep) => WorkStep): WorkSpecification {
  return { ...spec, steps: spec.steps.map((step) => (step.id === stepId ? change(step) : step)) };
}

function stepOf(spec: WorkSpecification, stepId: string): WorkStep {
  return spec.steps.find((step) => step.id === stepId)!;
}

export function acquireLease(spec: WorkSpecification, holder: string, now: string): { ok: true; spec: WorkSpecification } | { ok: false; message: string } {
  if (spec.lease && spec.lease.holder !== holder && spec.lease.until > now) {
    return { ok: false, message: `Another run (${spec.lease.holder}) is advancing this work.` };
  }
  return { ok: true, spec: { ...spec, lease: { holder, until: new Date(Date.parse(now) + LEASE_MS).toISOString() } } };
}

export function releaseLease(spec: WorkSpecification): WorkSpecification {
  const rest = { ...spec };
  delete rest.lease;
  return rest;
}

export function applyReport(spec: WorkSpecification, stepId: string, report: WorkExecutionReport, now: string): WorkSpecification {
  const before = stepOf(spec, stepId);
  const evidence = (report.evidence ?? []).map((item) => ({ ...item, stepId, at: now }));
  const costUsd = report.costUsd ?? 0;
  const modelCalls = report.modelCalls ?? 0;
  let state: WorkStepState = report.state;
  let error = report.error;
  if (report.state === 'failed' && before.attempts < before.maxAttempts) {
    state = 'pending';
    error = `Attempt ${before.attempts} failed${report.error ? `: ${report.error}` : ''}. Retrying within limits.`;
  }
  const artefacts = [...before.artefacts];
  for (const artefact of report.artefacts ?? []) {
    if (!artefacts.some((item) => item.kind === artefact.kind && item.ref === artefact.ref)) artefacts.push({ ...artefact, stepId });
  }
  let next = withStep(spec, stepId, (step) => ({
    ...step,
    state,
    evidence: [...step.evidence, ...evidence],
    artefacts,
    costUsd: step.costUsd + costUsd,
    modelCalls: step.modelCalls + modelCalls,
    ...(report.output ? { output: report.output } : {}),
    ...(error ? { error } : state === 'done' ? { error: undefined } : {}),
    ...(TERMINAL_STEP.has(state) ? { finishedAt: now } : {}),
  }));
  next = {
    ...next,
    usage: { ...next.usage, costUsd: next.usage.costUsd + costUsd, modelCalls: next.usage.modelCalls + modelCalls },
    deliverables: next.deliverables.map((item) => {
      if (item.stepId !== stepId || item.produced) return item;
      const produced = artefacts.find((artefact) => artefact.kind === item.kind) ?? (state === 'done' ? artefacts[0] : undefined);
      return produced ? { ...item, produced: true, ref: produced.ref } : item;
    }),
  };
  if (TERMINAL_STEP.has(state)) {
    // A grant covers the bounded retries of this run of the step; a repair round or a later run asks again.
    next = consumeApprovals(next, next.approvals.filter((item) => item.state === 'granted' && item.stepId === stepId).map((item) => item.id), now);
  }
  if (state === 'done' && (before.purpose === 'review' || before.purpose === 'advise') && report.output) {
    const level = before.title.toLowerCase().includes('adversarial') || before.purpose === 'advise' ? 3
      : before.executor === 'human' ? 4
        : before.title.toLowerCase().includes('self-review') ? 1
          : 2;
    const parsed = parseFindingsFromReviewOutput(report.output, {
      idPrefix: `WFIND-${stepId}`,
      now,
      reviewLevel: level as 1 | 2 | 3 | 4,
      reviewerEmployeeId: before.employeeId,
      stepId,
    });
    for (const finding of parsed) next = recordReviewFinding(next, finding);
  }
  if (state !== before.state) next = audit(next, now, before.employeeId ?? 'work-engine', `step_${state}`, `${before.title}${error ? ` — ${error}` : ''}`);
  return next;
}

function dependencyState(spec: WorkSpecification, step: WorkStep): 'ready' | 'waiting' | 'broken' {
  for (const id of step.dependsOn) {
    const dep = spec.steps.find((item) => item.id === id);
    if (!dep) continue;
    if (dep.state === 'done' || dep.state === 'skipped') continue;
    if (dep.state === 'failed' || dep.state === 'blocked' || dep.state === 'canceled') return 'broken';
    return 'waiting';
  }
  return 'ready';
}

function evidenceFor(spec: WorkSpecification, criterion: AcceptanceCriterion): { pool: WorkEvidence[]; owners: WorkStep[] } {
  const owners = spec.steps.filter((step) => step.acceptanceCriterionIds.includes(criterion.id));
  if (criterion.verification.method === 'delegation_confirmed') {
    return { pool: spec.steps.flatMap((step) => step.evidence.filter((item) => item.kind === 'delegation')), owners };
  }
  return { pool: owners.flatMap((step) => step.evidence), owners };
}

export function evaluateCriterion(spec: WorkSpecification, criterion: AcceptanceCriterion): AcceptanceCriterion {
  const { method, requiredEvidence, acceptedProducers } = criterion.verification;
  if (method === 'plan_complete') {
    const complete = Boolean(spec.objective.trim()) && spec.steps.length > 0 && spec.acceptanceCriteria.length > 0;
    return { ...criterion, status: complete ? 'met' : 'unmet', evidenceRefs: complete ? [`spec:${spec.id}@r${spec.revision}`] : [], note: complete ? 'Checked from the specification structure.' : 'The specification is incomplete.' };
  }
  const { pool, owners } = evidenceFor(spec, criterion);
  const relevant = pool.filter((item) => requiredEvidence.includes(item.kind));
  const accepted = relevant.filter((item) => acceptedProducers.includes(item.producedBy));
  let status: CriterionStatus;
  let note: string | undefined;
  if (accepted.some((item) => item.passed === false)) {
    status = 'unmet';
    note = 'Evidence shows a failure.';
  } else if (method === 'delegation_confirmed') {
    const delegated = spec.steps.filter((step) => step.taskId && step.executor !== 'deterministic');
    const unconfirmed = delegated.filter((step) => !step.delivery?.confirmed);
    status = delegated.length && !unconfirmed.length ? 'met' : delegated.length ? 'unmet' : 'inconclusive';
    note = unconfirmed.length ? `Not confirmed: ${unconfirmed.map((step) => step.title).join(', ')}.` : undefined;
  } else if (accepted.length) {
    status = 'met';
  } else if (owners.length && owners.every((step) => step.state === 'skipped')) {
    status = 'inconclusive';
    note = owners[0]?.skipReason ?? 'The step was not executed.';
  } else if (relevant.length) {
    status = 'inconclusive';
    note = `Only ${[...new Set(relevant.map((item) => item.producedBy))].join('/')}-reported evidence. A self-reported claim does not verify this.`;
  } else {
    status = 'inconclusive';
    note = 'No evidence was recorded.';
  }
  return { ...criterion, status, evidenceRefs: accepted.map((item) => `${item.kind}:${item.ref}`), ...(note ? { note } : {}) };
}

export function deriveOutcome(spec: WorkSpecification): WorkOutcome {
  const steps = spec.steps.filter((step) => step.purpose !== 'deliver');
  if (steps.some((step) => step.state === 'blocked' || step.state === 'awaiting_approval')) return 'blocked';
  if (openBlockingFindings(spec).length) {
    return shouldEscalateReview(spec) ? 'blocked' : 'failed';
  }
  const criteria = spec.acceptanceCriteria.filter((criterion) => {
    const owners = spec.steps.filter((step) => step.acceptanceCriterionIds.includes(criterion.id));
    return !owners.length || owners.some((step) => step.state !== 'skipped');
  });
  const met = criteria.filter((item) => item.status === 'met').length;
  const unmet = criteria.filter((item) => item.status === 'unmet').length;
  const failedSteps = steps.filter((step) => step.state === 'failed').length;
  if (failedSteps && !met) return 'failed';
  if (criteria.length && met === criteria.length && !failedSteps) return 'verified';
  if (met) return 'partially_verified';
  if (unmet) return 'failed';
  return 'inconclusive';
}

function summarise(spec: WorkSpecification, outcome: WorkOutcome): string {
  const label: Record<WorkOutcome, string> = {
    verified: 'Verified',
    partially_verified: 'Partially verified',
    inconclusive: 'Inconclusive',
    blocked: 'Blocked',
    failed: 'Failed',
  };
  const done = spec.steps.filter((step) => step.state === 'done').length;
  const met = spec.acceptanceCriteria.filter((item) => item.status === 'met').length;
  return `${label[outcome]}: ${met} of ${spec.acceptanceCriteria.length} acceptance criteria met from evidence; ${done} of ${spec.steps.length} steps done.`;
}

export function buildResult(spec: WorkSpecification, now: string): WorkResult {
  const outcome = deriveOutcome(spec);
  const blocking = openBlockingFindings(spec);
  return {
    outcome,
    summary: summarise(spec, outcome),
    deliverables: spec.deliverables,
    evidence: spec.steps.flatMap((step) => step.evidence),
    criteria: spec.acceptanceCriteria.map((item) => ({ id: item.id, text: item.text, status: item.status })),
    costUsd: spec.usage.costUsd,
    modelCalls: spec.usage.modelCalls,
    unresolved: [
      ...blocking.map((item) => `Review finding (${item.severity}${item.blocking ? ', blocking' : ''}): ${item.description}`),
      ...spec.acceptanceCriteria.filter((item) => item.status !== 'met').map((item) => `${item.text}${item.note ? ` (${item.note})` : ''}`),
      ...spec.steps.filter((step) => step.state === 'failed' || step.state === 'blocked').map((step) => `${step.title}: ${step.error ?? step.state}`),
      ...spec.approvals.filter((item) => item.state === 'pending').map((item) => `Waiting for approval: ${item.scope}`),
    ],
    deliveredAt: now,
  };
}

/** Steps whose criteria failed get one more bounded attempt. */
function planRepair(spec: WorkSpecification, now: string): WorkSpecification | undefined {
  if (spec.repairRounds >= spec.limits.maxRepairRounds) return undefined;
  const failing = spec.acceptanceCriteria.filter((item) => item.status === 'unmet').map((item) => item.id);
  const targets = spec.steps.filter(
    (step) => step.purpose !== 'deliver' && (step.state === 'failed' || step.acceptanceCriterionIds.some((id) => failing.includes(id))) && step.executor !== 'deterministic',
  );
  if (!targets.length) return undefined;
  const ids = new Set(targets.map((step) => step.id));
  const downstream = (id: string): string[] => spec.steps.filter((step) => step.dependsOn.includes(id)).flatMap((step) => [step.id, ...downstream(step.id)]);
  for (const id of [...ids]) for (const dep of downstream(id)) ids.add(dep);
  let next: WorkSpecification = {
    ...spec,
    state: 'repairing',
    repairRounds: spec.repairRounds + 1,
    steps: spec.steps.map((step) => (ids.has(step.id) && step.state !== 'skipped'
      ? { ...step, state: 'pending', maxAttempts: step.attempts + 1, finishedAt: undefined, error: step.error ? `Repair after: ${step.error}` : 'Repair: acceptance criterion not met.' }
      : step)),
    acceptanceCriteria: spec.acceptanceCriteria.map((item) => ({ ...item, status: 'unverified' as const })),
  };
  next = audit(next, now, 'work-engine', 'repair_started', targets.map((step) => step.title).join(', '));
  return next;
}

function deliverStepReport(spec: WorkSpecification): WorkExecutionReport {
  return {
    state: 'done',
    evidence: [{ kind: 'document', ref: `spec:${spec.id}@r${spec.revision}`, note: 'Delivery assembled from recorded evidence.', producedBy: 'deterministic', passed: true }],
    artefacts: [{ kind: spec.policy === 'plan_only' ? 'plan' : 'report', ref: `workforce/work-specifications/${spec.id}.md`, title: 'Delivery report' }],
    output: 'Delivery assembled.',
  };
}

function finalize(spec: WorkSpecification, now: string): { spec: WorkSpecification; repaired: boolean } {
  let next: WorkSpecification = { ...spec, state: 'verifying' };
  next = { ...next, acceptanceCriteria: next.acceptanceCriteria.map((item) => evaluateCriterion(next, item)) };
  next = syncReviewDisposition(next, now);
  if (openBlockingFindings(next).length) {
    const repaired = planFindingRepair(next, now);
    if (repaired) return { spec: repaired, repaired: true };
    if (shouldEscalateReview(next) && next.independentReview) {
      next = audit({
        ...next,
        independentReview: { ...next.independentReview, disposition: 'escalated' },
      }, now, 'work-engine', 'review_escalated', 'Open blocking findings remain after repair limits. Human disposition required — completion is blocked.');
    }
  }
  const outcome = deriveOutcome(next);
  if (outcome === 'failed' || (outcome === 'partially_verified' && next.acceptanceCriteria.some((item) => item.status === 'unmet'))) {
    const repaired = planRepair(next, now);
    if (repaired) return { spec: repaired, repaired: true };
  }
  // No employee may establish consequential success solely through unverified self-assertion.
  const finalOutcome = openBlockingFindings(next).length
    ? (shouldEscalateReview(next) ? 'blocked' : 'failed')
    : outcome;
  const result = buildResult(next, now);
  const adjusted = { ...result, outcome: finalOutcome, summary: summarise(next, finalOutcome) };
  const state: WorkSpecState = finalOutcome === 'blocked' ? 'blocked' : finalOutcome === 'failed' ? 'failed' : 'delivered';
  next = audit({ ...next, state, result: adjusted }, now, 'work-engine', `result_${finalOutcome}`, adjusted.summary);
  return { spec: syncReviewDisposition(next, now), repaired: false };
}

function deriveRunningState(spec: WorkSpecification): WorkSpecState | undefined {
  if (spec.steps.some((step) => step.state === 'awaiting_approval')) return 'awaiting_approval';
  if (spec.steps.some((step) => ASYNC_STEP.has(step.state) || step.state === 'pending')) return spec.state === 'repairing' ? 'repairing' : 'executing';
  return undefined;
}

export async function cancelWorkNow(spec: WorkSpecification, adapters: WorkEngineAdapters, actor: string): Promise<WorkSpecification> {
  const now = adapters.now();
  let next = spec;
  for (const step of spec.steps) {
    if (TERMINAL_STEP.has(step.state)) continue;
    if (step.taskId && adapters.cancelStep) await adapters.cancelStep(next, step);
    next = withStep(next, step.id, (item) => ({ ...item, state: 'canceled', finishedAt: now }));
  }
  next = {
    ...next,
    state: 'canceled',
    cancelRequested: true,
    approvals: next.approvals.map((item) => (item.state === 'pending' ? { ...item, state: 'denied', decidedAt: now, decidedBy: actor } : item)),
  };
  next = { ...next, result: { ...buildResult(next, now), outcome: deriveOutcome(next) === 'verified' ? 'partially_verified' : 'inconclusive', summary: 'Canceled by the principal. Work already verified stays recorded.' } };
  next = audit(releaseLease(next), now, actor, 'canceled');
  await adapters.persist(next);
  return next;
}

/**
 * Drive the specification as far as policy, approvals, budget and asynchronous
 * work allow. Deterministic: no model is called by the engine itself.
 */
export async function advanceWork(
  initial: WorkSpecification,
  adapters: WorkEngineAdapters,
  options: { holder: string },
): Promise<{ spec: WorkSpecification; message: string }> {
  if (TERMINAL_SPEC.has(initial.state)) return { spec: initial, message: `This work is already ${initial.state}.` };
  if (initial.cancelRequested) return { spec: await cancelWorkNow(initial, adapters, initial.requesterId), message: 'Canceled.' };
  const leased = acquireLease(initial, options.holder, adapters.now());
  if (!leased.ok) return { spec: initial, message: leased.message };
  let spec: WorkSpecification = { ...leased.spec, state: initial.state === 'specified' || initial.state === 'draft' ? 'executing' : initial.state };
  const save = async () => {
    spec = { ...spec, updatedAt: adapters.now() };
    await adapters.persist(spec);
  };
  await save();

  for (let guard = 0; guard < spec.steps.length * 6 + 6; guard += 1) {
    let progressed = false;
    for (const original of spec.steps) {
      const step = stepOf(spec, original.id);
      if (TERMINAL_STEP.has(step.state)) continue;
      const now = adapters.now();

      if (ASYNC_STEP.has(step.state)) {
        const report = adapters.observe ? await adapters.observe(spec, step) : undefined;
        if (report && (report.state !== step.state || report.evidence?.length)) {
          spec = applyReport(spec, step.id, report, now);
          await save();
          progressed = true;
        }
        continue;
      }

      const deps = dependencyState(spec, step);
      if (deps === 'waiting') continue;
      if (deps === 'broken') {
        if (step.purpose === 'deliver') {
          spec = withStep(spec, step.id, (item) => ({ ...item, state: 'skipped', skipReason: 'Earlier steps did not finish.', finishedAt: now }));
        } else {
          spec = withStep(spec, step.id, (item) => ({ ...item, state: 'blocked', error: 'A step it depends on failed or is blocked.', finishedAt: now }));
        }
        await save();
        progressed = true;
        continue;
      }

      const authority = authorizeStep(spec, step, adapters.constitution);
      if (authority.decision === 'deny') {
        spec = withStep(spec, step.id, (item) => ({ ...item, state: 'skipped', skipReason: authority.reason, finishedAt: now }));
        spec = audit(spec, now, 'work-engine', 'step_skipped', `${step.title} — ${authority.reason}`);
        await save();
        progressed = true;
        continue;
      }
      if (authority.decision === 'needs_approval') {
        const denied = spec.approvals.find((item) => item.state === 'denied' && item.action === authority.action && item.stepId === step.id);
        if (denied) {
          spec = withStep(spec, step.id, (item) => ({ ...item, state: 'skipped', skipReason: `You declined: ${denied.scope}.`, finishedAt: now }));
        } else {
          const requested = requestApproval(spec, { id: adapters.newId('WAPPR'), action: authority.action, stepId: step.id, reason: authority.reason, now });
          if (!requested.created && step.state === 'awaiting_approval') continue;
          spec = withStep(requested.spec, step.id, (item) => ({ ...item, state: 'awaiting_approval' }));
        }
        await save();
        progressed = true;
        continue;
      }

      const budget = checkBudget(spec, step);
      if (!budget.ok) {
        const declined = spec.approvals.find((item) => item.action === 'exceed_budget' && item.stepId === step.id && item.state === 'denied');
        if (declined) {
          spec = withStep(spec, step.id, (item) => ({ ...item, state: 'blocked', error: budget.reason, finishedAt: now }));
        } else {
          const requested = requestApproval(spec, { id: adapters.newId('WAPPR'), action: 'exceed_budget', stepId: step.id, reason: budget.reason, requestedLimitUsd: budget.requestedLimitUsd, now });
          if (!requested.created && step.state === 'awaiting_approval') continue;
          spec = withStep(requested.spec, step.id, (item) => ({ ...item, state: 'awaiting_approval', error: budget.reason }));
        }
        await save();
        progressed = true;
        continue;
      }

      if (step.state === 'awaiting_approval') {
        spec = withStep(spec, step.id, (item) => ({ ...item, state: 'pending', error: undefined }));
      }

      if (step.purpose === 'deliver') {
        spec = applyReport(withStep(spec, step.id, (item) => ({ ...item, state: 'running', attempts: item.attempts + 1, startedAt: now })), step.id, deliverStepReport(spec), now);
        await save();
        progressed = true;
        continue;
      }

      if (step.executor === 'service_call' && !step.employeeId) {
        spec = withStep(spec, step.id, (item) => ({ ...item, state: 'blocked', error: `Nobody in the organisation holds “${item.role.replaceAll('_', ' ')}”. Hire or assign someone, then resume.`, finishedAt: now }));
        await save();
        progressed = true;
        continue;
      }
      if (step.executor !== 'deterministic' && step.executor !== 'service_call') {
        if (!step.employeeId) {
          spec = withStep(spec, step.id, (item) => ({ ...item, state: 'blocked', error: `Nobody in the organisation can hold “${item.role.replaceAll('_', ' ')}” work. Hire or assign someone, then resume.`, finishedAt: now }));
          await save();
          progressed = true;
          continue;
        }
        if (adapters.materialize) {
          const placed = await adapters.materialize(spec, step);
          if (!placed.ok) {
            spec = withStep(spec, step.id, (item) => ({ ...item, state: 'blocked', error: placed.message, finishedAt: now }));
            await save();
            progressed = true;
            continue;
          }
          spec = withStep(spec, step.id, (item) => ({
            ...item,
            taskId: placed.taskId,
            delivery: { confirmed: placed.delivered, at: now, note: placed.note },
            evidence: [
              ...item.evidence.filter((ev) => !(ev.kind === 'delegation' && ev.ref === placed.taskId)),
              { kind: 'delegation', ref: placed.taskId, note: placed.note, passed: placed.delivered, producedBy: 'deterministic', stepId: item.id, at: now },
            ],
          }));
          if (!placed.delivered) {
            spec = withStep(spec, step.id, (item) => ({ ...item, state: 'blocked', error: `The assignment did not reach its employee: ${placed.note}`, finishedAt: now }));
            await save();
            progressed = true;
            continue;
          }
        }
      }

      spec = withStep(spec, step.id, (item) => ({ ...item, state: 'running', attempts: item.attempts + 1, startedAt: now }));
      spec = { ...spec, usage: { ...spec.usage, stepsExecuted: spec.usage.stepsExecuted + 1 } };
      spec = audit(spec, now, step.employeeId ?? 'work-engine', 'step_started', step.title);
      await save();
      let report: WorkExecutionReport;
      try {
        report = await adapters.execute(spec, stepOf(spec, step.id));
      } catch (error) {
        report = { state: 'failed', error: error instanceof Error ? error.message : String(error) };
      }
      spec = applyReport(spec, step.id, report, adapters.now());
      await save();
      progressed = true;
      if (spec.cancelRequested) break;
    }
    if (!progressed) break;
  }

  const running = deriveRunningState(spec);
  if (running) {
    spec = releaseLease({ ...spec, state: running });
    await save();
    const pending = spec.approvals.filter((item) => item.state === 'pending').length;
    return { spec, message: running === 'awaiting_approval' ? `Waiting for your approval on ${pending} item(s).` : 'Work is in progress. Asynchronous steps report back when they finish.' };
  }

  const finished = finalize(spec, adapters.now());
  spec = finished.spec;
  await save();
  if (finished.repaired) {
    spec = releaseLease(spec);
    await save();
    return advanceWork(spec, adapters, options);
  }
  spec = releaseLease(spec);
  await save();
  if (spec.state === 'delivered' && adapters.recordLearning) await adapters.recordLearning(spec);
  return { spec, message: spec.result?.summary ?? `Work is ${spec.state}.` };
}

/**
 * After a restart nothing synchronous is running. Interrupted synchronous steps are
 * retried within limits; asynchronous steps are re-observed. No model is called.
 */
export function recoverWork(spec: WorkSpecification, now: string): { spec: WorkSpecification; recovered: string[] } {
  if (TERMINAL_SPEC.has(spec.state)) return { spec, recovered: [] };
  const recovered: string[] = [];
  let next = spec.lease && spec.lease.until <= now ? releaseLease(spec) : spec;
  if (next.lease) next = releaseLease(next);
  for (const step of next.steps) {
    if (step.state !== 'running') continue;
    if (step.executor === 'engineer_worktree' || step.executor === 'human') continue;
    recovered.push(step.title);
    next = withStep(next, step.id, (item) => ({
      ...item,
      state: item.attempts < item.maxAttempts ? 'pending' : 'failed',
      error: 'Interrupted when MCC stopped. Resumed from the specification and recorded evidence.',
    }));
  }
  if (recovered.length) next = audit(next, now, 'work-engine', 'recovered', recovered.join(', '));
  return { spec: next, recovered };
}

/** Hand a step to another employee or runtime. The spec, evidence and artefacts carry over. */
export function reassignStep(
  spec: WorkSpecification,
  input: { stepId: string; toEmployeeId: string; reason: string; now: string; actor: string; runtimeNote?: string },
): { ok: true; spec: WorkSpecification } | { ok: false; message: string } {
  const step = spec.steps.find((item) => item.id === input.stepId);
  if (!step) return { ok: false, message: 'Step not found.' };
  if (step.state === 'done') return { ok: false, message: 'This step is already done.' };
  let next = withStep(spec, step.id, (item) => ({
    ...item,
    employeeId: input.toEmployeeId,
    state: item.state === 'awaiting_approval' ? item.state : 'pending',
    finishedAt: undefined,
    maxAttempts: Math.max(item.maxAttempts, item.attempts + 1),
    handoffs: [...item.handoffs, { ...(item.employeeId ? { fromEmployeeId: item.employeeId } : {}), toEmployeeId: input.toEmployeeId, at: input.now, reason: input.reason, ...(input.runtimeNote ? { runtimeNote: input.runtimeNote } : {}) }],
  }));
  if (TERMINAL_SPEC.has(next.state) && next.state !== 'canceled') next = { ...next, state: 'executing', result: undefined };
  next = audit(next, input.now, input.actor, 'step_reassigned', `${step.title} → ${input.toEmployeeId}: ${input.reason}`);
  return { ok: true, spec: next };
}

export function retryStep(spec: WorkSpecification, stepId: string, now: string, actor: string): { ok: true; spec: WorkSpecification } | { ok: false; message: string } {
  const step = spec.steps.find((item) => item.id === stepId);
  if (!step) return { ok: false, message: 'Step not found.' };
  if (!['failed', 'blocked'].includes(step.state)) return { ok: false, message: 'Only failed or blocked steps can be retried.' };
  let next = withStep(spec, stepId, (item) => ({ ...item, state: 'pending', maxAttempts: item.attempts + 1, finishedAt: undefined }));
  for (const other of next.steps) {
    if (other.state === 'blocked' && other.error?.startsWith('A step it depends on')) {
      next = withStep(next, other.id, (item) => ({ ...item, state: 'pending', error: undefined, finishedAt: undefined }));
    }
    if (other.purpose === 'deliver' && other.state === 'skipped') {
      next = withStep(next, other.id, (item) => ({ ...item, state: 'pending', skipReason: undefined, finishedAt: undefined }));
    }
  }
  next = { ...next, state: 'executing', result: undefined };
  return { ok: true, spec: audit(next, now, actor, 'step_retry', step.title) };
}

/** Text a new employee or model needs to continue a step without the original conversation. */
export function resumeBrief(spec: WorkSpecification, stepId: string): string {
  const step = spec.steps.find((item) => item.id === stepId);
  if (!step) return '';
  const criteria = spec.acceptanceCriteria.filter((item) => step.acceptanceCriterionIds.includes(item.id));
  const prior = spec.steps.filter((item) => item.state === 'done' && item.id !== step.id);
  return [
    `Work Specification ${spec.id} (revision ${spec.revision}). Policy: ${spec.policy.replaceAll('_', ' ')}.`,
    `Objective: ${spec.objective}`,
    spec.requirements.length ? `Requirements:\n${spec.requirements.map((item) => `- ${item}`).join('\n')}` : '',
    `Constraints:\n${spec.constraints.map((item) => `- ${item}`).join('\n')}`,
    spec.context.refs.length ? `Context (cite these when relevant):\n${spec.context.refs.slice(0, 8).map((item) => `- [${item.kind}] ${item.title ?? item.ref} (${item.ref})`).join('\n')}` : '',
    prior.length
      ? `Already done:\n${prior.map((item) => `- ${item.title}: ${(item.output ?? 'done').slice(0, 400)}${item.artefacts.length ? ` [${item.artefacts.map((a) => a.ref).join(', ')}]` : ''}`).join('\n')}`
      : '',
    `Your step: ${step.title}\n${step.description}`,
    criteria.length ? `This step is verified by:\n${criteria.map((item) => `- ${item.text} (${item.verification.description})`).join('\n')}` : '',
    step.expectedArtefacts.length ? `Expected artefacts: ${step.expectedArtefacts.join('; ')}` : '',
    step.handoffs.length ? `This step was handed over: ${step.handoffs.at(-1)!.reason}` : '',
    step.error ? `Previous attempt: ${step.error}` : '',
    'Follow the Work Execution skill: understand, specify, execute, verify, report. Report evidence you can point to; claims without evidence do not verify the work.',
  ].filter(Boolean).join('\n\n');
}

export function reviseSpecification(
  spec: WorkSpecification,
  input: {
    actor: string;
    reason: string;
    now: string;
    objective?: string;
    requirements?: string[];
    constraints?: string[];
    policy?: WorkSpecification['policy'];
    limits?: Partial<WorkSpecification['limits']>;
    criteria?: Array<{ id: string; text: string }>;
    /** Dangerous: attempt to replace acceptance criteria wholesale — baseline guard still applies. */
    replaceCriteria?: AcceptanceCriterion[];
  },
): { ok: true; spec: WorkSpecification } | { ok: false; message: string } {
  if (TERMINAL_SPEC.has(spec.state)) return { ok: false, message: `This work is already ${spec.state}. Submit a new request instead.` };
  const revision = spec.revision + 1;
  const next: WorkSpecification = {
    ...spec,
    revision,
    revisions: [...spec.revisions, { revision, at: input.now, actor: input.actor, reason: input.reason }],
    ...(input.objective ? { objective: input.objective } : {}),
    ...(input.requirements ? { requirements: input.requirements } : {}),
    ...(input.constraints ? { constraints: input.constraints } : {}),
    ...(input.policy ? { policy: input.policy } : {}),
    limits: { ...spec.limits, ...input.limits },
    acceptanceCriteria: input.replaceCriteria
      ? input.replaceCriteria
      : spec.acceptanceCriteria.map((item) => {
        const edit = input.criteria?.find((row) => row.id === item.id);
        return edit ? { ...item, text: edit.text } : item;
      }),
  };
  const guarded = guardBaselineCriteria(spec, next);
  if (!guarded.ok) return guarded;
  return { ok: true, spec: audit(next, input.now, input.actor, 'revised', `r${revision}: ${input.reason}`) };
}

export function requestCancel(spec: WorkSpecification, actor: string, now: string): WorkSpecification {
  return audit({ ...spec, cancelRequested: true }, now, actor, 'cancel_requested');
}
