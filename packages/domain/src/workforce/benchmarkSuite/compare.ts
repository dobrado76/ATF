import { BENCHMARK_DIMENSIONS, type BenchmarkComparison, type BenchmarkRun, type DimensionDelta } from './types.js';

const STABLE_EPS = 3;

/**
 * Baseline vs candidate. Same scenario + mode required.
 * Mixed dimension directions or tiny samples → inconclusive, not a fake win.
 */
export function compareBenchmarkRuns(input: {
  id: string;
  baseline: BenchmarkRun;
  candidate: BenchmarkRun;
  now: string;
}): BenchmarkComparison {
  const { baseline, candidate } = input;

  if (baseline.scenarioId !== candidate.scenarioId) {
    return incomparable(input, 'Runs target different scenario definitions.');
  }
  if (baseline.mode !== candidate.mode) {
    return incomparable(input, 'Runs use different execution modes — comparison not meaningful.');
  }

  const dimensions: DimensionDelta[] = BENCHMARK_DIMENSIONS.map((dimension) => {
    const b = baseline.profile.find((p) => p.dimension === dimension)?.score ?? 0;
    const c = candidate.profile.find((p) => p.dimension === dimension)?.score ?? 0;
    const delta = c - b;
    const direction =
      Math.abs(delta) < STABLE_EPS ? 'stable' : delta > 0 ? 'improved' : 'deteriorated';
    return { dimension, baselineScore: b, candidateScore: c, delta, direction };
  });

  const minSample = Math.min(
    ...baseline.profile.map((p) => p.sampleCount),
    ...candidate.profile.map((p) => p.sampleCount),
  );
  if (minSample < 1) {
    return {
      id: input.id,
      scenarioId: baseline.scenarioId,
      mode: baseline.mode,
      baselineRunId: baseline.id,
      candidateRunId: candidate.id,
      comparable: true,
      dimensions,
      verdict: 'inconclusive',
      note: 'Insufficient sample counts for a regression verdict.',
      createdAt: input.now,
    };
  }

  const improved = dimensions.filter((d) => d.direction === 'improved').length;
  const deteriorated = dimensions.filter((d) => d.direction === 'deteriorated').length;
  const material = dimensions.filter((d) => d.direction !== 'stable');

  let verdict: BenchmarkComparison['verdict'] = 'inconclusive';
  if (material.length === 0) verdict = 'inconclusive';
  else if (improved > 0 && deteriorated === 0) verdict = 'improved';
  else if (deteriorated > 0 && improved === 0) verdict = 'deteriorated';
  else verdict = 'inconclusive';

  const note =
    verdict === 'improved'
      ? `Candidate improved on ${improved} dimension(s) with no material regressions (ε=${STABLE_EPS}).`
      : verdict === 'deteriorated'
        ? `Candidate deteriorated on ${deteriorated} dimension(s) with no material gains (ε=${STABLE_EPS}).`
        : `Mixed or stable dimensions — treat as inconclusive for regression detection. improved=${improved}, deteriorated=${deteriorated}.`;

  return {
    id: input.id,
    scenarioId: baseline.scenarioId,
    mode: baseline.mode,
    baselineRunId: baseline.id,
    candidateRunId: candidate.id,
    comparable: true,
    dimensions,
    verdict,
    note,
    createdAt: input.now,
  };
}

function incomparable(
  input: { id: string; baseline: BenchmarkRun; candidate: BenchmarkRun; now: string },
  reason: string,
): BenchmarkComparison {
  return {
    id: input.id,
    scenarioId: input.baseline.scenarioId,
    mode: input.baseline.mode,
    baselineRunId: input.baseline.id,
    candidateRunId: input.candidate.id,
    comparable: false,
    incomparabilityReason: reason,
    dimensions: [],
    verdict: 'incomparable',
    note: reason,
    createdAt: input.now,
  };
}
