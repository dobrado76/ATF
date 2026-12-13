/** Controlled workforce self-improvement — bounded cycles, not recursive self-modification. */

export type DiagnosisCategory =
  | 'ui'
  | 'persistence'
  | 'ipc'
  | 'assignment_routing'
  | 'model_provider'
  | 'missing_skill'
  | 'skill_incompatibility'
  | 'tool_permissions'
  | 'missing_context'
  | 'poor_instructions'
  | 'org_assumption'
  | 'output_validation'
  | 'unknown';

export type ImprovementProposalKind =
  | 'employee_instructions'
  | 'position_configuration'
  | 'skill_assignment'
  | 'skill_selection'
  | 'runtime_configuration'
  | 'tool_availability'
  | 'workflow_change'
  | 'test_coverage'
  | 'knowledge_completeness'
  | 'mcc_code_change';

export type ImprovementRisk = 'low' | 'medium' | 'high' | 'critical';

export type ImprovementCycleState =
  | 'observation'
  | 'diagnosis'
  | 'proposed'
  | 'approved'
  | 'rejected'
  | 'deferred'
  | 'implementing'
  | 'evaluating'
  | 'accepted'
  | 'rolled_back'
  | 'failed';

export type ImprovementEvidence = {
  kind: string;
  ref: string;
  note?: string;
  at?: string;
};

export type BaselineMetric = {
  id: string;
  label: string;
  /** Immutable numeric baseline captured at diagnosis time. */
  value: number;
  unit: string;
  /** Higher is better when true; otherwise lower is better. */
  higherIsBetter: boolean;
  sourceRef: string;
};

export type CycleBounds = {
  maxIterations: number;
  maxToolCalls: number;
  maxModelCalls: number;
  maxBudgetUsd: number;
  maxDurationMs: number;
  maxDepth: number;
  allowedResources: string[];
  stopConditions: string[];
};

export type ImprovementObservation = {
  id: string;
  source: 'capability_run' | 'assignment' | 'planning' | 'e2e_history' | 'human_feedback' | 'org_progress';
  title: string;
  detail: string;
  evidence: ImprovementEvidence[];
  at: string;
};

export type ImprovementDiagnosis = {
  category: DiagnosisCategory;
  summary: string;
  evidence: ImprovementEvidence[];
  /** False when category implies config/routing rather than prompts/skills. */
  promptChangeAppropriate: boolean;
  skillInstallAppropriate: boolean;
};

export type ImprovementCycle = {
  id: string;
  organizationId: string;
  state: ImprovementCycleState;
  title: string;
  observationIds: string[];
  diagnosis?: ImprovementDiagnosis;
  proposalKind?: ImprovementProposalKind;
  risk: ImprovementRisk;
  expectedBenefit: string;
  evaluationCriteria: string[];
  baselines: BaselineMetric[];
  afterMetrics?: BaselineMetric[];
  bounds: CycleBounds;
  depth: number;
  parentCycleId?: string;
  linkedGapId?: string;
  linkedTaskId?: string;
  proposerEmployeeId?: string;
  advisorNote?: string;
  rejectionReason?: string;
  outcomeSummary?: string;
  retained?: boolean;
  /** Hash of baseline payload — must not change after diagnosis. */
  baselineFingerprint: string;
  /** Independent regression refs that the cycle must not rewrite. */
  independentTestRefs: string[];
  iteration: number;
  toolCalls: number;
  modelCalls: number;
  spentUsd: number;
  startedAt: string;
  updatedAt: string;
  history: Array<{ at: string; from?: ImprovementCycleState; to: ImprovementCycleState; note?: string; actorEmployeeId?: string }>;
};

export const DEFAULT_CYCLE_BOUNDS: CycleBounds = {
  maxIterations: 3,
  maxToolCalls: 40,
  maxModelCalls: 8,
  maxBudgetUsd: 5,
  maxDurationMs: 60 * 60 * 1000,
  maxDepth: 2,
  allowedResources: ['capability_gap', 'isolated_worktree', 'workforce_assignment', 'skills_bank'],
  stopConditions: [
    'bounds_exceeded',
    'human_reject',
    'rollback',
    'independent_tests_weakened',
    'baseline_tamper',
    'install_self_refused',
  ],
};
