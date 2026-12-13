import type { ChannelScore, ChannelScoringWeights, MarketingChannelRecord } from './types.js';
import { defaultScoringWeights } from './types.js';
import { assessParticipation } from './policy.js';

function clamp(n: number): number {
  return Math.min(100, Math.max(0, Math.round(n)));
}

export function scoreChannel(
  channel: MarketingChannelRecord,
  input: {
    topicKeywords?: string[];
    hasExistingContent?: boolean;
    historicalEngagement?: number;
    weights?: ChannelScoringWeights;
  } = {},
): ChannelScore {
  const weights = input.weights ?? defaultScoringWeights();
  const topics = channel.topics.map((t) => t.toLowerCase());
  const keywords = (input.topicKeywords ?? []).map((t) => t.toLowerCase()).filter(Boolean);
  const topicHits = keywords.filter((k) => topics.some((t) => t.includes(k) || k.includes(t))).length;
  const topicFit = keywords.length ? clamp((topicHits / keywords.length) * 100) : topics.length ? 40 : 15;

  const audienceRelevance = channel.audienceDescription ? 55 + Math.min(30, channel.audienceDescription.length / 8) : 35;
  const discussionQuality =
    channel.kind === 'community' || channel.kind === 'forum' || channel.kind === 'conversation' ? 65 : 45;
  const activity =
    channel.coverageStatus === 'active' ? 70 : channel.coverageStatus === 'monitored' ? 50 : channel.coverageStatus === 'unmonitored' ? 25 : 40;
  const accessibility =
    channel.integrationMethod === 'api' || channel.integrationMethod === 'rss'
      ? 70
      : channel.integrationMethod === 'manual' || channel.integrationMethod === 'research_link'
        ? 45
        : 20;

  const assessment = assessParticipation({
    rules: channel.rules,
    opportunity: {
      type: 'community_participation',
      valuableWithoutLink: true,
      discussionUrl: channel.url,
      potentialContribution: 'placeholder',
    },
    preferContributionWithoutLink: true,
  });
  const restrictionFit = assessment.ok
    ? channel.rules.linkPolicy === 'forbidden'
      ? 55
      : 75
    : 20;
  const effortInverse =
    channel.kind === 'owned_site' || channel.kind === 'newsletter' ? 80 : channel.kind === 'conversation' ? 50 : 60;
  const expectedValue = clamp((audienceRelevance + topicFit) / 2);
  const contentFit = input.hasExistingContent ? 70 : 40;
  const historicalPerformance =
    typeof input.historicalEngagement === 'number' ? clamp(input.historicalEngagement) : 30;
  const authenticityLikelihood = clamp(
    50 +
      (channel.rules.requiresDisclosure === true ? 10 : 0) +
      (channel.rules.linkPolicy === 'discouraged' || channel.rules.linkPolicy === 'restricted' ? 15 : 0) -
      (channel.rules.allowsSelfPromotion === true && channel.kind !== 'owned_site' ? 5 : 0),
  );

  const dims = {
    audienceRelevance: clamp(audienceRelevance),
    discussionQuality: clamp(discussionQuality),
    topicFit,
    activity: clamp(activity),
    accessibility: clamp(accessibility),
    restrictionFit: clamp(restrictionFit),
    effortInverse: clamp(effortInverse),
    expectedValue,
    contentFit: clamp(contentFit),
    historicalPerformance,
    authenticityLikelihood,
  };

  let weightSum = 0;
  let scoreSum = 0;
  for (const [key, value] of Object.entries(dims) as Array<[keyof typeof dims, number]>) {
    const w = weights[key] ?? 1;
    weightSum += w;
    scoreSum += value * w;
  }
  const total = weightSum > 0 ? clamp(scoreSum / weightSum) : 0;

  const uncertaintyNotes: string[] = [];
  if (!channel.audienceDescription) uncertaintyNotes.push('Audience description missing — relevance is approximate.');
  if (typeof input.historicalEngagement !== 'number') uncertaintyNotes.push('No historical engagement metrics available.');
  if (channel.rules.linkPolicy === 'unknown') uncertaintyNotes.push('Community link policy unknown — review before engaging.');
  if (!keywords.length) uncertaintyNotes.push('No topic keywords supplied — topic fit is baseline only.');

  const confidence: ChannelScore['confidence'] =
    uncertaintyNotes.length >= 3 ? 'low' : uncertaintyNotes.length >= 1 ? 'medium' : 'high';

  return { ...dims, total, confidence, uncertaintyNotes };
}

export function isLowHangingFruit(score: ChannelScore): boolean {
  return (
    score.total >= 55 &&
    score.effortInverse >= 55 &&
    score.authenticityLikelihood >= 55 &&
    score.topicFit >= 40 &&
    score.confidence !== 'low'
  );
}
