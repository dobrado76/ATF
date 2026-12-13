import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { emptySnapshot, type Employee } from '../engine.js';
import { materializeApprovedProposal, markPlanningFromTask } from './materialize.js';
import { transitionPlanningProposal } from './lifecycle.js';
import { isDuplicateFingerprint, matchesPriorRejection, planningFingerprint, qualityGate } from './qualityGate.js';
import { listPlanningProposals, readPlanningSchedule, writePlanningProposal, writePlanningSchedule } from './records.js';
import { advisorChallengeProposal, planningJevFit, runOrganisationalReview } from './review.js';
import type { PlanningProposal } from './types.js';

const roots: string[] = [];
let seq = 0;

afterEach(() => {
  seq = 0;
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function id(): string {
  seq += 1;
  return `plan-${seq}`;
}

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

describe('planning quality gate and dedupe', () => {
  it('requires evidence-backed answers and remembers rejections', () => {
    const gate = qualityGate({
      title: 'x',
      whyThisAction: '',
      whyNow: 'now',
      strategicObjective: 'Ship',
      problemOrOpportunity: 'gap',
      expectedBenefit: 'benefit',
      ifNotDone: 'risk',
      alreadyBeingDone: 'no',
      verificationPlan: 'check',
      acceptanceCriteria: 'done',
      proposedNextAction: 'act',
      evidence: [],
      recommendedEmployeeId: 'e1',
    });
    expect(gate.ok).toBe(false);
    const fingerprint = planningFingerprint('idle-objective:camp-1');
    expect(isDuplicateFingerprint(fingerprint, [{ fingerprint, state: 'proposed' }])).toBe(true);
    expect(matchesPriorRejection(fingerprint, [{ fingerprint, state: 'rejected', rejectionReason: 'Not now' }])).toEqual({
      rejected: true,
      reason: 'Not now',
    });
  });
});

describe('organisational review → approval → assignment → verified', () => {
  it('runs the end-to-end planning path on a fixture org', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-plan-'));
    roots.push(root);
    const cos = employee({ id: 'cos', title: 'Chief of Staff', allowedCapabilities: ['plan', 'delegate'] });
    const eng = employee({
      id: 'eng',
      title: 'Software Engineer',
      positionId: 'pos-eng',
      reportsToEmployeeId: 'cos',
      allowedCapabilities: ['code', 'tests'],
    });
    const advisor = employee({ id: 'adv', title: 'Advisor', positionId: 'pos-adv', allowedCapabilities: ['review'] });
    const snapshot = emptySnapshot();
    snapshot.employees.push(cos, eng, advisor);
    snapshot.events.push({
      id: 'ev-block',
      organizationId: 'org-1',
      title: 'Waiting on Buffer free tier',
      category: 'blocker',
      at: '2026-11-01T00:00:00.000Z',
    });

    const review = runOrganisationalReview({
      reviewId: 'review-1',
      organizationId: 'org-1',
      mode: 'full',
      snapshot,
      records: [
        { id: 'camp-1', entityType: 'campaign', title: 'Desk', objective: 'Ship offline calendar sync', projectId: 'proj-1', status: 'active' },
        { id: 'proj-1', entityType: 'project', title: 'Calendar sync', status: 'active', health: 'stalled' },
      ],
      existingProposals: [],
      newIds: id,
      cosEmployeeId: cos.id,
      submitForApproval: true,
      now: '2026-11-14T00:00:00.000Z',
    });
    expect(review.ok).toBe(true);
    if (!review.ok) return;
    expect(review.proposals.length).toBeGreaterThan(0);
    expect(review.review.usedModel).toBe(false);
    expect(review.review.costUsd).toBe(0);

    const top = review.proposals[0]!;
    expect(top.state).toBe('proposed');
    writePlanningProposal(root, top);

    const challenged = advisorChallengeProposal(top, advisor, 'Consider deferring until Buffer quota is confirmed.');
    expect(challenged.ok).toBe(true);
    if (challenged.ok) {
      expect(challenged.proposal.advisorNote).toMatch(/Buffer/);
      writePlanningProposal(root, challenged.proposal);
    }

    const scheduled = runOrganisationalReview({
      reviewId: 'review-sched',
      organizationId: 'org-1',
      mode: 'scheduled',
      snapshot,
      existingProposals: [],
      newIds: id,
    });
    expect(scheduled.ok).toBe(false);

    const approved = transitionPlanningProposal(challenged.ok ? challenged.proposal : top, 'approved', {
      actorEmployeeId: 'human-owner',
      authorisedAction: 'Create investigation task for Buffer blocker only.',
      note: 'Human principal approval.',
      at: '2026-11-14T01:00:00.000Z',
    });
    expect(approved.ok).toBe(true);
    if (!approved.ok) return;

    const materialised = materializeApprovedProposal({
      snapshot,
      proposal: approved.proposal,
      taskId: 'task-from-plan',
      actorEmployeeId: 'human-owner',
      now: '2026-11-14T01:05:00.000Z',
    });
    expect(materialised.ok).toBe(true);
    if (!materialised.ok) return;
    expect(materialised.task.assignment?.assigneeEmployeeId).toBeTruthy();
    expect(materialised.task.assignment?.acceptanceCriteria).toContain('Authorised action only');
    expect(materialised.proposal.state).toBe('executing');
    expect(materialised.proposal.linkedTaskId).toBe('task-from-plan');
    writePlanningProposal(root, materialised.proposal);

    // Silent expansion is refused: materialising again fails.
    expect(materializeApprovedProposal({
      snapshot: materialised.snapshot,
      proposal: materialised.proposal,
      taskId: 'task-2',
    }).ok).toBe(false);

    const completedTask = {
      ...materialised.task,
      assignment: { ...materialised.task.assignment!, lifecycle: 'completed' as const },
    };
    const done = markPlanningFromTask(materialised.proposal, completedTask.assignment.lifecycle);
    expect(done.state).toBe('completed');
    writePlanningProposal(root, done);

    const listed = listPlanningProposals(root);
    expect(listed.some((item) => item.id === done.id && item.state === 'completed')).toBe(true);

    // Rejection memory: same fingerprint skipped on later review.
    const rejected: PlanningProposal = {
      ...top,
      id: 'old-reject',
      state: 'rejected',
      rejectionReason: 'Already covered offline.',
      fingerprint: top.fingerprint,
    };
    const again = runOrganisationalReview({
      reviewId: 'review-2',
      organizationId: 'org-1',
      mode: 'full',
      snapshot,
      records: [
        { id: 'camp-1', entityType: 'campaign', title: 'Desk', objective: 'Ship offline calendar sync', projectId: 'proj-1', status: 'active' },
        { id: 'proj-1', entityType: 'project', title: 'Calendar sync', status: 'active', health: 'stalled' },
      ],
      existingProposals: [rejected, done],
      newIds: id,
      submitForApproval: true,
    });
    expect(again.ok).toBe(true);
    if (again.ok) {
      expect(again.review.skippedRejected).toBeGreaterThan(0);
      expect(again.proposals.every((item) => item.fingerprint !== top.fingerprint)).toBe(true);
    }

    const fit = planningJevFit({ evidenceReady: true, valueJustifiesCost: true, dataExportAuthorized: false });
    expect(fit.ok).toBe(false);
  });

  it('enforces rejection reason, approval authorisedAction, defer/resume, unit/project scoping, and schedule default', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-plan-edge-'));
    roots.push(root);
    expect(readPlanningSchedule(root).enabled).toBe(false);
    writePlanningSchedule(root, { enabled: true, intervalHours: 24 });
    expect(readPlanningSchedule(root)).toEqual({ enabled: true, intervalHours: 24 });

    const cos = employee({ id: 'cos', title: 'Chief of Staff', unitId: 'unit-mgmt' });
    const eng = employee({ id: 'eng', title: 'Software Engineer', unitId: 'unit-eng', allowedCapabilities: ['code'] });
    const snap = emptySnapshot();
    snap.employees.push(cos, eng);

    const projectReview = runOrganisationalReview({
      reviewId: 'rev-proj',
      organizationId: 'org-1',
      mode: 'project',
      projectId: 'proj-target',
      snapshot: snap,
      records: [
        { id: 'proj-target', entityType: 'project', title: 'Target', status: 'active', health: 'stalled' },
        { id: 'proj-other', entityType: 'project', title: 'Other', status: 'active', health: 'stalled' },
      ],
      existingProposals: [],
      newIds: id,
      submitForApproval: true,
    });
    expect(projectReview.ok).toBe(true);
    if (!projectReview.ok) return;
    expect(projectReview.proposals.some((p) => p.title.includes('Target'))).toBe(true);
    expect(projectReview.proposals.some((p) => p.title.includes('Other'))).toBe(false);

    const prop = projectReview.proposals[0]!;
    // Non-advisor cannot attach advisor challenge.
    expect(advisorChallengeProposal(prop, eng, 'Nope').ok).toBe(false);
    // Reject requires reason; approve requires authorisedAction.
    expect(transitionPlanningProposal(prop, 'rejected', {}).ok).toBe(false);
    expect(transitionPlanningProposal(prop, 'approved', {}).ok).toBe(false);

    const deferred = transitionPlanningProposal(prop, 'deferred', { deferredUntil: '2026-12-01' });
    expect(deferred.ok).toBe(true);
    if (!deferred.ok) return;
    const resumed = transitionPlanningProposal(deferred.proposal, 'proposed');
    expect(resumed.ok).toBe(true);
  });
});
