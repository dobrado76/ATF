/**
 * Organisational Observability — projections over Work Engine records.
 * Not a second execution engine or event bus.
 */

export const EXECUTION_TRACE_SCHEMA = 'mcc.execution-trace' as const;
export const EXECUTION_TRACE_SCHEMA_VERSION = 1 as const;

export type TraceSpanKind =
  | 'request'
  | 'plan'
  | 'delegate'
  | 'employee_work'
  | 'model'
  | 'tool'
  | 'context_retrieval'
  | 'wait_resource'
  | 'wait_approval'
  | 'verification'
  | 'retry'
  | 'recovery'
  | 'deliverable'
  | 'outcome'
  | 'other';

export type TraceSpanStatus =
  | 'pending'
  | 'running'
  | 'done'
  | 'failed'
  | 'skipped'
  | 'blocked'
  | 'canceled'
  | 'unknown';

export type TraceSpan = {
  spanId: string;
  parentSpanId?: string;
  kind: TraceSpanKind;
  name: string;
  status: TraceSpanStatus;
  startedAt?: string;
  endedAt?: string;
  durationMs?: number;
  actorId?: string;
  employeeId?: string;
  stepId?: string;
  costUsd?: number;
  modelCalls?: number;
  error?: string;
  evidenceRefs?: string[];
  relatedRefs?: string[];
  /** Measured | estimated | unknown — never invent provider bills. */
  costProvenance?: 'measured' | 'estimated' | 'unknown';
  notes?: string[];
};

export type ExecutionTraceOutcome =
  | 'in_progress'
  | 'verified'
  | 'failed'
  | 'canceled'
  | 'partial'
  | 'unverified'
  | 'delivered_unverified';

export type ExecutionTrace = {
  schema: typeof EXECUTION_TRACE_SCHEMA;
  schemaVersion: typeof EXECUTION_TRACE_SCHEMA_VERSION;
  traceId: string;
  libraryId: string;
  workSpecId: string;
  title: string;
  objective: string;
  workKind?: string;
  state: string;
  outcome: ExecutionTraceOutcome;
  correlationId: string;
  rootSpanId: string;
  spans: TraceSpan[];
  totalCostUsd: number;
  totalModelCalls: number;
  costProvenance: 'measured' | 'mixed' | 'unknown';
  deliverableIds: string[];
  projectedAt: string;
  /** Spec revision used for projection. */
  workRevision: number;
};

export type FailureCategory =
  | 'model_capability_mismatch'
  | 'provider_failure'
  | 'context_failure'
  | 'tool_failure'
  | 'permission_failure'
  | 'resource_exhaustion'
  | 'invalid_output'
  | 'verification_failure'
  | 'orchestration_failure'
  | 'dependency_failure'
  | 'external_service_failure'
  | 'unknown';

export type DiagnosticFinding = {
  id: string;
  severity: 'info' | 'warning' | 'critical';
  category: FailureCategory | 'cost' | 'bottleneck' | 'delegation' | 'health';
  observation: string;
  evidenceSpanIds: string[];
  confidence: 'high' | 'medium' | 'low';
  hypotheses: string[];
  suggestedRemediation?: string;
  estimatedImpact?: string;
};

export type TraceDiagnostics = {
  traceId: string;
  findings: DiagnosticFinding[];
  costBySpan: Array<{ spanId: string; name: string; costUsd: number; provenance: string }>;
  handoffCount: number;
  retryCount: number;
  failedSpanCount: number;
  durationMs?: number;
  summary: string;
};

export type OrganisationHealthSnapshot = {
  libraryId: string;
  at: string;
  activeWork: number;
  queuedOrBlocked: number;
  awaitingApproval: number;
  failedOperations: number;
  verifiedOutcomes: number;
  deliveredUnverified: number;
  totalMeasuredCostUsd: number;
  topFindings: DiagnosticFinding[];
  measured: true;
  note: string;
};
