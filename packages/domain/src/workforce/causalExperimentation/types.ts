/** Causal Evaluation & Experimentation — separate from ordinary task execution. */

export const CAUSAL_EXPERIMENT_SCHEMA = 'mcc.causal-experimentation';
export const CAUSAL_EXPERIMENT_SCHEMA_VERSION = 1;

export type ExperimentMethod =
  | 'paired_task_comparison'
  | 'ab_test'
  | 'controlled_benchmark'
  | 'before_after'
  | 'matched_historical'
  | 'sensitivity_analysis'
  | 'observational_analysis';

export type CausalClaim =
  | 'none'
  | 'inconclusive'
  | 'suggestive'
  | 'supported_under_assumptions'
  | 'not_causal'; // observational only

export type CausalExperimentStatus =
  | 'draft'
  | 'approved'
  | 'running'
  | 'paused'
  | 'completed'
  | 'aborted'
  | 'decision_recorded';

export type OutcomeMeasure = {
  id: string;
  name: string;
  unit: string;
  direction: 'higher_better' | 'lower_better';
  /** Locked before seeing results. */
  primary: boolean;
  minimumMeaningfulEffect: number;
};

export type CausalArm = {
  id: string;
  role: 'control' | 'treatment' | 'baseline' | 'comparison';
  label: string;
  configuration: Record<string, string>;
  sampleSize: number;
  outcomes: Record<string, number[]>;
  costUsd: number;
};

export type StoppingCondition = {
  kind: 'max_cost_usd' | 'max_samples' | 'max_duration_hours' | 'futility' | 'safety';
  threshold: number;
  note?: string;
};

export type Confounder = {
  id: string;
  description: string;
  mitigation?: string;
};

export type LockedProtocol = {
  /** Hash of primary metrics + success criteria at lock time. */
  fingerprint: string;
  lockedAt: string;
  primaryMetricIds: string[];
  successMetrics: string[];
  minimumMeaningfulEffects: Record<string, number>;
  /** Recorded if criteria change after lock (anti cherry-picking). */
  postLockChanges: Array<{ at: string; actor: string; note: string; previousFingerprint: string }>;
};

export type StatisticalReport = {
  method: ExperimentMethod;
  sampleSize: number;
  effectEstimate?: number;
  effectUnit?: string;
  variability?: number;
  /** Qualitative uncertainty — not a calibrated p-value claimed as proof. */
  uncertainty: 'high' | 'medium' | 'low' | 'insufficient';
  confidenceNote: string;
  confounders: string[];
  limitations: string[];
  conclusive: boolean;
  causalClaim: CausalClaim;
  /** Observational methods always set this. */
  observationalOnly: boolean;
};

export type AdvisorAssessment = {
  at: string;
  text: string;
  /** JEV may assist bounded semantic judgments only. */
  usedJev: boolean;
  doesNotReplaceStatistics: true;
};

export type ExperimentDecision =
  | 'adopt'
  | 'reject'
  | 'iterate'
  | 'inconclusive_hold'
  | 'needs_more_data';

export type CausalExperiment = {
  id: string;
  title: string;
  hypothesis: string;
  intervention: string;
  targetPopulation: string;
  method: ExperimentMethod;
  baselineDescription: string;
  controlDescription: string;
  treatmentDescription: string;
  outcomeMeasures: OutcomeMeasure[];
  confounders: Confounder[];
  plannedSampleSize: number;
  executionConstraints: string[];
  budgetUsd: number;
  spentUsd: number;
  evaluationMethodNote: string;
  stoppingConditions: StoppingCondition[];
  status: CausalExperimentStatus;
  arms: CausalArm[];
  protocol?: LockedProtocol;
  results?: StatisticalReport;
  advisor?: AdvisorAssessment;
  decision?: ExperimentDecision;
  decisionNote?: string;
  followUp?: string;
  /** Links into existing engines — not a parallel execution runtime. */
  links: {
    learningExperimentId?: string;
    productProposalId?: string;
    modelEvaluationId?: string;
    workSpecIds?: string[];
    assumptionIds?: string[];
    decisionJournalId?: string;
  };
  randomisationSeed?: string;
  randomisationValid?: boolean;
  interrupted?: boolean;
  provenance: Array<{ at: string; actor: string; event: string; note?: string }>;
  createdAt: string;
  updatedAt: string;
};

export type CausalExperimentStore = {
  schema: typeof CAUSAL_EXPERIMENT_SCHEMA;
  schemaVersion: number;
  experiments: CausalExperiment[];
  updatedAt: string;
};
