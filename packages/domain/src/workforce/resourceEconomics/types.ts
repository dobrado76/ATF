/** Resource Economics — lightweight allocation, not an ERP. */

export const RESOURCE_ECONOMICS_SCHEMA = 'mcc.resource-economics';
export const RESOURCE_ECONOMICS_SCHEMA_VERSION = 1;

export type ResourceKind =
  | 'ai_inference_budget'
  | 'api_request_quota'
  | 'model_context'
  | 'local_cpu'
  | 'local_gpu_vram'
  | 'concurrent_sessions'
  | 'human_approval'
  | 'software_dev_capacity'
  | 'time_deadline'
  | 'external_service_quota'
  | 'financial_budget';

export type ResourceUnit =
  | 'usd'
  | 'requests'
  | 'tokens'
  | 'cpu_percent'
  | 'vram_mb'
  | 'sessions'
  | 'approvals'
  | 'engineer_hours'
  | 'hours'
  | 'quota_units';

/** Unknown quantities stay unknown — never coerce to zero. */
export type QuantityProvenance = 'observed' | 'estimated' | 'assumed' | 'unknown' | 'missing';

export type ResourceQuantity = {
  value?: number;
  low?: number;
  high?: number;
  unit: ResourceUnit;
  provenance: QuantityProvenance;
  note?: string;
};

export type AllocationStrategy =
  | 'minimise_cost'
  | 'minimise_time'
  | 'maximise_quality'
  | 'balanced'
  | 'deadline_first'
  | 'local_first'
  | 'custom';

export type ResourcePool = {
  id: string;
  kind: ResourceKind;
  title: string;
  unit: ResourceUnit;
  capacity: ResourceQuantity;
  reserved: ResourceQuantity;
  allocated: ResourceQuantity;
  consumed: ResourceQuantity;
  /** Hard constraint — optimisation cannot exceed this. */
  hardLimit?: number;
  refillPolicy?: 'none' | 'monthly' | 'manual';
  notes?: string;
};

export type ResourceDemand = {
  id: string;
  workSpecId?: string;
  taskId?: string;
  title: string;
  requirements: Array<{
    kind: ResourceKind;
    estimated: ResourceQuantity;
    required: boolean;
  }>;
  expectedDurationHours: ResourceQuantity;
  requiredCapabilities: string[];
  dependsOn: string[];
  deadlineAt?: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  risk: 'low' | 'medium' | 'high';
  expectedOutcome: string;
  /** Security/approval gates — never bypassed by priority. */
  requiresApproval: boolean;
  blockedBySecurity?: string[];
  createdAt: string;
};

export type ResourceReservation = {
  id: string;
  demandId: string;
  poolId: string;
  amount: number;
  unit: ResourceUnit;
  state: 'reserved' | 'allocated' | 'released' | 'consumed' | 'failed';
  createdAt: string;
  releasedAt?: string;
  note?: string;
};

export type AllocationDecision = {
  demandId: string;
  status: 'scheduled' | 'deferred' | 'blocked' | 'denied_security' | 'insufficient_resources';
  poolAllocations: Array<{ poolId: string; amount: number; unit: ResourceUnit }>;
  reason: string;
  opportunityCost?: string;
  displacedDemandIds?: string[];
};

export type AllocationPlan = {
  id: string;
  strategy: AllocationStrategy;
  generatedAt: string;
  decisions: AllocationDecision[];
  bottlenecks: string[];
  advisorNotes: string[];
  /** Explicit: speculative benefits are not precise money. */
  monetaryPrecisionNote: string;
};

export type CostActual = {
  id: string;
  demandId: string;
  workSpecId?: string;
  kind: ResourceKind;
  estimated?: ResourceQuantity;
  actual: ResourceQuantity;
  category: 'task' | 'project' | 'employee_model' | 'retry' | 'verification' | 'local';
  at: string;
  /** Prevent double-counting delegated children. */
  countedInParentId?: string;
};

export type ForecastInsight = {
  demandId: string;
  estimated: ResourceQuantity;
  actual?: ResourceQuantity;
  varianceNote: string;
  improveEstimateHint?: string;
};

export type ResourceDiagnostic = {
  id: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  detail: string;
  actionable: string;
  relatedDemandIds?: string[];
  at: string;
};

export type ResourceEconomicsPolicy = {
  strategy: AllocationStrategy;
  fairnessWeight: number;
  preventStarvation: boolean;
  /** Priority never bypasses these. */
  securityGatesImmutable: true;
  maxConcurrentCritical?: number;
};

export type ResourceEconomicsStore = {
  schema: typeof RESOURCE_ECONOMICS_SCHEMA;
  schemaVersion: typeof RESOURCE_ECONOMICS_SCHEMA_VERSION;
  pools: ResourcePool[];
  demands: ResourceDemand[];
  reservations: ResourceReservation[];
  plans: AllocationPlan[];
  actuals: CostActual[];
  diagnostics: ResourceDiagnostic[];
  policy: ResourceEconomicsPolicy;
  updatedAt: string;
};

export type PlanInput = {
  now: string;
  planId: string;
  pools: ResourcePool[];
  demands: ResourceDemand[];
  reservations: ResourceReservation[];
  strategy: AllocationStrategy;
  policy: ResourceEconomicsPolicy;
};
