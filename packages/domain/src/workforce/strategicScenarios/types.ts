/** Business Digital Twin & Strategic Scenario Engine — explore possible futures; do not pretend certainty. */

export const STRATEGIC_TWIN_SCHEMA = 'mcc.strategic-twin';
export const STRATEGIC_SCENARIO_SCHEMA = 'mcc.strategic-scenario';
export const STRATEGIC_RUN_SCHEMA = 'mcc.strategic-scenario-run';
export const STRATEGIC_SCENARIO_SCHEMA_VERSION = 1;

export type ValueProvenance = 'observed' | 'estimated' | 'assumed' | 'missing';

export type TwinValue<T> = {
  value: T;
  provenance: ValueProvenance;
  note?: string;
  /** Linked Assumptions Registry id when provenance is assumed. */
  assumptionId?: string;
};

export type TwinWorkItem = {
  id: string;
  kind: 'project' | 'task' | 'initiative' | 'milestone';
  title: string;
  /** Source library entity id when snapshotted from live data. */
  sourceRef?: string;
  objectiveIds: string[];
  dependsOn: string[];
  effortHours: TwinValue<number>;
  costUsd: TwinValue<number>;
  assigneeEmployeeId?: string;
  earliestStartHour?: TwinValue<number>;
  constraints: string[];
  status?: string;
};

export type TwinEmployeeCapacity = {
  employeeId: string;
  title: string;
  hoursPerWeek: TwinValue<number>;
  availableHours: TwinValue<number>;
  openAssignmentCount: number;
};

export type TwinCapabilityNote = {
  capabilityId: string;
  status: 'available' | 'missing' | 'unverified' | 'unknown';
  note?: string;
};

export type StrategicTwin = {
  schema: typeof STRATEGIC_TWIN_SCHEMA;
  schemaVersion: typeof STRATEGIC_SCENARIO_SCHEMA_VERSION;
  id: string;
  title: string;
  capturedAt: string;
  objectives: Array<{ id: string; title: string; sourceRef?: string }>;
  items: TwinWorkItem[];
  employees: TwinEmployeeCapacity[];
  capabilities: TwinCapabilityNote[];
  budgetUsd: TwinValue<number>;
  horizonWeeks: TwinValue<number>;
  assumptions: Array<{ id?: string; statement: string; impact: string }>;
  limitations: string[];
  /** Fingerprint of source snapshot — simulation never mutates live entities. */
  sourceFingerprint: string;
};

export type ScenarioDeltaKind =
  | 'reallocate_effort'
  | 'delay_item'
  | 'accelerate_item'
  | 'add_capacity'
  | 'cut_budget'
  | 'remove_dependency'
  | 'add_item'
  | 'postpone_initiative'
  | 'change_assignee'
  | 'acquire_capability';

export type ScenarioDelta = {
  kind: ScenarioDeltaKind;
  targetId?: string;
  /** Hours, weeks, USD, or dependency id depending on kind. */
  amount?: number;
  fromId?: string;
  toId?: string;
  employeeId?: string;
  capabilityId?: string;
  title?: string;
  note?: string;
};

export type StrategicScenario = {
  schema: typeof STRATEGIC_SCENARIO_SCHEMA;
  schemaVersion: typeof STRATEGIC_SCENARIO_SCHEMA_VERSION;
  id: string;
  twinId: string;
  title: string;
  question: string;
  deltas: ScenarioDelta[];
  requiredAssumptions: Array<{ statement: string; impact: string; assumptionId?: string }>;
  status: 'draft' | 'reviewed' | 'approved_for_action' | 'rejected';
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
};

export type ScheduleResult = {
  itemId: string;
  startHour: number;
  finishHour: number;
  slackHours: number;
  onCriticalPath: boolean;
  assigneeEmployeeId?: string;
  deferred?: boolean;
  note?: string;
};

export type SimulationMetrics = {
  makespanHours: number;
  criticalPath: string[];
  totalCostUsd: number;
  budgetRemainingUsd: number;
  resourceConflicts: Array<{ employeeId: string; overloadHours: number; itemIds: string[] }>;
  unfinishedItemIds: string[];
  strategicAlignmentNote: string;
};

export type UncertaintyReport = {
  knownInputs: string[];
  estimates: string[];
  uncertainAssumptions: string[];
  missingInformation: string[];
  modelLimitations: string[];
};

export type SensitivityResult = {
  parameter: string;
  lowMakespanHours: number;
  baselineMakespanHours: number;
  highMakespanHours: number;
  robust: boolean;
  note: string;
};

export type ScenarioRun = {
  schema: typeof STRATEGIC_RUN_SCHEMA;
  schemaVersion: typeof STRATEGIC_SCENARIO_SCHEMA_VERSION;
  id: string;
  twinId: string;
  scenarioId: string;
  ranAt: string;
  /** Applied twin after deltas — still isolated from live library. */
  workingTwinFingerprint: string;
  schedule: ScheduleResult[];
  metrics: SimulationMetrics;
  uncertainty: UncertaintyReport;
  sensitivity: SensitivityResult[];
  advisorNotes: string[];
  recommendations: ScenarioRecommendation[];
  reproducible: true;
};

export type ScenarioRecommendation = {
  id: string;
  title: string;
  rationale: string;
  kind: 'work_specification' | 'planning_proposal' | 'resource_allocation' | 'further_investigation' | 'product_evolution';
  /** Natural-language request suitable for Work Engine preview — not applied automatically. */
  proposedRequest?: string;
  requiresApproval: true;
};

export type ScenarioComparison = {
  baselineRunId: string;
  scenarioRunId: string;
  makespanDeltaHours: number;
  costDeltaUsd: number;
  criticalPathChanged: boolean;
  robustConclusions: string[];
  fragileConclusions: string[];
  opportunityCostNote: string;
};

export type ScenarioStore = {
  twins: StrategicTwin[];
  scenarios: StrategicScenario[];
  runs: ScenarioRun[];
  updatedAt: string;
};
