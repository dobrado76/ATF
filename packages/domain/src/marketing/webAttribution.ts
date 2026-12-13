export type WebAttributionParameters = {
  source: string;
  medium: string;
  campaign: string;
  content?: string;
  term?: string;
};

export type WebAttributionPromotion = {
  promotionId: string;
  parameters: {
    source?: string;
    medium?: string;
    campaign?: string;
    content?: string;
    term?: string;
  };
};

function normalized(value: string | undefined): string {
  return value?.trim() ?? '';
}

export function matchWebAttribution(
  parameters: WebAttributionParameters,
  promotions: readonly WebAttributionPromotion[],
): {
  method: 'utm_exact';
  matchState: 'matched' | 'unmatched' | 'ambiguous';
  candidatePromotionIds: string[];
  promotionId?: string;
} {
  const required: Array<keyof WebAttributionParameters> = [
    'source',
    'medium',
    'campaign',
  ];
  const optional: Array<keyof WebAttributionParameters> = ['content', 'term'];
  const candidates = promotions
    .filter((promotion) =>
      required.every(
        (key) =>
          normalized(promotion.parameters[key]) === normalized(parameters[key]),
      ),
    )
    .filter((promotion) =>
      optional.every((key) => {
        const expected = normalized(parameters[key]);
        return (
          !expected || normalized(promotion.parameters[key]) === expected
        );
      }),
    )
    .map((promotion) => promotion.promotionId)
    .sort();
  if (candidates.length === 1) {
    return {
      method: 'utm_exact',
      matchState: 'matched',
      candidatePromotionIds: candidates,
      promotionId: candidates[0],
    };
  }
  return {
    method: 'utm_exact',
    matchState: candidates.length === 0 ? 'unmatched' : 'ambiguous',
    candidatePromotionIds: candidates,
  };
}
