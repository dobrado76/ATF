import { describe, expect, it } from 'vitest';
import { OBSERVABILITY_TOOL_NAMES, executeObservabilityTool } from './observabilityTools.js';

describe('observability tools', () => {
  it('uses preparation verbs only', () => {
    for (const name of OBSERVABILITY_TOOL_NAMES) {
      expect(/^(list|get|analyse)/.test(name)).toBe(true);
      expect(/publish|send|approve|delete|deploy/i.test(name)).toBe(false);
    }
  });

  it('returns labelled caution on analyse', () => {
    const result = executeObservabilityTool({
      tool: 'analyseWorkflowFailure',
      args: { id: 'workspec:x' },
      view: {
        analyseWorkflowFailure: () => ({ summary: 'ok', findings: [] }),
      },
    });
    expect(result.ok).toBe(true);
    expect(String(result.output.caution)).toMatch(/hypothes/i);
  });
});
