/**
 * Simulation & Scenario Laboratory — executable parametric models (I36).
 * Distinct from Strategic Twin scheduling (`strategic-scenarios`).
 */

export const SCENARIO_LAB_SCHEMA = 'mcc.scenario-laboratory' as const;
export const SCENARIO_LAB_SCHEMA_VERSION = 1 as const;

export type ModelCategory =
  | 'financial'
  | 'production'
  | 'resource'
  | 'marketing'
  | 'environmental'
  | 'risk'
  | 'scientific'
  | 'general';

export type ExecutionKind = 'deterministic' | 'stochastic';

export type ParameterProvenance =
  | 'measured'
  | 'user_assumption'
  | 'external_estimate'
  | 'model_derived'
  | 'uncertain'
  | 'unknown';

export type DistributionSpec =
  | { kind: 'fixed'; value: number }
  | { kind: 'uniform'; min: number; max: number }
  | { kind: 'normal'; mean: number; stdev: number }
  | { kind: 'triangular'; min: number; mode: number; max: number };

export type ParameterDef = {
  id: string;
  label: string;
  unit: string;
  type: 'number' | 'integer' | 'boolean';
  minimum?: number;
  maximum?: number;
  defaultValue: number | boolean;
  description?: string;
};

export type OutputDef = {
  id: string;
  label: string;
  unit: string;
  description?: string;
  /** Higher is better for comparisons when true; lower when false. */
  higherIsBetter?: boolean;
};

export type ModelContract = {
  id: string;
  version: string;
  title: string;
  category: ModelCategory;
  description: string;
  executionKind: ExecutionKind;
  parameters: ParameterDef[];
  outputs: OutputDef[];
  validationRules: string[];
  costNote: string;
  /** Demo org affinity when relevant. */
  demoOrg?: 'emberforge' | 'meridian' | 'watershed' | 'generic';
};

export type ParameterValue = {
  parameterId: string;
  value: number | boolean;
  provenance: ParameterProvenance;
  unit: string;
  assumptionId?: string;
  note?: string;
  distribution?: DistributionSpec;
};

export type ScenarioVariantKind =
  | 'baseline'
  | 'optimistic'
  | 'conservative'
  | 'worst_case'
  | 'custom'
  | 'policy'
  | 'strategic';

export type ScenarioVariant = {
  id: string;
  label: string;
  kind: ScenarioVariantKind;
  /** Parameter ids that differ from baseline (explicit diff record). */
  differsFromBaseline: string[];
  parameters: ParameterValue[];
  notes?: string;
};

export type SimulationConfig = {
  seed: number;
  monteCarloSamples?: number;
  sweepParameterId?: string;
  sweepValues?: number[];
  sensitivityPct?: number;
  maxSamples: number;
};

export type ModelRunKind = 'deterministic' | 'sweep' | 'monte_carlo' | 'sensitivity';

export type MetricPoint = {
  id: string;
  label: string;
  unit: string;
  value: number;
  /** computational | derived_from_computational — never llm_invented */
  origin: 'computational' | 'derived_from_computational';
};

export type SweepRow = { parameterValue: number; metrics: MetricPoint[] };

export type MonteCarloSummary = {
  metricId: string;
  mean: number;
  stdev: number;
  p05: number;
  p50: number;
  p95: number;
  samples: number;
};

export type SensitivityRow = {
  parameterId: string;
  label: string;
  lowValue: number;
  highValue: number;
  lowMetric: number;
  highMetric: number;
  /** Absolute swing on primary metric. */
  swing: number;
};

export type ScenarioRunResult = {
  id: string;
  projectId: string;
  variantId: string;
  modelId: string;
  modelVersion: string;
  kind: ModelRunKind;
  seed: number;
  ranAt: string;
  inputs: ParameterValue[];
  metrics: MetricPoint[];
  series?: Array<{ label: string; value: number }>;
  sweep?: SweepRow[];
  monteCarlo?: MonteCarloSummary[];
  sensitivity?: SensitivityRow[];
  diagnostics: string[];
  errors: string[];
  reproducible: true;
};

export type ScenarioConclusion = {
  id: string;
  text: string;
  kind: 'computational_fact' | 'interpretation' | 'limitation' | 'recommendation';
  supportingRunIds: string[];
};

export type ScenarioProject = {
  id: string;
  libraryId: string;
  title: string;
  objective: string;
  modelId: string;
  modelVersion: string;
  baselineVariantId: string;
  variants: ScenarioVariant[];
  constraints: string[];
  dataSourceNotes: string[];
  unitNotes: string[];
  simulationConfig: SimulationConfig;
  runs: ScenarioRunResult[];
  validationEvidenceIds: string[];
  conclusions: ScenarioConclusion[];
  relatedAssumptionIds: string[];
  relatedDecisionIds: string[];
  relatedDeliverableIds: string[];
  relatedTwinRunIds: string[];
  relatedWorkSpecificationIds: string[];
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type ScenarioLabStore = {
  schema: typeof SCENARIO_LAB_SCHEMA;
  schemaVersion: number;
  projects: ScenarioProject[];
  updatedAt: string;
};

export type ScenarioComparisonRow = {
  variantId: string;
  label: string;
  metrics: MetricPoint[];
  failedThresholds: string[];
};

export type ScenarioComparison = {
  projectId: string;
  primaryMetricId: string;
  rows: ScenarioComparisonRow[];
  notes: string[];
  /** Explicit: no undocumented composite score. */
  compositeScore: null;
};

export function newScenarioLabId(prefix: 'SLP' | 'SLV' | 'SLR' | 'SLC' = 'SLP'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function defaultSimulationConfig(overrides?: Partial<SimulationConfig>): SimulationConfig {
  return {
    seed: 42,
    monteCarloSamples: 200,
    sensitivityPct: 20,
    maxSamples: 2000,
    ...overrides,
  };
}
