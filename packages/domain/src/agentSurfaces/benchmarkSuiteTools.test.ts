import { describe, expect, it } from 'vitest';
import { BENCHMARK_SUITE_TOOL_NAMES, executeBenchmarkSuiteTool } from './benchmarkSuiteTools.js';

describe('benchmarkSuiteTools', () => {
  it('uses preparation verbs only', () => {
    for (const name of BENCHMARK_SUITE_TOOL_NAMES) {
      expect(/^(list|get)/.test(name)).toBe(true);
    }
  });

  it('returns suite summary from the view', () => {
    const result = executeBenchmarkSuiteTool({
      tool: 'getBenchmarkSuiteSummary',
      view: {
        getBenchmarkSuiteSummary: () => ({
          scenarioCount: 12,
          runCount: 0,
          note: 'No measured runs yet.',
        }),
      },
    });
    expect(result.ok).toBe(true);
    expect(result.output?.scenarioCount).toBe(12);
  });
});
