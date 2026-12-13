import type { ChannelOpportunity, CoverageGap, MarketingChannelRecord } from '../channelIntelligence/types.js';
import type { HitlActionAuthorisation } from '../hitl/types.js';
import type { NewsItem } from '../newsIntelligence/types.js';
import type { RankableSignal } from './opportunityRank.js';
import type { CampaignContentItem, CampaignEngineRun, ContentFormat } from './types.js';

/**
 * Integration contracts for the marketing loop. News Intelligence and Channel
 * Intelligence own their records; the Campaign Engine consumes them only as
 * signals built here. HITL owns approval; the engine submits only what
 * `campaignItemSubmission` allows, bound to `campaignItemMaterial`.
 */

export function newsItemSignal(item: NewsItem): RankableSignal | null {
  if (item.dismissed) return null;
  if (!item.relevance?.marketingCandidate && !item.relevance?.coverageGap) return null;
  return {
    id: `news:${item.id}`,
    title: item.title,
    kind: item.relevance?.coverageGap ? 'coverage_gap' : 'other',
    audienceRelevance: item.relevance?.score ?? 50,
    availableContent: 40,
    preparationEffortInverse: 55,
    expectedBenefit: 50,
    strategicAlignment: 55,
    evidenceQuality: 45,
    newsItemId: item.id,
    sourceRefs: [item.url ?? item.id],
  };
}

export function channelOpportunitySignal(op: ChannelOpportunity, channel?: MarketingChannelRecord): RankableSignal {
  const platform = channel?.marketingChannel ?? channel?.platform;
  return {
    ...(platform ? { platform: platform.toLowerCase() } : {}),
    summary: op.summary,
    ...(op.potentialContribution ? { potentialContribution: op.potentialContribution } : {}),
    ...(channel?.rules.linkPolicy ? { linkPolicy: channel.rules.linkPolicy } : {}),
    ...(op.discussionUrl ? { discussionUrl: op.discussionUrl } : {}),
    id: `channel-op:${op.id}`,
    title: op.title,
    kind: op.type === 'coverage_gap' ? 'coverage_gap' : 'community_engagement',
    audienceRelevance: op.priority,
    preparationEffortInverse: op.valuableWithoutLink ? 70 : 45,
    expectedBenefit: Math.min(90, op.priority),
    strategicAlignment: 60,
    evidenceQuality: op.evidence?.length ? 55 : 35,
    channelOpportunityId: op.id,
    sourceRefs: [`channel-op:${op.id}`, ...(op.discussionUrl ? [op.discussionUrl] : [])],
  };
}

export function coverageGapSignal(gap: CoverageGap): RankableSignal {
  return {
    id: `gap:${gap.id}`,
    title: gap.title,
    kind: 'coverage_gap',
    audienceRelevance: gap.verified ? 70 : 45,
    preparationEffortInverse: 40,
    expectedBenefit: 55,
    strategicAlignment: 65,
    evidenceQuality: gap.verified ? 60 : 35,
    sourceRefs: gap.evidence,
  };
}

export const HITL_ACTION_FOR_FORMAT: Partial<Record<ContentFormat, HitlActionAuthorisation['actionType']>> = {
  community_contribution: 'community_comment',
  forum_reply: 'public_reply',
  full_article: 'blog_publish',
  short_essay: 'blog_publish',
  research_summary: 'blog_publish',
  newsletter_digest: 'newsletter_send',
};

/** The exact payload a human approves. Any change after approval invalidates it. */
export function campaignItemMaterial(item: CampaignContentItem): {
  channel: string;
  format: ContentFormat;
  title: string;
  body: string;
} {
  return { channel: item.channelHint ?? 'other', format: item.format, title: item.title, body: item.body };
}

export type CampaignItemSubmission = {
  actionType: HitlActionAuthorisation['actionType'];
  targetSystem: string;
  connectorMode: NonNullable<HitlActionAuthorisation['connectorMode']>;
  material: ReturnType<typeof campaignItemMaterial>;
  preview: { title: string; body: string };
  subjectEntityId: string;
  subjectEntityType: 'marketing_engine_item';
  campaignId: string;
  destination: string;
};

export function campaignItemSubmission(
  run: CampaignEngineRun,
  item: CampaignContentItem,
): { ok: true; submission: CampaignItemSubmission } | { ok: false; reason: string } {
  if (item.hitlActionId && item.approvalState === 'pending_review') return { ok: false, reason: 'Already awaiting approval.' };
  if (item.approvalState === 'approved' || item.approvalState === 'rejected') {
    return { ok: false, reason: `Already ${item.approvalState}.` };
  }
  if (!item.authoredBy || item.authoredBy === 'template') {
    return { ok: false, reason: 'Still a scaffold. Write the content first.' };
  }
  const material = campaignItemMaterial(item);
  return {
    ok: true,
    submission: {
      actionType: HITL_ACTION_FOR_FORMAT[item.format] ?? 'public_post',
      targetSystem: material.channel,
      connectorMode: item.connectorMode ?? 'manual_assisted',
      material,
      preview: { title: item.title, body: item.body },
      subjectEntityId: item.id,
      subjectEntityType: 'marketing_engine_item',
      campaignId: run.id,
      destination: material.channel,
    },
  };
}
