import { describe, expect, it } from 'vitest';
import { seedChannelCatalog } from './catalog.js';
import { assessParticipation, defaultRulesForPlatform } from './policy.js';
import { isLowHangingFruit, scoreChannel } from './scoring.js';
import {
  attachCampaignToOpportunity,
  createOpportunity,
  expireStaleOpportunities,
  opportunityFromNewsSignal,
  upsertOpportunityByFingerprint,
} from './opportunities.js';
import { detectCoverageGaps } from './gaps.js';
import { emptyChannelStore } from './store.js';

describe('channel intelligence', () => {
  it('seeds illustrative channels and scores with uncertainty', () => {
    const channels = seedChannelCatalog('2026-11-14T00:00:00.000Z');
    expect(channels.some((c) => c.platform === 'reddit')).toBe(true);
    const philosophy = channels.find((c) => c.id === 'CH_philosophy_forums')!;
    const score = scoreChannel(philosophy, { topicKeywords: ['agency', 'philosophy'] });
    expect(score.total).toBeGreaterThan(30);
    expect(score.uncertaintyNotes.length).toBeGreaterThan(0);
    expect(typeof isLowHangingFruit(score)).toBe('boolean');
  });

  it('does not invent ROI when evidence is sparse', () => {
    const bare = seedChannelCatalog('2026-11-14T00:00:00.000Z').find((c) => c.id === 'CH_reddit')!;
    const sparse = { ...bare, audienceDescription: undefined, topics: [] as string[] };
    const score = scoreChannel(sparse, {});
    expect(score.confidence).not.toBe('high');
    expect(score.uncertaintyNotes.some((n) => /historical|audience|topic/i.test(n))).toBe(true);
  });

  it('blocks self-promotion where forbidden and prefers substance without links', () => {
    const rules = defaultRulesForPlatform('philosophy');
    const assessment = assessParticipation({
      rules: { ...rules, allowsSelfPromotion: false, linkPolicy: 'forbidden' },
      opportunity: {
        type: 'content_distribution',
        valuableWithoutLink: false,
        potentialContribution: '',
      },
      preferContributionWithoutLink: true,
    });
    expect(assessment.ok).toBe(false);
    expect(assessment.blockers.length).toBeGreaterThan(0);

    const ok = assessParticipation({
      rules,
      opportunity: {
        type: 'community_participation',
        valuableWithoutLink: true,
        potentialContribution: 'A substantive argument about Functional Agency.',
        discussionUrl: 'https://example.com/thread',
      },
      preferContributionWithoutLink: true,
    });
    expect(ok.ok).toBe(true);
    expect(ok.recommendLink).toBe(false);
  });

  it('applies reddit-style promotional restrictions', () => {
    const rules = defaultRulesForPlatform('reddit');
    expect(rules.linkPolicy).toBe('restricted');
    expect(rules.requiresDisclosure).toBe(true);
    const promo = assessParticipation({
      rules: { ...rules, allowsSelfPromotion: false },
      opportunity: {
        type: 'content_distribution',
        valuableWithoutLink: false,
        potentialContribution: 'Buy our product',
      },
      preferContributionWithoutLink: true,
    });
    expect(promo.ok).toBe(false);
  });

  it('dedupes opportunities by fingerprint', () => {
    const now = '2026-11-14T12:00:00.000Z';
    const a = createOpportunity({
      id: '1',
      now,
      type: 'engagement_opportunity',
      title: 'Free will thread',
      topic: 'free will',
      summary: 'Ongoing discussion',
      discussionUrl: 'https://example.com/a',
    });
    const b = createOpportunity({
      id: '2',
      now,
      type: 'engagement_opportunity',
      title: 'Free will thread',
      topic: 'free will',
      summary: 'Ongoing discussion again',
      discussionUrl: 'https://example.com/a',
    });
    expect(upsertOpportunityByFingerprint([a], b)).toHaveLength(1);
  });

  it('detects verified vs inferred coverage gaps', () => {
    const now = '2026-11-14T12:00:00.000Z';
    const fromNews = opportunityFromNewsSignal({
      id: '3',
      now,
      newsItemId: 'NEWS_1',
      title: 'Community gap',
      coverageGap: true,
      url: 'https://example.com/news',
    });
    expect(fromNews.type).toBe('coverage_gap');

    const channels = seedChannelCatalog(now);
    const gaps = detectCoverageGaps({
      now,
      channels,
      opportunities: [fromNews],
      strategicTopics: ['free will', 'functional agency', 'obscure-unlisted-topic'],
    });
    expect(gaps.length).toBeGreaterThan(0);
    expect(gaps.some((g) => g.verified)).toBe(true);
    expect(gaps.some((g) => !g.verified && g.topic === 'obscure-unlisted-topic')).toBe(true);
  });

  it('expires stale discussions', () => {
    const now = '2026-11-14T12:00:00.000Z';
    const fresh = createOpportunity({
      id: 'fresh',
      now: '2026-11-01T00:00:00.000Z',
      type: 'community_participation',
      title: 'Still open',
      topic: 'agency',
      summary: 'Active',
      discussionUrl: 'https://example.com/fresh',
    });
    const stale = {
      ...createOpportunity({
        id: 'stale',
        now: '2026-10-01T00:00:00.000Z',
        type: 'community_participation',
        title: 'Old thread',
        topic: 'agency',
        summary: 'Cold',
        discussionUrl: 'https://example.com/stale',
      }),
      expiresAt: '2026-11-01T00:00:00.000Z',
    };
    const next = expireStaleOpportunities([fresh, stale], now);
    expect(next.find((op) => op.id === 'fresh')!.status).toBe('discovered');
    expect(next.find((op) => op.id === 'stale')!.status).toBe('expired');
  });

  it('links campaign conversion without publishing', () => {
    const now = '2026-11-14T12:00:00.000Z';
    const op = createOpportunity({
      id: 'op1',
      now,
      type: 'community_participation',
      title: 'Draft contribution',
      topic: 'meaningfulness',
      summary: 'Ready to draft',
      valuableWithoutLink: true,
    });
    const linked = attachCampaignToOpportunity(op, 'CAMP_demo', now);
    expect(linked.campaignId).toBe('CAMP_demo');
    expect(linked.status).toBe('drafting');
    expect(linked.history.some((h) => h.event === 'campaign_linked')).toBe(true);
  });

  it('manual workflow seeds empty store when requested without seed', () => {
    const store = emptyChannelStore('2026-11-14T00:00:00.000Z', false);
    expect(store.channels).toHaveLength(0);
    expect(store.opportunities).toHaveLength(0);
    expect(store.config.preferContributionWithoutLink).toBe(true);
  });

  it('topic matching alone is not automatic high priority', () => {
    const channel = seedChannelCatalog('2026-11-14T00:00:00.000Z').find((c) => c.id === 'CH_philosophy_forums')!;
    const keywordOnly = scoreChannel(
      { ...channel, audienceDescription: undefined, coverageStatus: 'unknown', rules: defaultRulesForPlatform() },
      { topicKeywords: ['philosophy'] },
    );
    expect(keywordOnly.total).toBeLessThan(90);
    expect(keywordOnly.uncertaintyNotes.length).toBeGreaterThan(0);
  });
});
