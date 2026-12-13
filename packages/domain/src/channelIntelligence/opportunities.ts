import { createHash } from 'node:crypto';
import type { ChannelOpportunity, OpportunityType } from './types.js';

export function opportunityFingerprint(input: {
  type: OpportunityType;
  discussionUrl?: string;
  title: string;
  channelId?: string;
  newsItemId?: string;
}): string {
  const raw = [
    input.type,
    input.channelId ?? '',
    input.discussionUrl ?? '',
    input.newsItemId ?? '',
    input.title.trim().toLowerCase(),
  ].join('|');
  return createHash('sha256').update(raw, 'utf8').digest('hex');
}

export function createOpportunity(input: {
  id: string;
  now: string;
  type: OpportunityType;
  title: string;
  topic: string;
  summary: string;
  channelId?: string;
  discussionUrl?: string;
  audience?: string;
  evidence?: string[];
  potentialContribution?: string;
  valuableWithoutLink?: boolean;
  engagementMethod?: ChannelOpportunity['engagementMethod'];
  promotionalRestrictions?: string;
  newsItemId?: string;
  priority?: number;
}): ChannelOpportunity {
  const fingerprint = opportunityFingerprint(input);
  return {
    id: input.id,
    ...(input.channelId ? { channelId: input.channelId } : {}),
    type: input.type,
    status: 'discovered',
    title: input.title,
    topic: input.topic,
    summary: input.summary,
    ...(input.discussionUrl ? { discussionUrl: input.discussionUrl } : {}),
    ...(input.audience ? { audience: input.audience } : {}),
    evidence: input.evidence ?? [],
    ...(input.potentialContribution ? { potentialContribution: input.potentialContribution } : {}),
    valuableWithoutLink: input.valuableWithoutLink !== false,
    ...(input.engagementMethod ? { engagementMethod: input.engagementMethod } : {}),
    ...(input.promotionalRestrictions ? { promotionalRestrictions: input.promotionalRestrictions } : {}),
    relevantIpIds: [],
    priority: input.priority ?? 50,
    ...(input.newsItemId ? { newsItemId: input.newsItemId } : {}),
    fingerprint,
    createdAt: input.now,
    updatedAt: input.now,
    history: [{ at: input.now, event: 'discovered' }],
  };
}

export function upsertOpportunityByFingerprint(
  existing: ChannelOpportunity[],
  next: ChannelOpportunity,
): ChannelOpportunity[] {
  const prior = existing.find((row) => row.fingerprint === next.fingerprint);
  if (!prior) return [...existing, next];
  return existing.map((row) =>
    row.fingerprint === next.fingerprint
      ? {
          ...row,
          ...next,
          id: row.id,
          createdAt: row.createdAt,
          status: row.status === 'dismissed' || row.status === 'completed' ? row.status : row.status,
          history: [...row.history, { at: next.updatedAt, event: 'refreshed' }],
        }
      : row,
  );
}

/** Ingest a news marketing/coverage signal into an opportunity (no publish). */
export function opportunityFromNewsSignal(input: {
  id: string;
  now: string;
  newsItemId: string;
  title: string;
  summary?: string;
  url?: string;
  coverageGap?: boolean;
  marketingCandidate?: boolean;
}): ChannelOpportunity {
  const type: OpportunityType = input.coverageGap ? 'coverage_gap' : 'engagement_opportunity';
  return createOpportunity({
    id: input.id,
    now: input.now,
    type,
    title: input.title,
    topic: input.coverageGap ? 'coverage gap' : 'marketing signal',
    summary: input.summary || input.title,
    discussionUrl: input.url,
    evidence: [`news:${input.newsItemId}`],
    potentialContribution: 'Assess whether a substantive contribution (without promotional spam) is warranted.',
    valuableWithoutLink: true,
    engagementMethod: 'discuss',
    promotionalRestrictions: 'Do not auto-link. HITL required for any public post.',
    newsItemId: input.newsItemId,
    priority: input.coverageGap ? 65 : 55,
  });
}

/** Mark opportunities past expiresAt as expired (idempotent). */
export function expireStaleOpportunities(
  opportunities: ChannelOpportunity[],
  now: string,
): ChannelOpportunity[] {
  const nowMs = Date.parse(now);
  if (Number.isNaN(nowMs)) return opportunities;
  return opportunities.map((op) => {
    if (!op.expiresAt || ['dismissed', 'completed', 'expired'].includes(op.status)) return op;
    const expiresMs = Date.parse(op.expiresAt);
    if (Number.isNaN(expiresMs) || expiresMs > nowMs) return op;
    return {
      ...op,
      status: 'expired' as const,
      updatedAt: now,
      history: [...op.history, { at: now, event: 'expired', note: 'Discussion freshness window closed' }],
    };
  });
}

/** Attach a campaign proposal id — still does not publish. */
export function attachCampaignToOpportunity(
  opportunity: ChannelOpportunity,
  campaignId: string,
  now: string,
): ChannelOpportunity {
  return {
    ...opportunity,
    campaignId,
    status: opportunity.status === 'awaiting_hitl' ? opportunity.status : 'drafting',
    updatedAt: now,
    history: [...opportunity.history, { at: now, event: 'campaign_linked', note: campaignId }],
  };
}
