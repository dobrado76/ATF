import { describe, expect, it } from 'vitest';
import {
  assertChannelProviderAllowed,
  channelConnectorPolicy,
  connectorModeFor,
} from '../marketing/connectorAccess.js';
import type { RankableSignal } from './opportunityRank.js';
import {
  inventoryCoversTopic,
  prepareTopOpportunities,
  recommendNextCampaign,
  recordItemResult,
  refreshProposal,
  syncItemsWithHitl,
  writeContentItem,
} from './topOpportunities.js';

const NOW = '2026-11-14T10:00:00.000Z';

const signals: RankableSignal[] = [
  {
    id: 'channel-op:reddit-1',
    title: 'Thread asking how meaning differs from happiness',
    kind: 'community_engagement',
    platform: 'reddit',
    audienceRelevance: 85,
    expectedBenefit: 75,
    preparationEffortInverse: 70,
    evidenceQuality: 60,
    summary: 'Members ask whether meaning research is distinct from wellbeing research.',
    potentialContribution: 'Explain the distinction with one cited study.',
    linkPolicy: 'restricted',
    discussionUrl: 'https://www.reddit.com/r/philosophy/comments/example',
    sourceRefs: ['channel-op:reddit-1'],
  },
  {
    id: 'gap:measurement',
    title: 'How meaningfulness is measured',
    kind: 'coverage_gap',
    audienceRelevance: 75,
    expectedBenefit: 60,
    strategicAlignment: 80,
    evidenceQuality: 55,
    sourceRefs: ['gap:measurement'],
  },
  {
    id: 'news:study',
    title: 'New longitudinal study on purpose and health',
    kind: 'other',
    audienceRelevance: 70,
    expectedBenefit: 55,
    newsItemId: 'N1',
    sourceRefs: ['https://news.example/study'],
  },
  {
    id: 'channel-op:dup',
    title: 'Thread asking how meaning differs from happiness',
    kind: 'community_engagement',
    platform: 'mastodon',
    audienceRelevance: 20,
    sourceRefs: ['channel-op:dup'],
  },
  { id: 'news:weak', title: 'Unrelated celebrity interview', audienceRelevance: 10, expectedBenefit: 10, sourceRefs: [] },
];

describe('connector access policy', () => {
  it('keeps Reddit to discovery and human posting', () => {
    const reddit = channelConnectorPolicy('reddit');
    expect(reddit.participation).toBe('manual_post');
    expect(reddit.discovery).toBe('authorised_api');
    expect(connectorModeFor('reddit', { apiConnected: true, platformApprovalConfirmed: true })).toBe('manual_assisted');
    expect(assertChannelProviderAllowed('reddit', 'buffer').ok).toBe(false);
    expect(assertChannelProviderAllowed('reddit', 'manual').ok).toBe(true);
  });

  it('does not assume LinkedIn API publishing', () => {
    expect(connectorModeFor('linkedin', { apiConnected: false })).toBe('manual_assisted');
    expect(connectorModeFor('linkedin', { apiConnected: true })).toBe('manual_assisted');
    expect(connectorModeFor('linkedin', { apiConnected: true, platformApprovalConfirmed: true })).toBe('api');
  });

  it('uses the Mastodon API only when connected and keeps the schedule in MCC', () => {
    expect(connectorModeFor('mastodon', { apiConnected: false })).toBe('manual_assisted');
    expect(connectorModeFor('mastodon', { apiConnected: true })).toBe('api');
    const mastodon = channelConnectorPolicy('mastodon');
    expect(mastodon.idempotentCreate).toBe(true);
    expect(mastodon.scheduling).toBe('mcc_local');
  });
});

describe('Cosner awareness brief', () => {
  it('prepares three distinct campaigns with channel-appropriate content', () => {
    const { runs, proposal } = prepareTopOpportunities({
      idPrefix: 'AWR',
      now: NOW,
      signals,
      channelAccess: { mastodon: { apiConnected: true } },
      existingContentTitles: ['A primer on purpose and health'],
    });
    expect(runs).toHaveLength(3);
    expect(proposal.opportunities.map((o) => o.title)).not.toContain('Unrelated celebrity interview');
    const titles = proposal.opportunities.map((o) => o.title);
    expect(new Set(titles).size).toBe(titles.length);

    const redditRun = runs.find((r) => r.focusSignalId === 'channel-op:reddit-1')!;
    const contribution = redditRun.contentPlan.find((c) => c.format === 'community_contribution')!;
    expect(contribution.channelHint).toBe('reddit');
    expect(contribution.connectorMode).toBe('manual_assisted');
    expect(contribution.body).toContain('No promotional link');

    const gapRun = runs.find((r) => r.focusSignalId === 'gap:measurement')!;
    expect(gapRun.contentPlan.some((c) => c.format === 'full_article')).toBe(true);
    expect(gapRun.contentPlan.find((c) => c.channelHint === 'linkedin')?.connectorMode).toBe('manual_assisted');
    expect(gapRun.contentPlan.find((c) => c.channelHint === 'mastodon')?.connectorMode).toBe('api');

    const newsRun = runs.find((r) => r.focusSignalId === 'news:study')!;
    expect(newsRun.contentPlan.some((c) => c.format === 'short_essay')).toBe(false);

    expect(proposal.awaitingApproval.every((row) => row.readiness === 'needs_writer')).toBe(true);
    expect(runs.flatMap((r) => r.contentPlan).every((c) => c.approvalState === 'draft')).toBe(true);
    expect(proposal.summary).toContain('3 opportunities');
  });

  it('skips opportunities already driving a run', () => {
    const { runs } = prepareTopOpportunities({
      idPrefix: 'AWR2',
      now: NOW,
      signals,
      excludeSignalIds: ['channel-op:reddit-1'],
    });
    expect(runs.map((r) => r.focusSignalId)).not.toContain('channel-op:reddit-1');
  });

  it('treats written items as ready for review and never as approved', () => {
    const { runs, proposal } = prepareTopOpportunities({ idPrefix: 'AWR3', now: NOW, signals, count: 1 });
    const run = runs[0]!;
    const target = run.contentPlan[0]!;
    const written = writeContentItem(run, target.id, { body: 'A considered reply.', authoredBy: 'employee' }, NOW);
    expect(written.ok).toBe(true);
    if (!written.ok) return;
    const refreshed = refreshProposal(proposal, [written.run]);
    const row = refreshed.awaitingApproval.find((r) => r.itemId === target.id)!;
    expect(row.readiness).toBe('ready_for_review');
    expect(row.body).toBe('A considered reply.');
    expect(written.run.contentPlan[0]!.approvalState).toBe('draft');
  });

  it('detects topics the library already covers', () => {
    expect(inventoryCoversTopic('New longitudinal study on purpose and health', ['Purpose and health: a review'])).toBe(true);
    expect(inventoryCoversTopic('How meaningfulness is measured', ['Purpose and health: a review'])).toBe(false);
  });
});

describe('HITL sync', () => {
  it('mirrors queue decisions and reopens revision requests for rewriting', () => {
    const { runs } = prepareTopOpportunities({ idPrefix: 'H', now: NOW, signals, count: 1 });
    const run = runs[0]!;
    const [first, second] = run.contentPlan;
    const queued = {
      ...run,
      contentPlan: run.contentPlan.map((c, i) => (i < 2 ? { ...c, hitlActionId: `HITL_${i}`, approvalState: 'pending_review' as const } : c)),
    };
    const states: Record<string, 'approved' | 'revision_requested'> = { HITL_0: 'approved', HITL_1: 'revision_requested' };
    const synced = syncItemsWithHitl(queued, (id) => states[id], NOW);
    expect(synced.changed).toBe(true);
    expect(synced.run.contentPlan.find((c) => c.id === first!.id)?.approvalState).toBe('approved');
    const reopened = synced.run.contentPlan.find((c) => c.id === second!.id)!;
    expect(reopened.approvalState).toBe('draft');
    expect(reopened.hitlActionId).toBeUndefined();
    expect(syncItemsWithHitl(synced.run, (id) => states[id], NOW).changed).toBe(false);
  });
});

describe('evidence-driven next campaign', () => {
  it('asks for results before judging', () => {
    const { runs } = prepareTopOpportunities({ idPrefix: 'R0', now: NOW, signals });
    const rec = recommendNextCampaign({ now: NOW, runs, signals });
    expect(rec.recommendation).toContain('No results recorded yet');
    expect(rec.confidence).toBe('low');
  });

  it('prefers the channel with measured engagement and an unused opportunity', () => {
    const { runs } = prepareTopOpportunities({ idPrefix: 'R1', now: NOW, signals, count: 2 });
    const reddit = runs.find((r) => r.focusSignalId === 'channel-op:reddit-1')!;
    const item = reddit.contentPlan.find((c) => c.channelHint === 'reddit')!;
    const withResult = recordItemResult(
      reddit,
      item.id,
      { publishedUrl: 'https://www.reddit.com/r/philosophy/comments/example/reply', interactions: { value: 14, availability: 'measured' } },
      NOW,
    );
    const rec = recommendNextCampaign({
      now: NOW,
      runs: runs.map((r) => (r.id === reddit.id ? withResult : r)),
      signals,
    });
    expect(rec.recommendation).toContain('Reddit');
    expect(rec.evidence[0]?.availability).toBe('measured');
    expect(rec.nextOpportunity?.title).toBeDefined();
    expect(runs.map((r) => r.focusSignalId)).not.toContain(undefined);
  });
});
