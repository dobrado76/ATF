import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getTestRun, listTestRuns, saveTestCase, saveTestRun, saveTestSuite, saveTestTarget, type TestRun } from '@mmg/domain/testing';
import { IPC } from '../../shared/contracts.js';

const state = vi.hoisted(() => ({ root: '', handlers: new Map<string, (...args: unknown[]) => unknown>() }));
vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir(), isPackaged: false, getVersion: () => '0.0.0-test' },
  BrowserWindow: { getAllWindows: () => [] },
  clipboard: {}, dialog: {}, shell: {}, safeStorage: { isEncryptionAvailable: () => false },
  ipcMain: { handle: (channel: string, handler: (...args: unknown[]) => unknown) => state.handlers.set(channel, handler), on: vi.fn() },
}));
vi.mock('../libraryService.js', () => ({ libraryService: { getRoot: () => state.root } }));
vi.mock('../libraryAccess/router.js', () => ({ installLibraryIpcRouter: vi.fn() }));

const { testRunnerService } = await import('./testRunnerService.js');
const { registerIpcHandlers } = await import('../ipc.js');
registerIpcHandlers(() => null);

const node = JSON.stringify(process.execPath);
const PASS = `${node} -e "process.exit(0)"`;
const FAIL = `${node} -e "process.exit(1)"`;

afterEach(() => {
  if (state.root) fs.rmSync(state.root, { recursive: true, force: true });
  state.root = '';
});

function library(prefix: string): string {
  state.root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  return state.root;
}

function addCase(id: string, kind: 'cli' | 'manual', command?: string, targetId?: string): void {
  const saved = saveTestCase(state.root, { id, title: id, kind, ...(command ? { command } : {}), ...(targetId ? { targetId } : {}) });
  if (!saved.ok) throw new Error(saved.errors.join(' '));
}

function addSuite(id: string, caseIds: string[], extra: { purpose?: 'release'; stopOnFailure?: boolean } = {}): string {
  const saved = saveTestSuite(state.root, { id, name: id, caseIds, ...extra });
  if (!saved.ok) throw new Error(saved.errors.join(' '));
  return saved.suite.id;
}

function releaseNote(runId: string): { status: string; junit: string } {
  const dir = path.join(state.root, 'testing', 'releases');
  return {
    status: JSON.parse(fs.readFileSync(path.join(dir, `${runId}.json`), 'utf8')).status,
    junit: fs.readFileSync(path.join(dir, `${runId}.junit.xml`), 'utf8'),
  };
}

/** Runs a suite and presses Stop as soon as `afterResults` results have been recorded. */
async function runAndStop(suiteId: string, afterResults: number): Promise<TestRun> {
  const unsubscribe = testRunnerService.onRunProgress((run) => {
    if (run.results.length >= afterResults && run.status === 'running') testRunnerService.stopRun(run.id);
  });
  try {
    return await testRunnerService.runCases({ suiteId, caseIds: [] });
  } finally {
    unsubscribe();
  }
}

describe('desktop run final status', () => {
  it('rejects a tampered imported NX macro before launch', async () => {
    library('atf-nx-import-');
    const saved = saveTestCase(state.root, {
      id: 'TC-TAMPERED', title: 'Tampered NX macro', kind: 'nx_adapter',
      nxSpec: {
        mode: 'scr_batch', drawingFile: 'drawing.dwg', importedScript: 'EXPORTBOM\nEXPORTTOCMD\n',
        actions: [{ op: 'run_command', command: 'SHELL' }],
      },
    });
    if (!saved.ok) throw new Error(saved.errors.join(' '));
    const run = await testRunnerService.runCases({ caseIds: ['TC-TAMPERED'] });
    expect(run.status).toBe('error');
    expect(run.results[0]).toMatchObject({
      status: 'error', failureCategory: 'fixture_error', errorMessage: expect.stringContaining('do not match'),
    });
  });

  it.each([
    ['all passed → passed', [['TC-1', PASS], ['TC-2', PASS]], 'passed'],
    ['any failed → failed', [['TC-1', PASS], ['TC-2', FAIL]], 'failed'],
    ['blocked manual case → error', [['TC-1', PASS], ['TC-2', undefined]], 'error'],
    ['mixed failed and blocked → error', [['TC-1', FAIL], ['TC-2', undefined]], 'error'],
  ] as Array<[string, Array<[string, string | undefined]>, TestRun['status']]>)('%s', async (_label, cases, expected) => {
    library('atf-verdict-');
    for (const [id, command] of cases) addCase(id, command ? 'cli' : 'manual', command);
    const run = await testRunnerService.runCases({ caseIds: cases.map(([id]) => id) });
    expect(run.status).toBe(expected);
    expect(getTestRun(state.root, run.id)?.status).toBe(expected);
    expect(run.endedAt).toBeTruthy();
  });

  it('empty runs are error', async () => {
    library('atf-verdict-empty-');
    expect((await testRunnerService.runCases({ caseIds: [] })).status).toBe('error');
  });

  it('a run stopped before any case executes is stopped with only skipped rows', async () => {
    library('atf-verdict-skipped-');
    addCase('TC-1', 'cli', PASS);
    addCase('TC-2', 'cli', PASS);
    const run = await runAndStop(addSuite('TS-STOP', ['TC-1', 'TC-2']), 0);
    expect(run.results.map((r) => r.status)).toEqual(['skipped', 'skipped']);
    expect(run.status).toBe('stopped');
    expect(getTestRun(state.root, run.id)?.status).toBe('stopped');
  });

  it('rejects combining a suite with explicit case IDs before creating a run', async () => {
    library('atf-verdict-ambiguous-');
    addCase('TC-1', 'cli', PASS);
    const suiteId = addSuite('TS-ONE', ['TC-1']);
    await expect(testRunnerService.runCases({ suiteId, caseIds: ['TC-1'] })).rejects.toThrow(/ambiguous/i);
    expect(listTestRuns(state.root)).toHaveLength(0);
  });
});

describe('desktop run execution errors', () => {
  it('finalises the run as error when case execution throws, and marks later cases not run', async () => {
    library('atf-verdict-throw-');
    const target = saveTestTarget(state.root, { id: 'TGT-BAD', name: 'Bad', kind: 'cli' });
    if (!target.ok) throw new Error(target.errors.join(' '));
    addCase('TC-1', 'cli', PASS);
    addCase('TC-2', 'cli', PASS, 'TGT-BAD');
    addCase('TC-3', 'cli', PASS);
    fs.writeFileSync(path.join(state.root, 'testing', 'targets', 'TGT-BAD.json'), '{ corrupt', 'utf8');
    const run = await testRunnerService.runCases({ caseIds: ['TC-1', 'TC-2', 'TC-3'] });
    expect(run.status).toBe('error');
    expect(run.results.map((r) => r.status)).toEqual(['passed', 'error', 'skipped']);
    expect(run.results[1]?.errorMessage).toMatch(/Unexpected execution error/);
    expect(run.results[2]?.summary).toMatch(/aborted/);
    const persisted = getTestRun(state.root, run.id);
    expect(persisted?.status).toBe('error');
    expect(persisted?.endedAt).toBeTruthy();
    expect(persisted?.counts).toMatchObject({ total: 3, passed: 1, error: 1, skipped: 1 });
  });
  it('records a run-level error with consistent counts when the run target is corrupt at finalisation', async () => {
    library('atf-verdict-final-');
    for (const id of ['TGT-OK', 'TGT-RUN']) {
      const target = saveTestTarget(state.root, { id, name: id, kind: 'cli' });
      if (!target.ok) throw new Error(target.errors.join(' '));
    }
    addCase('TC-1', 'cli', PASS, 'TGT-OK');
    addCase('TC-2', 'cli', PASS, 'TGT-OK');
    fs.writeFileSync(path.join(state.root, 'testing', 'targets', 'TGT-RUN.json'), '{ corrupt', 'utf8');
    await expect(testRunnerService.runCases({ caseIds: ['TC-1', 'TC-2'], targetId: 'TGT-RUN' })).rejects.toThrow(/JSON/);
    const persisted = listTestRuns(state.root)[0];
    expect(persisted?.status).toBe('error');
    expect(persisted?.endedAt).toBeTruthy();
    expect(persisted?.results.map((r) => [r.caseId, r.status])).toEqual([['TC-1', 'passed'], ['TC-2', 'passed'], ['ATF-RUN', 'error']]);
    expect(persisted?.results[2]?.errorMessage).toMatch(/Unexpected run error/);
    expect(persisted?.counts).toEqual({ total: 3, passed: 2, failed: 0, skipped: 0, blocked: 0, error: 1 });
  });

  it('records a run-level error when the release note cannot be written', async () => {
    library('atf-verdict-release-');
    addCase('TC-1', 'cli', PASS);
    const suiteId = addSuite('TS-REL', ['TC-1'], { purpose: 'release' });
    fs.writeFileSync(path.join(state.root, 'testing', 'releases'), 'not a directory', 'utf8');
    await expect(testRunnerService.runCases({ suiteId, caseIds: [] })).rejects.toThrow();
    const persisted = listTestRuns(state.root)[0];
    expect(persisted).toMatchObject({ status: 'error', counts: { total: 2, passed: 1, error: 1 } });
    expect(persisted?.results.at(-1)?.caseId).toBe('ATF-RUN');
    expect(persisted?.endedAt).toBeTruthy();
  });
});
describe('manual review recording', () => {
  it('keeps a stopped release run stopped and rewrites its release note and JUnit', async () => {
    library('atf-manual-stopped-');
    addCase('TC-MANUAL', 'manual');
    for (const id of ['TC-1', 'TC-2', 'TC-3']) addCase(id, 'cli', PASS);
    const suiteId = addSuite('TS-REL', ['TC-MANUAL', 'TC-1', 'TC-2', 'TC-3'], { purpose: 'release' });
    const run = await runAndStop(suiteId, 1);
    expect(run.results.map((r) => r.status)).toEqual(['blocked', 'skipped', 'skipped', 'skipped']);
    expect(releaseNote(run.id).junit).toContain('skipped="4"');

    const marked = testRunnerService.recordManualResult({ runId: run.id, caseId: 'TC-MANUAL', status: 'passed' });
    expect(marked.status).toBe('stopped');
    expect(getTestRun(state.root, run.id)?.status).toBe('stopped');
    const note = releaseNote(run.id);
    expect(note.status).toBe('stopped');
    expect(note.junit).toContain('tests="5" failures="0" errors="1" skipped="3"');
  });

  it('keeps a stop-on-failure run stopped after the earlier manual case is reviewed', async () => {
    library('atf-manual-sof-');
    addCase('TC-MANUAL', 'manual');
    addCase('TC-FAIL', 'cli', FAIL);
    addCase('TC-AFTER', 'cli', PASS);
    const suiteId = addSuite('TS-SOF', ['TC-MANUAL', 'TC-FAIL', 'TC-AFTER'], { purpose: 'release', stopOnFailure: true });
    const run = await testRunnerService.runCases({ suiteId, caseIds: [] });
    expect(run.status).toBe('stopped');
    const marked = testRunnerService.recordManualResult({ runId: run.id, caseId: 'TC-MANUAL', status: 'passed' });
    expect(marked.status).toBe('stopped');
    expect(releaseNote(run.id).junit).toContain('Required validation completeness');
  });

  it('never returns a finished run to running and only passes once every manual case is reviewed', async () => {
    library('atf-manual-two-');
    addCase('TC-M1', 'manual');
    addCase('TC-M2', 'manual');
    const suiteId = addSuite('TS-TWO', ['TC-M1', 'TC-M2'], { purpose: 'release' });
    const run = await testRunnerService.runCases({ suiteId, caseIds: [] });
    expect(run.status).toBe('error');

    const first = testRunnerService.recordManualResult({ runId: run.id, caseId: 'TC-M1', status: 'passed' });
    expect(first.status).toBe('error');
    expect(getTestRun(state.root, run.id)?.status).toBe('error');
    expect(releaseNote(run.id).status).toBe('error');

    const second = testRunnerService.recordManualResult({ runId: run.id, caseId: 'TC-M2', status: 'passed' });
    expect(second.status).toBe('passed');
    const note = releaseNote(run.id);
    expect(note.status).toBe('passed');
    expect(note.junit).toContain('tests="2" failures="0" errors="0" skipped="0"');
  });

  it('records a reviewer failure as a failed run', async () => {
    library('atf-manual-fail-');
    addCase('TC-M1', 'manual');
    const run = await testRunnerService.runCases({ caseIds: ['TC-M1'] });
    const marked = testRunnerService.recordManualResult({ runId: run.id, caseId: 'TC-M1', status: 'failed', notes: 'Wrong label' });
    expect(marked.status).toBe('failed');
    expect(marked.results[0]).toMatchObject({ status: 'failed', failureCategory: 'product_failure', errorMessage: 'Wrong label' });
  });

  it('keeps a persisted run whose declared total exceeds its results incomplete', async () => {
    library('atf-manual-total-');
    addCase('TC-M1', 'manual');
    const run = await testRunnerService.runCases({ caseIds: ['TC-M1'] });
    saveTestRun(state.root, { ...run, counts: { ...run.counts, total: 2 } });
    const marked = testRunnerService.recordManualResult({ runId: run.id, caseId: 'TC-M1', status: 'passed' });
    expect(marked.counts.total).toBe(2);
    expect(marked.status).toBe('error');
  });

  it('rejects invalid statuses, malformed input and rows that are not awaiting review', async () => {
    library('atf-manual-reject-');
    addCase('TC-M1', 'manual');
    addCase('TC-PASS', 'cli', PASS);
    addCase('TC-AFTER', 'cli', PASS);
    const run = await runAndStop(addSuite('TS-REJ', ['TC-M1', 'TC-PASS', 'TC-AFTER']), 2);
    expect(run.results.map((r) => r.status)).toEqual(['blocked', 'passed', 'skipped']);
    const before = fs.readFileSync(path.join(state.root, 'testing', 'runs', run.id, 'run.json'), 'utf8');

    for (const status of ['skipped', 'blocked', 'error', 'running', '', undefined]) {
      expect(() => testRunnerService.recordManualResult({ runId: run.id, caseId: 'TC-M1', status })).toThrow(/status must be one of/);
    }
    for (const bad of [null, 'RUN', { runId: run.id }, { runId: '', caseId: 'TC-M1', status: 'passed' }]) {
      expect(() => testRunnerService.recordManualResult(bad)).toThrow();
    }
    expect(() => testRunnerService.recordManualResult({ runId: run.id, caseId: 'TC-PASS', status: 'failed' })).toThrow(/not awaiting manual review/);
    expect(() => testRunnerService.recordManualResult({ runId: run.id, caseId: 'TC-AFTER', status: 'passed' })).toThrow(/not awaiting manual review/);
    expect(() => testRunnerService.recordManualResult({ runId: run.id, caseId: 'TC-NONE', status: 'passed' })).toThrow(/not found/);

    const handler = state.handlers.get(IPC.testingRecordManualResult);
    expect(handler).toBeDefined();
    expect(() => handler?.({}, { runId: run.id, caseId: 'TC-M1', status: 'skipped' })).toThrow(/status must be one of/);
    expect(fs.readFileSync(path.join(state.root, 'testing', 'runs', run.id, 'run.json'), 'utf8')).toBe(before);

    expect(testRunnerService.recordManualResult({ runId: run.id, caseId: 'TC-M1', status: 'passed' }).status).toBe('stopped');
    expect(() => testRunnerService.recordManualResult({ runId: run.id, caseId: 'TC-M1', status: 'failed' })).toThrow(/not awaiting manual review/);
  });
});
