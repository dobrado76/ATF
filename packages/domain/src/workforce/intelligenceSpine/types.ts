/** Thin correlation + overview for unified intelligence — not a second orchestration engine. */

export const INTELLIGENCE_SPINE_SCHEMA = 'mcc.intelligence-spine';
export const INTELLIGENCE_SPINE_SCHEMA_VERSION = 1;

export type LifecycleStage =
  | 'organisational_state'
  | 'attention'
  | 'investigation'
  | 'proposal'
  | 'work_specification'
  | 'approval'
  | 'capability_resolution'
  | 'selection'
  | 'execution'
  | 'verification'
  | 'delivery'
  | 'outcome_recording'
  | 'organisational_learning';

export const LIFECYCLE_STAGES: readonly LifecycleStage[] = [
  'organisational_state',
  'attention',
  'investigation',
  'proposal',
  'work_specification',
  'approval',
  'capability_resolution',
  'selection',
  'execution',
  'verification',
  'delivery',
  'outcome_recording',
  'organisational_learning',
] as const;

export type LifecycleRefKind =
  | 'attention_item'
  | 'work_specification'
  | 'planning_proposal'
  | 'product_evolution'
  | 'assumption'
  | 'learning_observation'
  | 'learning_lesson'
  | 'capability_gap'
  | 'board_task'
  | 'decision';

export type LifecycleLink = {
  stage: LifecycleStage;
  kind: LifecycleRefKind;
  id: string;
  at: string;
  note?: string;
};

/** Correlates one initiative across existing authoritative records — does not duplicate them. */
export type SpineTrail = {
  schema: typeof INTELLIGENCE_SPINE_SCHEMA;
  schemaVersion: typeof INTELLIGENCE_SPINE_SCHEMA_VERSION;
  id: string;
  title: string;
  origin: 'human_request' | 'attention' | 'planning' | 'learning' | 'product_evolution' | 'executive';
  status: 'active' | 'awaiting_approval' | 'executing' | 'verified' | 'blocked' | 'closed';
  links: LifecycleLink[];
  createdAt: string;
  updatedAt: string;
};

export type SpineStore = {
  schema: typeof INTELLIGENCE_SPINE_SCHEMA;
  schemaVersion: typeof INTELLIGENCE_SPINE_SCHEMA_VERSION;
  trails: SpineTrail[];
  updatedAt: string;
};

export type OverviewSignal = {
  id: string;
  kind: 'attention' | 'work' | 'approval' | 'blocked' | 'completed' | 'recommendation' | 'learning' | 'product';
  title: string;
  severity?: 'info' | 'attention' | 'critical';
  refKind?: LifecycleRefKind;
  refId?: string;
  hrefHint?: string;
};

export type UnifiedOperationsOverview = {
  generatedAt: string;
  needsAttention: OverviewSignal[];
  inProgress: OverviewSignal[];
  blocked: OverviewSignal[];
  awaitingApproval: OverviewSignal[];
  recentlyCompleted: OverviewSignal[];
  recommendations: OverviewSignal[];
  reliability: {
    verifiedDeliveries: number;
    failedOrBlockedSpecs: number;
    openAttentionCritical: number;
    humanInterventionsOpen: number;
    learningObservations: number;
    note: string;
  };
  performance: SpinePerformanceSnapshot;
  unsupported: string[];
};

export type SpinePerformanceSnapshot = {
  objectiveProgressNotes: string[];
  verifiedTaskCompletion: number;
  openWorkSpecs: number;
  awaitingApproval: number;
  attentionOpen: number;
  learningLessons: number;
  productProposalsOpen: number;
  modelCostUsdRecent: number;
  humanInterventionRequired: number;
  note: string;
};

export type ExecutiveRoute = {
  request: string;
  intent:
    | 'next_valuable_work'
    | 'evaluate_priorities'
    | 'improve_delegation'
    | 'investigate_employee'
    | 'better_model'
    | 'missing_features'
    | 'plan_and_implement'
    | 'generic_outcome';
  workEngineRequest: string;
  suggestedPolicy: 'plan_only' | 'supervised';
  stages: LifecycleStage[];
  assumptionsToReview: string[];
  notes: string[];
};
