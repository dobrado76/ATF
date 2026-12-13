import { describe, expect, it } from 'vitest';
import {
  APPROVE_ENGINEERING_QA,
  DEFAULT_MAX_QA_ROUNDS,
  classifyEngineeringApprovalTier,
  decideQaGateOutcome,
  formatOwnerEscalationNote,
  getQaLoopStatus,
  hasRequireOwnerApprovalFlag,
  makeQaLoopEvidence,
  qaAutoMergedTasks,
  selectQaEngineer,
  withQaLoopEvidence,
} from './qaAutoApproval.js';

const objectiveFix = {
  title: 'Fix off-by-one in queue ordering',
  criteria: 'Queue order is stable and covered by assignmentQueue.test.ts.',
  files: ['apps/desktop/src/main/workforce/assignmentQueue.ts', 'apps/desktop/src/main/workforce/assignmentQueue.test.ts'],
  lineDelta: 25,
};

const highConfidenceObjectiveAssessment = {
  verifiability: 'objective_testable' as const,
  qaConfidence: 'high' as const,
  confidenceReason: 'Unit and regression tests ran and passed for every acceptance criterion.',
  verifiedCriteria: ['Queue order is stable (verified by assignmentQueue.test.ts)'],
  subjectiveOrUnverifiedCriteria: [],
};

describe('classifyEngineeringApprovalTier', () => {
  it('objectively testable bugfix work has no hard boundary reasons and objective_testable verifiability', () => {
    expect(classifyEngineeringApprovalTier(objectiveFix)).toEqual({
      tier: 'qa_autonomous',
      verifiability: 'objective_testable',
      categories: [],
      reasons: [],
    });
    expect(classifyEngineeringApprovalTier({
      title: 'Fix the Verify chip colour on phone',
      criteria: 'The chip uses the warning colour class when checks are pending.',
      files: ['apps/desktop/src/renderer/phone/PhoneEngineeringReview.tsx', 'apps/desktop/src/renderer/styles/app.css'],
      lineDelta: 40,
    })).toMatchObject({ tier: 'qa_autonomous', verifiability: 'objective_testable' });
  });

  it('flags qualitative/subjective visual/UX polish tasks on the verifiability axis', () => {
    const result = classifyEngineeringApprovalTier({
      title: 'Visual polish and better visual hierarchy on the Verify sheet',
      criteria: 'Make the card spacing look balanced and feel right on mobile.',
      files: ['apps/desktop/src/renderer/phone/PhoneEngineeringReview.tsx', 'apps/desktop/src/renderer/styles/app.css'],
      lineDelta: 35,
    });
    expect(result.tier).toBe('qa_autonomous');
    expect(result.verifiability).toBe('qualitative_subjective');
    expect(result.verifiabilityReason).toMatch(/qualitative\/subjective/i);
  });

  it.each([
    ['security / auth code', ['apps/desktop/src/main/installAuth.ts'], 'security_auth'],
    ['library access policy', ['apps/desktop/src/main/libraryAccessPolicy.ts'], 'security_auth'],
    ['credentials', ['apps/desktop/src/main/credentialStore.ts'], 'security_auth'],
    ['autonomy policies', ['packages/domain/src/workforce/dashboard/autonomy.ts'], 'autonomy_policy'],
    ['the QA approval policy itself', ['packages/domain/src/workforce/qaAutoApproval.ts'], 'autonomy_policy'],
    ['JSON schemas', ['packages/schemas/entities/task.schema.json'], 'schema_storage'],
    ['loadLibrary', ['packages/domain/src/library/loadLibrary.ts'], 'schema_storage'],
    ['initLibrary', ['packages/domain/src/library/initLibrary.ts'], 'schema_storage'],
    ['electron.vite.config', ['apps/desktop/electron.vite.config.ts'], 'build_packaging'],
    ['supervisor core', ['scripts/mmg-supervisor.ts'], 'build_packaging'],
    ['dependencies', ['package-lock.json'], 'build_packaging'],
    ['marketing publishing', ['apps/desktop/src/main/marketingPublishingService.ts'], 'external_actions'],
  ])('touching %s requires the owner', (_label, files, category) => {
    const result = classifyEngineeringApprovalTier({ ...objectiveFix, files: [...objectiveFix.files, ...files] });
    expect(result.tier).toBe('owner_required');
    expect(result.categories).toContain(category);
    expect(result.reasons.length).toBeGreaterThan(0);
    expect(result.reasons.join(' ')).toContain(files[0]!);
  });

  it('requires the owner for large cross-cutting diffs (files or lines, thresholds configurable)', () => {
    const many = Array.from({ length: 13 }, (_, i) => `apps/desktop/src/renderer/modules/x/File${i}.tsx`);
    const byFiles = classifyEngineeringApprovalTier({ ...objectiveFix, files: many });
    expect(byFiles.tier).toBe('owner_required');
    expect(byFiles.reasons[0]).toMatch(/13 files \(limit 12\)/);

    const byLines = classifyEngineeringApprovalTier({ ...objectiveFix, lineDelta: 601 });
    expect(byLines.tier).toBe('owner_required');
    expect(byLines.reasons[0]).toMatch(/601 changed lines \(limit 600\)/);

    expect(classifyEngineeringApprovalTier({ ...objectiveFix, files: many.slice(0, 12), lineDelta: 600 }).tier).toBe('qa_autonomous');
    expect(classifyEngineeringApprovalTier({ ...objectiveFix, files: many.slice(0, 4), thresholds: { maxFiles: 3 } }).tier).toBe('owner_required');
  });

  it('requires the owner for the explicit flag and after max QA rounds', () => {
    const flagged = classifyEngineeringApprovalTier({ ...objectiveFix, explicitOwnerReview: true });
    expect(flagged.tier).toBe('owner_required');
    expect(flagged.reasons).toEqual(['Task is flagged require_owner_approval.']);

    expect(classifyEngineeringApprovalTier({ ...objectiveFix, qaFailedRounds: DEFAULT_MAX_QA_ROUNDS - 1 }).tier).toBe('qa_autonomous');
    const exhausted = classifyEngineeringApprovalTier({ ...objectiveFix, qaFailedRounds: DEFAULT_MAX_QA_ROUNDS });
    expect(exhausted.tier).toBe('owner_required');
    expect(exhausted.categories).toContain('qa_rounds_exceeded');
  });

  it('reads sensitive topics from the assignment text, not only paths', () => {
    const result = classifyEngineeringApprovalTier({ ...objectiveFix, title: 'Rotate stored credentials on login' });
    expect(result.tier).toBe('owner_required');
    expect(result.categories).toContain('security_auth');
  });

  it('detects the require_owner_approval flag from evidence or the criteria token', () => {
    expect(hasRequireOwnerApprovalFlag({ evidence: [{ kind: 'flag', ref: 'require_owner_approval' }] })).toBe(true);
    expect(hasRequireOwnerApprovalFlag({ criteria: 'Ship it. require_owner_approval' })).toBe(true);
    expect(hasRequireOwnerApprovalFlag({ title: 'Objective fix', criteria: 'Nothing special' })).toBe(false);
  });
});

describe('selectQaEngineer (standing authority gate)', () => {
  const positions = [
    { id: 'pos-eng', templateKey: 'software_engineer', status: 'active' },
    { id: 'pos-qa', templateKey: 'qa_engineer', status: 'active' },
  ];
  const units = [{ id: 'u-eng' }, { id: 'u-ops' }, { id: 'u-sub', parentUnitId: 'u-eng' }];
  const engineer = { id: 'e-eng', name: 'Sofia', status: 'active', positionId: 'pos-eng', unitId: 'u-eng' };
  const qa = (extra: Record<string, unknown> = {}) => ({ id: 'e-qa', name: 'Quade', status: 'active', positionId: 'pos-qa', unitId: 'u-eng', ...extra });

  it('is off unless the owner granted approve_engineering_qa', () => {
    const selected = selectQaEngineer({ employees: [engineer, qa()], positions, units }, 'e-eng');
    expect(selected?.qaEngineer.id).toBe('e-qa');
    expect(selected?.authorityGranted).toBe(false);
    expect(selected?.authorityNote).toContain(APPROVE_ENGINEERING_QA);
  });

  it('grants authority to a same-department QA Engineer by role, never by name', () => {
    const selected = selectQaEngineer({
      employees: [engineer, qa({ name: 'Someone Else', standingAuthority: [APPROVE_ENGINEERING_QA] })],
      positions,
      units,
    }, 'e-eng');
    expect(selected?.authorityGranted).toBe(true);
    expect(selected?.sameDepartment).toBe(true);
  });

  it('does not grant across departments, but a direct sub-team counts as the same department', () => {
    const other = selectQaEngineer({
      employees: [engineer, qa({ unitId: 'u-ops', standingAuthority: [APPROVE_ENGINEERING_QA] })],
      positions,
      units,
    }, 'e-eng');
    expect(other?.authorityGranted).toBe(false);
    expect(other?.authorityNote).toMatch(/not in the assignee's department/);

    const sub = selectQaEngineer({
      employees: [engineer, qa({ unitId: 'u-sub', standingAuthority: [APPROVE_ENGINEERING_QA] })],
      positions,
      units,
    }, 'e-eng');
    expect(sub?.authorityGranted).toBe(true);
  });

  it('prefers the authorised same-department QA Engineer and never picks the implementing engineer or inactive staff', () => {
    const selected = selectQaEngineer({
      employees: [
        engineer,
        qa({ id: 'qa-ops', unitId: 'u-ops', standingAuthority: [APPROVE_ENGINEERING_QA] }),
        qa({ id: 'qa-paused', status: 'paused', standingAuthority: [APPROVE_ENGINEERING_QA] }),
        qa({ id: 'qa-eng', standingAuthority: [APPROVE_ENGINEERING_QA] }),
      ],
      positions,
      units,
    }, 'e-eng');
    expect(selected?.qaEngineer.id).toBe('qa-eng');
    expect(selectQaEngineer({ employees: [engineer], positions, units }, 'e-eng')).toBeUndefined();
    expect(selectQaEngineer({ employees: [{ ...engineer, positionId: 'pos-qa' }], positions, units }, 'e-eng')).toBeUndefined();
  });
});

describe('decideQaGateOutcome (two-axis verifiability x confidence model)', () => {
  const autonomous = classifyEngineeringApprovalTier(objectiveFix);
  const riskySchema = classifyEngineeringApprovalTier({ ...objectiveFix, files: ['packages/schemas/entities/task.schema.json'] });
  const riskySecurity = classifyEngineeringApprovalTier({ ...objectiveFix, files: ['apps/desktop/src/main/installAuth.ts'] });
  const qualitativeTask = classifyEngineeringApprovalTier({
    title: 'UX polish for the Verify sheet',
    criteria: 'Card spacing and visual hierarchy look clean.',
    files: ['apps/desktop/src/renderer/phone/PhoneEngineeringReview.tsx'],
    lineDelta: 20,
  });

  it('QA fail with rounds left bounces to the engineer (even for qualitative tasks); the last round escalates to the owner', () => {
    expect(decideQaGateOutcome({ verdict: 'fail', tier: autonomous, authorityGranted: true, failedRoundsBefore: 0 }))
      .toMatchObject({ action: 'bounce', round: 1, maxRounds: 2 });
    expect(decideQaGateOutcome({ verdict: 'fail', tier: qualitativeTask, authorityGranted: true, failedRoundsBefore: 0 }))
      .toMatchObject({ action: 'bounce', round: 1, maxRounds: 2 });
    const last = decideQaGateOutcome({ verdict: 'fail', tier: autonomous, authorityGranted: true, failedRoundsBefore: 1 });
    expect(last.action).toBe('escalate_owner');
    expect(last.reasons[0]).toMatch(/after 2 verification round/);
    expect(decideQaGateOutcome({ verdict: 'fail', tier: autonomous, authorityGranted: true, failedRoundsBefore: 0, maxQaRounds: 3 }).action).toBe('bounce');
  });

  it('auto-merges ONLY when objective_testable + high QA confidence with test proof + authority + no hard boundary', () => {
    const auto = decideQaGateOutcome({
      verdict: 'pass',
      tier: autonomous,
      authorityGranted: true,
      failedRoundsBefore: 1,
      assessment: highConfidenceObjectiveAssessment,
    });
    expect(auto).toMatchObject({
      action: 'auto_merge',
      tier: 'qa_autonomous',
      verifiability: 'objective_testable',
      qaConfidence: 'high',
    });

    const noAuthority = decideQaGateOutcome({
      verdict: 'pass',
      tier: autonomous,
      authorityGranted: false,
      authorityNote: 'Quade has not been granted approve_engineering_qa.',
      failedRoundsBefore: 0,
      assessment: highConfidenceObjectiveAssessment,
    });
    expect(noAuthority).toMatchObject({ action: 'owner_review' });
    expect(noAuthority.reasons[0]).toContain('approve_engineering_qa');
  });

  it('escalates visual/UX polish (qualitative_subjective) and mixed tasks with both verified & subjective lists', () => {
    const uxPolish = decideQaGateOutcome({
      verdict: 'pass',
      tier: qualitativeTask,
      authorityGranted: true,
      failedRoundsBefore: 0,
      assessment: {
        verifiability: 'qualitative_subjective',
        qaConfidence: 'medium',
        confidenceReason: 'Automated checks pass but visual balance requires Owner eyes.',
        verifiedCriteria: ['Desktop typecheck passed', 'PhoneEngineeringReview renders without errors'],
        subjectiveOrUnverifiedCriteria: ['Card spacing and visual hierarchy feel balanced on mobile'],
      },
    });
    expect(uxPolish.action).toBe('owner_review');
    if (uxPolish.action === 'owner_review') {
      expect(uxPolish.verifiability).toBe('qualitative_subjective');
      expect(uxPolish.verifiedCriteria).toEqual(['Desktop typecheck passed', 'PhoneEngineeringReview renders without errors']);
      expect(uxPolish.subjectiveOrUnverifiedCriteria).toEqual(['Card spacing and visual hierarchy feel balanced on mobile']);
    }

    const mixed = decideQaGateOutcome({
      verdict: 'pass',
      tier: autonomous,
      authorityGranted: true,
      failedRoundsBefore: 0,
      assessment: {
        verifiability: 'mixed',
        qaConfidence: 'high',
        verifiedCriteria: ['Queue ordering bug fixed (assignmentQueue.test.ts passed)'],
        subjectiveOrUnverifiedCriteria: ['Updated empty-state copy tone matches product voice'],
      },
    });
    expect(mixed.action).toBe('owner_review');
    if (mixed.action === 'owner_review') {
      expect(mixed.verifiability).toBe('mixed');
      expect(mixed.qaConfidence).toBe('medium');
      expect(mixed.verifiedCriteria).toHaveLength(1);
      expect(mixed.subjectiveOrUnverifiedCriteria).toHaveLength(1);
    }
  });

  it('escalates when QA confidence is medium/low, omitted, or lacks concrete test/check proof', () => {
    const medium = decideQaGateOutcome({
      verdict: 'pass',
      tier: autonomous,
      authorityGranted: true,
      failedRoundsBefore: 0,
      assessment: {
        verifiability: 'objective_testable',
        qaConfidence: 'medium',
        confidenceReason: 'Could not run integration suite against live device.',
        verifiedCriteria: ['Unit tests passed'],
        subjectiveOrUnverifiedCriteria: ['End-to-end reconnect behaviour on physical phone'],
      },
    });
    expect(medium.action).toBe('owner_review');
    expect(medium.reasons.join(' ')).toMatch(/medium|Unverified/i);

    const noProof = decideQaGateOutcome({
      verdict: 'pass',
      tier: autonomous,
      authorityGranted: true,
      failedRoundsBefore: 0,
      assessment: {
        verifiability: 'objective_testable',
        qaConfidence: 'high',
        verifiedCriteria: [],
        subjectiveOrUnverifiedCriteria: [],
      },
    });
    expect(noProof.action).toBe('owner_review');
    expect(noProof.reasons.join(' ')).toMatch(/no concrete passing test\/check evidence/i);

    const omitted = decideQaGateOutcome({
      verdict: 'pass',
      tier: autonomous,
      authorityGranted: true,
      failedRoundsBefore: 0,
    });
    expect(omitted.action).toBe('owner_review');
  });

  it('always escalates hard security and schema boundaries to Owner even with objective_testable + high confidence', () => {
    const schema = decideQaGateOutcome({
      verdict: 'pass',
      tier: riskySchema,
      authorityGranted: true,
      failedRoundsBefore: 0,
      assessment: highConfidenceObjectiveAssessment,
    });
    expect(schema.action).toBe('owner_review');
    expect(schema.reasons.join(' ')).toMatch(/JSON schemas/);

    const security = decideQaGateOutcome({
      verdict: 'pass',
      tier: riskySecurity,
      authorityGranted: true,
      failedRoundsBefore: 0,
      assessment: highConfidenceObjectiveAssessment,
    });
    expect(security.action).toBe('owner_review');
    expect(security.reasons.join(' ')).toMatch(/security/i);
  });
});

describe('QA loop badge evidence & escalation split', () => {
  it('renders the owner-facing labels and round-trips verified vs subjective criteria', () => {
    const label = (state: 'verifying' | 'iterating' | 'auto_merged' | 'escalated', reasons?: string[]) =>
      getQaLoopStatus([makeQaLoopEvidence({ state, round: 1, maxRounds: 2, ...(reasons ? { reasons } : {}) })])?.label;
    expect(label('verifying')).toBe('QA verifying (round 1/2)');
    expect(label('iterating')).toBe('QA iterating (round 1/2)');
    expect(label('auto_merged')).toBe('QA auto-merged');
    expect(label('escalated', ['Touches JSON schemas: a.json.', 'Large change.'])).toBe('Escalated to Owner: Touches JSON schemas: a.json.');
    expect(getQaLoopStatus([{ kind: 'test', ref: 'x' }])).toBeNull();

    const splitEvidence = makeQaLoopEvidence({
      state: 'escalated',
      round: 1,
      maxRounds: 2,
      reasons: ['Requires Owner judgment: qualitative/subjective UX polish.'],
      verifiedCriteria: ['Desktop typecheck passed', 'Unit tests passed'],
      subjectiveOrUnverifiedCriteria: ['Spacing and visual hierarchy look balanced on mobile'],
    });
    const status = getQaLoopStatus([splitEvidence]);
    expect(status?.verifiedCriteria).toEqual(['Desktop typecheck passed', 'Unit tests passed']);
    expect(status?.subjectiveOrUnverifiedCriteria).toEqual([
      'Spacing and visual hierarchy look balanced on mobile',
      'Requires Owner judgment: qualitative/subjective UX polish.',
    ]);
    expect(formatOwnerEscalationNote({
      verifiedCriteria: ['Tests passed'],
      subjectiveOrUnverifiedCriteria: ['Visual balance'],
    })).toContain('Verified objectively by QA:');
  });

  it('keeps only the latest loop status and lists auto-merged work', () => {
    const first = withQaLoopEvidence([{ kind: 'test', ref: 'tsc' }], makeQaLoopEvidence({ state: 'iterating', round: 1, maxRounds: 2 }));
    const second = withQaLoopEvidence(first, makeQaLoopEvidence({ state: 'auto_merged', round: 2, maxRounds: 2 }));
    expect(second.filter((item) => item.kind === 'qa_loop')).toHaveLength(1);
    expect(second.some((item) => item.kind === 'test')).toBe(true);

    const tasks = [
      { id: 't1', assignment: { lifecycle: 'completed', assigneeEmployeeId: 'e1', evidence: second } },
      { id: 't2', assignment: { lifecycle: 'awaiting_review', assigneeEmployeeId: 'e1', evidence: second } },
      { id: 't3', assignment: { lifecycle: 'completed', assigneeEmployeeId: 'e2', evidence: second } },
    ];
    expect(qaAutoMergedTasks(tasks, 'e1').map((task) => task.id)).toEqual(['t1']);
    expect(qaAutoMergedTasks(tasks).map((task) => task.id)).toEqual(['t3', 't1']);
  });
});
