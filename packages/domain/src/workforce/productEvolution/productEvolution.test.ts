import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { emptySnapshot, type Employee } from '../engine.js';
import { installCandidate, isolatedWorkspace } from '../improvement.js';
import { discoverProductOpportunities, validateDesignGate } from './discover.js';
import {
  advisorEvaluateProductProposal,
  assessTechnicalFeasibility,
  coordinateProductProposal,
  createProductProposal,
  evaluateProductOutcome,
  planProductImplementation,
  recordCuratorDecisionRef,
  transitionProductProposal,
} from './lifecycle.js';
import { listProductProposals, writeProductProposal } from './records.js';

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

describe('MCC Product Evolution acceptance scenario', () => {
  it('discovers an unrequested evidence-backed need, runs role reviews, enforces anti-bloat & hypothesis gates, executes via supervisor workflow, and evaluates outcome', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-pe-'));
    roots.push(root);

    const cos = employee({ id: 'cos', title: 'Chief of Staff' });
    const cto = employee({ id: 'cto', title: 'Chief Technology Officer' });
    const pm = employee({ id: 'pm', title: 'Project Manager' });
    const advisor = employee({ id: 'adv', title: 'Advisor' });
    const curator = employee({ id: 'cur', title: 'Knowledge Curator' });

    const snapshot = emptySnapshot();
    snapshot.employees.push(cos, cto, pm, advisor, curator);
    snapshot.events.push(
      { id: 'ev-1', organizationId: 'org-1', title: 'Blocker: missing retry hint on branch apply conflict', category: 'blocker', severity: 'exception', at: '2026-11-10T00:00:00.000Z' },
      { id: 'ev-2', organizationId: 'org-1', title: 'Blocker: stale worktree recovery requires manual lookup', category: 'blocker', severity: 'exception', at: '2026-11-12T00:00:00.000Z' },
    );

    const discovery = discoverProductOpportunities({
      snapshot,
      records: [
        { id: 'camp-1', entityType: 'campaign', title: 'Ship Harborlight', objective: 'Publish v1.2 cleanly', projectId: 'proj-1', status: 'active' },
        { id: 'proj-1', entityType: 'project', title: 'Harborlight Release', status: 'active', health: 'stalled' },
      ],
    });

    const evidenceSeed = discovery.seeds.find((item) => item.evidenceKind === 'evidence_backed');
    const speculativeSeed = discovery.seeds.find((item) => item.evidenceKind === 'speculative_hypothesis');
    expect(evidenceSeed).toBeDefined();
    expect(speculativeSeed).toBeDefined();

    // Anti-bloat gate rejects empty rationale.
    expect(validateDesignGate({ whyExistInMcc: '', existingFeatureAlternative: 'none', addedComplexity: 'low', simplifiesOrConsolidates: false }).ok).toBe(false);

    // Speculative hypothesis cannot be approved without explicit owner confirmation.
    const specProp = createProductProposal({ id: 'pe-spec', organizationId: 'org-1', seed: speculativeSeed! });
    expect(specProp.ok).toBe(true);
    if (!specProp.ok) return;
    expect(transitionProductProposal(specProp.proposal, 'approval', {
      actorEmployeeId: 'human-owner',
      authorisedScope: 'Build prototype',
    }).ok).toBe(false);

    // Evidence-backed proposal proceeds through CoS → CTO → PM → Advisor → Curator → Human approval.
    const created = createProductProposal({ id: 'pe-1', organizationId: 'org-1', seed: evidenceSeed! });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    let prop = coordinateProductProposal(created.proposal, cos, 'Aligned with reducing manual operator triage.');
    prop = assessTechnicalFeasibility(prop, cto, {
      feasible: true,
      architecturalImplications: 'Reuses workforceService assignment queue + IPC without new DB.',
      estimatedEffort: 'S',
    });
    prop = planProductImplementation(prop, pm, {
      acceptanceCriteria: prop.acceptanceCriteria,
      milestoneNote: '1 isolated worktree + E2E check',
    });
    const advRes = advisorEvaluateProductProposal(prop, advisor, {
      assessment: 'Proceed only as an inline control; do not add a separate triage screen.',
      alternativesConsidered: prop.alternatives,
      risks: prop.risks,
      jevFit: {
        hasSemanticJudgment: true,
        evidenceReady: true,
        boundedAnswerSpace: true,
        hasFallbackPolicy: true,
        dataExportAuthorized: false,
        valueJustifiesCost: false,
      },
    });
    expect(advRes.ok).toBe(true);
    if (!advRes.ok) return;
    expect(advRes.jevFitOk).toBe(false);
    prop = recordCuratorDecisionRef(advRes.proposal, curator, 'WFDEC-1');

    const approved = transitionProductProposal(prop, 'approval', {
      actorEmployeeId: 'human-owner',
      authorisedScope: 'Inline blocker recovery control in Workforce assignment queue only.',
      note: 'Approved by owner.',
    });
    expect(approved.ok).toBe(true);
    if (!approved.ok) return;

    // Isolated worktree check & self-install refusal stay intact.
    expect(isolatedWorkspace('F:/MCC', 'F:/MCC').ok).toBe(false);
    expect(installCandidate({
      id: 'gap-pe-1',
      title: prop.title,
      organizationId: 'org-1',
      observedNeed: prop.unmetOrAnticipatedNeed,
      status: 'implemented',
      deploymentEligible: true,
    }).ok).toBe(false);

    const impl = transitionProductProposal(approved.proposal, 'implementation', {
      actorEmployeeId: 'eng-1',
      linkedGapId: 'gap-pe-1',
      linkedTaskId: 'task-pe-1',
      supervisorBranch: 'workforce/task-pe-1',
    });
    expect(impl.ok).toBe(true);
    if (!impl.ok) return;

    const tested = transitionProductProposal(impl.proposal, 'testing', { actorEmployeeId: 'qa-1', note: 'Vitest + Playwright running.' });
    expect(tested.ok).toBe(true);
    if (!tested.ok) return;

    // Review requires regression pass; deployment requires independent review.
    expect(transitionProductProposal(tested.proposal, 'review', { regressionPassed: false }).ok).toBe(false);
    const reviewed = transitionProductProposal(tested.proposal, 'review', { regressionPassed: true, actorEmployeeId: 'qa-1' });
    expect(reviewed.ok).toBe(true);
    if (!reviewed.ok) return;

    expect(transitionProductProposal(reviewed.proposal, 'deployment', { independentReviewPassed: false }).ok).toBe(false);
    const deployed = transitionProductProposal(reviewed.proposal, 'deployment', {
      independentReviewPassed: true,
      deploymentMode: 'development_supervisor',
      supervisorRestartRequired: false,
      actorEmployeeId: 'human-owner',
    });
    expect(deployed.ok).toBe(true);
    if (!deployed.ok) return;

    const evaluated = evaluateProductOutcome(deployed.proposal, {
      problemsResolved: 2,
      userEffortReduced: 'Eliminated manual event log lookup for branch conflicts',
      capabilityGained: 'One-click inline blocker triage',
      reliabilityImproved: true,
      objectivesAdvanced: ['Publish v1.2 cleanly'],
      timeSavedMinutes: 15,
      complexityDelta: 0,
      operationalEvidence: 'Two simulated/E2E blocker runs recovered inline without manual worktree lookup.',
    }, 'human-owner');
    expect(evaluated.ok).toBe(true);
    if (!evaluated.ok) return;
    expect(evaluated.outcome.netPositive).toBe(true);

    writeProductProposal(root, evaluated.proposal);
    expect(listProductProposals(root)[0]?.stage).toBe('outcome_evaluation');

    // Rollback remains available if operational outcome regresses.
    const rolled = transitionProductProposal(evaluated.proposal, 'rolled_back', {
      actorEmployeeId: 'human-owner',
      note: 'Reverted after live friction.',
    });
    expect(rolled.ok).toBe(true);
  });

  it('deduplicates, remembers rejections, supports defer, and rejects bloat in outcome evaluation', () => {
    const snapshot = emptySnapshot();
    snapshot.events.push(
      { id: 'ev-1', organizationId: 'org-1', title: 'Blocker 1', category: 'blocker', severity: 'exception', at: '2026-11-10T00:00:00.000Z' },
      { id: 'ev-2', organizationId: 'org-1', title: 'Blocker 2', category: 'blocker', severity: 'exception', at: '2026-11-11T00:00:00.000Z' },
    );
    const first = discoverProductOpportunities({ snapshot });
    const seed = first.seeds[0]!;
    const created = createProductProposal({ id: 'pe-rej', organizationId: 'org-1', seed });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const deferred = transitionProductProposal(created.proposal, 'deferred', { deferredUntil: '2026-12-01' });
    expect(deferred.ok).toBe(true);
    if (!deferred.ok) return;
    const reopened = transitionProductProposal(deferred.proposal, 'proposal');
    expect(reopened.ok).toBe(true);
    if (!reopened.ok) return;
    const rejected = transitionProductProposal(reopened.proposal, 'rejected', { rejectionReason: 'Not worth UI surface' });
    expect(rejected.ok).toBe(true);
    if (!rejected.ok) return;

    const second = discoverProductOpportunities({ snapshot, existingProposals: [rejected.proposal] });
    expect(second.skippedRejected).toBeGreaterThan(0);

    // Speculative hypothesis succeeds when explicitly confirmed, and netPositive turns false when complexityDelta > 2.
    const specSeed = first.seeds.find((s) => s.evidenceKind === 'speculative_hypothesis')
      ?? { ...seed, evidenceKind: 'speculative_hypothesis' as const, fingerprintSeed: 'spec-extra' };
    const spec = createProductProposal({ id: 'pe-spec-ok', organizationId: 'org-1', seed: specSeed });
    expect(spec.ok).toBe(true);
    if (!spec.ok) return;
    const confirmed = transitionProductProposal(spec.proposal, 'approval', {
      actorEmployeeId: 'human-owner',
      authorisedScope: 'Confirmed by owner',
      confirmSpeculativeHypothesis: true,
    });
    expect(confirmed.ok).toBe(true);
    if (!confirmed.ok) return;
    const impl = transitionProductProposal(confirmed.proposal, 'implementation', { linkedGapId: 'g1', linkedTaskId: 't1' });
    const test = impl.ok ? transitionProductProposal(impl.proposal, 'testing') : impl;
    const rev = test.ok ? transitionProductProposal(test.proposal, 'review', { regressionPassed: true }) : test;
    const dep = rev.ok ? transitionProductProposal(rev.proposal, 'deployment', { independentReviewPassed: true }) : rev;
    expect(dep.ok).toBe(true);
    if (!dep.ok) return;
    const bloated = evaluateProductOutcome(dep.proposal, {
      problemsResolved: 1,
      userEffortReduced: 'Minor',
      capabilityGained: 'Widget',
      reliabilityImproved: false,
      objectivesAdvanced: [],
      timeSavedMinutes: 2,
      complexityDelta: 5,
      operationalEvidence: 'Added 5 modules.',
    });
    expect(bloated.ok).toBe(true);
    if (bloated.ok) expect(bloated.outcome.netPositive).toBe(false);
  });
});
