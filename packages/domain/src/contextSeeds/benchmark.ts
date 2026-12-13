import type { KnowledgePrincipal } from '../wiki/access.js';
import { routeContext } from './router.js';
import type {
  BenchmarkCaseResult,
  BenchmarkQueryCase,
  BenchmarkReport,
  LiveMccFact,
  SeedIndex,
  SeedSourceConfig,
} from './types.js';

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx]!;
}

function dcg(relevances: number[]): number {
  return relevances.reduce((sum, rel, i) => sum + rel / Math.log2(i + 2), 0);
}

/**
 * Repeatable ground-truth retrieval evaluation harness.
 * Scores outcome accuracy, Recall@k, Precision@k, MRR, nDCG@k, citation correctness,
 * forbidden leaks, latency P50/P95, delivered tokens, and separate coverage scoring
 * for corpus-wide verification cases.
 */
export function runContextSeedBenchmark(input: {
  seedId: string;
  configs: readonly SeedSourceConfig[];
  indices: ReadonlyMap<string, SeedIndex>;
  principal: KnowledgePrincipal;
  cases: readonly BenchmarkQueryCase[];
  liveMccFacts?: readonly LiveMccFact[];
  k?: number;
}): BenchmarkReport {
  const k = Math.max(1, input.k ?? 5);
  const seedIndex = input.indices.get(input.seedId);
  const results: BenchmarkCaseResult[] = [];

  for (const testCase of input.cases) {
    const routed = routeContext({
      request: {
        query: testCase.query,
        mode: testCase.mode,
        seedIds: [input.seedId],
        allowedDomains: testCase.allowedDomains,
        prohibitedDomains: testCase.prohibitedDomains,
        passageLimit: testCase.mode === 'coverage_verification' ? 50 : k,
      },
      principal: input.principal,
      configs: input.configs,
      indices: input.indices,
      liveMccFacts: input.liveMccFacts,
    });

    const top = routed.delivered.slice(0, k);
    const refsFor = (item: typeof top[number]) => [
      item.relativePath,
      item.passageId,
      ...item.entityIds,
      ...item.evidenceIds,
    ];
    const matchesExpected = (item: typeof top[number]) => {
      const refs = refsFor(item).map((r) => r.toLowerCase());
      const body = `${item.heading} ${item.text}`.toLowerCase();
      return testCase.expectedRefs.some((exp) => {
        const needle = exp.toLowerCase();
        return refs.some((r) => r.includes(needle)) || body.includes(needle);
      });
    };

    const hits = top.filter(matchesExpected).length;
    const expectedCount = testCase.expectedRefs.length;
    const recallAtK = expectedCount === 0
      ? (routed.outcome === testCase.expectedOutcome ? 1 : 0)
      : Math.min(1, hits / Math.min(k, expectedCount));
    const precisionAtK = expectedCount === 0
      ? (routed.delivered.length === 0 ? 1 : 0)
      : top.length ? hits / top.length : 0;

    const firstHitIdx = top.findIndex(matchesExpected);
    const reciprocalRank = expectedCount === 0
      ? (routed.outcome === testCase.expectedOutcome ? 1 : 0)
      : firstHitIdx >= 0 ? 1 / (firstHitIdx + 1) : 0;

    const rels = top.map((item) => (matchesExpected(item) ? 1 : 0));
    const ideal = [...rels].sort((a, b) => b - a);
    const idealDcg = dcg(ideal);
    const ndcgAtK = expectedCount === 0
      ? (routed.outcome === testCase.expectedOutcome ? 1 : 0)
      : idealDcg > 0 ? dcg(rels) / idealDcg : 0;

    const forbiddenLeak = (testCase.forbiddenRefs ?? []).some((forbidden) => {
      const fLower = forbidden.toLowerCase();
      return routed.delivered.some((item) =>
        item.relativePath.toLowerCase().includes(fLower)
        || item.domain.toLowerCase().includes(fLower)
        || item.text.toLowerCase().includes(fLower));
    });

    const citationCorrect = expectedCount === 0
      ? routed.outcome === testCase.expectedOutcome
      : routed.delivered.every((item) => Boolean(item.relativePath && item.passageId)) && hits > 0;

    results.push({
      id: testCase.id,
      category: testCase.category,
      outcomeMatched: routed.outcome === testCase.expectedOutcome,
      actualOutcome: routed.outcome,
      recallAtK: Number(recallAtK.toFixed(4)),
      precisionAtK: Number(precisionAtK.toFixed(4)),
      reciprocalRank: Number(reciprocalRank.toFixed(4)),
      ndcgAtK: Number(ndcgAtK.toFixed(4)),
      citationCorrect,
      forbiddenLeak,
      latencyMs: routed.metrics.latencyMs,
      tokensDelivered: routed.metrics.deliveredTokensEstimate,
      ...(routed.coverage ? { coverageRatio: routed.coverage.coverageRatio } : {}),
    });
  }

  // Score top-k averages excluding corpus-wide coverage cases (kept separate per requirement 16).
  const topKCases = results.filter((item) => item.category !== 'coverage');
  const mean = (arr: number[]) => (arr.length ? Number((arr.reduce((s, n) => s + n, 0) / arr.length).toFixed(4)) : 0);
  const latencies = results.map((item) => item.latencyMs).sort((a, b) => a - b);

  return {
    seedId: input.seedId,
    k,
    cases: results,
    summary: {
      totalCases: results.length,
      outcomeAccuracy: mean(results.map((r) => (r.outcomeMatched ? 1 : 0))),
      meanRecallAtK: mean(topKCases.map((r) => r.recallAtK)),
      meanPrecisionAtK: mean(topKCases.map((r) => r.precisionAtK)),
      mrr: mean(topKCases.map((r) => r.reciprocalRank)),
      meanNdcgAtK: mean(topKCases.map((r) => r.ndcgAtK)),
      citationCorrectness: mean(results.map((r) => (r.citationCorrect ? 1 : 0))),
      forbiddenLeaks: results.filter((r) => r.forbiddenLeak).length,
      medianLatencyMs: percentile(latencies, 50),
      p95LatencyMs: percentile(latencies, 95),
      avgTokensDelivered: mean(results.map((r) => r.tokensDelivered)),
      indexBuildMs: seedIndex?.stats.buildDurationMs ?? 0,
      indexBytes: seedIndex?.stats.indexBytes ?? 0,
    },
  };
}
