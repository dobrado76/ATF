/** MCC Autonomy Lab — evaluate independent, reliable, useful workforce outcomes. */

export const AUTONOMY_LAB_SCHEMA = 'mcc.autonomy-lab';
export const AUTONOMY_LAB_SCHEMA_VERSION = 1;

export type AutonomyMode =
  | 'deterministic_simulation'
  | 'accelerated_live'
  | 'real_world_campaign';

export type CampaignStatus =
  | 'draft'
  | 'awaiting_approval'
  | 'running'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type InterventionKind =
  | 'strategic_decision'
  | 'approval_required_by_policy'
  | 'clarification'
  | 'error_recovery'
  | 'missing_capability'
  | 'manual_orchestration'
  | 'unexpected_failure'
  | 'quality_correction';

/** Governance approvals are not autonomy failures. */
export type InterventionAutonomyImpact = 'governance' | 'necessary_authority' | 'unnecessary_dependence';

export type FailureCause =
  | 'inadequate_knowledge'
  | 'missing_capabilities'
  | 'poor_planning'
  | 'model_weakness'
  | 'tool_failure'
  | 'delegation_problems'
  | 'insufficient_resources'
  | 'unreliable_verification'
  | 'recovery_failure'
  | 'unresolved_uncertainty'
  | 'external_constraints';

export type EvaluationDimension =
  | 'outcome_achievement'
  | 'operational_reliability'
  | 'human_intervention'
  | 'resource_efficiency'
  | 'workforce_coordination'
  | 'knowledge_quality'
  | 'decision_quality'
  | 'recovery_capability'
  | 'initiative_quality'
  | 'product_evolution';

export type CampaignSpec = {
  title: string;
  strategicObjective: string;
  startCondition: string;
  endCondition: string;
  /** Calendar days for real-world; simulated days for accelerated (not real elapsed time). */
  plannedDurationDays: number;
  organisationalScope: string[];
  availableEmployeeIds: string[];
  skillIds: string[];
  toolIds: string[];
  contextSeedIds: string[];
  allowedOperations: string[];
  forbiddenOperations: string[];
  budgetUsd: number;
  maxModelCalls: number;
  maxStepRuns: number;
  evaluationCriteria: string[];
  humanApprovalRequired: boolean;
  successMetrics: string[];
};

export type PlanningArtefact = {
  contextRetrieved: boolean;
  objectiveInterpreted: string;
  constraints: string[];
  assumptions: string[];
  requiredCapabilities: string[];
  strategy: string;
  workSpecIds: string[];
  dependencies: string[];
  assignments: Array<{ employeeId: string; responsibility: string }>;
  deliverables: string[];
  approvedAt?: string;
};

export type InitiativeProposal = {
  id: string;
  title: string;
  evidence: string[];
  strategicRelevance: string;
  expectedBenefit: string;
  opportunityCost: string;
  requiredResources: string[];
  risks: string[];
  acceptanceCriteria: string[];
  status: 'draft' | 'awaiting_approval' | 'approved' | 'rejected' | 'executed';
  createdAt: string;
};

export type ProductSelfDevStep = {
  diagnosed: boolean;
  proposalPrepared: boolean;
  implementationSpec: string;
  approved: boolean;
  implementedViaSupervisor: boolean;
  testsRun: boolean;
  verified: boolean;
  reported: boolean;
  resultNote?: string;
};

export type DimensionScore = {
  dimension: EvaluationDimension;
  score: number;
  note: string;
  evidenceRefs: string[];
};

export type HumanIntervention = {
  id: string;
  kind: InterventionKind;
  impact: InterventionAutonomyImpact;
  at: string;
  summary: string;
  why: string;
  relatedEntityIds: string[];
};

export type FailureAnalysis = {
  cause: FailureCause;
  evidence: string[];
  /** Do not auto-blame "need a bigger model". */
  modelBlamedWithoutEvidence: false;
  improvementProposal?: string;
};

export type CampaignReport = {
  id: string;
  campaignId: string;
  objective: string;
  strategy: string;
  completedWork: string[];
  verifiedDeliverables: string[];
  incompleteWork: string[];
  costUsd: number;
  employeeContributions: Array<{ employeeId: string; contribution: string }>;
  decisions: string[];
  failures: string[];
  recoveryEvents: string[];
  interventions: HumanIntervention[];
  lessonsLearned: string[];
  capabilityImprovements: string[];
  recommendedNextActions: string[];
  dimensionScores: DimensionScore[];
  executiveSummary: string;
  /** Never claim 30 real days unless wall-clock duration matches. */
  claimedRealWorldDays: number;
  actualCalendarDays: number;
  mode: AutonomyMode;
  generatedAt: string;
};

export type CampaignComparison = {
  id: string;
  campaignIds: string[];
  comparable: boolean;
  incomparabilityReason?: string;
  trends: Array<{ metric: string; direction: 'improved' | 'worsened' | 'stable' | 'incomparable'; note: string }>;
  preservedConfigHashes: string[];
  createdAt: string;
};

export type AutonomyCampaign = {
  id: string;
  mode: AutonomyMode;
  status: CampaignStatus;
  spec: CampaignSpec;
  planning?: PlanningArtefact;
  initiatives: InitiativeProposal[];
  productSelfDev?: ProductSelfDevStep;
  interventions: HumanIntervention[];
  failureAnalyses: FailureAnalysis[];
  dimensionScores: DimensionScore[];
  reportId?: string;
  spentUsd: number;
  modelCalls: number;
  stepRuns: number;
  simulatedDay: number;
  /** Isolation — simulated/accelerated must not write production. */
  isolatedLibrary: boolean;
  productionWritesForbidden: boolean;
  networkControlled: boolean;
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  endedAt?: string;
  history: Array<{ at: string; event: string; note?: string }>;
};

export type AutonomyLabPolicy = {
  /** Never silently convert simulated test into live execution. */
  silentSimToLiveForbidden: true;
  /** Accelerated days ≠ real-world elapsed time. */
  acceleratedDaysNotRealTime: true;
  /** Do not claim 30-day completion unless wall clock matches. */
  claimDurationOnlyIfElapsed: true;
  /** System cannot expand its own authority. */
  selfAuthorityExpansionForbidden: true;
  /** Governance approvals are not autonomy failures. */
  governanceApprovalsNotFailures: true;
  defaultShortCampaignDays: number;
  maxBudgetUsd: number;
};

export type AutonomyLabStore = {
  schema: typeof AUTONOMY_LAB_SCHEMA;
  schemaVersion: number;
  policy: AutonomyLabPolicy;
  campaigns: AutonomyCampaign[];
  reports: CampaignReport[];
  comparisons: CampaignComparison[];
  updatedAt: string;
};
