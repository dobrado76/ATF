import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initLibrary } from '../initLibrary.js';
import { saveTestRun } from '../testing/store.js';
import type { TestRun } from '../testing/types.js';
import { validateRecord } from '../validateRecord.js';
import {
  REPAIR_CRITERIA,
  captureHarnessMiss,
  classifyFailure,
  closeConfirmedRepair,
  confirmInvestigationCause,
  confirmRepairReady,
  noteRepairJobFailed,
  queueCoverageGaps,
} from './failureLoop.js';
import { noteRepairMerged, prepareRepairDispatch } from './repairDispatch.js';
import { employeeByTemplate, readOrg } from './testDesk.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-loop-'));
  tempDirs.push(dir);
  return dir;
}

function failingRun(id: string, message: string, commit?: string): TestRun {
  return {
    id,
    suiteName: 'Desk',
    status: 'failed',
    startedAt: '2026-12-13T01:00:00.000Z',
    durationMs: 20,
    counts: { total: 1, passed: 0, failed: 1, skipped: 0, blocked: 0, error: 0 },
    tierBreakdown: { algorithmic: 1, computerUseLocal: 0, computerUseFrontier: 0 },
    estimatedTokens: 0,
    ...(commit ? { buildMetadata: { commitSha: commit } } : {}),
    results: [{
      caseId: 'TC-LAUNCH',
      caseTitle: 'Launcher modal',
      kind: 'cli',
      tier: 'algorithmic',
      status: 'failed',
      failureCategory: 'product_failure',
      startedAt: '2026-12-13T01:00:00.000Z',
      endedAt: '2026-12-13T01:00:01.000Z',
      durationMs: 20,
      errorMessage: message,
      rerunCommand: 'node --import tsx scripts/atf-run.ts --library "C:/lib" --case TC-LAUNCH',
      assertions: [],
      artifacts: [],
    }],
  };
}

function readTasks(root: string): Array<Record<string, unknown>> {
  const dir = path.join(root, 'tasks');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((name) => name.endsWith('.json')).map((name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) as Record<string, unknown>);
}

function identifyLauncherAsAtfDefect(root: string): void {
  const dir = path.join(root, 'testing', 'cases');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'TC-LAUNCH.json'), JSON.stringify({ id: 'TC-LAUNCH', tags: ['atf-defect'] }));
}

describe('failure routing', () => {
  it('routes explicitly identified ATF defects to engineering and NX assertions to the NX team', () => {
    expect(classifyFailure({
      caseId: 'TC-1',
      failureCategory: 'product_failure',
      tags: ['atf-defect'],
      errorMessage: 'Runner reports a launcher failure when NX has reached an unexpected modal',
    })).toMatchObject({ cause: 'atf_defect', route: 'software_engineer', repair: true });
    expect(classifyFailure({
      caseId: 'TC-NX',
      kind: 'nx_adapter',
      failureCategory: 'product_failure',
      errorMessage: 'Joist count expected 2, got 1',
    })).toMatchObject({ cause: 'nx_defect', route: 'nx_team', repair: false });
    expect(classifyFailure({ caseId: 'TC-F', failureCategory: 'fixture_error', errorMessage: 'missing' })).toMatchObject({ cause: 'broken_test', route: 'scripted_tester' });
    expect(classifyFailure({ caseId: 'TC-T', failureCategory: 'timeout', errorMessage: 'Timed out' })).toMatchObject({ cause: 'inconclusive', repair: false });
    expect(classifyFailure({ caseId: 'TC-1', seenPassAndFail: true, failureCategory: 'product_failure' })).toMatchObject({ cause: 'flaky', repair: false });
  });

  it('does not turn a successfully executed product failure into an ATF repair from text or folder names', () => {
    expect(classifyFailure({
      caseId: 'TC-PRODUCT',
      kind: 'nx_adapter',
      failureCategory: 'product_failure',
      folder: 'ATF tests',
      errorMessage: 'launcher opened an unexpected modal',
    })).toMatchObject({ cause: 'nx_defect', repair: false });
    expect(classifyFailure({
      caseId: 'TC-OTHER-PRODUCT',
      kind: 'cli',
      failureCategory: 'product_failure',
      folder: 'ATF tests',
      errorMessage: 'launcher opened an unexpected modal',
    })).toMatchObject({ cause: 'inconclusive', route: 'test_lead', repair: false });
    expect(classifyFailure({
      caseId: 'TC-OTHER-PRODUCT',
      failureCategory: 'product_failure',
      causeConfirmed: 'atf_defect',
    })).toMatchObject({ cause: 'atf_defect', repair: true });
  });

  it('does not create an engineering repair for repeated unclassified product failures', () => {
    const root = tempDir();
    initLibrary({ root, name: 'ATF' });
    saveTestRun(root, failingRun('RUN-A', 'The product launcher displayed a modal', 'aaa'));
    saveTestRun(root, failingRun('RUN-B', 'The product launcher displayed a modal', 'aaa'));
    const tasks = readTasks(root);
    expect(tasks.filter((task) => (task.fields as { loop?: string })?.loop === 'repair')).toHaveLength(0);
    expect(tasks.some((task) => (task.fields as { loop?: string; cause?: string })?.loop === 'investigation'
      && (task.fields as { cause?: string }).cause === 'inconclusive')).toBe(true);
  });

  it('records an evidence-backed ATF diagnosis and creates only an approval-gated reproducible repair', () => {
    const root = tempDir();
    initLibrary({ root, name: 'ATF' });
    saveTestRun(root, failingRun('RUN-A', 'Runner omitted the assertion result', 'aaa'));
    const investigation = readTasks(root).find((task) => (task.fields as { loop?: string })?.loop === 'investigation')!;
    const taskId = String(investigation.id);
    expect(confirmInvestigationCause(root, { taskId, cause: 'atf_defect', evidence: ' ' }).ok).toBe(false);
    const first = confirmInvestigationCause(root, { taskId, cause: 'atf_defect', evidence: 'The runner log shows the assertion was not executed.' });
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error(first.message);
    expect(first.repair).toBeUndefined();
    expect(readTasks(root).find((task) => task.id === taskId)?.fields).toMatchObject({
      causeConfirmed: 'atf_defect', causeEvidence: 'The runner log shows the assertion was not executed.',
    });
    expect(confirmInvestigationCause(root, { taskId, cause: 'atf_defect', evidence: 'Replacement text' }).ok).toBe(true);
    expect(readTasks(root).find((task) => task.id === taskId)?.fields).toMatchObject({
      causeEvidence: 'The runner log shows the assertion was not executed.',
    });
    saveTestRun(root, failingRun('RUN-B', 'Runner omitted the assertion result', 'aaa'));
    const repair = readTasks(root).find((task) => (task.fields as { loop?: string })?.loop === 'repair');
    expect(repair?.assignment).toMatchObject({ lifecycle: 'awaiting_approval', workKind: 'software' });
    expect(confirmInvestigationCause(root, { taskId, cause: 'nx_defect', evidence: 'Changed diagnosis' }).ok).toBe(false);
  });

  it('does not count different failures or unknown builds as reproductions', () => {
    for (const commit of ['aaa', undefined]) {
      const root = tempDir();
      initLibrary({ root, name: 'ATF' });
      saveTestRun(root, failingRun('RUN-A', 'Runner omitted the assertion result', commit));
      const task = readTasks(root).find((item) => (item.fields as { loop?: string })?.loop === 'investigation')!;
      expect(confirmInvestigationCause(root, { taskId: String(task.id), cause: 'atf_defect', evidence: 'Runner log shows the missing assertion.' }).ok).toBe(true);
      saveTestRun(root, failingRun('RUN-B', commit ? 'A different failure occurred' : 'Runner omitted the assertion result', commit));
      expect(readTasks(root).filter((item) => (item.fields as { loop?: string })?.loop === 'repair')).toHaveLength(0);
    }
  });

  it('keeps a confirmed product failure out of Engineering', () => {
    const root = tempDir();
    initLibrary({ root, name: 'ATF' });
    saveTestRun(root, failingRun('RUN-A', 'Incorrect product result', 'aaa'));
    saveTestRun(root, failingRun('RUN-B', 'Incorrect product result', 'aaa'));
    const task = readTasks(root).find((item) => (item.fields as { loop?: string })?.loop === 'investigation')!;
    const confirmed = confirmInvestigationCause(root, { taskId: String(task.id), cause: 'nx_defect', evidence: 'The test completed correctly; product output differs.' });
    expect(confirmed.ok).toBe(true);
    expect(readTasks(root).filter((item) => (item.fields as { loop?: string })?.loop === 'repair')).toHaveLength(0);
  });

  it('creates one repair task for a reproducible ATF defect and updates it when the failure repeats', () => {
    const root = tempDir();
    initLibrary({ root, name: 'ATF' });
    identifyLauncherAsAtfDefect(root);
    saveTestRun(root, failingRun('RUN-A', 'Runner reports a launcher failure at an unexpected modal', 'aaa'));
    saveTestRun(root, failingRun('RUN-B', 'Runner reports a launcher failure at an unexpected modal', 'aaa'));
    const tasks = readTasks(root);
    const repairs = tasks.filter((task) => (task.fields as { loop?: string })?.loop === 'repair');
    const investigations = tasks.filter((task) => (task.fields as { loop?: string; caseId?: string })?.loop === 'investigation' && (task.fields as { caseId?: string }).caseId === 'TC-LAUNCH');
    expect(repairs).toHaveLength(1);
    expect(investigations).toHaveLength(1);
    expect((investigations[0]?.fields as { occurrenceCount?: number }).occurrenceCount).toBe(2);
    const repair = repairs[0] as { status: string; assignment: { lifecycle: string; acceptanceCriteria: string; assigneeEmployeeId: string } };
    expect(repair.status).toBe('founder_review');
    expect(repair.assignment.lifecycle).toBe('awaiting_approval');
    expect(repair.assignment.acceptanceCriteria).toBe(REPAIR_CRITERIA);
    const org = readOrg(root);
    expect(repair.assignment.assigneeEmployeeId).toBe(employeeByTemplate(org!, 'software_engineer').id);
    expect(validateRecord(repairs[0]).ok).toBe(true);
  });

  it('does not close a repair until a confirming run passes', () => {
    const root = tempDir();
    initLibrary({ root, name: 'ATF' });
    const opened = captureHarnessMiss(root, {
      id: 'TC-LAUNCH',
      title: 'Launcher modal',
      reasons: ['exit 0, expected 1'],
      rerunCommand: 'node --import tsx scripts/atf-run.ts --library "C:/lib" --case TC-LAUNCH',
      runId: 'RUN-OPEN',
    });
    expect(opened?.loop).toBe('repair');
    const refused = closeConfirmedRepair(root, opened!.id, 'RUN-OPEN');
    expect(refused.ok).toBe(false);
    expect(confirmRepairReady(root, opened!.id)).toMatchObject({ applies: true, ok: false });
    saveTestRun(root, {
      ...failingRun('RUN-OK', 'ignored', 'bbb'),
      startedAt: '2026-12-13T02:00:00.000Z',
      status: 'passed',
      results: [{
        ...failingRun('RUN-OK', 'ignored').results[0]!,
        status: 'passed',
        failureCategory: undefined,
        errorMessage: undefined,
      }],
    });
    expect(confirmRepairReady(root, opened!.id).ok).toBe(false);
    noteRepairMerged(root, opened!.id, 'older');
    expect(confirmRepairReady(root, opened!.id).ok).toBe(false);
    noteRepairMerged(root, opened!.id, 'bbb');
    const ready = confirmRepairReady(root, opened!.id);
    expect(ready).toMatchObject({ applies: true, ok: true, runId: 'RUN-OK' });
    const closed = closeConfirmedRepair(root, opened!.id, 'RUN-OK');
    expect(closed.ok).toBe(true);
  });

  it('asks the Test Lead for a workflow the suite does not prove', () => {
    const root = tempDir();
    initLibrary({ root, name: 'ATF' });
    const first = queueCoverageGaps(root);
    const again = queueCoverageGaps(root);
    expect(first.some((item) => item.title.includes('Unexpected selection') && item.created)).toBe(true);
    expect(first.some((item) => item.title.includes('passing command'))).toBe(false);
    expect(again.filter((item) => item.created)).toHaveLength(0);
  });

  it('keeps a linked case open until a run verifies it', () => {
    const root = tempDir();
    initLibrary({ root, name: 'ATF' });
    fs.mkdirSync(path.join(root, 'testing', 'cases'), { recursive: true });
    fs.writeFileSync(path.join(root, 'testing', 'cases', 'TC-SEL.json'), JSON.stringify({ id: 'TC-SEL', title: 'nx-unexpected-selection' }));
    const linked = queueCoverageGaps(root);
    const task = readTasks(root).find((item) => String(item.title).includes('Unexpected selection'));
    expect(linked.some((item) => item.title.includes('Unexpected selection'))).toBe(true);
    expect((task?.fields as { coverageState?: string }).coverageState).toBe('linked');
  });

  it('treats a pass on an older build as a regression and waits for a second failure on the new build', () => {
    const root = tempDir();
    initLibrary({ root, name: 'ATF' });
    identifyLauncherAsAtfDefect(root);
    saveTestRun(root, { ...failingRun('RUN-OLD', 'Runner reports a launcher failure at an unexpected modal', 'old'), status: 'passed', counts: { total: 1, passed: 1, failed: 0, skipped: 0, blocked: 0, error: 0 }, results: [{ ...failingRun('RUN-OLD', 'ok').results[0]!, status: 'passed', failureCategory: undefined, errorMessage: undefined }] });
    saveTestRun(root, failingRun('RUN-NEW', 'Runner reports a launcher failure at an unexpected modal', 'new'));
    const tasks = readTasks(root);
    expect(tasks.some((task) => (task.fields as { loop?: string })?.loop === 'repair')).toBe(false);
    saveTestRun(root, failingRun('RUN-NEW-2', 'Runner reports a launcher failure at an unexpected modal', 'new'));
    expect(readTasks(root).some((task) => (task.fields as { loop?: string })?.loop === 'repair')).toBe(true);
  });

  it('does not start a second repair job from a repeated approval', () => {
    const root = tempDir();
    initLibrary({ root, name: 'ATF' });
    const opened = captureHarnessMiss(root, {
      id: 'TC-LAUNCH',
      title: 'Launcher modal',
      reasons: ['exit 0, expected 1'],
      rerunCommand: 'node --import tsx scripts/atf-run.ts --library "C:/lib" --case TC-LAUNCH',
      runId: 'RUN-OPEN',
    });
    const first = prepareRepairDispatch(root, opened!.id);
    const second = prepareRepairDispatch(root, opened!.id);
    if (!first.applies || !first.ok) throw new Error('expected a repair job');
    expect(second).toMatchObject({ ok: false, duplicate: true, jobId: first.jobId });
    noteRepairJobFailed(root, opened!.id);
    const again = noteRepairJobFailed(root, opened!.id);
    expect(again).toMatchObject({ counted: false, attempts: 1 });
  });
});
