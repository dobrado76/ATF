import { describe, expect, it } from 'vitest';
import {
  buildQaVerificationPrompt,
  detectUiSurfaces,
  findActiveQaEngineer,
  formatQaRevisionFeedback,
  getQaEvidenceStatus,
  makeQaBypassEvidence,
  makeQaPassEvidence,
  parseQaVerdict,
  stripQaEvidence,
} from './qaGate';

describe('QA verification gate', () => {
  it('finds the active qa_engineer excluding the implementing engineer', () => {
    const snapshot = {
      positions: [
        { id: 'POS-SE', title: 'Software Engineer', templateKey: 'software_engineer', status: 'active' },
        { id: 'POS-QA', title: 'Quality Assurance Engineer', templateKey: 'qa_engineer', status: 'active' },
      ],
      employees: [
        { id: 'EMP-SE', name: 'Softeng', status: 'active', positionId: 'POS-SE' },
        { id: 'EMP-QA', name: 'Quade', status: 'active', positionId: 'POS-QA' },
      ],
    };

    const qa = findActiveQaEngineer(snapshot, 'EMP-SE');
    expect(qa?.id).toBe('EMP-QA');
    expect(qa?.name).toBe('Quade');
    // Independent QA: never assign QA to the same employee who implemented the task
    expect(findActiveQaEngineer(snapshot, 'EMP-QA')).toBeUndefined();
  });

  it('returns undefined when no active qa_engineer is staffed (enabling explicit bypass)', () => {
    const snapshot = {
      positions: [
        { id: 'POS-SE', title: 'Software Engineer', templateKey: 'software_engineer', status: 'active' },
        { id: 'POS-QA', title: 'Quality Assurance Engineer', templateKey: 'qa_engineer', status: 'active' },
      ],
      employees: [
        { id: 'EMP-SE', name: 'Softeng', status: 'active', positionId: 'POS-SE' },
        { id: 'EMP-QA', name: 'Quade', status: 'inactive', positionId: 'POS-QA' },
      ],
    };

    expect(findActiveQaEngineer(snapshot, 'EMP-SE')).toBeUndefined();
  });

  it('detects phone and desktop UI surfaces from changed files and includes them in the QA prompt', () => {
    const files = [
      'apps/desktop/src/renderer/phone/PhoneEngineeringReview.tsx',
      'apps/desktop/src/renderer/modules/workforce/ReviewDialog.tsx',
      'apps/desktop/src/main/workforce/workforceService.ts',
      'packages/domain/src/workforce/qaGate.test.ts',
    ];
    const surfaces = detectUiSurfaces(files);
    expect(surfaces.uiTouched).toBe(true);
    expect(surfaces.phoneSurfaces).toEqual(['PhoneEngineeringReview.tsx']);
    expect(surfaces.desktopSurfaces).toEqual(['workforce/ReviewDialog.tsx']);

    const prompt = buildQaVerificationPrompt({
      taskTitle: 'Wire QA gate',
      branch: 'wf/wire-qa-gate',
      acceptanceCriteria: 'Softeng -> Quade -> owner Approve',
      diffStat: '3 files changed',
      changedFiles: files,
      engineerSummary: 'Implemented QA gate.',
    });
    expect(prompt).toContain('READ-ONLY QA verification');
    expect(prompt).toContain('wf/wire-qa-gate');
    expect(prompt).toContain('Phone surfaces: PhoneEngineeringReview.tsx');
    expect(prompt).toContain('Desktop surfaces: workforce/ReviewDialog.tsx');
    expect(prompt).toContain('VERDICT: PASS');
    expect(prompt).toContain('VERIFIABILITY: objective_testable');
    expect(prompt).toContain('CONFIDENCE: high');
    expect(prompt).toContain('VERIFIED_CRITERIA:');
    expect(prompt).toContain('SUBJECTIVE_OR_UNVERIFIED_CRITERIA:');
  });

  it('parses PASS verdict with two-axis verifiability, confidence, and verified/subjective criteria lists', () => {
    const verdict = parseQaVerdict([
      'Checked diff, tests, and UI surfaces.',
      'VERDICT: PASS',
      'VERIFIABILITY: objective_testable',
      'CONFIDENCE: high — Desktop typecheck and qaGate.test.ts passed covering all criteria.',
      'SUMMARY: Verified phone and desktop Verify views hide in-QA tasks and show QA badge on pass.',
      'VERIFIED_CRITERIA:',
      '- Phone Verify hides in-QA tasks (verified by phoneEngineeringReviewPath.test.ts)',
      '- QA pass badge renders on awaiting_review (verified by qaGate.test.ts)',
      'SUBJECTIVE_OR_UNVERIFIED_CRITERIA:',
      '- None',
      'FINDINGS:',
      '- None',
    ].join('\n'));

    expect(verdict.outcome).toBe('pass');
    expect(verdict.verifiability).toBe('objective_testable');
    expect(verdict.confidence).toBe('high');
    expect(verdict.confidenceReason).toContain('qaGate.test.ts passed');
    expect(verdict.verifiedCriteria).toEqual([
      'Phone Verify hides in-QA tasks (verified by phoneEngineeringReviewPath.test.ts)',
      'QA pass badge renders on awaiting_review (verified by qaGate.test.ts)',
    ]);
    expect(verdict.subjectiveOrUnverifiedCriteria).toEqual([]);
    expect(verdict.summary).toContain('Verified phone and desktop Verify views');
    expect(verdict.findings).toEqual([]);

    const evidence = makeQaPassEvidence('EMP-QA', 'Quade', verdict.summary);
    expect(evidence.kind).toBe('qa');
    expect(evidence.independent).toBe(true);
    expect(getQaEvidenceStatus([evidence]).state).toBe('passed');
  });

  it('parses mixed/qualitative verdict with medium confidence and both criteria lists', () => {
    const verdict = parseQaVerdict([
      'VERDICT: PASS',
      'VERIFIABILITY: mixed',
      'CONFIDENCE: medium - Unit tests pass, but visual hierarchy needs Owner eyes.',
      'SUMMARY: Automated checks pass; layout polish needs Owner judgment.',
      'VERIFIED_CRITERIA:',
      '- Desktop typecheck passed',
      '- Card state transitions pass unit tests',
      'SUBJECTIVE_OR_UNVERIFIED_CRITERIA:',
      '- Visual hierarchy and spacing balance on mobile viewport',
      'FINDINGS:',
      '- None',
    ].join('\n'));

    expect(verdict.outcome).toBe('pass');
    expect(verdict.verifiability).toBe('mixed');
    expect(verdict.confidence).toBe('medium');
    expect(verdict.confidenceReason).toContain('visual hierarchy needs Owner eyes');
    expect(verdict.verifiedCriteria).toHaveLength(2);
    expect(verdict.subjectiveOrUnverifiedCriteria).toEqual([
      'Visual hierarchy and spacing balance on mobile viewport',
    ]);
  });

  it('parses FAIL verdict with concrete findings and formats revision feedback for Softeng', () => {
    const verdict = parseQaVerdict([
      '**VERDICT: FAIL**',
      'SUMMARY: Owner Verify still lists tasks while QA is running.',
      'FINDINGS:',
      '- PhoneEngineeringReview.tsx: extractPendingEngineeringReviews does not filter out qaReviewing task IDs.',
      '- workforceService.ts: requestChanges does not clear prior QA pass evidence.',
    ].join('\n'));

    expect(verdict.outcome).toBe('fail');
    expect(verdict.findings).toHaveLength(2);
    expect(verdict.findings[0]).toContain('PhoneEngineeringReview.tsx');

    const feedback = formatQaRevisionFeedback('Quade', verdict);
    expect(feedback).toContain('QA verification by Quade FAILED');
    expect(feedback).toContain('1. PhoneEngineeringReview.tsx');
    expect(feedback).toContain('2. workforceService.ts');
  });

  it('treats missing/ambiguous verdict as FAIL so unverified code cannot slip through', () => {
    const verdict = parseQaVerdict('Looks mostly fine, maybe check the button.');
    expect(verdict.outcome).toBe('fail');
    expect(verdict.findings.length).toBeGreaterThan(0);
  });

  it('clears prior QA evidence on revision/Suggest so the next ready cycle cannot skip QA', () => {
    const evidence = [
      { kind: 'test', ref: 'vitest', note: 'Passed in 2s.' },
      makeQaPassEvidence('EMP-QA', 'Quade', 'All good'),
      { kind: 'diff', ref: 'wf/test', note: '1 file changed' },
    ];
    expect(getQaEvidenceStatus(evidence).state).toBe('passed');

    const cleared = stripQaEvidence(evidence);
    expect(getQaEvidenceStatus(cleared).state).toBe('none');
    expect(cleared.map((e) => e.kind)).toEqual(['test', 'diff']);

    const bypassed = [makeQaBypassEvidence('No active QA Engineer staffed.')];
    expect(getQaEvidenceStatus(bypassed).state).toBe('bypassed');
  });
});
