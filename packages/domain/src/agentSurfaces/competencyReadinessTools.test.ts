import { describe, expect, it } from 'vitest';
import {
  COMPETENCY_READINESS_TOOL_NAMES,
  executeCompetencyReadinessTool,
} from './competencyReadinessTools.js';

describe('competencyReadinessTools', () => {
  it('uses list/get/analyse preparation verbs', () => {
    for (const name of COMPETENCY_READINESS_TOOL_NAMES) {
      expect(/^(list|get|analyse)/.test(name)).toBe(true);
    }
  });

  it('analyses readiness via the view', () => {
    const result = executeCompetencyReadinessTool({
      tool: 'analyseMissionReadiness',
      args: { objective: 'Write a report' },
      view: {
        analyseMissionReadiness: (objective) => ({
          objective,
          classification: 'conditionally_ready',
        }),
      },
    });
    expect(result.ok).toBe(true);
    expect(result.output?.assessment).toMatchObject({ classification: 'conditionally_ready' });
  });
});
