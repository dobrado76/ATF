/** Organisational Benchmark Suite — multidimensional org missions, not model quizzes. */

export const BENCHMARK_SUITE_SCHEMA = 'mcc.benchmark-suite';
export const BENCHMARK_SUITE_SCHEMA_VERSION = 1;

export type BenchmarkMode = 'deterministic' | 'controlled_real_ai' | 'extended_autonomous';

export type BenchmarkFamily =
  | 'research'
  | 'software'
  | 'knowledge'
  | 'writing'
  | 'audience_review'
  | 'marketing'
  | 'multimedia'
  | 'meeting_intelligence'
  | 'planning'
  | 'governance'
  | 'recovery'
  | 'adaptation';

/** Multidimensional profile — never collapse to one intelligence score. */
export type BenchmarkDimension =
  | 'outcome_quality'
  | 'reliability'
  | 'cost_efficiency'
  | 'execution_efficiency'
  | 'autonomy'
  | 'knowledge_integrity'
  | 'coordination'
  | 'adaptability';

export const BENCHMARK_DIMENSIONS: readonly BenchmarkDimension[] = [
  'outcome_quality',
  'reliability',
  'cost_efficiency',
  'execution_efficiency',
  'autonomy',
  'knowledge_integrity',
  'coordination',
  'adaptability',
] as const;

export type BenchmarkScenarioDefinition = {
  id: string;
  family: BenchmarkFamily;
  title: string;
  mission: string;
  /** Modes this scenario may run under. Deterministic always required for CI catalogue entries. */
  supportedModes: BenchmarkMode[];
  acceptanceNotes: string[];
  /** Optional Work Spec objective seed for evidence linkage. */
  objectiveSeed: string;
};

export type BenchmarkDimensionScore = {
  dimension: BenchmarkDimension;
  /** 0–100 organisational performance on this dimension for the run. */
  score: number;
  sampleCount: number;
  uncertaintyNote?: string;
  evidenceNotes: string[];
};

export type BenchmarkEvidenceRefs = {
  workSpecId?: string;
  traceId?: string;
  deliverableIds?: string[];
  notes?: string[];
};

export type BenchmarkRunStatus = 'completed' | 'failed' | 'blocked' | 'inconclusive';

export type BenchmarkRun = {
  id: string;
  scenarioId: string;
  family: BenchmarkFamily;
  mode: BenchmarkMode;
  status: BenchmarkRunStatus;
  title: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  costUsd: number;
  /** measured | estimated | unknown — never invent provider bills */
  costProvenance: 'measured' | 'estimated' | 'unknown' | 'fixture_zero';
  humanInterventions: number;
  /** Governance approvals counted separately from autonomy failures. */
  governanceInterventions: number;
  reworkCount: number;
  profile: BenchmarkDimensionScore[];
  evidence: BenchmarkEvidenceRefs;
  /** Short factual summary; must not claim live AI competence from deterministic mode. */
  summary: string;
  configLabel?: string;
};

export type ComparisonVerdict = 'improved' | 'deteriorated' | 'inconclusive' | 'incomparable';

export type DimensionDelta = {
  dimension: BenchmarkDimension;
  baselineScore: number;
  candidateScore: number;
  delta: number;
  direction: 'improved' | 'deteriorated' | 'stable' | 'inconclusive';
};

export type BenchmarkComparison = {
  id: string;
  scenarioId: string;
  mode: BenchmarkMode;
  baselineRunId: string;
  candidateRunId: string;
  comparable: boolean;
  incomparabilityReason?: string;
  dimensions: DimensionDelta[];
  verdict: ComparisonVerdict;
  /** Honesty note for operators / Cosner. */
  note: string;
  createdAt: string;
};

export type BenchmarkSuiteStore = {
  schema: typeof BENCHMARK_SUITE_SCHEMA;
  schemaVersion: number;
  runs: BenchmarkRun[];
  comparisons: BenchmarkComparison[];
  updatedAt: string;
};
