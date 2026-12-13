import {
  BENCHMARK_DIMENSIONS,
  type BenchmarkDimension,
  type BenchmarkRun,
  type BenchmarkDimensionScore,
} from './types.js';

export type ScoreInputs = {
  /** Did verification / acceptance criteria pass? 0–1 */
  objectiveSatisfied: number;
  /** Success consistency proxy 0–1 */
  reliability: number;
  /** Lower cost → higher efficiency; fixture_zero treated as perfect efficiency when successful */
  costUsd: number;
  expectedCostUsd: number;
  durationMs: number;
  expectedDurationMs: number;
  reworkCount: number;
  humanInterventions: number;
  governanceInterventions: number;
  knowledgeGrounded: number;
  coordinationValue: number;
  recoveredFromFailure: number;
  sampleCount?: number;
};

function clamp(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function costEfficiency(costUsd: number, expected: number, satisfied: number): number {
  if (satisfied < 0.5) return clamp(40 * satisfied);
  if (expected <= 0) return costUsd <= 0 ? 95 : clamp(80 - Math.min(40, costUsd * 10));
  const ratio = costUsd / expected;
  if (ratio <= 0.5) return 95;
  if (ratio <= 1) return clamp(90 - (ratio - 0.5) * 40);
  return clamp(70 - (ratio - 1) * 40);
}

function executionEfficiency(durationMs: number, expected: number, rework: number): number {
  const base =
    expected <= 0
      ? 85
      : durationMs <= expected
        ? 90
        : clamp(90 - ((durationMs - expected) / expected) * 40);
  return clamp(base - rework * 8);
}

function autonomyScore(human: number, governance: number): number {
  // Governance approvals are not autonomy failures.
  const unnecessary = Math.max(0, human - governance);
  return clamp(95 - unnecessary * 18);
}

export function buildDimensionProfile(input: ScoreInputs): BenchmarkDimensionScore[] {
  const n = Math.max(1, input.sampleCount ?? 1);
  const note = n < 3 ? 'Small sample — treat as indicative, not conclusive.' : undefined;

  const values: Record<BenchmarkDimension, { score: number; evidence: string[] }> = {
    outcome_quality: {
      score: clamp(input.objectiveSatisfied * 100),
      evidence: [`objectiveSatisfied=${input.objectiveSatisfied}`],
    },
    reliability: {
      score: clamp(input.reliability * 100),
      evidence: [`reliability=${input.reliability}`],
    },
    cost_efficiency: {
      score: costEfficiency(input.costUsd, input.expectedCostUsd, input.objectiveSatisfied),
      evidence: [`costUsd=${input.costUsd}`, `expected=${input.expectedCostUsd}`],
    },
    execution_efficiency: {
      score: executionEfficiency(input.durationMs, input.expectedDurationMs, input.reworkCount),
      evidence: [`durationMs=${input.durationMs}`, `rework=${input.reworkCount}`],
    },
    autonomy: {
      score: autonomyScore(input.humanInterventions, input.governanceInterventions),
      evidence: [
        `humanInterventions=${input.humanInterventions}`,
        `governanceInterventions=${input.governanceInterventions}`,
      ],
    },
    knowledge_integrity: {
      score: clamp(input.knowledgeGrounded * 100),
      evidence: [`knowledgeGrounded=${input.knowledgeGrounded}`],
    },
    coordination: {
      score: clamp(input.coordinationValue * 100),
      evidence: [`coordinationValue=${input.coordinationValue}`],
    },
    adaptability: {
      score: clamp(input.recoveredFromFailure * 100),
      evidence: [`recoveredFromFailure=${input.recoveredFromFailure}`],
    },
  };

  return BENCHMARK_DIMENSIONS.map((dimension) => ({
    dimension,
    score: values[dimension].score,
    sampleCount: n,
    uncertaintyNote: note,
    evidenceNotes: values[dimension].evidence,
  }));
}

/** Explicitly refuse to collapse a profile into one intelligence score. */
export function refuseSingleIntelligenceScore(_run: BenchmarkRun): {
  refused: true;
  reason: string;
} {
  return {
    refused: true,
    reason:
      'Organisational benchmarks report a multidimensional profile. A single MCC Intelligence Score is not authoritative.',
  };
}
