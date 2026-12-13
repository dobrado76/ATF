import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { assessOrganisation } from './assess.js';
import { formatMetacognitionBrief } from './brief.js';
import { appendAssessment, readMetacognitionStore, writeMetacognitionStore } from './records.js';
import type { MetacognitionInput } from './types.js';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

const NOW = '2026-11-14T19:00:00.000Z';

function baseInput(partial: Partial<MetacognitionInput> = {}): MetacognitionInput {
  return {
    organizationId: 'org-1',
    now: NOW,
    assessmentId: 'META_1',
    workSpecs: [],
    capabilityRuns: [],
    employees: [],
    assumptions: [],
    integrityFindings: [],
    knowledgeGaps: [],
    learningObservations: 0,
    learningLessons: [],
    attentionCritical: 0,
    attentionOpen: 0,
    modelOutcomes: [],
    ...partial,
  };
}

describe('organisational metacognition', () => {
  it('identifies missing capability evaluations rather than inventing competence from titles', () => {
    const assessment = assessOrganisation(baseInput({
      employees: [{ id: 'emp-1', title: 'Senior Researcher', status: 'active' }],
    }));
    expect(assessment.opaqueScoreForbidden).toBe(true);
    expect(assessment.unknowns.some((item) => /not yet evaluated/i.test(item.title))).toBe(true);
    expect(assessment.unknowns.some((item) => /Title alone is not competence/i.test(item.detail))).toBe(true);
  });

  it('flags unreliable employees from failed checks and work — not generic criticism', () => {
    const assessment = assessOrganisation(baseInput({
      employees: [{ id: 'emp-weak', title: 'Engineer Weak', status: 'active' }],
      capabilityRuns: [{
        id: 'run-1',
        startedAt: NOW,
        results: [
          { employeeId: 'emp-weak', outcome: 'failed', checkId: 'c1' },
          { employeeId: 'emp-weak', outcome: 'blocked', checkId: 'c2' },
        ],
      }],
      workSpecs: [
        { id: 'WS1', title: 'A', state: 'failed', outcome: 'failed', employeeId: 'emp-weak' },
        { id: 'WS2', title: 'B', state: 'failed', outcome: 'failed', employeeId: 'emp-weak' },
      ],
    }));
    const weak = assessment.weaknesses.find((item) => /should not yet be trusted|Do not yet trust/i.test(item.title));
    expect(weak).toBeTruthy();
    expect(weak!.evidenceRefs.some((ref) => ref.startsWith('capability-run:'))).toBe(true);
    expect(weak!.calibration).toBe('verified');
  });

  it('detects stale knowledge and critical assumptions as evidence-backed weaknesses', () => {
    const assessment = assessOrganisation(baseInput({
      integrityFindings: [{ id: 'ik-1', severity: 'critical', title: 'Stale seed' }],
      knowledgeGaps: [{ id: 'gap-1', title: 'Missing domain docs' }],
      assumptions: [{ id: 'ASSUM_1', statement: 'API stays free', status: 'unverified', impact: 'critical' }],
      learningLessons: [{ id: 'L1', statement: 'Always use model X', status: 'supported', sampleSize: 1, uncertainty: 'high' }],
    }));
    expect(assessment.weaknesses.some((item) => /integrity/i.test(item.title))).toBe(true);
    expect(assessment.weaknesses.some((item) => /knowledge gap/i.test(item.title))).toBe(true);
    expect(assessment.weaknesses.some((item) => /assumption/i.test(item.title))).toBe(true);
    expect(assessment.overconfidence.some((item) => /overconfidence/i.test(item.title))).toBe(true);
    expect(assessment.proposals.length).toBeGreaterThan(0);
    expect(assessment.advisorChallengeNotes.some((item) => /Challenge/i.test(item))).toBe(true);
  });

  it('persists assessments and formats a brief without an opaque score', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-meta-'));
    roots.push(root);
    const assessment = assessOrganisation(baseInput({
      workSpecs: [{ id: 'WS1', title: 'Done', state: 'delivered', outcome: 'verified' }],
      knownSoftwareLimitations: ['Session recovery for long research tasks is inadequate.'],
    }));
    expect(assessment.weaknesses.some((item) => /Session recovery/i.test(item.detail))).toBe(true);
    expect(assessment.proposals.some((item) => item.target === 'product_evolution')).toBe(true);

    let store = readMetacognitionStore(root, NOW);
    store = appendAssessment(store, assessment, NOW);
    writeMetacognitionStore(root, store);
    const reloaded = readMetacognitionStore(root, NOW);
    expect(reloaded.assessments).toHaveLength(1);
    const brief = formatMetacognitionBrief(reloaded.assessments[0]!);
    expect(brief).toMatch(/not consciousness/i);
    expect(brief).not.toMatch(/intelligence score:\s*\d/i);
  });
});
