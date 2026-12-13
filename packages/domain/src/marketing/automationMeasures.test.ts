import { describe, expect, it } from 'vitest';
import { addAutomationMeasures, EMPTY_AUTOMATION_MEASURES, estimateMinutesSaved } from './automationMeasures.js';

describe('automation measures', () => {
  it('does not invent a time-saved number without a baseline', () => {
    const next = addAutomationMeasures(EMPTY_AUTOMATION_MEASURES, {
      draftVariantsGenerated: 8,
      postsScheduledAutomatically: 4,
    });
    expect(next.estimatedMinutesSaved).toBeUndefined();
    expect(estimateMinutesSaved({ ...next, baselineMinutesPerPromotion: 12 })).toBe(144);
  });
});
