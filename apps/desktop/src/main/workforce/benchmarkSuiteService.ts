import { generateEntityId } from '@mmg/schemas';
import {
  compareBenchmarkRuns,
  listBenchmarkScenarios,
  readBenchmarkSuiteStore,
  runAllDeterministicScenarios,
  runDeterministicBenchmark,
  upsertBenchmarkComparison,
  upsertBenchmarkRun,
  writeBenchmarkSuiteStore,
  type BenchmarkSuiteStore,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function newId(prefix: 'BRUN' | 'BCMP'): string {
  try {
    return generateEntityId(prefix);
  } catch {
    return `${prefix}_${Date.now().toString(36)}`;
  }
}

export const benchmarkSuiteService = {
  overview(): Result<{
    store: BenchmarkSuiteStore;
    scenarios: ReturnType<typeof listBenchmarkScenarios>;
    message: string;
  }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const store = readBenchmarkSuiteStore(root);
    const scenarios = listBenchmarkScenarios();
    return {
      ok: true,
      store,
      scenarios,
      message: `${scenarios.length} scenario(s); ${store.runs.length} run(s); ${store.comparisons.length} comparison(s).`,
    };
  },

  listScenarios(): Result<{ scenarios: ReturnType<typeof listBenchmarkScenarios> }> {
    return { ok: true, scenarios: listBenchmarkScenarios() };
  },

  runDeterministic(input: {
    scenarioId?: string;
    configLabel?: string;
    runAll?: boolean;
  }): Result<{ store: BenchmarkSuiteStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readBenchmarkSuiteStore(root, now);

    if (input.runAll) {
      const runs = runAllDeterministicScenarios(now);
      for (const run of runs) {
        store = upsertBenchmarkRun(store, { ...run, id: newId('BRUN') }, now);
      }
      writeBenchmarkSuiteStore(root, store);
      return {
        ok: true,
        store,
        message: `Recorded ${runs.length} deterministic organisational missions. Not a live-AI competence claim.`,
      };
    }

    const scenarioId = String(input.scenarioId ?? '').trim();
    if (!scenarioId) return { ok: false, message: 'scenarioId is required unless runAll is set.' };
    try {
      const run = runDeterministicBenchmark({
        scenarioId,
        now,
        runId: newId('BRUN'),
        configLabel: input.configLabel,
      });
      store = upsertBenchmarkRun(store, run, now);
      writeBenchmarkSuiteStore(root, store);
      return {
        ok: true,
        store,
        message: `Recorded ${run.title} (${run.status}). Mode=deterministic.`,
      };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : 'Benchmark run failed.' };
    }
  },

  compare(input: {
    baselineRunId: string;
    candidateRunId: string;
  }): Result<{ store: BenchmarkSuiteStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readBenchmarkSuiteStore(root, now);
    const baseline = store.runs.find((r) => r.id === input.baselineRunId);
    const candidate = store.runs.find((r) => r.id === input.candidateRunId);
    if (!baseline || !candidate) {
      return { ok: false, message: 'Both baseline and candidate run ids must exist in this library.' };
    }
    const comparison = compareBenchmarkRuns({
      id: newId('BCMP'),
      baseline,
      candidate,
      now,
    });
    store = upsertBenchmarkComparison(store, comparison, now);
    writeBenchmarkSuiteStore(root, store);
    return {
      ok: true,
      store,
      message: comparison.comparable
        ? `Comparison verdict: ${comparison.verdict}. ${comparison.note}`
        : `Incomparable: ${comparison.incomparabilityReason}`,
    };
  },
};
