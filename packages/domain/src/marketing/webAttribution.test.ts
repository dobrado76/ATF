import { describe, expect, it } from 'vitest';
import { matchWebAttribution } from './webAttribution.js';

const parameters = {
  source: 'linkedin',
  medium: 'social',
  campaign: 'launch',
  content: 'angle-a',
};

describe('provider-neutral web attribution', () => {
  it('matches a unique Promotion using exact UTM values', () => {
    expect(
      matchWebAttribution(parameters, [
        { promotionId: 'promotion-2', parameters: { ...parameters, content: 'angle-b' } },
        { promotionId: 'promotion-1', parameters },
      ]),
    ).toEqual({
      method: 'utm_exact',
      matchState: 'matched',
      candidatePromotionIds: ['promotion-1'],
      promotionId: 'promotion-1',
    });
  });

  it('reports ambiguous and unmatched joins without guessing', () => {
    const duplicates = [
      { promotionId: 'promotion-2', parameters },
      { promotionId: 'promotion-1', parameters },
    ];
    expect(matchWebAttribution(parameters, duplicates)).toMatchObject({
      matchState: 'ambiguous',
      candidatePromotionIds: ['promotion-1', 'promotion-2'],
    });
    expect(matchWebAttribution({ ...parameters, campaign: 'other' }, duplicates)).toEqual({
      method: 'utm_exact',
      matchState: 'unmatched',
      candidatePromotionIds: [],
    });
  });
});
