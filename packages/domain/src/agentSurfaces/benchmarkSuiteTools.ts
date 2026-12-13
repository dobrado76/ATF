export const BENCHMARK_SUITE_READ_TOOLS = [
  'listBenchmarkScenarios',
  'listBenchmarkRuns',
  'getBenchmarkRun',
  'getBenchmarkComparison',
  'getBenchmarkSuiteSummary',
] as const;

export const BENCHMARK_SUITE_TOOL_NAMES = [...BENCHMARK_SUITE_READ_TOOLS] as const;

export const BENCHMARK_SUITE_TOOL_GUIDANCE = [
  'Organisational Benchmark Suite tools (read-only): listBenchmarkScenarios, listBenchmarkRuns, getBenchmarkRun, getBenchmarkComparison, getBenchmarkSuiteSummary.',
  'Report multidimensional profiles with evidence. Never invent a single MCC Intelligence Score. Deterministic runs are not live-AI competence. Do not fabricate comparison verdicts.',
].join(' ');

export type BenchmarkSuiteToolView = {
  listBenchmarkScenarios?: () => Array<Record<string, unknown>>;
  listBenchmarkRuns?: () => Array<Record<string, unknown>>;
  getBenchmarkRun?: (id: string) => Record<string, unknown> | null;
  getBenchmarkComparison?: (id?: string) => Record<string, unknown> | null;
  getBenchmarkSuiteSummary?: () => Record<string, unknown>;
};

export function executeBenchmarkSuiteTool(input: {
  tool: string;
  args?: Record<string, unknown>;
  view: BenchmarkSuiteToolView;
}): { ok: boolean; output?: Record<string, unknown>; error?: string } {
  switch (input.tool) {
    case 'listBenchmarkScenarios': {
      if (!input.view.listBenchmarkScenarios) {
        return { ok: false, error: 'listBenchmarkScenarios unavailable' };
      }
      return { ok: true, output: { scenarios: input.view.listBenchmarkScenarios() } };
    }
    case 'listBenchmarkRuns': {
      if (!input.view.listBenchmarkRuns) {
        return { ok: false, error: 'listBenchmarkRuns unavailable' };
      }
      return { ok: true, output: { runs: input.view.listBenchmarkRuns() } };
    }
    case 'getBenchmarkRun': {
      if (!input.view.getBenchmarkRun) {
        return { ok: false, error: 'getBenchmarkRun unavailable' };
      }
      const id = String(input.args?.runId ?? input.args?.id ?? '').trim();
      if (!id) return { ok: false, error: 'runId required' };
      const run = input.view.getBenchmarkRun(id);
      return run ? { ok: true, output: { run } } : { ok: false, error: 'Run not found' };
    }
    case 'getBenchmarkComparison': {
      if (!input.view.getBenchmarkComparison) {
        return { ok: false, error: 'getBenchmarkComparison unavailable' };
      }
      const id = String(input.args?.comparisonId ?? input.args?.id ?? '').trim();
      const comparison = input.view.getBenchmarkComparison(id || undefined);
      return comparison
        ? { ok: true, output: { comparison } }
        : { ok: false, error: 'Comparison not found' };
    }
    case 'getBenchmarkSuiteSummary': {
      if (!input.view.getBenchmarkSuiteSummary) {
        return { ok: false, error: 'getBenchmarkSuiteSummary unavailable' };
      }
      return { ok: true, output: input.view.getBenchmarkSuiteSummary() };
    }
    default:
      return { ok: false, error: `Unknown benchmark tool: ${input.tool}` };
  }
}
