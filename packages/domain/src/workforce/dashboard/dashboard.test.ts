import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { emptySnapshot, type Employee } from '../engine.js';
import { buildOrgContextSnapshot } from '../orgContext/buildOrgContextSnapshot.js';
import { runOrganisationalReview } from '../planning/review.js';
import { runImprovementReview } from '../selfImprovement/review.js';
import {
  enforceAutonomyPolicy,
  readAutonomyPolicies,
  setAutonomyPolicy,
  writeAutonomyPolicies,
} from './autonomy.js';
import { TEST_PRESETS } from './presets.js';
import { buildDashboardSummary } from './summary.js';

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function employee(partial: Partial<Employee> & Pick<Employee, 'id' | 'title'>): Employee {
  return {
    organizationId: 'org-1',
    positionId: 'pos-1',
    unitId: 'unit-1',
    actorKind: 'virtual',
    status: 'active',
    allowedCapabilities: ['plan'],
    ...partial,
  };
}

describe('autonomy policies', () => {
  it('blocks disallowed actions and refuses implicit privilege expansion', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-auto-'));
    roots.push(root);
    let store = readAutonomyPolicies(root);
    const narrowed = setAutonomyPolicy(store, { employeeId: 'eng-1', level: 'monitor_only' });
    expect(narrowed.ok).toBe(true);
    if (!narrowed.ok) return;
    store = narrowed.store;

    expect(enforceAutonomyPolicy({
      store,
      employeeId: 'eng-1',
      action: 'execute_approved',
      isApprovedAssignment: true,
    }).ok).toBe(false);

    // Expanding privileges without explicit flag fails.
    expect(setAutonomyPolicy(store, { employeeId: 'eng-1', level: 'execute_approved' }).ok).toBe(false);

    const expanded = setAutonomyPolicy(store, {
      employeeId: 'eng-1',
      level: 'execute_approved',
      allowPrivilegeExpansion: true,
      updatedBy: 'human-owner',
    });
    expect(expanded.ok).toBe(true);
    if (!expanded.ok) return;
    writeAutonomyPolicies(root, expanded.store);
    expect(readAutonomyPolicies(root).entries[0]?.level).toBe('execute_approved');

    // Unapproved assignment is blocked even at execute_approved; high-risk needs escalation flag.
    expect(enforceAutonomyPolicy({
      store: expanded.store,
      employeeId: 'eng-1',
      action: 'execute_approved',
      isApprovedAssignment: false,
    }).ok).toBe(false);
    expect(enforceAutonomyPolicy({
      store: expanded.store,
      employeeId: 'eng-1',
      action: 'high_risk_change',
      highRiskEscalated: false,
    }).ok).toBe(false);
    expect(enforceAutonomyPolicy({
      store: expanded.store,
      employeeId: 'eng-1',
      action: 'high_risk_change',
      highRiskEscalated: true,
    }).ok).toBe(true);
  });
});

describe('test presets and dashboard summary', () => {
  it('never conceals live inference inside deterministic presets and answers all 7 dashboard views', () => {
    const deterministic = TEST_PRESETS.filter((preset) => !preset.usesLiveModel);
    expect(deterministic.every((preset) => preset.estimatedCostUsd === 0 && preset.mode !== 'live')).toBe(true);
    expect(TEST_PRESETS.some((preset) => preset.usesLiveModel)).toBe(true);

    const cos = employee({ id: 'cos', title: 'Chief of Staff', allowedCapabilities: ['plan', 'delegate'] });
    const eng = employee({ id: 'eng', title: 'Software Engineer', allowedCapabilities: ['code'] });
    const snapshot = emptySnapshot();
    snapshot.employees.push(cos, eng);
    snapshot.events.push({
      id: 'ev-1',
      organizationId: 'org-1',
      title: 'Waiting on Buffer quota',
      category: 'blocker',
      actorEmployeeId: 'eng',
      at: '2026-11-14T00:00:00.000Z',
    });

    const orgContext = buildOrgContextSnapshot({
      employee: cos,
      snapshot,
      records: [
        { id: 'camp-1', entityType: 'campaign', title: 'Desk', objective: 'Ship offline calendar sync', projectId: 'proj-1', status: 'active' },
        { id: 'proj-1', entityType: 'project', title: 'Calendar sync', status: 'active', health: 'stalled' },
      ],
    });
    let seq = 0;
    const plan = runOrganisationalReview({
      reviewId: 'rev-1',
      organizationId: 'org-1',
      mode: 'full',
      snapshot,
      records: [
        { id: 'camp-1', entityType: 'campaign', title: 'Desk', objective: 'Ship offline calendar sync', projectId: 'proj-1', status: 'active' },
        { id: 'proj-1', entityType: 'project', title: 'Calendar sync', status: 'active', health: 'stalled' },
      ],
      existingProposals: [],
      newIds: () => `plan-${++seq}`,
      orgContext,
      submitForApproval: true,
    });
    const imp = runImprovementReview({
      cycleId: 'cyc-1',
      organizationId: 'org-1',
      snapshot,
    });

    const summary = buildDashboardSummary({
      snapshot,
      runs: [
        {
          id: 'run-2',
          mode: 'simulated',
          scope: 'workforce',
          startedAt: '2026-11-14T02:00:00.000Z',
          finishedAt: '2026-11-14T02:01:00.000Z',
          passed: 1,
          failed: 1,
          blocked: 0,
          unsupported: 0,
          inconclusive: 0,
          notRun: 0,
          results: [
            {
              checkId: 'cos-delegate',
              taskId: 'cos-route-assignment',
              employeeId: 'cos',
              templateKey: 'chief_of_staff',
              mode: 'simulated',
              outcome: 'passed',
              startedAt: '2026-11-14T02:00:00.000Z',
              finishedAt: '2026-11-14T02:00:10.000Z',
              validations: [],
            },
            {
              checkId: 'eng-fix',
              taskId: 'eng-task',
              employeeId: 'eng',
              templateKey: 'software_engineer',
              mode: 'simulated',
              outcome: 'failed',
              failureReason: 'Buffer blocker',
              startedAt: '2026-11-14T02:00:10.000Z',
              finishedAt: '2026-11-14T02:00:20.000Z',
              validations: [],
            },
          ],
        },
        {
          id: 'run-1',
          mode: 'simulated',
          scope: 'workforce',
          startedAt: '2026-11-14T01:00:00.000Z',
          finishedAt: '2026-11-14T01:01:00.000Z',
          passed: 0,
          failed: 2,
          blocked: 0,
          unsupported: 0,
          inconclusive: 0,
          notRun: 0,
          results: [],
        },
      ],
      planningProposals: plan.ok ? plan.proposals : [],
      planningReviews: plan.ok ? [plan.review] : [],
      cycles: imp.ok ? [imp.cycle] : [],
      orgContext,
      autonomyStore: { defaultLevel: 'execute_approved', entries: [] },
    });

    expect(summary.operationalSummary.activeEmployees).toBe(2);
    expect(summary.operationalSummary.passingEmployees).toBe(1);
    expect(summary.operationalSummary.failingEmployees).toBe(1);
    expect(summary.testSuites.latestComparison?.passedDelta).toBe(1);
    expect(summary.awareness.strategicObjectives[0]).toContain('offline calendar sync');
    expect(summary.improvement.recommendedNextIteration).toBeTruthy();
    expect(summary.operationalSummary.awaitingApprovalCount).toBeGreaterThan(0);
  });
});
