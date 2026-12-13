import { describe, expect, it } from 'vitest';
import { specifyWork, type WorkRosterEntry, type WorkSpecification } from '../index.js';
import {
  attachIndependentReview,
  createReviewFinding,
  guardBaselineCriteria,
  isVagueCriticism,
  openBlockingFindings,
  parseFindingsFromReviewOutput,
  planFindingRepair,
  recordReviewFinding,
  resolveReviewFinding,
  selectIndependentReviewPolicy,
  shouldEscalateReview,
} from './index.js';

const ROSTER: WorkRosterEntry[] = [
  { id: 'emp-cos', name: 'Cosner', title: 'Chief of Staff', templateKey: 'chief_of_staff', status: 'active', actorKind: 'virtual' },
  { id: 'emp-cto', name: 'Carlito', title: 'CTO', templateKey: 'cto', status: 'active', actorKind: 'virtual' },
  { id: 'emp-eng', name: 'Sofia', title: 'Software Engineer', templateKey: 'software_engineer', status: 'active', actorKind: 'virtual' },
  { id: 'emp-rev', name: 'Rita', title: 'Critical Reviewer', templateKey: 'critical_reviewer', status: 'active', actorKind: 'virtual' },
  { id: 'emp-adv', name: 'Advisor', title: 'Advisor', templateKey: 'advisor', status: 'active', actorKind: 'virtual' },
  { id: 'emp-hum', name: 'Dominic', title: 'Principal', templateKey: 'human', status: 'active', actorKind: 'human' },
];

let seq = 0;
function spec(request: string, extra: Partial<Parameters<typeof specifyWork>[0]> = {}): WorkSpecification {
  return specifyWork({
    id: `WSPEC-${++seq}`,
    organizationId: 'org-1',
    request,
    policy: 'supervised',
    requesterId: 'owner',
    roster: ROSTER,
    now: '2026-11-14T00:00:00.000Z',
    newId: (prefix) => `${prefix}-${++seq}`,
    ...extra,
  });
}

describe('Independent Verification & Adversarial Review', () => {
  it('selects proportionate levels: low-risk lightweight vs high-risk software', () => {
    const light = selectIndependentReviewPolicy({
      workKind: 'operations',
      mode: 'lightweight',
      policy: 'supervised',
      risks: [],
      complexitySignals: 0,
      deterministicCoverage: true,
      hasIndependentReviewer: true,
      hasAdvisor: true,
      hasHuman: true,
      costCeilingUsd: 1,
    });
    expect(light.requiredLevels).toContain(0);
    expect(light.requiredLevels).toContain(1);
    expect(light.requiredLevels.includes(3)).toBe(false);

    const heavy = selectIndependentReviewPolicy({
      workKind: 'software',
      mode: 'full',
      policy: 'supervised',
      risks: [{ level: 'high', action: 'deploy' }],
      complexitySignals: 3,
      previousFailures: 1,
      deterministicCoverage: true,
      hasIndependentReviewer: true,
      hasAdvisor: true,
      hasHuman: true,
      costCeilingUsd: 2,
    });
    expect(heavy.requiredLevels).toEqual(expect.arrayContaining([0, 2, 3, 4]));
    expect(heavy.humanRequired).toBe(true);
    expect(heavy.maxRepairRounds).toBeGreaterThanOrEqual(2);
  });

  it('defers adversarial review when the cost ceiling is too tight and risk is not high', () => {
    const tight = selectIndependentReviewPolicy({
      workKind: 'software',
      mode: 'full',
      policy: 'supervised',
      risks: [{ level: 'medium' }],
      complexitySignals: 2,
      deterministicCoverage: true,
      hasIndependentReviewer: true,
      hasAdvisor: true,
      hasHuman: false,
      costCeilingUsd: 0.2,
    });
    expect(tight.requiredLevels.includes(3)).toBe(false);
    expect(tight.requiredLevels).toContain(2);
  });

  it('attaches independent and adversarial review steps for complex software work', () => {
    const built = spec('Implement and test a secure auth refactor with architecture trade-offs, then deploy.');
    expect(built.independentReview).toBeTruthy();
    expect(built.independentReview!.requiredLevels.length).toBeGreaterThan(0);
    expect(built.independentReview!.baselineCriterionIds.length).toBeGreaterThan(0);
    expect(built.steps.some((step) => /independent review|adversarial|human review|self-review/i.test(step.title))).toBe(true);
    const implementer = built.steps.find((step) => step.executor === 'engineer_worktree')?.employeeId;
    const reviewers = built.steps.filter((step) => step.purpose === 'review' || step.purpose === 'advise');
    expect(reviewers.some((step) => step.employeeId && step.employeeId !== implementer)).toBe(true);
  });

  it('rejects vague criticism and records specific findings with repair then escalation', () => {
    expect(isVagueCriticism('looks bad')).toBe(true);
    expect(createReviewFinding({
      id: 'f1',
      now: '2026-11-14T00:00:00.000Z',
      severity: 'high',
      description: 'bad',
      recommendedAction: 'fix',
      reviewLevel: 3,
    }).ok).toBe(false);

    let built = spec('Implement and test Context Seed dependency management with a design review.');
    const created = createReviewFinding({
      id: 'f-real',
      now: '2026-11-14T01:00:00.000Z',
      severity: 'critical',
      blocking: true,
      location: 'packages/domain/src/contextSeeds/router.ts:88',
      description: 'Route still accepts traversal paths outside the authorised seed root.',
      recommendedAction: 'Reject traversal and add a regression test before apply.',
      reviewLevel: 3,
      evidence: [{ kind: 'review', ref: 'review-step', note: 'Reproduced with ../ escape.' }],
      reproduction: 'Pass sourcePath=../../etc/passwd to listContextSeeds.',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    built = recordReviewFinding(built, created.finding);
    expect(openBlockingFindings(built)).toHaveLength(1);

    const repaired = planFindingRepair(built, '2026-11-14T01:05:00.000Z');
    expect(repaired).toBeTruthy();
    expect(repaired!.state).toBe('repairing');
    expect(repaired!.independentReview!.repairAttempts).toBe(1);

    // Exhaust repairs
    let current = repaired!;
    for (let i = 0; i < 3; i += 1) {
      const again = createReviewFinding({
        id: `f-again-${i}`,
        now: `2026-11-14T01:1${i}:00.000Z`,
        severity: 'high',
        description: `Regression still present after repair attempt ${i}: traversal accepted.`,
        recommendedAction: 'Fix path canonicalisation.',
        reviewLevel: 3,
      });
      if (!again.ok) continue;
      current = recordReviewFinding(current, again.finding);
      const next = planFindingRepair(current, `2026-11-14T01:2${i}:00.000Z`);
      if (!next) break;
      current = next;
    }
    expect(shouldEscalateReview(current)).toBe(true);
  });

  it('parses FINDING lines from reviewer output and resolves false positives with notes', () => {
    const findings = parseFindingsFromReviewOutput(
      [
        'Looks fine overall.',
        'FINDING [high|blocking] auth.ts:12 — Missing constant-time compare on tokens — action: Use timingSafeEqual',
        'FINDING [info] notes — improve this',
      ].join('\n'),
      { idPrefix: 'WF', now: '2026-11-14T00:00:00.000Z', reviewLevel: 3, stepId: 's1' },
    );
    expect(findings).toHaveLength(1);
    expect(findings[0]!.blocking).toBe(true);

    let built = spec('Write a short status note.');
    built = recordReviewFinding(built, findings[0]!);
    const resolved = resolveReviewFinding(built, {
      findingId: findings[0]!.id,
      status: 'false_positive',
      actor: 'rev',
      now: '2026-11-14T02:00:00.000Z',
    });
    expect(resolved.ok).toBe(false);
    const ok = resolveReviewFinding(built, {
      findingId: findings[0]!.id,
      status: 'false_positive',
      note: 'Token compare is already constant-time in the shared crypto helper.',
      actor: 'rev',
      now: '2026-11-14T02:00:00.000Z',
    });
    expect(ok.ok).toBe(true);
  });

  it('guards immutable baseline verification criteria against silent weakening', () => {
    const built = spec('Implement and test a tiny helper in an isolated workspace.');
    expect(built.independentReview?.baselineCriterionIds.length).toBeGreaterThan(0);
    const weakened: WorkSpecification = {
      ...built,
      acceptanceCriteria: built.acceptanceCriteria.map((item) =>
        built.independentReview!.baselineCriterionIds.includes(item.id)
          ? {
            ...item,
            verification: {
              ...item.verification,
              method: 'reviewed',
              acceptedProducers: ['employee'],
              description: 'Trust the implementer.',
            },
          }
          : item),
    };
    const guard = guardBaselineCriteria(built, weakened);
    expect(guard.ok).toBe(false);

    const removed: WorkSpecification = {
      ...built,
      acceptanceCriteria: built.acceptanceCriteria.filter((item) => !built.independentReview!.baselineCriterionIds.includes(item.id)),
    };
    expect(guardBaselineCriteria(built, removed).ok).toBe(false);
  });

  it('keeps Advisor adversarial steps advisory-only in the plan', () => {
    const built = attachIndependentReview(spec('Plan only: choose between SQLite and library JSON for MCC storage.', { policy: 'plan_only', mode: 'full' }), {
      roster: ROSTER,
      newId: (prefix) => `${prefix}-x-${++seq}`,
      now: '2026-11-14T00:00:00.000Z',
    });
    const advisor = built.steps.find((step) => step.executor === 'advisor');
    if (advisor) {
      expect(advisor.actions.every((action) => action === 'advise' || action === 'analyse' || action === 'read' || action === 'research' || action === 'plan' || action === 'draft')).toBe(true);
      expect(advisor.actions.includes('apply_to_working_copy')).toBe(false);
    }
  });
});
