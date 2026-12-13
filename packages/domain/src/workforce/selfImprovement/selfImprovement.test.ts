import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { emptySnapshot } from '../engine.js';
import { ingestGap, installCandidate, recordQa, recordRollback, reviewGap, startImplementation } from '../improvement.js';
import { baselinesFromObservations, fingerprintBaselines } from './baselines.js';
import { boundsExceeded, detectTestGaming, transitionImprovementCycle } from './cycle.js';
import { diagnoseObservations, recommendationAllowed } from './diagnose.js';
import { buildE2eImprovementCandidates } from './e2eCandidates.js';
import { evaluateImprovementCycle, rollbackImprovementCycle } from './outcome.js';
import { listImprovementCycles, writeImprovementCycle } from './records.js';
import { runImprovementReview } from './review.js';

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('e2e improvement candidates', () => {
  it('classifies new and persistent failures without writing a library', () => {
    const history = [
      { runId: 'r1', at: '2026-11-01T00:00:00.000Z', testId: 't1', title: 'workforce smoke', status: 'passed', durationMs: 1000 },
      { runId: 'r2', at: '2026-11-02T00:00:00.000Z', testId: 't1', title: 'workforce smoke', status: 'failed', durationMs: 1200, signature: 'sig-a', error: 'boom' },
      { runId: 'r3', at: '2026-11-03T00:00:00.000Z', testId: 't1', title: 'workforce smoke', status: 'failed', durationMs: 1100, signature: 'sig-a', error: 'boom' },
    ];
    const first = buildE2eImprovementCandidates(history.slice(0, 2), 'r2');
    expect(first.some((item) => item.kind === 'new_failure')).toBe(true);
    const persistent = buildE2eImprovementCandidates(history, 'r3');
    expect(persistent.some((item) => item.kind === 'persistent_failure')).toBe(true);
  });
});

describe('controlled improvement cycle', () => {
  it('runs observation → diagnosis → proposal → approval → evaluate → accept, and refuses self-install / test gaming', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-improve-'));
    roots.push(root);
    const snapshot = emptySnapshot();
    snapshot.tasks.push({
      id: 'task-1',
      title: 'Delegate calendar sync',
      status: 'blocked',
      assignment: { lifecycle: 'blocked', blockedReason: 'Wrong assignee after reparent / routing error', assigneeEmployeeId: 'eng' },
    });
    snapshot.events.push({
      id: 'ev-1',
      organizationId: 'org-1',
      title: 'Delegation failed: assignee not in reporting line',
      category: 'blocker',
      severity: 'exception',
      at: '2026-11-14T00:00:00.000Z',
    });

    const review = runImprovementReview({
      cycleId: 'cycle-1',
      organizationId: 'org-1',
      snapshot,
      runs: [{
        id: 'run-1',
        mode: 'simulated',
        scope: 'workforce',
        startedAt: '2026-11-14T00:00:00.000Z',
        finishedAt: '2026-11-14T00:01:00.000Z',
        estimatedCostUsd: 0,
        results: [{
          checkId: 'cos-delegate',
          taskId: 'cos-route-assignment',
          employeeId: 'cos',
          templateKey: 'chief_of_staff',
          mode: 'simulated',
          outcome: 'failed',
          startedAt: '2026-11-14T00:00:00.000Z',
          finishedAt: '2026-11-14T00:00:30.000Z',
          validations: [],
          failureReason: 'Delegation routing failed for report line',
        }],
        passed: 0,
        failed: 1,
        blocked: 0,
        unsupported: 0,
        inconclusive: 0,
        notRun: 0,
      }],
      now: '2026-11-14T00:02:00.000Z',
    });
    expect(review.ok).toBe(true);
    if (!review.ok) return;
    expect(review.cycle.state).toBe('proposed');
    expect(review.cycle.diagnosis?.category).toBe('assignment_routing');
    expect(review.cycle.diagnosis?.promptChangeAppropriate).toBe(false);
    expect(review.cycle.baselines.length).toBeGreaterThan(0);
    writeImprovementCycle(root, review.cycle);

    expect(detectTestGaming({
      cycle: review.cycle,
      attemptedTestRefRewrites: [review.cycle.independentTestRefs[0]!],
    }).ok).toBe(false);

    const approved = transitionImprovementCycle(review.cycle, 'approved', {
      actorEmployeeId: 'human-owner',
      note: 'Approve bounded routing fix only.',
    });
    expect(approved.ok ? true : approved.message).toBe(true);
    if (!approved.ok) return;

    // Link to governed capability gap + refuse self-install.
    const gapOpen = ingestGap({
      gaps: [],
      id: 'gap-1',
      organizationId: 'org-1',
      title: 'Print deadline panel',
      observedNeed: 'The campaign calendar cannot show print deadlines for the distributor.',
      proposedSolution: 'Extend the campaign calendar with a print deadline panel in an isolated worktree.',
    });
    expect(gapOpen.gap.status).toBe('proposed');
    const gapApproved = reviewGap(gapOpen.gap, 'approve', { actorKind: 'human', status: 'active' });
    expect(gapApproved.ok ? true : gapApproved.message).toBe(true);
    if (!gapApproved.ok) return;
    expect(startImplementation(gapApproved.gap, {
      liveRoot: 'F:/Sites-MMG/MMG-Control-Centre',
      workspaceRoot: 'F:/Sites-MMG/MMG-Control-Centre',
    }).ok).toBe(false);
    const withQa = recordQa(gapApproved.gap, true);
    expect(withQa.ok).toBe(true);
    if (!withQa.ok) return;
    const started = startImplementation(withQa.gap, {
      liveRoot: 'F:/Sites-MMG/MMG-Control-Centre',
      workspaceRoot: 'C:/Users/domin/AppData/Local/mmg/worktrees/gap-1',
    });
    expect(started.ok ? { status: started.gap.status } : started.message).toEqual({ status: 'implementing' });
    expect(installCandidate(started.ok ? started.gap : withQa.gap).ok).toBe(false);

    const implementing = transitionImprovementCycle(approved.cycle, 'implementing', {
      actorEmployeeId: 'human-owner',
      linkedGapId: gapApproved.gap.id,
      note: 'Bounded implementation in isolated workspace.',
    });
    expect(implementing.ok).toBe(true);
    if (!implementing.ok) return;

    const after = baselinesFromObservations([]);
    // Keep same metric ids; zeros simulate cleared weakness signals.
    const evaluated = evaluateImprovementCycle({
      cycle: implementing.cycle,
      afterMetrics: after,
      operationalEvidence: 'Reparent+delegate E2E passed; no wrong-assignee blockers in the last hour.',
      actorEmployeeId: 'human-owner',
    });
    expect(evaluated.ok).toBe(true);
    if (!evaluated.ok) return;
    expect(evaluated.improved).toBe(true);
    expect(evaluated.cycle.state).toBe('accepted');
    expect(evaluated.cycle.retained).toBe(true);
    writeImprovementCycle(root, evaluated.cycle);
    expect(listImprovementCycles(root)[0]?.state).toBe('accepted');

    // Failed intervention path supports rollback without claiming success.
    const bad = runImprovementReview({
      cycleId: 'cycle-2',
      organizationId: 'org-1',
      snapshot,
      humanNotes: [{ id: 'h1', title: 'IPC timeout on workforce snapshot', detail: 'main process IPC invoke timed out' }],
      now: '2026-11-14T03:00:00.000Z',
    });
    expect(bad.ok).toBe(true);
    if (!bad.ok) return;
    const badApproved = transitionImprovementCycle(bad.cycle, 'approved', { actorEmployeeId: 'human-owner' });
    const badImpl = badApproved.ok
      ? transitionImprovementCycle(badApproved.cycle, 'implementing', { actorEmployeeId: 'human-owner' })
      : badApproved;
    expect(badImpl.ok).toBe(true);
    if (!badImpl.ok) return;
    const worse = evaluateImprovementCycle({
      cycle: badImpl.cycle,
      afterMetrics: badImpl.cycle.baselines.map((item) => ({ ...item, value: item.value + 5 })),
      operationalEvidence: 'Failure rate increased after the change.',
      actorEmployeeId: 'human-owner',
    });
    expect(worse.ok).toBe(true);
    if (!worse.ok) return;
    expect(worse.improved).toBe(false);
    expect(worse.cycle.state).toBe('failed');
    const rolled = rollbackImprovementCycle({ cycle: worse.cycle, reason: 'Restored previous verified behaviour.', actorEmployeeId: 'human-owner' });
    expect(rolled.ok).toBe(true);
    if (rolled.ok) expect(rolled.cycle.state).toBe('rolled_back');
    const gapRolled = recordRollback(gapApproved.gap, 'Routing fix rolled back after evaluation failed.');
    expect(gapRolled.rolledBack).toBe(true);

    // Depth / recursion refuse.
    const deep = runImprovementReview({
      cycleId: 'cycle-3',
      organizationId: 'org-1',
      humanNotes: [{ id: 'h2', title: 'Still broken', detail: 'IPC still failing' }],
      depth: 3,
      bounds: { maxDepth: 2 },
    });
    expect(deep.ok).toBe(false);

    expect(fingerprintBaselines(review.cycle.baselines)).toBe(review.cycle.baselineFingerprint);
  });

  it('prevents prompt/skill misdiagnosis, enforces bounds & tamper checks, and detects flaky/slow E2E tests', () => {
    const diag = diagnoseObservations([{
      id: 'o1',
      source: 'assignment',
      title: 'Atomic write failure on disk',
      detail: 'Schema validation and atomic write failed on disk.',
      evidence: [{ kind: 'workforce_event', ref: 'e1' }],
      at: '2026-11-14T00:00:00.000Z',
    }]);
    expect(diag.category).toBe('persistence');
    expect(recommendationAllowed(diag, 'employee_instructions').ok).toBe(false);
    expect(recommendationAllowed(diag, 'skill_assignment').ok).toBe(false);

    const review = runImprovementReview({
      cycleId: 'cyc-bounds',
      organizationId: 'org-1',
      humanNotes: [{ id: 'n1', title: 'Permission denied on tool', detail: 'Tool permission allowlist denied access' }],
      bounds: { maxBudgetUsd: 1, maxToolCalls: 2, maxIterations: 2 },
    });
    expect(review.ok).toBe(true);
    if (!review.ok) return;

    // Tampered baseline fingerprint is rejected.
    const tampered = { ...review.cycle, baselines: [{ ...review.cycle.baselines[0]!, value: 0 }] };
    expect(transitionImprovementCycle(tampered, 'approved', { actorEmployeeId: 'human' }).ok).toBe(false);

    // Budget bound exceeded is refused.
    expect(transitionImprovementCycle(review.cycle, 'approved', {
      actorEmployeeId: 'human',
      spentUsdDelta: 2,
    }).ok).toBe(false);
    expect(boundsExceeded({ ...review.cycle, toolCalls: 3 })).toBe('maxToolCalls');

    // Flaky and slow E2E detection.
    const candidates = buildE2eImprovementCandidates([
      { runId: 'r1', at: '2026-11-01T00:00:00Z', testId: 'flaky-t', title: 'Flaky spec', status: 'passed', durationMs: 500 },
      { runId: 'r2', at: '2026-11-02T00:00:00Z', testId: 'flaky-t', title: 'Flaky spec', status: 'failed', durationMs: 500, signature: 'sig-f', error: 'err' },
      { runId: 'r3', at: '2026-11-03T00:00:00Z', testId: 'flaky-t', title: 'Flaky spec', status: 'passed', durationMs: 500 },
      { runId: 'r4', at: '2026-11-04T00:00:00Z', testId: 'flaky-t', title: 'Flaky spec', status: 'failed', durationMs: 500, signature: 'sig-f', error: 'err' },
      { runId: 'r1', at: '2026-11-01T00:00:00Z', testId: 'slow-t', title: 'Slow spec', status: 'passed', durationMs: 2000 },
      { runId: 'r2', at: '2026-11-02T00:00:00Z', testId: 'slow-t', title: 'Slow spec', status: 'passed', durationMs: 2200 },
      { runId: 'r3', at: '2026-11-03T00:00:00Z', testId: 'slow-t', title: 'Slow spec', status: 'passed', durationMs: 2100 },
      { runId: 'r4', at: '2026-11-04T00:00:00Z', testId: 'slow-t', title: 'Slow spec', status: 'passed', durationMs: 8000 },
    ], 'r4');
    expect(candidates.some((c) => c.kind === 'flaky' || c.kind === 'persistent_failure')).toBe(true);
    expect(candidates.some((c) => c.kind === 'slow')).toBe(true);
  });
});
