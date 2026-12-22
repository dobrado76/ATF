import fs from 'node:fs';
import path from 'node:path';
import { generateEntityId, type EntityPrefix } from '@mmg/schemas';
import {
  advanceWork,
  applyReport,
  createReviewFinding,
  decideApproval,
  employeeLabel,
  ensureWorkExecutionSkillDefaults,
  listWorkSpecifications,
  parseWorkReport,
  parseWorkSpecify,
  readWorkSpecification,
  reassignStep,
  recordReviewFinding,
  recoverWork,
  renderWorkSpecification,
  requestCancel,
  resolveReviewFinding,
  resumeBrief,
  retryStep,
  reviseSpecification,
  specifyWork,
  stableHash,
  stricterPolicy,
  summarizeIndependentReview,
  TERMINAL_SPEC,
  WORK_REPORT_TOOL,
  WORK_SPECIFY_TOOL,
  writeWorkSpecification,
  type MaterializeResult,
  type WorkContext,
  type WorkEngineAdapters,
  type WorkEvidence,
  type WorkExecutionPolicy,
  type WorkExecutionReport,
  type WorkLimits,
  type WorkReportCall,
  type WorkRosterEntry,
  type WorkSpecification,
  type WorkStep,
  type WorkforceSnapshot,
  type WorkforceTask,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';
import { contextSeedService } from '../contextSeedService.js';
import { contextIntelligenceService } from '../contextIntelligenceService.js';
import { supervisorStatus } from '../supervisorClient.js';
import { readWorkspaces } from './engineerWorkspace.js';
import { setWorkEngineToolHandler, workServiceStep } from './workEngineHooks.js';
import { subscribeWorkforceNotices } from './workforceNotices.js';
import { workforceService } from './workforceService.js';
import { assumptionService } from './assumptionService.js';
import { learningService } from './learningService.js';
import { activeConstitutionDocument } from './constitutionService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

const POLICIES: readonly WorkExecutionPolicy[] = ['plan_only', 'supervised', 'bounded_autonomous'];
const active = new Set<string>();
const pendingReports = new Map<string, WorkReportCall[]>();
let recoveredRoot: string | undefined;

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function organizationId(): string | undefined {
  return libraryService.query({ entityType: 'company' })[0]?.id;
}

function snapshot(): WorkforceSnapshot | undefined {
  const result = workforceService.snapshot();
  if (!result.ok) return undefined;
  return (result.desk as unknown as { snapshot: WorkforceSnapshot }).snapshot;
}

function engineering(): { running: string[]; queued: string[] } {
  const result = workforceService.snapshot();
  if (!result.ok) return { running: [], queued: [] };
  return (result.desk as unknown as { engineering: { running: string[]; queued: string[] } }).engineering;
}

function roster(snap: WorkforceSnapshot): WorkRosterEntry[] {
  return snap.employees.map((employee) => {
    const position = snap.positions.find((item) => item.id === employee.positionId);
    return {
      id: employee.id,
      ...(employee.name ? { name: employee.name } : {}),
      title: employee.title || position?.title || employee.id,
      ...(position?.templateKey ? { templateKey: position.templateKey } : {}),
      status: employee.status,
      actorKind: employee.actorKind,
      ...(employee.reportsToEmployeeId ? { reportsToEmployeeId: employee.reportsToEmployeeId } : {}),
      ...(employee.allowedCapabilities ? { allowedCapabilities: employee.allowedCapabilities } : {}),
    };
  });
}

function names(snap: WorkforceSnapshot | undefined): Record<string, string> {
  if (!snap) return {};
  return Object.fromEntries(snap.employees.map((employee) => [
    employee.id,
    employeeLabel(employee, snap.positions.find((item) => item.id === employee.positionId)?.title),
  ]));
}

function save(root: string, spec: WorkSpecification): void {
  const written = writeWorkSpecification(root, spec, names(snapshot()));
  if (!written.ok) throw new Error(written.message);
}

function taskFor(snap: WorkforceSnapshot | undefined, specId: string, stepId: string): WorkforceTask | undefined {
  return snap?.tasks.find((item) => item.assignment?.workSpecId === specId && item.assignment.workStepId === stepId);
}

/** Progressive retrieval: a handful of scoped passages now; employees search further with their tools. */
function gatherContext(request: string, snap: WorkforceSnapshot, coordinatorId: string | undefined): WorkContext {
  const now = new Date().toISOString();
  const coordinator = snap.employees.find((item) => item.id === coordinatorId);
  const view = coordinator ? contextSeedService.loadForEmployee(coordinator, []) : undefined;
  const routed = contextSeedService.query({
    query: request,
    mode: 'contextual_research',
    tokenBudget: 900,
    passageLimit: 4,
    ...(view ? { principal: view.principal } : {}),
  } as Parameters<typeof contextSeedService.query>[0]);
  const result = routed.ok ? routed.result : undefined;
  if (!result) {
    const reason = 'message' in routed && routed.message ? routed.message : 'retrieval unavailable';
    return { summary: `No Context Seed evidence: ${reason}`, refs: [], snapshotHash: stableHash(''), retrievedAt: now, outcome: 'unavailable' };
  }
  const refs: WorkContext['refs'] = [
    ...result.delivered.map((item) => ({
      kind: 'seed_passage' as const,
      ref: `${item.seedId}:${item.passageId}`,
      title: `${item.seedTitle} — ${item.heading}`,
      ...(item.authority ? { authority: String(item.authority) } : {}),
      seedId: item.seedId,
      hash: stableHash(item.text),
    })),
    ...result.liveMccFacts.slice(0, 4).map((fact) => {
      const row = fact as unknown as { id?: string; title?: string; kind?: string };
      return { kind: 'live_fact' as const, ref: String(row.id ?? row.title ?? 'live'), title: String(row.title ?? row.kind ?? 'Live MCC fact') };
    }),
  ];
  return {
    summary: refs.length
      ? `${result.delivered.length} Context Seed passage(s) and ${Math.min(4, result.liveMccFacts.length)} live MCC fact(s) were retrieved (${result.outcome.replaceAll('_', ' ')}). Employees retrieve more as they need it.`
      : `No Context Seed passage matched (${result.outcome.replaceAll('_', ' ')}). Employees retrieve context as they work.`,
    refs,
    snapshotHash: stableHash(refs.map((item) => `${item.ref}:${item.hash ?? ''}`).join('|')),
    retrievedAt: now,
    outcome: result.outcome,
  };
}

function engineerEvidence(task: WorkforceTask): NonNullable<WorkExecutionReport['evidence']> {
  return (task.assignment?.evidence ?? []).flatMap((item): NonNullable<WorkExecutionReport['evidence']> => {
    if (item.kind === 'test') {
      return [{ kind: 'test' as const, ref: item.ref, ...(item.note ? { note: item.note.slice(0, 600) } : {}), passed: Boolean(item.note?.startsWith('Passed')), producedBy: 'supervisor' as const }];
    }
    if (item.kind === 'diff') return [{ kind: 'diff' as const, ref: item.ref, ...(item.note ? { note: item.note.slice(0, 600) } : {}), producedBy: 'supervisor' as const }];
    return [];
  });
}

function upstream(spec: WorkSpecification, step: WorkStep): WorkStep[] {
  return spec.steps.filter((item) => step.dependsOn.includes(item.id));
}

async function executeEmployee(spec: WorkSpecification, step: WorkStep, taskId: string): Promise<WorkExecutionReport> {
  const brief = [
    resumeBrief(spec, step.id),
    step.executor === 'advisor' ? 'You are advising only. Give a recommendation with its trade-offs. Do not execute or delegate anything.' : '',
  ].filter(Boolean).join('\n\n');
  const key = `${spec.id}:${step.id}`;
  pendingReports.delete(key);
  const result = await workforceService.executeDispatch({ taskId, prompt: brief, toolLoop: true, disclosureAccepted: spec.externalProvidersAllowed === true });
  if (!result.ok) return { state: 'failed', error: result.message };
  if (result.loopOk === undefined) return { state: 'blocked', error: result.message ?? 'The employee could not be dispatched.' };
  if (!result.loopOk) return { state: 'failed', error: result.message, modelCalls: result.modelCalls ?? 0 };
  const reports = pendingReports.get(key) ?? [];
  pendingReports.delete(key);
  const evidence: NonNullable<WorkExecutionReport['evidence']> = [
    ...reports.flatMap((item) => item.evidence),
    ...(result.citations ?? []).map((ref) => ({ kind: 'source' as const, ref: ref.slice(0, 300), producedBy: 'employee' as const })),
    ...(result.toolsUsed ?? []).filter((name) => /readWikiPage|searchContextSeeds|expandContextPassage/.test(name)).slice(0, 4).map((name) => ({ kind: 'observation' as const, ref: `tool:${name}`, note: 'Retrieval performed during the step.', producedBy: 'deterministic' as const })),
  ];
  if (!result.liveProvider) {
    evidence.push({ kind: 'note', ref: `execution:${result.executionId ?? taskId}`, note: 'Mock provider. This is not a live verification.', producedBy: 'deterministic' });
  }
  if (step.purpose === 'review' && result.reply) evidence.push({ kind: 'review', ref: `execution:${result.executionId ?? taskId}`, note: result.reply.slice(0, 600), producedBy: 'employee' });
  if (step.executor === 'advisor' && result.reply) evidence.push({ kind: 'advice', ref: `execution:${result.executionId ?? taskId}`, note: result.reply.slice(0, 600), producedBy: 'employee' });
  return {
    state: 'done',
    output: [reports.map((item) => item.summary).join('\n'), result.reply ?? ''].filter(Boolean).join('\n').slice(0, 4000) || (result.message ?? 'Finished.'),
    evidence,
    artefacts: reports.flatMap((item) => item.artefacts),
    modelCalls: result.modelCalls ?? 0,
    costUsd: result.reportedCostUsd ?? 0,
  };
}

async function executeEngineer(spec: WorkSpecification, step: WorkStep, taskId: string): Promise<WorkExecutionReport> {
  const result = await workforceService.dispatch({ taskId });
  if (!result.ok) return { state: 'failed', error: result.message };
  const queue = engineering();
  if (queue.running.includes(taskId) || queue.queued.includes(taskId) || readWorkspaces()[taskId]) {
    return { state: 'running', output: result.message ?? 'The engineer is working in an isolated copy of the code.' };
  }
  return {
    state: 'blocked',
    error: `No isolated engineering workspace started (${result.message ?? 'no GitHub Copilot agent'}). Install the GitHub Copilot CLI for software employees, then retry this step.`,
  };
}

async function executeDeterministic(spec: WorkSpecification, step: WorkStep): Promise<WorkExecutionReport> {
  if (step.purpose === 'apply') {
    const source = upstream(spec, step).find((item) => item.executor === 'engineer_worktree');
    if (!source?.taskId) return { state: 'blocked', error: 'There is no engineering branch to apply.' };
    const before = taskFor(snapshot(), spec.id, source.id);
    if (before?.assignment?.lifecycle !== 'completed') {
      const applied = await workforceService.approveRun({ taskId: source.taskId });
      if (!applied.ok) return { state: 'failed', error: applied.message };
    }
    const after = snapshot()?.tasks.find((item) => item.id === source.taskId);
    const passed = after?.assignment?.lifecycle === 'completed';
    return {
      state: passed ? 'done' : 'failed',
      evidence: [{ kind: 'state', ref: `task:${source.taskId}`, note: passed ? 'Re-read: the branch was applied to the working copy.' : 'Re-read: the branch is not applied.', passed, producedBy: 'deterministic' }],
      artefacts: passed ? [{ kind: 'code_change', ref: source.artefacts.find((item) => item.kind === 'branch')?.ref ?? source.taskId }] : [],
      ...(passed ? {} : { error: 'The change did not reach the working copy.' }),
    };
  }
  if (step.purpose === 'deploy') {
    const status = await supervisorStatus();
    const healthy = status.ok && status.running;
    return {
      state: healthy ? 'done' : 'blocked',
      evidence: [{ kind: 'state', ref: `supervisor:${status.mode}`, note: healthy ? 'Supervisor reports a healthy instance. Restarts go through restart-after-approval.' : status.message, passed: healthy, producedBy: 'supervisor' }],
      ...(healthy ? {} : { error: `The development supervisor is not available: ${status.message}` }),
    };
  }
  if (step.purpose === 'confirm') {
    const root = openRoot();
    const evidence: NonNullable<WorkExecutionReport['evidence']> = [];
    for (const artefact of upstream(spec, step).flatMap((item) => item.artefacts)) {
      if (!root || /^[a-z]+:/i.test(artefact.ref) || path.isAbsolute(artefact.ref)) continue;
      const absolute = path.resolve(root, artefact.ref);
      if (!absolute.startsWith(path.resolve(root))) continue;
      const exists = fs.existsSync(absolute);
      evidence.push({ kind: 'state', ref: artefact.ref, note: exists ? 'Re-read: the file exists in the library.' : 'Re-read: the file is missing.', passed: exists, producedBy: 'deterministic' });
    }
    return {
      state: 'done',
      evidence,
      output: evidence.length ? 'Persisted state re-read.' : 'No changed record or file was reported, so the persisted state could not be checked.',
    };
  }
  return { state: 'done', output: 'Nothing to do.' };
}

function adapters(root: string): WorkEngineAdapters {
  return {
    now: () => new Date().toISOString(),
    newId: (prefix) => generateEntityId(prefix as EntityPrefix),
    persist: (spec) => save(root, spec),
    ...(activeConstitutionDocument() ? { constitution: activeConstitutionDocument() } : {}),
    materialize: async (spec, step): Promise<MaterializeResult> => {
      const command = workforceService.command({
        action: 'upsertWorkTask',
        specId: spec.id,
        stepId: step.id,
        title: step.title,
        workKind: step.workKind,
        assigneeId: step.employeeId,
        coordinatorId: spec.coordinatorEmployeeId,
        parentTaskId: spec.rootTaskId,
        acceptanceCriteria: [
          step.description,
          ...spec.acceptanceCriteria.filter((item) => step.acceptanceCriterionIds.includes(item.id)).map((item) => `- ${item.text}`),
          `Work Specification ${spec.id}`,
        ].join('\n'),
        inputRefs: spec.context.refs.filter((item) => item.kind === 'wiki_page' || item.kind === 'record').map((item) => item.ref),
      });
      if (!command.ok) return command;
      const snap = snapshot();
      const task = taskFor(snap, spec.id, step.id);
      if (!task) return { ok: false, message: 'The assignment was not found on the board after it was recorded.' };
      const holder = snap?.employees.find((item) => item.id === task.assignment?.assigneeEmployeeId);
      const delivered = Boolean(holder && holder.id === step.employeeId && holder.status === 'active' && task.assignment?.lifecycle !== 'canceled');
      return {
        ok: true,
        taskId: task.id,
        delivered,
        note: delivered
          ? `On the board as ${task.assignment?.lifecycle}, held by ${holder?.name ?? holder?.title ?? holder?.id}.`
          : holder ? `${holder.name ?? holder.title} is ${holder.status}.` : 'No active employee holds it.',
      };
    },
    execute: async (spec, step) => {
      if (step.executor === 'deterministic') return executeDeterministic(spec, step);
      if (step.executor === 'service_call') {
        const run = step.service ? workServiceStep(step.service.kind) : undefined;
        if (!run) return { state: 'blocked', error: 'No MCC service is registered to run this step.' };
        return run(spec, step);
      }
      const taskId = step.taskId;
      if (!taskId) return { state: 'blocked', error: 'The step has no assignment.' };
      if (step.executor === 'engineer_worktree') return executeEngineer(spec, step, taskId);
      if (step.executor === 'human') return { state: 'running', output: 'Waiting for the person to complete the assignment.' };
      return executeEmployee(spec, step, taskId);
    },
    observe: async (spec, step) => {
      if (!step.taskId) return undefined;
      const task = snapshot()?.tasks.find((item) => item.id === step.taskId);
      if (!task) return { state: 'failed', error: 'The assignment disappeared from the board. It is recreated on retry.' };
      const life = task.assignment?.lifecycle;
      if (life === 'canceled') return { state: 'blocked', error: 'The assignment was canceled on the board.' };
      if (step.executor === 'engineer_worktree') {
        if (life === 'awaiting_review' || life === 'completed') {
          const evidence = engineerEvidence(task);
          const branch = evidence?.find((item) => item.kind === 'diff')?.ref;
          return { state: 'done', evidence, artefacts: branch ? [{ kind: 'branch', ref: branch }] : [], output: 'Checks ran in the isolated workspace.' };
        }
        if (life === 'failed') return { state: 'failed', evidence: engineerEvidence(task), error: 'The engineer’s checks failed or the run stopped.' };
        return undefined;
      }
      if (life === 'completed') {
        const producedBy = step.executor === 'human' ? 'human' as const : 'employee' as const;
        return {
          state: 'done',
          evidence: (task.assignment?.evidence ?? []).map((item) => ({ kind: (['source', 'document', 'review', 'observation'].includes(item.kind) ? item.kind : 'note') as WorkEvidence['kind'], ref: item.ref, ...(item.note ? { note: item.note } : {}), producedBy })),
        };
      }
      return undefined;
    },
    cancelStep: async (_spec, step) => {
      if (!step.taskId) return;
      if (step.executor === 'engineer_worktree') {
        await workforceService.discardRun({ taskId: step.taskId });
        return;
      }
      workforceService.command({ action: 'intervene', kind: 'cancel', taskId: step.taskId });
    },
    recordLearning: (spec) => {
      const employeeId = spec.coordinatorEmployeeId ?? spec.steps.find((item) => item.employeeId)?.employeeId;
      if (!employeeId || !spec.result) return;
      contextIntelligenceService.recordMemory({
        employeeId,
        ...(spec.rootTaskId ? { assignmentId: spec.rootTaskId } : {}),
        category: 'conclusion',
        content: `Work “${spec.title}”: ${spec.result.summary}`,
        sourceRefs: spec.result.evidence.slice(0, 8).map((item) => `${item.kind}:${item.ref}`),
        ...(spec.result.unresolved.length ? { uncertainty: spec.result.unresolved.slice(0, 3).join('; ') } : {}),
      });
    },
  };
}

/** Verified steps close their board assignments; anything less stays for review. */
function closeVerifiedTasks(spec: WorkSpecification): void {
  if (spec.state !== 'delivered') return;
  const verified = new Set(spec.acceptanceCriteria.filter((item) => item.status === 'met').map((item) => item.id));
  for (const step of spec.steps) {
    if (!step.taskId || step.state !== 'done' || step.executor === 'engineer_worktree') continue;
    const owned = step.acceptanceCriterionIds;
    if (owned.length && !owned.every((id) => verified.has(id))) continue;
    workforceService.command({
      action: 'completeFromWorkEngine',
      taskId: step.taskId,
      evidence: step.evidence.filter((item) => item.producedBy !== 'employee' || owned.length).slice(0, 10).map((item) => ({ kind: item.kind, ref: item.ref, note: item.note })),
    });
  }
  if (spec.rootTaskId && spec.result?.outcome === 'verified') {
    workforceService.command({
      action: 'completeFromWorkEngine',
      taskId: spec.rootTaskId,
      evidence: [{ kind: 'document', ref: `workforce/work-specifications/${spec.id}.md`, note: spec.result.summary }],
    });
  }
}

function recoverOnce(root: string): void {
  if (recoveredRoot === root) return;
  recoveredRoot = root;
  for (const spec of listWorkSpecifications(root)) {
    if (TERMINAL_SPEC.has(spec.state)) continue;
    const recovered = recoverWork(spec, new Date().toISOString());
    if (recovered.recovered.length || recovered.spec.lease !== spec.lease) save(root, recovered.spec);
  }
}

async function drive(root: string, specId: string): Promise<Result<{ spec: WorkSpecification; message: string }>> {
  if (active.has(specId)) {
    const current = readWorkSpecification(root, specId);
    return current ? { ok: true, spec: current, message: 'Already advancing.' } : { ok: false, message: 'Work not found.' };
  }
  const spec = readWorkSpecification(root, specId);
  if (!spec) return { ok: false, message: 'Work not found.' };
  active.add(specId);
  try {
    const result = await advanceWork(spec, adapters(root), { holder: `mcc-${process.pid}` });
    closeVerifiedTasks(result.spec);
    if (result.spec.state === 'delivered' || result.spec.result) {
      // Thin spine hop: delivery → organisational learning ingest (idempotent per spec).
      try {
        learningService.ingest();
      } catch {
        // Learning ingest must never fail the Work Engine advance path.
      }
    }
    return { ok: true, spec: result.spec, message: result.message };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'The Work Engine stopped.' };
  } finally {
    active.delete(specId);
  }
}

async function handleTool(input: { employeeId: string; taskId: string; request: Record<string, unknown> }): Promise<{ ok: boolean; output: unknown }> {
  const root = openRoot();
  const task = snapshot()?.tasks.find((item) => item.id === input.taskId);
  const specId = task?.assignment?.workSpecId;
  const stepId = task?.assignment?.workStepId;
  if (!root || !specId || !stepId) return { ok: false, output: { message: 'This assignment is not part of a Work Specification.' } };
  const spec = readWorkSpecification(root, specId);
  if (!spec) return { ok: false, output: { message: 'Work Specification not found.' } };
  if (input.request.tool === WORK_REPORT_TOOL) {
    const parsed = parseWorkReport(input.request);
    if (!parsed.ok) return { ok: false, output: parsed };
    const key = `${specId}:${stepId}`;
    if (active.has(specId)) {
      pendingReports.set(key, [...(pendingReports.get(key) ?? []), parsed.report]);
    } else {
      const now = new Date().toISOString();
      const step = spec.steps.find((item) => item.id === stepId);
      if (step) {
        save(root, applyReport(spec, stepId, { state: step.state as WorkExecutionReport['state'], evidence: parsed.report.evidence, artefacts: parsed.report.artefacts, output: parsed.report.summary }, now));
      }
    }
    return { ok: true, output: { recorded: true, evidence: parsed.report.evidence.length, note: 'Recorded. MCC verifies tests, builds, diffs and saved state itself.' } };
  }
  if (input.request.tool === WORK_SPECIFY_TOOL) {
    const parsed = parseWorkSpecify(input.request);
    if (!parsed.ok) return { ok: false, output: parsed };
    const snap = snapshot();
    const org = organizationId();
    if (!snap || !org) return { ok: false, output: { message: 'Workforce unavailable.' } };
    const child = specifyWork({
      id: generateEntityId('WSPEC'),
      organizationId: org,
      request: [parsed.call.objective, ...parsed.call.requirements.map((item) => `It must ${item.replace(/^it must\s+/i, '')}`)].join(' '),
      policy: stricterPolicy(spec.policy, parsed.call.policy),
      requesterId: input.employeeId,
      coordinatorEmployeeId: input.employeeId,
      parentSpecId: spec.id,
      roster: roster(snap),
      now: new Date().toISOString(),
      newId: (prefix) => generateEntityId(prefix as EntityPrefix),
      limits: { maxCostUsd: Math.max(0, spec.limits.maxCostUsd - spec.usage.costUsd) },
    });
    save(root, child);
    return { ok: true, output: { specId: child.id, policy: child.policy, steps: child.steps.map((item) => item.title), note: 'Sub-specification recorded. It runs when its coordinator or the principal starts it.' } };
  }
  return { ok: false, output: { message: 'Unknown Work Engine tool.' } };
}

setWorkEngineToolHandler(handleTool);

subscribeWorkforceNotices((notice) => {
  const root = openRoot();
  if (!root || notice.libraryRoot !== root) return;
  const task = snapshot()?.tasks.find((item) => item.id === notice.taskId);
  const specId = task?.assignment?.workSpecId;
  if (specId) void drive(root, specId);
  // Deliverables/Activity Journal projection (soft) — never conflates task done with acceptance.
  void import('./deliverablesService.js').then(({ deliverablesService }) => {
    deliverablesService.scheduleSync();
  });
});

function summary(spec: WorkSpecification) {
  return {
    id: spec.id,
    title: spec.title,
    state: spec.state,
    policy: spec.policy,
    mode: spec.mode,
    workKind: spec.workKind,
    outcome: spec.result?.outcome,
    pendingApprovals: spec.approvals.filter((item) => item.state === 'pending').length,
    stepsDone: spec.steps.filter((item) => item.state === 'done').length,
    stepsTotal: spec.steps.length,
    costUsd: spec.usage.costUsd,
    parentSpecId: spec.parentSpecId,
    updatedAt: spec.updatedAt,
  };
}

export const workEngineService = {
  list(): Result<{ specs: ReturnType<typeof summary>[] }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    recoverOnce(root);
    return { ok: true, specs: listWorkSpecifications(root).map(summary) };
  },

  get(specId: string): Result<{ spec: WorkSpecification; markdown: string; names: Record<string, string> }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const spec = readWorkSpecification(root, specId);
    if (!spec) return { ok: false, message: 'Work not found.' };
    const people = names(snapshot());
    return { ok: true, spec, markdown: renderWorkSpecification(spec, people), names: people };
  },

  /** The specification MCC would write, without persisting or running anything. */
  preview(input: { request?: unknown; policy?: unknown; coordinatorEmployeeId?: unknown }): Result<{ spec: WorkSpecification; markdown: string }> {
    const org = organizationId();
    const snap = snapshot();
    const request = String(input.request ?? '').trim();
    if (!org || !snap) return { ok: false, message: 'Open a library with a workforce first.' };
    if (request.length < 4) return { ok: false, message: 'Describe the outcome you want.' };
    const policy = POLICIES.includes(input.policy as WorkExecutionPolicy) ? (input.policy as WorkExecutionPolicy) : 'supervised';
    const spec = specifyWork({
      id: 'WSPEC-PREVIEW',
      organizationId: org,
      request,
      policy,
      requesterId: 'library-owner',
      roster: roster(snap),
      now: new Date().toISOString(),
      newId: (prefix) => `${prefix}-preview-${Math.random().toString(36).slice(2, 8)}`,
      ...(typeof input.coordinatorEmployeeId === 'string' && input.coordinatorEmployeeId ? { coordinatorEmployeeId: input.coordinatorEmployeeId } : {}),
    });
    return { ok: true, spec, markdown: renderWorkSpecification(spec, names(snap)) };
  },

  async submit(input: {
    request?: unknown;
    policy?: unknown;
    coordinatorEmployeeId?: unknown;
    maxCostUsd?: unknown;
    permittedActions?: unknown;
    allowExternalProviders?: unknown;
    start?: unknown;
  }): Promise<Result<{ spec: WorkSpecification; message: string }>> {
    const root = openRoot();
    const org = organizationId();
    const snap = snapshot();
    const request = String(input.request ?? '').trim();
    if (!root || !org || !snap) return { ok: false, message: 'Open a library with a workforce first.' };
    if (request.length < 4) return { ok: false, message: 'Describe the outcome you want.' };
    if (!snap.employees.some((item) => item.status === 'active' && item.actorKind !== 'human')) {
      return { ok: false, message: 'There is nobody in the workforce to do the work. Add an employee first.' };
    }
    ensureWorkExecutionSkillDefaults(root, snap.positions);
    const policy = POLICIES.includes(input.policy as WorkExecutionPolicy) ? (input.policy as WorkExecutionPolicy) : 'supervised';
    const limits: Partial<WorkLimits> = {
      ...(typeof input.maxCostUsd === 'number' && input.maxCostUsd >= 0 ? { maxCostUsd: input.maxCostUsd } : {}),
      ...(Array.isArray(input.permittedActions) ? { permittedActions: input.permittedActions.map(String).filter((item) => ['modify_canonical_data', 'publish_internal', 'apply_to_working_copy'].includes(item)) as WorkLimits['permittedActions'] } : {}),
    };
    const id = generateEntityId('WSPEC');
    const coordinatorId = typeof input.coordinatorEmployeeId === 'string' && input.coordinatorEmployeeId ? input.coordinatorEmployeeId : undefined;
    const previousFailures = listWorkSpecifications(root).filter((item) => item.result?.outcome === 'failed' || item.state === 'failed').length;
    const draft = specifyWork({
      id,
      organizationId: org,
      request,
      policy,
      requesterId: 'library-owner',
      roster: roster(snap),
      now: new Date().toISOString(),
      newId: (prefix) => generateEntityId(prefix as EntityPrefix),
      limits,
      previousFailures,
      ...(coordinatorId ? { coordinatorEmployeeId: coordinatorId } : {}),
    });
    const spec: WorkSpecification = {
      ...draft,
      context: gatherContext(draft.objective, snap, draft.coordinatorEmployeeId),
      ...(input.allowExternalProviders === true ? { externalProvidersAllowed: true } : {}),
    };
    const root_ = workforceService.command({
      action: 'upsertWorkTask',
      specId: spec.id,
      stepId: 'root',
      title: `[Work] ${spec.title}`,
      workKind: spec.workKind,
      assigneeId: spec.coordinatorEmployeeId,
      acceptanceCriteria: spec.acceptanceCriteria.map((item) => `- ${item.text}`).join('\n'),
    });
    const rootTask = root_.ok ? taskFor(snapshot(), spec.id, 'root') : undefined;
    let saved = { ...spec, ...(rootTask ? { rootTaskId: rootTask.id } : {}) };
    save(root, saved);
    const ingested = assumptionService.ingestWorkSpec(saved.id);
    if (ingested.ok && ingested.assumptionIds.length) {
      saved = { ...saved, assumptionIds: ingested.assumptionIds };
      save(root, saved);
    }
    if (input.start === false) {
      return { ok: true, spec: readWorkSpecification(root, id)!, message: 'Specified. Start it when you are ready.' };
    }
    return drive(root, id);
  },

  /**
   * Record a specification a service built itself (its steps are fixed, not parsed from a
   * request) and drive it like any other work. Limits, approvals and recovery still apply.
   */
  async submitSpecified(spec: WorkSpecification, options: { start?: boolean } = {}): Promise<Result<{ spec: WorkSpecification; message: string }>> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    if (readWorkSpecification(root, spec.id)) return { ok: false, message: 'That work already exists.' };
    save(root, spec);
    if (options.start === false) return { ok: true, spec, message: 'Specified.' };
    return drive(root, spec.id);
  },

  async advance(specId: string): Promise<Result<{ spec: WorkSpecification; message: string }>> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    recoverOnce(root);
    return drive(root, specId);
  },

  async decide(input: { specId?: unknown; approvalId?: unknown; grant?: unknown }): Promise<Result<{ spec: WorkSpecification; message: string }>> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const spec = readWorkSpecification(root, String(input.specId ?? ''));
    if (!spec) return { ok: false, message: 'Work not found.' };
    const decided = decideApproval(spec, { approvalId: String(input.approvalId ?? ''), grant: input.grant === true, actor: 'library-owner', now: new Date().toISOString() });
    if (!decided.ok) return decided;
    save(root, decided.spec);
    return drive(root, spec.id);
  },

  async cancel(specId: string): Promise<Result<{ spec: WorkSpecification; message: string }>> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const spec = readWorkSpecification(root, specId);
    if (!spec) return { ok: false, message: 'Work not found.' };
    if (TERMINAL_SPEC.has(spec.state)) return { ok: false, message: `This work is already ${spec.state}.` };
    save(root, requestCancel(spec, 'library-owner', new Date().toISOString()));
    if (active.has(specId)) return { ok: true, spec: readWorkSpecification(root, specId)!, message: 'Cancel requested. The current step stops at its next checkpoint.' };
    return drive(root, specId);
  },

  async retry(input: { specId?: unknown; stepId?: unknown }): Promise<Result<{ spec: WorkSpecification; message: string }>> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const spec = readWorkSpecification(root, String(input.specId ?? ''));
    if (!spec) return { ok: false, message: 'Work not found.' };
    const retried = retryStep(spec, String(input.stepId ?? ''), new Date().toISOString(), 'library-owner');
    if (!retried.ok) return retried;
    save(root, retried.spec);
    return drive(root, spec.id);
  },

  async reassign(input: { specId?: unknown; stepId?: unknown; employeeId?: unknown; reason?: unknown }): Promise<Result<{ spec: WorkSpecification; message: string }>> {
    const root = openRoot();
    const snap = snapshot();
    if (!root || !snap) return { ok: false, message: 'Open a library first.' };
    const spec = readWorkSpecification(root, String(input.specId ?? ''));
    if (!spec) return { ok: false, message: 'Work not found.' };
    const employee = snap.employees.find((item) => item.id === input.employeeId && item.status === 'active');
    if (!employee) return { ok: false, message: 'Pick an active employee.' };
    const handed = reassignStep(spec, {
      stepId: String(input.stepId ?? ''),
      toEmployeeId: employee.id,
      reason: String(input.reason ?? '').trim() || 'Reassigned by the principal.',
      now: new Date().toISOString(),
      actor: 'library-owner',
      runtimeNote: [employee.preferredProviderId, employee.preferredModelId].filter(Boolean).join(' / ') || undefined,
    });
    if (!handed.ok) return handed;
    save(root, handed.spec);
    return { ok: true, spec: handed.spec, message: `Handed to ${employee.name ?? employee.title}. Press Continue to resume from the specification.` };
  },

  revise(input: { specId?: unknown; objective?: unknown; requirements?: unknown; policy?: unknown; maxCostUsd?: unknown; reason?: unknown }): Result<{ spec: WorkSpecification; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const spec = readWorkSpecification(root, String(input.specId ?? ''));
    if (!spec) return { ok: false, message: 'Work not found.' };
    const revised = reviseSpecification(spec, {
      actor: 'library-owner',
      reason: String(input.reason ?? '').trim() || 'Edited by the principal.',
      now: new Date().toISOString(),
      ...(typeof input.objective === 'string' && input.objective.trim() ? { objective: input.objective.trim() } : {}),
      ...(Array.isArray(input.requirements) ? { requirements: input.requirements.map(String).filter(Boolean) } : {}),
      ...(POLICIES.includes(input.policy as WorkExecutionPolicy) ? { policy: input.policy as WorkExecutionPolicy } : {}),
      ...(typeof input.maxCostUsd === 'number' && input.maxCostUsd >= 0 ? { limits: { maxCostUsd: input.maxCostUsd } } : {}),
    });
    if (!revised.ok) return revised;
    save(root, revised.spec);
    return { ok: true, spec: revised.spec, message: `Saved revision ${revised.spec.revision}.` };
  },

  recordReviewFinding(input: {
    specId?: unknown;
    severity?: unknown;
    description?: unknown;
    recommendedAction?: unknown;
    location?: unknown;
    blocking?: unknown;
    reproduction?: unknown;
    reviewLevel?: unknown;
  }): Result<{ spec: WorkSpecification; finding: NonNullable<WorkSpecification['reviewFindings']>[number]; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const spec = readWorkSpecification(root, String(input.specId ?? ''));
    if (!spec) return { ok: false, message: 'Work not found.' };
    const severity = String(input.severity ?? 'medium');
    const created = createReviewFinding({
      id: generateEntityId('WFIND'),
      now: new Date().toISOString(),
      severity: (['info', 'low', 'medium', 'high', 'critical'].includes(severity) ? severity : 'medium') as 'info' | 'low' | 'medium' | 'high' | 'critical',
      description: String(input.description ?? ''),
      recommendedAction: String(input.recommendedAction ?? '').trim() || 'Investigate and correct the cited defect.',
      reviewLevel: ([0, 1, 2, 3, 4].includes(Number(input.reviewLevel)) ? Number(input.reviewLevel) : 2) as 0 | 1 | 2 | 3 | 4,
      ...(typeof input.location === 'string' && input.location.trim() ? { location: input.location.trim() } : {}),
      ...(typeof input.reproduction === 'string' && input.reproduction.trim() ? { reproduction: input.reproduction.trim() } : {}),
      ...(input.blocking === true || input.blocking === false ? { blocking: input.blocking === true } : {}),
    });
    if (!created.ok) return created;
    const next = recordReviewFinding(spec, created.finding);
    save(root, next);
    return { ok: true, spec: next, finding: created.finding, message: `Recorded ${created.finding.blocking ? 'blocking ' : ''}finding ${created.finding.id}.` };
  },

  resolveReviewFinding(input: { specId?: unknown; findingId?: unknown; status?: unknown; note?: unknown }): Result<{ spec: WorkSpecification; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const spec = readWorkSpecification(root, String(input.specId ?? ''));
    if (!spec) return { ok: false, message: 'Work not found.' };
    const status = String(input.status ?? 'fixed');
    const resolved = resolveReviewFinding(spec, {
      findingId: String(input.findingId ?? ''),
      status: (['open', 'accepted', 'fixed', 'wont_fix', 'false_positive', 'escalated'].includes(status) ? status : 'fixed') as 'open' | 'accepted' | 'fixed' | 'wont_fix' | 'false_positive' | 'escalated',
      ...(typeof input.note === 'string' ? { note: input.note } : {}),
      actor: 'library-owner',
      now: new Date().toISOString(),
    });
    if (!resolved.ok) return resolved;
    save(root, resolved.spec);
    return { ok: true, spec: resolved.spec, message: `Finding marked ${status}. ${summarizeIndependentReview(resolved.spec)}` };
  },
};
