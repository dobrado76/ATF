import { describe, expect, it } from 'vitest';
import type { HistoryEntry } from '../apps/desktop/e2e/harness/history';
import { analyseHistory, renderCandidatesMarkdown } from '../apps/desktop/e2e/harness/improvement';

function entry(partial: Partial<HistoryEntry> & Pick<HistoryEntry, 'runId' | 'testId' | 'status'>): HistoryEntry {
  return {
    at: partial.runId,
    title: partial.title ?? partial.testId,
    file: partial.file ?? 'e2e/sample.electron.spec.ts',
    tags: [],
    durationMs: partial.durationMs ?? 100,
    ...partial,
  };
}

describe('E2E improvement candidates', () => {
  it('lists a first failure as new, then drops it after a clean run', () => {
    const failed = entry({ runId: 'r1', testId: 'forced', status: 'failed', classification: 'assertion-state', error: 'Expected true', signature: 'sig-forced' });
    const first = analyseHistory([failed]);
    expect(first.map((item) => item.kind)).toEqual(['new']);
    expect(renderCandidatesMarkdown(first)).toContain('forced');
    const passed = entry({ runId: 'r2', testId: 'forced', status: 'passed' });
    const second = analyseHistory([failed, passed]);
    expect(second.some((item) => item.kind === 'persistent' || item.kind === 'new')).toBe(false);
    expect(second.map((item) => item.kind)).toEqual(['flaky']);
  });

  it('marks a failure that repeats across the last three runs as persistent', () => {
    const runs = ['r1', 'r2', 'r3'].map((runId) => entry({
      runId,
      testId: 'stuck',
      status: 'failed',
      signature: 'sig-stuck',
    }));
    expect(analyseHistory(runs).map((item) => item.kind)).toEqual(['persistent']);
    expect(analyseHistory(runs)[0]?.correlationKey).toBe('sig-stuck');
    expect(analyseHistory(runs)[0]?.priority).toBe('high');
  });

  it('marks a mix of pass and fail as flaky when the latest run passed', () => {
    const runs = [
      entry({ runId: 'r1', testId: 'flip', status: 'passed' }),
      entry({ runId: 'r2', testId: 'flip', status: 'failed', signature: 'sig-flip' }),
      entry({ runId: 'r3', testId: 'flip', status: 'passed' }),
    ];
    expect(analyseHistory(runs).map((item) => item.kind)).toEqual(['flaky']);
  });

  it('marks a run that is more than twice its passing median and over five seconds as slow', () => {
    const runs = [
      entry({ runId: 'r1', testId: 'heavy', status: 'passed', durationMs: 6_000 }),
      entry({ runId: 'r2', testId: 'heavy', status: 'passed', durationMs: 6_000 }),
      entry({ runId: 'r3', testId: 'heavy', status: 'passed', durationMs: 20_000 }),
    ];
    expect(analyseHistory(runs).map((item) => item.kind)).toEqual(['slow']);
    expect(analyseHistory(runs)[0]?.priority).toBe('low');
  });
});
