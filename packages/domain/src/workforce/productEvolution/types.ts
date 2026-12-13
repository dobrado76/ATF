/** Permanent MCC Product Evolution — evidence-backed, anti-bloat, supervisor-gated. */

export type ProductEvolutionScope =
  | 'feature_module'
  | 'menu_view_control'
  | 'ux_workflow'
  | 'bug_reliability'
  | 'integration'
  | 'automation'
  | 'performance'
  | 'agent_tool_skill'
  | 'workforce_coordination'
  | 'knowledge_visualisation'
  | 'consolidation_removal'
  | 'emergent_user_need';

export type ProductDiscoverySource =
  | 'workflow_friction'
  | 'app_error'
  | 'workforce_workaround'
  | 'strategic_objective'
  | 'module_relationship'
  | 'external_research'
  | 'user_feedback_history'
  | 'anticipated_goal_need';

export type ProductEvidenceKind = 'evidence_backed' | 'speculative_hypothesis';

export type ProductEvolutionStage =
  | 'discovery'
  | 'proposal'
  | 'approval'
  | 'implementation'
  | 'testing'
  | 'review'
  | 'deployment'
  | 'outcome_evaluation'
  | 'rejected'
  | 'deferred'
  | 'rolled_back';

export type ProductEvidenceRef = {
  kind: string;
  ref: string;
  note?: string;
  at?: string;
};

export type ProductDesignGate = {
  whyExistInMcc: string;
  existingFeatureAlternative: string;
  addedComplexity: string;
  simplifiesOrConsolidates: boolean;
};

export type ProductRoleAssessments = {
  cosCoordination?: { employeeId: string; summary: string; at: string };
  ctoFeasibility?: {
    employeeId: string;
    feasible: boolean;
    architecturalImplications: string;
    estimatedEffort: string;
    at: string;
  };
  pmAcceptance?: {
    employeeId: string;
    acceptanceCriteria: string[];
    milestoneNote: string;
    at: string;
  };
  advisorEvaluation?: {
    employeeId: string;
    assessment: string;
    alternativesConsidered: string[];
    risks: string[];
    jevSummary?: string;
    at: string;
  };
  curatorDecisionRef?: {
    employeeId: string;
    decisionRecordId: string;
    at: string;
  };
};

export type ProductOutcomeMetrics = {
  problemsResolved: number;
  userEffortReduced: string;
  capabilityGained: string;
  reliabilityImproved: boolean;
  objectivesAdvanced: string[];
  timeSavedMinutes: number;
  /** Negative means complexity removed; positive means complexity added. */
  complexityDelta: number;
  evaluatedAt: string;
  operationalEvidence: string;
  netPositive: boolean;
};

export type ProductAuditEntry = {
  at: string;
  from?: ProductEvolutionStage;
  to: ProductEvolutionStage;
  actorEmployeeId?: string;
  note?: string;
};

export type ProductProposal = {
  id: string;
  organizationId: string;
  title: string;
  stage: ProductEvolutionStage;
  scope: ProductEvolutionScope;
  discoverySource: ProductDiscoverySource;
  evidenceKind: ProductEvidenceKind;
  /** True only when a speculative hypothesis was explicitly confirmed by the human principal. */
  hypothesisConfirmedByHuman?: boolean;
  unmetOrAnticipatedNeed: string;
  evidence: ProductEvidenceRef[];
  expectedBenefits: string[];
  proposedUxAndFunctionality: string;
  architecturalImplications: string;
  estimatedEffort: string;
  risks: string[];
  alternatives: string[];
  acceptanceCriteria: string[];
  designGate: ProductDesignGate;
  roleAssessments: ProductRoleAssessments;
  authorisedScope?: string;
  rejectionReason?: string;
  deferredUntil?: string;
  /** Linked governance + supervised execution records. */
  linkedGapId?: string;
  linkedTaskId?: string;
  supervisorBranch?: string;
  supervisorRestartRequired?: boolean;
  regressionPassed?: boolean;
  independentReviewPassed?: boolean;
  deploymentMode?: 'development_supervisor' | 'external_installer_required';
  outcome?: ProductOutcomeMetrics;
  fingerprint: string;
  createdAt: string;
  updatedAt: string;
  history: ProductAuditEntry[];
};

export type ProductDiscoverySeed = Omit<
  ProductProposal,
  'id' | 'organizationId' | 'stage' | 'roleAssessments' | 'fingerprint' | 'createdAt' | 'updatedAt' | 'history'
> & {
  fingerprintSeed: string;
};
