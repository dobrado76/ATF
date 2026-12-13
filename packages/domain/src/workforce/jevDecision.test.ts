import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  evaluateJevDecisionFit,
  parseJevHttpResponse,
  redactJevState,
  validateJevQuestions,
} from './jevDecision.js';
import { installJevDecisionSkill, JEV_SKILL_ID } from './jevInstall.js';
import { createDecisionRecord, listDecisionRecords } from './decisionRecords.js';
import { readSkillRecord } from './skills.js';

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('jev decision fit', () => {
  it('rejects trivial and incomplete gates without calling a provider', () => {
    const trivial = evaluateJevDecisionFit({
      hasSemanticJudgment: true,
      evidenceReady: true,
      boundedAnswerSpace: true,
      hasFallbackPolicy: true,
      dataExportAuthorized: true,
      valueJustifiesCost: true,
      trivialOrAlreadyResolved: true,
    });
    expect(trivial.ok).toBe(false);
    if (trivial.ok) return;
    expect(trivial.reasons.some((item) => /trivial/i.test(item))).toBe(true);

    const incomplete = evaluateJevDecisionFit({
      hasSemanticJudgment: false,
      evidenceReady: false,
      boundedAnswerSpace: true,
      hasFallbackPolicy: true,
      dataExportAuthorized: true,
      valueJustifiesCost: true,
    });
    expect(incomplete.ok).toBe(false);
  });

  it('accepts a fully specified bounded judgment', () => {
    expect(evaluateJevDecisionFit({
      hasSemanticJudgment: true,
      evidenceReady: true,
      boundedAnswerSpace: true,
      hasFallbackPolicy: true,
      dataExportAuthorized: true,
      valueJustifiesCost: true,
    }).ok).toBe(true);
  });

  it('validates choice and score shapes', () => {
    expect(validateJevQuestions({
      route: { type: 'choice', instructions: 'Pick', criteria: { a: 'A' } },
    }).ok).toBe(false);
    expect(validateJevQuestions({
      route: { type: 'choice', instructions: 'Pick', criteria: { a: 'A', b: 'B', defer: 'Defer' } },
      urgent: { type: 'noul', instructions: 'Urgent?' },
    }).ok).toBe(true);
  });

  it('redacts credential-like state and parses provider envelopes', () => {
    const redacted = redactJevState({ note: 'ok', api_key: 'sk_live_secret', text: 'Bearer abcdefghijklmnop' });
    expect(JSON.stringify(redacted)).not.toContain('sk_live_secret');
    const parsed = parseJevHttpResponse({
      code: 0,
      message: 'ok',
      data: {
        result: {
          answers: {
            urgent: { type: 'noul', noul: 0.91 },
          },
          elapsedMs: 12,
        },
        creditsUsed: 1,
      },
    }, 'typesafe/jev-1.14', 'abc');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.summary).toContain('urgent');
  });

  it('installs the canonical skill and writes decision records', () => {
    const libraryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-jev-'));
    roots.push(libraryRoot);
    installJevDecisionSkill(libraryRoot);
    expect(readSkillRecord(libraryRoot, JEV_SKILL_ID)?.id).toBe(JEV_SKILL_ID);
    createDecisionRecord({
      libraryRoot,
      id: 'dec-test',
      problem: 'Ship now or defer?',
      options: ['ship', 'defer'],
      criteria: ['risk', 'value'],
      recommendation: 'Defer until tests pass.',
      jevUsed: false,
      uncertainties: ['Load under peak traffic'],
    });
    expect(listDecisionRecords(libraryRoot)[0]?.recommendation).toContain('Defer');
  });
});
