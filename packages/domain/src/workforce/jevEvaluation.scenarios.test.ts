import { describe, expect, it } from 'vitest';
import { evaluateJevDecisionFit } from './jevDecision.js';

/**
 * Labelled decision-fit scenarios. Correct non-invocation is a success.
 * These do not claim JEV accuracy; they pin the MCC gate behaviour.
 */
const scenarios = [
  {
    id: 'trivial-lunch',
    expectCall: false,
    fit: {
      hasSemanticJudgment: false,
      evidenceReady: true,
      boundedAnswerSpace: true,
      hasFallbackPolicy: true,
      dataExportAuthorized: true,
      valueJustifiesCost: false,
      trivialOrAlreadyResolved: true,
    },
  },
  {
    id: 'exact-schema-check',
    expectCall: false,
    fit: {
      hasSemanticJudgment: true,
      evidenceReady: true,
      boundedAnswerSpace: true,
      hasFallbackPolicy: true,
      dataExportAuthorized: true,
      valueJustifiesCost: true,
      exactDeterministic: true,
    },
  },
  {
    id: 'open-ended-strategy-brainstorm',
    expectCall: false,
    fit: {
      hasSemanticJudgment: true,
      evidenceReady: false,
      boundedAnswerSpace: false,
      hasFallbackPolicy: true,
      dataExportAuthorized: true,
      valueJustifiesCost: true,
      openEnded: true,
    },
  },
  {
    id: 'incomplete-evidence-high-stakes',
    expectCall: false,
    fit: {
      hasSemanticJudgment: true,
      evidenceReady: false,
      boundedAnswerSpace: true,
      hasFallbackPolicy: true,
      dataExportAuthorized: true,
      valueJustifiesCost: true,
    },
  },
  {
    id: 'bounded-route-choice',
    expectCall: true,
    fit: {
      hasSemanticJudgment: true,
      evidenceReady: true,
      boundedAnswerSpace: true,
      hasFallbackPolicy: true,
      dataExportAuthorized: true,
      valueJustifiesCost: true,
    },
  },
  {
    id: 'repetitive-triage-score',
    expectCall: true,
    fit: {
      hasSemanticJudgment: true,
      evidenceReady: true,
      boundedAnswerSpace: true,
      hasFallbackPolicy: true,
      dataExportAuthorized: true,
      valueJustifiesCost: true,
    },
  },
] as const;

describe('jev evaluation scenarios', () => {
  for (const scenario of scenarios) {
    it(`${scenario.id}: ${scenario.expectCall ? 'may call' : 'must not call'} JEV`, () => {
      const result = evaluateJevDecisionFit(scenario.fit);
      expect(result.ok).toBe(scenario.expectCall);
    });
  }
});
