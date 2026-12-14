import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initLibrary } from '../initLibrary.js';
import { saveTestRun } from '../testing/store.js';
import type { TestRun } from '../testing/types.js';
import { findActiveSoftwareEngineer } from './assignmentRouting.js';
import type { Employee, Position } from './engine.js';
import { qualityGate } from './planning/qualityGate.js';
import { listPlanningProposals } from './planning/records.js';
import {
  FIX_BOUNDARY,
  ensureSoftwareEngineer,
  groupRepeatedFailures,
  harnessMisses,
  proposalForHarnessMiss,
  queueFixProposal,
  reviewRepeatedRunFailures,
  softwareEngineerOnDesk,
} from './selfCheckReview.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-self-'));
  tempDirs.push(dir);
  return dir;
}

function run(id: string, caseId: string, status: 'failed' | 'passed', message: string): TestRun {
  return {
    id,
    suiteName: 'Review',
    status: status === 'passed' ? 'passed' : 'failed',
    startedAt: `2026-12-13T00:00:0${id.slice(-1)}.000Z`,
    durationMs: 10,
    counts: { total: 1, passed: status === 'passed' ? 1 : 0, failed: status === 'failed' ? 1 : 0, skipped: 0, blocked: 0, error: 0 },
    tierBreakdown: { algorithmic: 1, computerUseLocal: 0, computerUseFrontier: 0 },
    estimatedTokens: 0,
    results: [{
      caseId,
      caseTitle: caseId,
      kind: 'cli',
      tier: 'algorithmic',
      status,
      failureCategory: status === 'passed' ? undefined : 'product_failure',
      startedAt: '2026-12-13T00:00:00.000Z',
      endedAt: '2026-12-13T00:00:01.000Z',
      durationMs: 10,
      errorMessage: status === 'passed' ? undefined : message,
      assertions: [],
      artifacts: [],
    }],
  };
}

describe('self-check proposals', () => {
  it('routes software work on a new library to the Software Engineer', () => {
    const root = tempDir();
    initLibrary({ root, name: 'ATF' });
    const engineer = softwareEngineerOnDesk(root);
    expect(engineer?.title).toBe('Software Engineer');
    expect(engineer?.modelSelection).toBe('router');
    expect(engineer?.preferredProviderId).toBeUndefined();
  });

  it('adds a Software Engineer to a desk that does not have one', () => {
    const root = tempDir();
    fs.mkdirSync(path.join(root, 'workforce'), { recursive: true });
    fs.writeFileSync(path.join(root, 'workforce', 'organization.json'), JSON.stringify({
      organizationId: 'MMG-ORG-1',
      units: [{ id: 'unit', title: 'Test Desk' }],
      positions: [{ id: 'lead-pos', title: 'Test Lead', unitId: 'unit', templateKey: 'test_lead', status: 'active' }],
      employees: [{ id: 'lead', title: 'Test Lead', positionId: 'lead-pos', unitId: 'unit', actorKind: 'virtual', status: 'active' }],
    }), 'utf8');
    const first = ensureSoftwareEngineer(root);
    expect(first.added).toBe(true);
    const second = ensureSoftwareEngineer(root);
    expect(second.added).toBe(false);
    expect(second.employeeId).toBe(first.employeeId);
    const org = JSON.parse(fs.readFileSync(path.join(root, 'workforce', 'organization.json'), 'utf8')) as {
      employees: Employee[];
      positions: Position[];
    };
    expect(findActiveSoftwareEngineer(org)?.title).toBe('Software Engineer');
    expect(org.employees.find((employee) => employee.title === 'Software Engineer')?.reportsToEmployeeId).toBe('lead');
    const placed = JSON.parse(fs.readFileSync(path.join(root, 'workforce', 'organization.json'), 'utf8')) as {
      units: Array<{ id: string; title: string }>;
      positions: Array<{ title: string; unitId: string; templateKey?: string }>;
      employees: Array<{ title: string; unitId: string; reportsToEmployeeId?: string; preferredProviderId?: string; modelSelection?: string }>;
    };
    const management = placed.units.find((unit) => unit.title === 'Management');
    const engineering = placed.units.find((unit) => unit.title === 'Engineering');
    expect(management).toBeTruthy();
    expect(engineering).toBeTruthy();
    expect(placed.positions.find((position) => position.templateKey === 'test_lead')?.unitId).toBe(management?.id);
    expect(placed.positions.find((position) => position.templateKey === 'software_engineer')?.unitId).toBe(engineering?.id);
    expect(placed.positions.find((position) => position.templateKey === 'qa_engineer')?.unitId).toBe(engineering?.id);
    expect(placed.employees.filter((employee) => employee.title !== 'Test Lead').every((employee) => employee.reportsToEmployeeId === 'lead')).toBe(true);
    const placedLead = placed.employees.find((employee) => employee.title === 'Test Lead');
    expect(placedLead?.preferredProviderId).toBe('cursor');
    expect(placedLead?.modelSelection).toBeUndefined();
    expect(placed.employees.filter((employee) => employee.title !== 'Test Lead').every((employee) => employee.modelSelection === 'router' && employee.preferredProviderId === undefined)).toBe(true);
  });

  it('does not open a fix when ATF reported the planted failure correctly', () => {
    expect(harnessMisses([{
      id: 'TC-SELF-JOIST',
      title: 'Missing joist',
      ok: true,
      reasons: [],
      expectExit: 1,
      expectCategory: 'product_failure',
    }])).toEqual([]);
  });

  it('proposes one unapproved fix when the harness disagrees, and does not file it twice', () => {
    const root = tempDir();
    initLibrary({ root, name: 'ATF' });
    const org = JSON.parse(fs.readFileSync(path.join(root, 'workforce', 'organization.json'), 'utf8')) as { organizationId: string };
    const engineer = softwareEngineerOnDesk(root);
    const misses = harnessMisses([{
      id: 'TC-SELF-JOIST',
      title: 'Missing joist',
      ok: false,
      reasons: ['exit 0, expected 1', 'report text missing “J-03B”'],
      text: 'NX passed',
      expectExit: 1,
      expectCategory: 'product_failure',
    }]);
    const proposal = proposalForHarnessMiss({
      miss: misses[0]!,
      organizationId: org.organizationId,
      engineerEmployeeId: engineer!.id,
      now: '2026-12-13T00:00:00.000Z',
    });
    expect(proposal.state).toBe('proposed');
    expect(proposal.authorisedAction).toBe(FIX_BOUNDARY);
    expect(qualityGate(proposal).ok).toBe(true);
    expect(queueFixProposal(root, proposal).queued).toBe(true);
    expect(queueFixProposal(root, { ...proposal, id: 'MMG-WFPROP-AGAIN' }).queued).toBe(false);
    expect(listPlanningProposals(root)).toHaveLength(1);
  });

  it('groups repeated product failures and ignores planted self-check cases', () => {
    const groups = groupRepeatedFailures([
      { caseId: 'TC-SAVE', caseTitle: 'Save', failureCategory: 'product_failure', errorMessage: 'Launcher failed after 40ms', runId: 'run-1' },
      { caseId: 'TC-SAVE', caseTitle: 'Save', failureCategory: 'product_failure', errorMessage: 'Launcher failed after 90ms', runId: 'run-2' },
      { caseId: 'TC-SELF-JOIST', failureCategory: 'product_failure', errorMessage: 'J-03B missing', runId: 'run-3' },
      { caseId: 'TC-SELF-JOIST', failureCategory: 'product_failure', errorMessage: 'J-03B missing', runId: 'run-4' },
      { caseId: 'TC-ONCE', failureCategory: 'timeout', errorMessage: 'Timed out after 1000ms', runId: 'run-5' },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.count).toBe(2);
    expect(groups[0]?.sample.caseId).toBe('TC-SAVE');
  });

  it('opens one investigation for a repeated failure and skips planted self-check cases', () => {
    const root = tempDir();
    initLibrary({ root, name: 'ATF' });
    saveTestRun(root, run('RUN-1', 'TC-MODAL', 'failed', 'Runner reports a launcher failure'));
    saveTestRun(root, run('RUN-2', 'TC-MODAL', 'failed', 'Runner reports a launcher failure'));
    saveTestRun(root, run('RUN-3', 'TC-SELF-JOIST', 'failed', 'J-03B missing'));
    saveTestRun(root, run('RUN-4', 'TC-SELF-JOIST', 'failed', 'J-03B missing'));
    const reviewed = reviewRepeatedRunFailures(root);
    expect(reviewed.skippedPlanted).toBe(2);
    const modal = reviewed.investigations.filter((item) => item.title.includes('TC-MODAL'));
    expect(modal.length).toBeGreaterThan(0);
    expect(reviewed.repairs).toHaveLength(0);
    expect(reviewed.coverage.some((item) => item.title.includes('Unexpected selection'))).toBe(true);
    const tasks = fs.readdirSync(path.join(root, 'tasks')).filter((name) => name.endsWith('.json'));
    const investigations = tasks.map((name) => JSON.parse(fs.readFileSync(path.join(root, 'tasks', name), 'utf8')) as { title?: string; fields?: { occurrenceCount?: number; caseId?: string } });
    expect(investigations.find((item) => item.fields?.caseId === 'TC-MODAL')?.fields?.occurrenceCount).toBe(2);
    expect(investigations.some((item) => item.fields?.caseId === 'TC-SELF-JOIST')).toBe(false);
  });
});
