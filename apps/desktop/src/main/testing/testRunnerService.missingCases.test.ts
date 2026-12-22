import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deleteTestTarget, listTestRuns, saveTestCase, saveTestSuite, saveTestTarget } from '@mmg/domain/testing';

const state = vi.hoisted(() => ({ root: '' }));
vi.mock('electron', () => ({ app: { getPath: () => os.tmpdir() }, BrowserWindow: { getAllWindows: () => [] }, safeStorage: { isEncryptionAvailable: () => false } }));
vi.mock('../libraryService.js', () => ({ libraryService: { getRoot: () => state.root } }));

const { testRunnerService } = await import('./testRunnerService.js');

afterEach(() => {
  if (state.root) fs.rmSync(state.root, { recursive: true, force: true });
  state.root = '';
});

describe('test runner case validation', () => {
  it('marks empty and blocked release runs as incomplete and records non-passing reports', async () => {
    state.root = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-incomplete-'));
    const empty = await testRunnerService.runCases({ caseIds: [] });
    expect(empty.status).toBe('error');
    expect(empty.counts.total).toBe(0);
    const manual = saveTestCase(state.root, { id: 'TC-MANUAL', title: 'Manual', kind: 'manual' });
    if (!manual.ok) throw new Error(manual.errors.join(' '));
    const suite = saveTestSuite(state.root, { id: 'TS-RELEASE', name: 'Release', purpose: 'release', caseIds: [manual.testCase.id] });
    if (!suite.ok) throw new Error(suite.errors.join(' '));
    const blocked = await testRunnerService.runCases({ suiteId: suite.suite.id, caseIds: [] });
    expect(blocked.status).toBe('error');
    expect(blocked.counts.blocked).toBe(1);
    expect(JSON.parse(fs.readFileSync(path.join(state.root, 'testing', 'releases', `${blocked.id}.json`), 'utf8')).status).toBe('error');
    expect(fs.readFileSync(path.join(state.root, 'testing', 'releases', `${blocked.id}.junit.xml`), 'utf8')).toContain('errors="1" skipped="1"');
  });

  it('retains failed and skipped evidence when stop-on-failure stops a release run', async () => {
    state.root = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-stopped-'));
    const failed = saveTestCase(state.root, { id: 'TC-FAIL', title: 'Fail', kind: 'cli', command: `${JSON.stringify(process.execPath)} -e "process.exit(1)"` });
    const manual = saveTestCase(state.root, { id: 'TC-MANUAL', title: 'Manual', kind: 'manual' });
    if (!failed.ok || !manual.ok) throw new Error('Could not create cases');
    const suite = saveTestSuite(state.root, { id: 'TS-STOP', name: 'Stopped', purpose: 'release', stopOnFailure: true, caseIds: [failed.testCase.id, manual.testCase.id] });
    if (!suite.ok) throw new Error(suite.errors.join(' '));
    const run = await testRunnerService.runCases({ suiteId: suite.suite.id, caseIds: [] });
    expect(run.status).toBe('stopped');
    expect(run.results.map((result) => result.status)).toEqual(['failed', 'skipped']);
    expect(fs.readFileSync(path.join(state.root, 'testing', 'releases', `${run.id}.junit.xml`), 'utf8')).toContain('tests="3" failures="1" errors="1" skipped="1"');
  });

  it('rejects suite flow references before creating a run', async () => {
    state.root = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-flow-guard-'));
    const suite = saveTestSuite(state.root, { id: 'TS-FLOW', name: 'Flow suite', caseIds: [], flowIds: ['FLW-1'] });
    if (!suite.ok) throw new Error(suite.errors.join(' '));
    await expect(testRunnerService.runCases({ suiteId: suite.suite.id, caseIds: [] })).rejects.toThrow(/flow.*not supported/i);
    expect(listTestRuns(state.root)).toHaveLength(0);
  });

  it('does not execute or create a run for missing cases or suites', async () => {
    state.root = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-run-guard-'));
    const saved = saveTestCase(state.root, { id: 'TC-AVAILABLE', title: 'Available', kind: 'cli', command: 'echo should-not-run' });
    if (!saved.ok) throw new Error(saved.errors.join(' '));
    const suite = saveTestSuite(state.root, { id: 'TS-GUARD', name: 'Guarded', caseIds: ['TC-AVAILABLE', 'TC-MISSING'] });
    if (!suite.ok) throw new Error(suite.errors.join(' '));
    await expect(testRunnerService.runCases({ caseIds: ['TC-AVAILABLE', 'TC-MISSING'] })).rejects.toThrow('TC-MISSING');
    await expect(testRunnerService.runCases({ suiteId: 'TS-GUARD', caseIds: [] })).rejects.toThrow('TC-MISSING');
    await expect(testRunnerService.runCases({ suiteId: 'TS-MISSING', caseIds: ['TC-AVAILABLE'] })).rejects.toThrow('TS-MISSING');
    expect(listTestRuns(state.root)).toHaveLength(0);
  });

  it('rejects changed reviewed case, target, or library before creating a run', async () => {
    state.root = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-reviewed-guard-'));
    const target = saveTestTarget(state.root, { id: 'TGT-1', name: 'Target', kind: 'cli', env: { EXAMPLE: 'one' } });
    if (!target.ok) throw new Error(target.errors.join(' '));
    const saved = saveTestCase(state.root, { id: 'TC-REVIEW', title: 'Reviewed', kind: 'cli', targetId: target.target.id, command: 'echo unchanged' });
    if (!saved.ok) throw new Error(saved.errors.join(' '));
    const input = { caseIds: [saved.testCase.id], targetId: target.target.id, reviewedCommand: { libraryRoot: state.root, testCase: saved.testCase, target: target.target } };
    await expect(testRunnerService.runCases({ ...input, reviewedCommand: { ...input.reviewedCommand, libraryRoot: path.join(state.root, 'other') } })).rejects.toThrow('library changed');
    const changed = saveTestCase(state.root, { ...saved.testCase, command: 'echo modified' });
    if (!changed.ok) throw new Error(changed.errors.join(' '));
    await expect(testRunnerService.runCases(input)).rejects.toThrow('case or library changed');
    const updatedTarget = saveTestTarget(state.root, { ...target.target, env: { EXAMPLE: 'two' } });
    if (!updatedTarget.ok) throw new Error(updatedTarget.errors.join(' '));
    await expect(testRunnerService.runCases({ ...input, reviewedCommand: { ...input.reviewedCommand, testCase: changed.testCase } })).rejects.toThrow('target changed');
    expect(deleteTestTarget(state.root, target.target.id)).toBe(true);
    await expect(testRunnerService.runCases({ ...input, reviewedCommand: { ...input.reviewedCommand, testCase: changed.testCase } })).rejects.toThrow('target changed or is missing');
    expect(listTestRuns(state.root)).toHaveLength(0);
  });

  it('rejects reviewed suites, multiple cases, and unsupported kinds', async () => {
    state.root = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-reviewed-shape-'));
    const saved = saveTestCase(state.root, { id: 'TC-REVIEW', title: 'Reviewed', kind: 'cli', command: 'echo should-not-run' });
    if (!saved.ok) throw new Error(saved.errors.join(' '));
    const manual = saveTestCase(state.root, { id: 'TC-MANUAL', title: 'Manual', kind: 'manual' });
    if (!manual.ok) throw new Error(manual.errors.join(' '));
    const suite = saveTestSuite(state.root, { id: 'TS-REVIEW', name: 'Suite', caseIds: [saved.testCase.id] });
    if (!suite.ok) throw new Error(suite.errors.join(' '));
    const reviewedCommand = { libraryRoot: state.root, testCase: saved.testCase };
    await expect(testRunnerService.runCases({ suiteId: 'TS-REVIEW', caseIds: [], reviewedCommand })).rejects.toThrow('case or library changed');
    await expect(testRunnerService.runCases({ caseIds: [saved.testCase.id, manual.testCase.id], reviewedCommand })).rejects.toThrow('case or library changed');
    await expect(testRunnerService.runCases({ caseIds: [manual.testCase.id], reviewedCommand: { ...reviewedCommand, testCase: manual.testCase } })).rejects.toThrow('case or library changed');
    expect(listTestRuns(state.root)).toHaveLength(0);
  });

  it('runs an unchanged reviewed command case', async () => {
    state.root = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-reviewed-run-'));
    const saved = saveTestCase(state.root, { id: 'TC-REVIEW', title: 'Reviewed', kind: 'cli', command: 'echo reviewed' });
    if (!saved.ok) throw new Error(saved.errors.join(' '));
    const input = structuredClone({ caseIds: [saved.testCase.id], reviewedCommand: { libraryRoot: state.root, testCase: saved.testCase, target: undefined } });
    const run = await testRunnerService.runCases(input);
    expect(run.status).toBe('passed');
    expect(run.results).toHaveLength(1);
  });

  it('requires an unchanged script review before starting a JavaScript run', async () => {
    state.root = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-reviewed-js-'));
    const source = `import { test } from 'node:test'; test('passes', () => {});`;
    fs.mkdirSync(path.join(state.root, 'testing', 'scripts'), { recursive: true });
    fs.writeFileSync(path.join(state.root, 'testing', 'scripts', 'case.mjs'), source);
    const saved = saveTestCase(state.root, { title: 'Reviewed script', kind: 'javascript', scriptFile: 'case.mjs' });
    if (!saved.ok) throw new Error(saved.errors.join(' '));
    const caseIds = [saved.testCase.id];
    await expect(testRunnerService.runCases({ caseIds })).rejects.toThrow(/review every/i);
    const reviewedScripts = { libraryRoot: state.root, entries: [{ testCase: saved.testCase, source: 'old' }] };
    await expect(testRunnerService.runCases({ caseIds, reviewedScripts })).rejects.toThrow(/changed/i);
    expect(listTestRuns(state.root)).toHaveLength(0);
    reviewedScripts.entries[0]!.source = source;
    const run = await testRunnerService.runCases({ caseIds, reviewedScripts });
    expect(run.status).toBe('passed');
    expect(run.results[0]?.stdout).toContain('# pass 1');
    const suite = saveTestSuite(state.root, { name: 'Script suite', caseIds });
    if (!suite.ok) throw new Error(suite.errors.join(' '));
    await expect(testRunnerService.runCases({ suiteId: suite.suite.id, caseIds: [] })).rejects.toThrow(/review every/i);
    const suiteRun = await testRunnerService.runCases({
      suiteId: suite.suite.id, caseIds: [], reviewedScripts: { ...reviewedScripts, suite: suite.suite },
    });
    expect(suiteRun.status).toBe('passed');
  });

  it('uses the checked target even if the saved target changes before execution', async () => {
    state.root = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-reviewed-target-'));
    const target = saveTestTarget(state.root, { id: 'TGT-1', name: 'Target', kind: 'cli', env: { ATF_REVIEW_PROBE: 'checked-value' } });
    if (!target.ok) throw new Error(target.errors.join(' '));
    const saved = saveTestCase(state.root, {
      id: 'TC-REVIEW', title: 'Reviewed', kind: 'cli', targetId: target.target.id,
      command: `${JSON.stringify(process.execPath)} -e "process.stdout.write(process.env.ATF_REVIEW_PROBE || '')"`,
    });
    if (!saved.ok) throw new Error(saved.errors.join(' '));
    const input = structuredClone({ caseIds: [saved.testCase.id], targetId: target.target.id, reviewedCommand: { libraryRoot: state.root, testCase: saved.testCase, target: target.target } });
    let targetUpdated = false;
    const unsubscribe = testRunnerService.onRunProgress(() => {
      if (targetUpdated) return;
      const updated = saveTestTarget(state.root, { ...target.target, env: { ATF_REVIEW_PROBE: 'changed-value' } });
      targetUpdated = updated.ok;
    });
    try {
      const run = await testRunnerService.runCases(input);
      expect(targetUpdated).toBe(true);
      expect(run.status).toBe('passed');
      expect(run.results[0]?.stdout).toBe('checked-value');
    } finally {
      unsubscribe();
    }
  });
});
