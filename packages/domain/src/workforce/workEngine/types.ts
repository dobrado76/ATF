import type { WorkKind } from '../engine.js';
import type { CapRequirement } from '../capabilityGraph/types.js';
import type { IndependentReviewPlan, ReviewFinding } from './independentReview/types.js';

export const WORK_SPEC_SCHEMA = 'mcc.work-specification';
export const WORK_SPEC_SCHEMA_VERSION = 1;

/** How much the workforce may do without asking. Chosen per request. */
export type WorkExecutionPolicy = 'plan_only' | 'supervised' | 'bounded_autonomous';

/** Trivial requests skip planning overhead: one step, one owner, same verification. */
export type WorkLifecycleMode = 'lightweight' | 'full';

export type WorkSpecState =
  | 'draft'
  | 'specified'
  | 'awaiting_approval'
  | 'executing'
  | 'verifying'
  | 'repairing'
  | 'delivered'
  | 'blocked'
  | 'failed'
  | 'canceled';

export type WorkOutcome = 'verified' | 'partially_verified' | 'inconclusive' | 'blocked' | 'failed';

export type WorkActionClass = 'safe' | 'moderate' | 'consequential' | 'restricted';

export type WorkAction =
  | 'read'
  | 'research'
  | 'analyse'
  | 'plan'
  | 'draft'
  | 'advise'
  | 'delegate'
  | 'run_tests'
  | 'isolated_code_change'
  | 'write_library_draft'
  | 'modify_canonical_data'
  | 'publish_internal'
  | 'apply_to_working_copy'
  | 'deploy'
  | 'destructive_change'
  | 'financial_commitment'
  | 'privilege_change'
  | 'external_send'
  | 'exceed_budget';

/**
 * Who carries the step out. `deterministic` steps never call a model: verification,
 * evidence collection, consolidation and persisted-state checks are code.
 * `service_call` steps are run by a registered MCC service on behalf of the step's
 * employee: one bounded model call with a fixed prompt, no board assignment and no tools.
 */
export type WorkStepExecutor = 'employee' | 'engineer_worktree' | 'advisor' | 'deterministic' | 'human' | 'service_call';

/** Which registered service runs a `service_call` step, and the record it works on. */
export type WorkServiceTask = { kind: string; ref: string };

export type WorkStepState =
  | 'pending'
  | 'awaiting_approval'
  | 'delegated'
  | 'running'
  | 'awaiting_review'
  | 'done'
  | 'failed'
  | 'blocked'
  | 'skipped'
  | 'canceled';

export type WorkEvidenceKind =
  | 'test'
  | 'build'
  | 'diff'
  | 'document'
  | 'source'
  | 'delegation'
  | 'state'
  | 'review'
  | 'observation'
  | 'advice'
  | 'note';

/** Who produced the evidence. Employee claims alone never verify tests, builds or state. */
export type WorkEvidenceProducer = 'deterministic' | 'supervisor' | 'employee' | 'human';

export type WorkEvidence = {
  kind: WorkEvidenceKind;
  ref: string;
  note?: string;
  stepId?: string;
  passed?: boolean;
  producedBy: WorkEvidenceProducer;
  at: string;
};

export type WorkArtefact = {
  kind: 'code_change' | 'document' | 'report' | 'configuration' | 'plan' | 'decision' | 'branch' | 'wiki_proposal';
  ref: string;
  title?: string;
  stepId?: string;
};

export type WorkHandoff = {
  fromEmployeeId?: string;
  toEmployeeId: string;
  at: string;
  reason: string;
  /** Model/runtime in force at handoff; informative only. The spec never depends on it. */
  runtimeNote?: string;
};

/** `deliver` is run by the engine itself; `apply`, `deploy` and `confirm` go through deterministic adapters. */
export type WorkStepPurpose = 'work' | 'review' | 'advise' | 'apply' | 'deploy' | 'confirm' | 'deliver';

export type WorkStep = {
  id: string;
  title: string;
  description: string;
  purpose: WorkStepPurpose;
  /** Position template key the step was planned for, e.g. `software_engineer`. */
  role: string;
  employeeId?: string;
  executor: WorkStepExecutor;
  service?: WorkServiceTask;
  actions: WorkAction[];
  dependsOn: string[];
  requiredSkills: string[];
  tools: string[];
  expectedArtefacts: string[];
  acceptanceCriterionIds: string[];
  workKind: WorkKind;
  state: WorkStepState;
  /** Linked WorkforceTask. Lookup by (specId, stepId) on the task makes materialisation idempotent. */
  taskId?: string;
  delivery?: { confirmed: boolean; at: string; note: string };
  attempts: number;
  maxAttempts: number;
  estimatedCostUsd: number;
  costUsd: number;
  modelCalls: number;
  evidence: WorkEvidence[];
  artefacts: WorkArtefact[];
  handoffs: WorkHandoff[];
  output?: string;
  error?: string;
  startedAt?: string;
  finishedAt?: string;
  /** Skipped under plan-only or merged away for proportionality. */
  skipReason?: string;
};

export type VerificationMethod =
  | 'tests_pass'
  | 'build_passes'
  | 'artefact_exists'
  | 'requirements_checked'
  | 'sources_cited'
  | 'delegation_confirmed'
  | 'state_persisted'
  | 'reviewed'
  | 'plan_complete';

export type VerificationProcedure = {
  method: VerificationMethod;
  requiredEvidence: WorkEvidenceKind[];
  /** Producers whose evidence counts. Defaults per method. */
  acceptedProducers: WorkEvidenceProducer[];
  description: string;
};

export type CriterionStatus = 'unverified' | 'met' | 'unmet' | 'inconclusive';

export type AcceptanceCriterion = {
  id: string;
  text: string;
  verification: VerificationProcedure;
  status: CriterionStatus;
  evidenceRefs: string[];
  note?: string;
};

export type WorkDeliverable = {
  id: string;
  title: string;
  kind: WorkArtefact['kind'];
  stepId?: string;
  produced: boolean;
  ref?: string;
};

export type WorkRisk = { text: string; level: 'low' | 'medium' | 'high'; action?: WorkAction };

export type WorkApprovalState = 'pending' | 'granted' | 'denied' | 'consumed';

/** Approval covers one action on one step. It never authorises future, different actions. */
export type WorkApproval = {
  id: string;
  action: WorkAction;
  stepId?: string;
  scope: string;
  state: WorkApprovalState;
  reason: string;
  requestedAt: string;
  decidedAt?: string;
  decidedBy?: string;
  consumedAt?: string;
  /** For `exceed_budget`: the new cost ceiling the principal is asked to allow. */
  requestedLimitUsd?: number;
};

export type WorkLimits = {
  maxCostUsd: number;
  maxModelCalls: number;
  maxSteps: number;
  maxAttemptsPerStep: number;
  maxRepairRounds: number;
  maxDelegationDepth: number;
  /** Consequential actions the principal pre-authorised for bounded autonomy. */
  permittedActions: WorkAction[];
};

export type WorkContextRef = {
  kind: 'seed_passage' | 'wiki_page' | 'org_claim' | 'record' | 'memory' | 'live_fact' | 'repository';
  ref: string;
  title?: string;
  authority?: string;
  seedId?: string;
  hash?: string;
};

export type WorkContext = {
  summary: string;
  refs: WorkContextRef[];
  /** Hash of refs at retrieval time, so a resumed run can tell whether context moved. */
  snapshotHash: string;
  retrievedAt: string;
  outcome?: string;
};

export type WorkDecisionPoint = {
  question: string;
  options: string[];
  advisorStepId?: string;
  /** True only for a bounded choice with enumerated options. JEV is not invoked routinely. */
  jevEligible: boolean;
};

export type WorkResult = {
  outcome: WorkOutcome;
  summary: string;
  deliverables: WorkDeliverable[];
  evidence: WorkEvidence[];
  criteria: Array<{ id: string; text: string; status: CriterionStatus }>;
  costUsd: number;
  modelCalls: number;
  unresolved: string[];
  deliveredAt: string;
};

export type WorkAuditEntry = {
  at: string;
  actor: string;
  event: string;
  detail?: string;
};

export type WorkSpecRevision = {
  revision: number;
  at: string;
  actor: string;
  reason: string;
};

export type WorkSpecification = {
  schema: typeof WORK_SPEC_SCHEMA;
  schemaVersion: typeof WORK_SPEC_SCHEMA_VERSION;
  id: string;
  organizationId: string;
  revision: number;
  revisions: WorkSpecRevision[];
  title: string;
  /** The principal's words, verbatim. */
  request: string;
  objective: string;
  workKind: WorkKind;
  mode: WorkLifecycleMode;
  policy: WorkExecutionPolicy;
  state: WorkSpecState;
  requesterId: string;
  coordinatorEmployeeId?: string;
  /** Specs an employee created for its own sub-work point at the parent. */
  parentSpecId?: string;
  /** Root WorkforceTask that carries the request on the Tasks board. */
  rootTaskId?: string;
  context: WorkContext;
  requirements: string[];
  /** Organisational capabilities this work needs (mandatory / optional / alternatives). */
  capabilityRequirements?: CapRequirement[];
  /** Linked Assumptions & Uncertainty Registry ids (critical claims this work depends on). */
  assumptionIds?: string[];
  constraints: string[];
  approach: string;
  alternatives: string[];
  steps: WorkStep[];
  acceptanceCriteria: AcceptanceCriterion[];
  deliverables: WorkDeliverable[];
  risks: WorkRisk[];
  decision?: WorkDecisionPoint;
  approvals: WorkApproval[];
  limits: WorkLimits;
  usage: { costUsd: number; modelCalls: number; stepsExecuted: number };
  repairRounds: number;
  /** Independent Verification & Adversarial Review plan (levels 0–4, combined). */
  independentReview?: IndependentReviewPlan;
  /** Inspectable review findings; vague criticism is rejected at record time. */
  reviewFindings?: ReviewFinding[];
  /** The principal allowed external AI providers (provider disclosure) for this request only. */
  externalProvidersAllowed?: boolean;
  cancelRequested?: boolean;
  /** Prevents two drivers advancing the same spec at once. */
  lease?: { holder: string; until: string };
  result?: WorkResult;
  audit: WorkAuditEntry[];
  createdAt: string;
  updatedAt: string;
};

export type WorkRosterEntry = {
  id: string;
  name?: string;
  title: string;
  templateKey?: string;
  status: string;
  actorKind: string;
  reportsToEmployeeId?: string;
  allowedCapabilities?: string[];
  skillIds?: string[];
};
