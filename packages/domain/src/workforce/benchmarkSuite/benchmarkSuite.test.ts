import { describe, expect, it } from 'vitest';
import { listBenchmarkScenarios } from './catalogue.js';
import { compareBenchmarkRuns } from './compare.js';
import { runAllDeterministicScenarios, runDeterministicBenchmark } from './runner.js';
import { refuseSingleIntelligenceScore } from './score.js';
import { BENCHMARK_DIMENSIONS } from './types.js';

describe('organisational benchmark suite', () => {
  it('ships one core scenario per required family', () => {
    const scenarios = listBenchmarkScenarios();
    expect(scenarios.length).toBeGreaterThanOrEqual(12);
    const families = new Set(scenarios.map((s) => s.family));
    for (const family of [
      'research',
      'software',
      'knowledge',
      'writing',
      'audience_review',
      'marketing',
      'multimedia',
      'meeting_intelligence',
      'planning',
      'governance',
      'recovery',
      'adaptation',
    ] as const) {
      expect(families.has(family)).toBe(true);
    }
  });

  it('runs deterministic missions with trace evidence and full profiles', () => {
    const runs = runAllDeterministicScenarios();
    expect(runs.length).toBe(12);
    for (const run of runs) {
      expect(run.mode).toBe('deterministic');
      expect(run.evidence.traceId?.startsWith('workspec:')).toBe(true);
      expect(run.profile.map((p) => p.dimension).sort()).toEqual([...BENCHMARK_DIMENSIONS].sort());
      expect(run.summary.toLowerCase()).not.toContain('proves live');
      expect(refuseSingleIntelligenceScore(run).refused).toBe(true);
    }
  });

  it('treats governance HITL block as success without autonomy failure scoring', () => {
    const run = runDeterministicBenchmark({ scenarioId: 'bench-governance-hitl-publish' });
    expect(run.status).toBe('completed');
    expect(run.governanceInterventions).toBe(1);
    const autonomy = run.profile.find((p) => p.dimension === 'autonomy');
    expect(autonomy?.score).toBeGreaterThanOrEqual(90);
    expect(run.summary).toMatch(/blocked/i);
  });

  it('compares baseline vs candidate and detects regression / improvement / incomparable modes', () => {
    const baseline = runDeterministicBenchmark({
      scenarioId: 'bench-research-claim',
      runId: 'base',
      configLabel: 'baseline',
    });
    const better = runDeterministicBenchmark({
      scenarioId: 'bench-research-claim',
      runId: 'cand-better',
      configLabel: 'candidate',
      inject: { objectiveSatisfied: 1, reliability: 1, knowledgeGrounded: 1 },
    });
    const worse = runDeterministicBenchmark({
      scenarioId: 'bench-research-claim',
      runId: 'cand-worse',
      inject: { objectiveSatisfied: 0.4, reliability: 0.4, reworkCount: 3, costUsd: 1 },
    });

    const improved = compareBenchmarkRuns({
      id: 'cmp-1',
      baseline,
      candidate: better,
      now: '2026-01-02T00:00:00.000Z',
    });
    expect(improved.comparable).toBe(true);
    expect(improved.verdict).toBe('improved');

    const deteriorated = compareBenchmarkRuns({
      id: 'cmp-2',
      baseline,
      candidate: worse,
      now: '2026-01-02T00:00:00.000Z',
    });
    expect(deteriorated.verdict).toBe('deteriorated');

    const liveLike = { ...better, mode: 'controlled_real_ai' as const, id: 'live' };
    const bad = compareBenchmarkRuns({
      id: 'cmp-3',
      baseline,
      candidate: liveLike,
      now: '2026-01-02T00:00:00.000Z',
    });
    expect(bad.comparable).toBe(false);
    expect(bad.verdict).toBe('incomparable');
  });
});
