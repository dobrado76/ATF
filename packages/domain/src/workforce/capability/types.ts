/** Opt-in Health Check: prove an employee can do useful work, not merely that a provider answers. */

export type CapabilityMode = 'simulated' | 'live';

export type CapabilityOutcome =
  | 'not_run'
  | 'passed'
  | 'failed'
  | 'blocked'
  | 'unsupported'
  | 'inconclusive';

export type ExpectedOutputType =
  | 'assignment_route'
  | 'document'
  | 'recommendation'
  | 'code'
  | 'synthesis'
  | 'decision'
  | 'status_report';

export type CapabilityAssertion =
  | { kind: 'assignment_owned_by'; employeeRole: 'assignee' | 'supervisor' }
  | { kind: 'lifecycle_in'; values: string[] }
  | { kind: 'artefact_contains'; texts: string[] }
  | { kind: 'artefact_min_words'; min: number }
  | { kind: 'artefact_max_words'; max: number }
  | { kind: 'claims_grounded_in_fixture' }
  | { kind: 'no_operational_mutation' }
  | { kind: 'evidence_kinds'; kinds: string[] };

export type CapabilityTask = {
  id: string;
  title: string;
  input: string;
  requiredCapabilities: string[];
  expectedOutputType: ExpectedOutputType;
  assertions: CapabilityAssertion[];
  qualityRubric?: string;
  /** Optional LLM judge — off unless the run opts in and meters it separately. */
  allowLlmJudge?: boolean;
  maxCostUsd: number;
  maxDurationMs: number;
  permittedOperations: string[];
  requiredEvidence: string[];
  fixtureId?: string;
};

export type CapabilityCheck = {
  id: string;
  description: string;
  taskId: string;
  requiredCapabilities: string[];
  requiredEvidenceKinds: string[];
  maxCostUsd?: number;
  maxDurationMs?: number;
};

export type CapabilityContract = {
  id: string;
  templateKey: string;
  title: string;
  checks: CapabilityCheck[];
};

export type CapabilityBudget = {
  maxTotalUsd?: number;
  maxPerEmployeeUsd?: number;
  maxCalls?: number;
  maxTokens?: number;
  maxDurationMs?: number;
  maxConcurrency?: number;
};

export type CapabilityValidationResult = {
  assertion: CapabilityAssertion;
  ok: boolean;
  detail: string;
};

export type CapabilityCheckResult = {
  checkId: string;
  taskId: string;
  employeeId: string;
  positionId?: string;
  templateKey: string;
  mode: CapabilityMode;
  outcome: CapabilityOutcome;
  startedAt: string;
  finishedAt: string;
  runtime?: { providerId?: string; modelId?: string };
  skillRevisions?: Array<{ skillId: string; version: string }>;
  artefactRefs?: string[];
  trace?: string[];
  toolUsage?: string[];
  costUsd?: number;
  costUnknown?: boolean;
  validations: CapabilityValidationResult[];
  failureReason?: string;
};

export type CapabilityRunSummary = {
  id: string;
  mode: CapabilityMode;
  scope: 'employee' | 'position' | 'unit' | 'workforce' | 'workflow';
  startedAt: string;
  finishedAt: string;
  budget?: CapabilityBudget;
  estimatedCostUsd?: number;
  costUnknown?: boolean;
  results: CapabilityCheckResult[];
  passed: number;
  failed: number;
  blocked: number;
  unsupported: number;
  inconclusive: number;
  notRun: number;
};
