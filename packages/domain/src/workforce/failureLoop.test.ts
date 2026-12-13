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
  confirmRepairReady,
  queueCoverageGaps,
} from './failureLoop.js';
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

describe('failure routing', () => {
  it('routes a mislabeled modal to an ATF repair and an NX assertion to the NX team', () => {
    expect(classifyFailure({
      caseId: 'TC-1',
      failureCategory: 'product_failure',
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

  it('creates one repair task for a reproducible ATF defect and updates it when the failure repeats', () => {
    const root = tempDir();
    initLibrary({ root, name: 'ATF' });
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
});
