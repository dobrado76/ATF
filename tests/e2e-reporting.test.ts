import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { classifyFailure, firstErrorLine } from '../apps/desktop/e2e/harness/classify';
import { runsToPrune } from '../apps/desktop/e2e/harness/retention';
import {
  appendHistory,
  errorSignature,
  normaliseError,
  pruneHistory,
  readHistory,
  toHistoryEntries,
  type HistoryEntry,
} from '../apps/desktop/e2e/harness/history';

describe('E2E failure classification', () => {
  it.each([
    ['[mmg:e2e] Refusing to start: No readable .mmg-e2e-sandbox.json', 'sandbox'],
    ['E2E sandbox blocked an outbound request to api.openai.com', 'sandbox'],
    ["ENOENT: no such file or directory, scandir 'C:\\libs\\sample-library'", 'environment'],
    ['Build the desktop app first: npm run build -w @mmg/desktop', 'environment'],
    ['Target page, context or browser has been closed', 'app-crash'],
    ["Error invoking remote method 'workforce:command': Error: boom", 'ipc'],
    ['locator.click: Timeout 30000ms exceeded.', 'selector-timeout'],
    ["Error: expect(locator).toBeVisible() failed\n\nwaiting for getByLabel('Buffer account')", 'selector-timeout'],
    ['Error: expect(received).toBe(expected)\n\nExpected: "engineer"\nReceived: "cos"', 'assertion-state'],
    ['Something odd happened', 'unknown'],
  ])('%s → %s', (message, expected) => {
    expect(classifyFailure(message)).toBe(expected);
  });

  it('reads the first meaningful line without colour codes', () => {
    expect(firstErrorLine('\n\u001b[31mError: expect(x)\u001b[39m\nmore')).toBe('Error: expect(x)');
  });
});

describe('E2E run retention', () => {
  const day = 24 * 60 * 60 * 1000;
  const now = 100 * day;
  const runs = Array.from({ length: 12 }, (_, index) => ({ name: `run-${index}`, mtimeMs: now - index * day }));

  it('keeps the newest runs and drops the rest', () => {
    expect(runsToPrune(runs, { keep: 10, maxAgeDays: 365, now })).toEqual(['run-10', 'run-11']);
  });

  it('also drops runs past the age limit', () => {
    expect(runsToPrune(runs, { keep: 10, maxAgeDays: 7, now })).toEqual(['run-8', 'run-9', 'run-10', 'run-11']);
  });

  it('never prunes the current run', () => {
    expect(runsToPrune(runs, { keep: 1, maxAgeDays: 365, now, current: 'run-11' })).not.toContain('run-11');
  });
});

describe('E2E run history', () => {
  it('normalises paths, ids, durations, and numbers so the same failure matches', () => {
    const a = normaliseError("ENOENT C:\\Temp\\mmg-e2e-1\\x.json MMG-TASK-01M7BPSP2308N541AHBE0H08T1 after 1200ms");
    const b = normaliseError("ENOENT C:\\Temp\\mmg-e2e-2\\x.json MMG-TASK-01M7BPVC77QFVDE1T3ZKNBYX4S after 30 s");
    expect(a).toBe(b);
    expect(errorSignature('t1', 'environment', 'Timeout 20000ms')).toBe(errorSignature('t1', 'environment', 'Timeout 30000ms'));
    expect(errorSignature('t1', 'environment', 'x')).not.toBe(errorSignature('t2', 'environment', 'x'));
  });

  it('keeps only the newest runs', () => {
    const entry = (runId: string): HistoryEntry => ({ runId, at: '', testId: 't', title: '', file: '', tags: [], status: 'passed', durationMs: 1 });
    const kept = pruneHistory(['a', 'b', 'c', 'c'].map(entry), 2);
    expect(kept.map((item) => item.runId)).toEqual(['b', 'c', 'c']);
  });

  it('appends a run summary and reads it back with signatures on failures', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-history-test-'));
    try {
      const file = path.join(dir, 'history.jsonl');
      const summary = {
        runId: 'r1',
        finishedAt: '2026-11-14T00:00:00.000Z',
        tests: [
          { id: 'ok', title: 'passes', file: 'a.spec.ts', tags: [], status: 'passed', durationMs: 10 },
          { id: 'bad', title: 'fails', file: 'b.spec.ts', tags: [], status: 'failed', durationMs: 20, classification: 'ipc', error: 'boom' },
        ],
      };
      appendHistory(summary, file);
      appendHistory({ ...summary, runId: 'r2' }, file);
      const history = readHistory(file);
      expect(history).toHaveLength(4);
      expect(history.find((item) => item.testId === 'bad')?.signature).toBe(toHistoryEntries(summary)[1]?.signature);
      expect(history.find((item) => item.testId === 'ok')?.signature).toBeUndefined();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
