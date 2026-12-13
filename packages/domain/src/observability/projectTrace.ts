import type { WorkSpecification, WorkStep } from '../workforce/workEngine/types.js';
import type {
  ExecutionTrace,
  ExecutionTraceOutcome,
  TraceSpan,
  TraceSpanKind,
  TraceSpanStatus,
} from './types.js';
import { EXECUTION_TRACE_SCHEMA, EXECUTION_TRACE_SCHEMA_VERSION } from './types.js';

function durationMs(start?: string, end?: string): number | undefined {
  if (!start || !end) return undefined;
  const a = Date.parse(start);
  const b = Date.parse(end);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return undefined;
  return b - a;
}

function stepStatus(step: WorkStep): TraceSpanStatus {
  switch (step.state) {
    case 'pending':
    case 'awaiting_approval':
    case 'awaiting_review':
      return 'pending';
    case 'delegated':
    case 'running':
      return 'running';
    case 'done':
      return 'done';
    case 'failed':
      return 'failed';
    case 'skipped':
      return 'skipped';
    case 'blocked':
      return 'blocked';
    case 'canceled':
      return 'canceled';
    default:
      return 'unknown';
  }
}

function stepKind(step: WorkStep): TraceSpanKind {
  if (step.purpose === 'review' || step.purpose === 'advise') return 'verification';
  if (step.purpose === 'deliver' || step.purpose === 'confirm') return 'outcome';
  if (step.purpose === 'apply' || step.purpose === 'deploy') return 'tool';
  if (step.actions.some((a) => /delegat|assign|handoff/i.test(a))) return 'delegate';
  if (step.executor === 'deterministic') return 'tool';
  if (step.executor === 'human') return 'wait_approval';
  return 'employee_work';
}

function mapOutcome(spec: WorkSpecification): ExecutionTraceOutcome {
  if (spec.state === 'canceled') return 'canceled';
  if (spec.result?.outcome === 'failed' || spec.state === 'failed') return 'failed';
  if (spec.result?.outcome === 'verified') return 'verified';
  if (spec.result?.outcome === 'partially_verified') return 'partial';
  if (spec.result?.outcome === 'blocked') return 'failed';
  if (spec.result?.outcome === 'inconclusive') return 'unverified';
  if (spec.result) return 'delivered_unverified';
  if (['executing', 'verifying', 'repairing', 'specified', 'awaiting_approval', 'draft'].includes(spec.state)) {
    return 'in_progress';
  }
  if (spec.state === 'delivered') return 'delivered_unverified';
  if (spec.state === 'blocked') return 'failed';
  return 'unverified';
}

/**
 * Project an ExecutionTrace from a Work Specification.
 * Stable span ids: workspec:<id>:root | :step:<stepId> | :audit:<i>
 */
export function projectExecutionTrace(input: {
  libraryId: string;
  spec: WorkSpecification;
  deliverableIds?: string[];
  now?: string;
}): ExecutionTrace {
  const now = input.now ?? new Date().toISOString();
  const traceId = `workspec:${input.spec.id}`;
  const rootSpanId = `${traceId}:root`;
  const spans: TraceSpan[] = [];

  spans.push({
    spanId: rootSpanId,
    kind: 'request',
    name: input.spec.title,
    status: mapOutcome(input.spec) === 'in_progress' ? 'running' : 'done',
    startedAt: input.spec.createdAt,
    endedAt: input.spec.result?.deliveredAt ?? (TERMINAL.has(input.spec.state) ? input.spec.updatedAt : undefined),
    durationMs: durationMs(
      input.spec.createdAt,
      input.spec.result?.deliveredAt ?? (TERMINAL.has(input.spec.state) ? input.spec.updatedAt : undefined),
    ),
    actorId: input.spec.requesterId,
    costUsd: input.spec.usage.costUsd,
    modelCalls: input.spec.usage.modelCalls,
    costProvenance: input.spec.usage.costUsd > 0 || input.spec.usage.modelCalls > 0 ? 'measured' : 'unknown',
    notes: [input.spec.request.slice(0, 280)],
  });

  spans.push({
    spanId: `${traceId}:plan`,
    parentSpanId: rootSpanId,
    kind: 'plan',
    name: 'Specification / plan',
    status: 'done',
    startedAt: input.spec.createdAt,
    endedAt: input.spec.createdAt,
    actorId: input.spec.coordinatorEmployeeId ?? 'work-engine',
    notes: [input.spec.approach.slice(0, 200)].filter(Boolean),
  });

  for (const step of input.spec.steps) {
    const spanId = `${traceId}:step:${step.id}`;
    const kind = stepKind(step);
    const status = stepStatus(step);
    spans.push({
      spanId,
      parentSpanId: rootSpanId,
      kind,
      name: step.title,
      status,
      startedAt: step.startedAt,
      endedAt: step.finishedAt,
      durationMs: durationMs(step.startedAt, step.finishedAt),
      employeeId: step.employeeId,
      actorId: step.employeeId ?? step.executor,
      stepId: step.id,
      costUsd: step.costUsd || undefined,
      modelCalls: step.modelCalls || undefined,
      costProvenance: step.costUsd > 0 || step.modelCalls > 0 ? 'measured' : 'unknown',
      error: step.error,
      evidenceRefs: step.evidence.map((e) => e.ref),
      relatedRefs: step.artefacts.map((a) => a.ref),
      notes: [
        ...(step.output ? [step.output.slice(0, 200)] : []),
        ...(step.skipReason ? [`Skipped: ${step.skipReason}`] : []),
        ...step.handoffs.map((h) => `Handoff → ${h.toEmployeeId}: ${h.reason}`),
      ],
    });

    // Explicit wait-for-approval child when human executor pending
    if (step.executor === 'human' && (status === 'pending' || status === 'running' || status === 'blocked')) {
      spans.push({
        spanId: `${spanId}:wait_approval`,
        parentSpanId: spanId,
        kind: 'wait_approval',
        name: `Awaiting human: ${step.title}`,
        status: 'blocked',
        employeeId: step.employeeId,
        stepId: step.id,
      });
    }

    for (const [i, handoff] of step.handoffs.entries()) {
      spans.push({
        spanId: `${spanId}:handoff:${i}`,
        parentSpanId: spanId,
        kind: 'delegate',
        name: `Handoff to ${handoff.toEmployeeId}`,
        status: 'done',
        startedAt: handoff.at,
        endedAt: handoff.at,
        employeeId: handoff.toEmployeeId,
        actorId: handoff.fromEmployeeId,
        notes: [handoff.reason, handoff.runtimeNote].filter(Boolean) as string[],
      });
    }
  }

  for (const approval of input.spec.approvals) {
    if (approval.state !== 'pending' && approval.state !== 'denied') continue;
    spans.push({
      spanId: `${traceId}:approval:${approval.id}`,
      parentSpanId: rootSpanId,
      kind: 'wait_approval',
      name: `Approval ${approval.action}: ${approval.state}`,
      status: approval.state === 'pending' ? 'blocked' : 'failed',
      startedAt: approval.requestedAt,
      endedAt: approval.decidedAt,
      notes: [approval.reason],
    });
  }

  if (input.deliverableIds?.length) {
    for (const id of input.deliverableIds) {
      spans.push({
        spanId: `${traceId}:deliverable:${id}`,
        parentSpanId: rootSpanId,
        kind: 'deliverable',
        name: `Deliverable ${id}`,
        status: 'done',
        relatedRefs: [id],
        notes: ['Linked organisational deliverable (acceptance is separate).'],
      });
    }
  }

  if (input.spec.result) {
    spans.push({
      spanId: `${traceId}:outcome`,
      parentSpanId: rootSpanId,
      kind: 'outcome',
      name: `Result: ${input.spec.result.outcome}`,
      status:
        input.spec.result.outcome === 'verified'
          ? 'done'
          : input.spec.result.outcome === 'failed'
            ? 'failed'
            : 'done',
      startedAt: input.spec.result.deliveredAt,
      endedAt: input.spec.result.deliveredAt,
      costUsd: input.spec.result.costUsd,
      modelCalls: input.spec.result.modelCalls,
      costProvenance: 'measured',
      evidenceRefs: input.spec.result.evidence.map((e) => e.ref),
      notes: [input.spec.result.summary, ...input.spec.result.unresolved.map((u) => `Unresolved: ${u}`)],
    });
  }

  const measured = spans.some((s) => s.costProvenance === 'measured' && (s.costUsd ?? 0) > 0);
  const unknown = spans.some((s) => !s.costProvenance || s.costProvenance === 'unknown');

  return {
    schema: EXECUTION_TRACE_SCHEMA,
    schemaVersion: EXECUTION_TRACE_SCHEMA_VERSION,
    traceId,
    libraryId: input.libraryId,
    workSpecId: input.spec.id,
    title: input.spec.title,
    objective: input.spec.objective,
    workKind: input.spec.workKind,
    state: input.spec.state,
    outcome: mapOutcome(input.spec),
    correlationId: input.spec.id,
    rootSpanId,
    spans,
    totalCostUsd: input.spec.usage.costUsd,
    totalModelCalls: input.spec.usage.modelCalls,
    costProvenance: measured && unknown ? 'mixed' : measured ? 'measured' : 'unknown',
    deliverableIds: input.deliverableIds ?? [],
    projectedAt: now,
    workRevision: input.spec.revision,
  };
}

const TERMINAL = new Set(['delivered', 'failed', 'canceled', 'archived']);

export function listTraceSummaries(traces: ExecutionTrace[]): Array<{
  traceId: string;
  title: string;
  state: string;
  outcome: ExecutionTraceOutcome;
  totalCostUsd: number;
  failedSpanCount: number;
  awaitingApproval: boolean;
  active: boolean;
}> {
  return traces.map((t) => ({
    traceId: t.traceId,
    title: t.title,
    state: t.state,
    outcome: t.outcome,
    totalCostUsd: t.totalCostUsd,
    failedSpanCount: t.spans.filter((s) => s.status === 'failed').length,
    awaitingApproval: t.spans.some((s) => s.kind === 'wait_approval' && (s.status === 'blocked' || s.status === 'pending')),
    active: t.outcome === 'in_progress',
  }));
}
