import { describe, expect, it } from 'vitest';
import { aggregateNodeStatuses, getRunVerdict, summarizeResults, toJUnitXml, toMarkdownReport, type TestCaseResult, type TestRun } from './index.js';

const now = '2026-01-01T00:00:00.000Z';
function result(status: TestCaseResult['status']): TestCaseResult {
  return { caseId: status, caseTitle: status, kind: 'manual', tier: 'algorithmic', status, startedAt: now, endedAt: now, durationMs: 0, assertions: [], artifacts: [] };
}
function run(status: TestRun['status'], results: TestCaseResult[], total = results.length): TestRun {
  const summary = summarizeResults(results);
  return { id: 'RUN-1', suiteName: 'Suite', status, startedAt: now, durationMs: 0, counts: { ...summary.counts, total }, tierBreakdown: summary.tierBreakdown, estimatedTokens: 0, results };
}

describe('required test result integrity', () => {
  it.each([
    [[], 'error'],
    [['passed'], 'passed'],
    [['skipped'], 'error'],
    [['blocked'], 'error'],
    [['passed', 'skipped'], 'error'],
    [['failed'], 'failed'],
    [['failed', 'blocked'], 'error'],
    [['error', 'failed'], 'error'],
  ] as Array<[TestCaseResult['status'][], 'passed' | 'failed' | 'error']>)(
    'aggregates %j as %s', (statuses, expected) => {
      const summary = summarizeResults(statuses.map(result));
      expect(getRunVerdict(summary.counts)).toBe(expected);
    },
  );

  // Reachable in the desktop: recordManualResult keeps a persisted run's declared total (see testRunnerService.verdict.test.ts).
  it('rejects missing results and accounts for explicit stop', () => {
    const counts = { ...summarizeResults([result('passed')]).counts, total: 2 };
    expect(getRunVerdict(counts)).toBe('error');
    expect(getRunVerdict(counts, true)).toBe('stopped');
  });

  it('emits a run-level JUnit error for incomplete validation while retaining skips', () => {
    const xml = toJUnitXml(run('error', [result('passed'), result('skipped'), result('blocked')]));
    expect(xml).toContain('tests="4" failures="0" errors="1" skipped="2"');
    expect(xml).toContain('<error message="Required validation did not complete"');
    expect(xml.match(/<skipped /g)).toHaveLength(2);
    expect(toJUnitXml(run('error', []))).toContain('tests="1" failures="0" errors="1"');
    expect(toJUnitXml(run('stopped', [result('failed')]))).toContain('tests="2" failures="1" errors="1"');
  });

  it('does not add a synthetic error for complete passing or failing validation', () => {
    expect(toJUnitXml(run('passed', [result('passed')]))).toContain('tests="1" failures="0" errors="0"');
    expect(toJUnitXml(run('failed', [result('failed')]))).toContain('tests="1" failures="1" errors="0"');
  });

  it('marks incomplete Markdown reports and leaves complete ones unmarked', () => {
    const marker = '**Completeness:** INCOMPLETE';
    expect(toMarkdownReport(run('error', [result('passed'), result('blocked')]))).toContain(marker);
    expect(toMarkdownReport(run('stopped', [result('failed')]))).toContain(marker);
    expect(toMarkdownReport(run('error', []))).toContain(marker);
    expect(toMarkdownReport(run('error', [result('passed')], 2))).toContain(marker);
    expect(toMarkdownReport(run('passed', [result('passed')]))).not.toContain(marker);
    expect(toMarkdownReport(run('failed', [result('failed')]))).not.toContain(marker);
  });

  it('aggregates NX sweep node statuses worst-first so skipped nodes never pass a row', () => {
    expect(aggregateNodeStatuses(['passed', 'passed'])).toBe('passed');
    expect(aggregateNodeStatuses(['passed', 'skipped'])).toBe('skipped');
    expect(aggregateNodeStatuses(['failed', 'skipped'])).toBe('skipped');
    expect(aggregateNodeStatuses(['passed', 'blocked', 'failed'])).toBe('blocked');
    expect(aggregateNodeStatuses(['failed', 'error'])).toBe('error');
    expect(aggregateNodeStatuses(['passed', 'failed'])).toBe('failed');
    expect(aggregateNodeStatuses([])).toBe('error');
  });
});