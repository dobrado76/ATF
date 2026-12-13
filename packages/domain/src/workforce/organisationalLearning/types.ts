/** Organisational Learning Engine — process learning from verified outcomes, not model retraining. */

export const LEARNING_SCHEMA = 'mcc.organisational-learning';
export const LEARNING_SCHEMA_VERSION = 1;

/** Distinct outcome qualities — not equivalent. */
export type OutcomeQualityFlag =
  | 'task_completed'
  | 'task_verified'
  | 'user_accepted'
  | 'objective_advanced'
  | 'later_demonstrated_useful';

export type LearningDomain =
  | 'employee'
  | 'model'
  | 'skill'
  | 'context'
  | 'delegation'
  | 'workflow'
  | 'product';

export type ComplexityBand = 'trivial' | 'routine' | 'moderate' | 'complex' | 'critical';

export type LearningUncertainty = {
  /** Qualitative — not a calibrated probability. */
  level: 'high' | 'medium' | 'low' | 'insufficient';
  sampleSize: number;
  note: string;
};

export type LearningEvidenceRef = {
  kind: string;
  ref: string;
  note?: string;
  at: string;
};

/**
 * Aggregate observation from completed work.
 * Avoids retaining confidential request/body text when aggregates suffice.
 */
export type LearningObservation = {
  id: string;
  fingerprint: string;
  workSpecId: string;
  workKind: string;
  complexity: ComplexityBand;
  employeeId?: string;
  positionTitle?: string;
  modelId?: string;
  runtime?: string;
  skillIds: string[];
  tools: string[];
  contextStrategy?: string;
  executionMethod?: string;
  delegationStructure?: string;
  durationMs?: number;
  costUsd: number;
  retries: number;
  repairRounds: number;
  verificationOutcome: 'verified' | 'partially_verified' | 'inconclusive' | 'blocked' | 'failed' | 'unknown';
  reviewerFindingCount: number;
  humanCorrectionCount: number;
  /** Employee self-declaration is recorded but never the principal learning signal. */
  employeeSelfDeclaredSuccess: boolean;
  outcomeFlags: OutcomeQualityFlag[];
  domains: LearningDomain[];
  /** Immutable snapshot of the evaluation definition used (anti reward-hacking). */
  evaluationDefinitionHash: string;
  recordedAt: string;
  delayedFeedbackAt?: string;
  history: Array<{ at: string; event: string; note?: string }>;
};

export type LessonStatus =
  | 'hypothesis'
  | 'supported'
  | 'weak'
  | 'contradicted'
  | 'retained'
  | 'reverted'
  | 'rejected'
  | 'superseded';

export type LearningLesson = {
  id: string;
  fingerprint: string;
  domain: LearningDomain;
  statement: string;
  hypothesis: string;
  baseline: string;
  expectedEffect: string;
  status: LessonStatus;
  sampleSize: number;
  complexityBands: ComplexityBand[];
  configuration: Record<string, string>;
  uncertainty: LearningUncertainty;
  evidence: LearningEvidenceRef[];
  observationIds: string[];
  correlationNote: string;
  /** Explicit reminder: correlation ≠ causation unless controlled comparison. */
  causationClaim: 'none' | 'suggested_by_experiment' | 'unsupported';
  linkedExperimentId?: string;
  linkedProductProposalId?: string;
  linkedImprovementCycleId?: string;
  history: Array<{ at: string; actor: string; event: string; note?: string }>;
  createdAt: string;
  updatedAt: string;
};

export type ExperimentArm = {
  id: string;
  label: string;
  configuration: Record<string, string>;
  observationIds: string[];
  verifiedSuccesses: number;
  failures: number;
  meanCostUsd: number;
};

export type ExperimentStatus =
  | 'draft'
  | 'approved'
  | 'running'
  | 'completed'
  | 'aborted'
  | 'retained'
  | 'reverted';

export type LearningExperiment = {
  id: string;
  fingerprint: string;
  title: string;
  domain: LearningDomain;
  hypothesis: string;
  baseline: string;
  expectedEffect: string;
  acceptanceCriteria: string[];
  evaluationPlan: string;
  rollbackStrategy: string;
  costCapUsd: number;
  scopeNote: string;
  /** Experiments must not touch sensitive production without explicit approval. */
  allowsProduction: boolean;
  status: ExperimentStatus;
  arms: ExperimentArm[];
  lessonId?: string;
  approvedAt?: string;
  completedAt?: string;
  resultSummary?: string;
  retained?: boolean;
  evidence: LearningEvidenceRef[];
  history: Array<{ at: string; actor: string; event: string; note?: string }>;
  createdAt: string;
  updatedAt: string;
};

export type LearningPolicyMode =
  | 'observe_only'
  | 'recommend'
  | 'execute_approved_experiments'
  | 'apply_approved_low_risk'
  | 'require_review';

export type LearningPolicy = {
  mode: LearningPolicyMode;
  minSamplesForSupport: number;
  maxExperimentCostUsd: number;
  /** Engine never expands its own permissions. */
  cannotExpandPermissions: true;
  updatedAt: string;
  updatedBy: string;
};

export type LearningProposalDraft = {
  id: string;
  fingerprint: string;
  title: string;
  domain: LearningDomain;
  evidence: LearningEvidenceRef[];
  baseline: string;
  hypothesis: string;
  expectedEffect: string;
  estimatedCost: string;
  risks: string[];
  evaluationPlan: string;
  rollbackStrategy: string;
  status: 'proposed' | 'promoted' | 'rejected' | 'deferred';
  promoteTarget: 'product_evolution' | 'self_improvement' | 'routing_hint' | 'manual';
  linkedExternalId?: string;
  lessonId?: string;
  createdAt: string;
  updatedAt: string;
};

export type LearningStore = {
  schema: typeof LEARNING_SCHEMA;
  schemaVersion: typeof LEARNING_SCHEMA_VERSION;
  updatedAt: string;
  policy: LearningPolicy;
  observations: LearningObservation[];
  lessons: LearningLesson[];
  experiments: LearningExperiment[];
  proposals: LearningProposalDraft[];
};

export type LearningTrend = {
  domain: LearningDomain;
  label: string;
  sampleSize: number;
  verifiedRate: number;
  meanCostUsd: number;
  uncertainty: LearningUncertainty;
};

export type LearningDashboard = {
  trends: LearningTrend[];
  evidenceCoverage: {
    observations: number;
    lessons: number;
    experimentsCompleted: number;
    proposalsOpen: number;
  };
  hypotheses: LearningLesson[];
  completedExperiments: LearningExperiment[];
  retainedOrReverted: LearningLesson[];
  recommendedNext: LearningProposalDraft[];
  uncertaintyNote: string;
};
