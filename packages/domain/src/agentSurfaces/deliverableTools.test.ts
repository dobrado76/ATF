import { describe, expect, it } from 'vitest';
import { DELIVERABLE_TOOL_NAMES, executeDeliverableTool } from './deliverableTools.js';

describe('deliverable tools', () => {
  it('exposes only read/inspection verbs', () => {
    for (const name of DELIVERABLE_TOOL_NAMES) {
      expect(/^(list|get)/.test(name)).toBe(true);
      expect(/publish|send|approve|accept|delete|deploy/i.test(name)).toBe(false);
    }
  });

  it('summarizes without inventing acceptance', () => {
    const result = executeDeliverableTool({
      tool: 'getAccomplishmentSummary',
      view: {
        getAccomplishmentSummary: () => ({
          metrics: { accepted: 0, measured: true },
          accepted: [],
          caution: 'verified≠accepted',
        }),
      },
    });
    expect(result.ok).toBe(true);
    expect(result.output.caution).toMatch(/accepted/i);
  });
});
