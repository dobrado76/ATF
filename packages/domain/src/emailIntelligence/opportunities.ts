import { createHash } from 'node:crypto';
import { createOpportunity, upsertOpportunityByFingerprint } from '../channelIntelligence/opportunities.js';
import { readChannelStore, upsertOpportunity, writeChannelStore } from '../channelIntelligence/store.js';
import { clusterIdFor } from '../newsIntelligence/dedupe.js';
import { readNewsStore } from '../newsIntelligence/store.js';
import type { EngagementCandidate, EngagementKind, SocialEvent } from './types.js';

function engagementFingerprint(parts: string[]): string {
  return createHash('sha256').update(parts.join('|'), 'utf8').digest('hex').slice(0, 24);
}

export function buildFollowBackProposal(input: {
  id: string;
  now: string;
  messageId: string;
  event: SocialEvent;
  alreadyFollowing?: boolean;
  relevanceNote: string;
}): EngagementCandidate {
  return {
    id: input.id,
    messageId: input.messageId,
    socialEventId: input.event.id,
    kind: 'follow_back',
    title: `Follow-back proposal: ${input.event.actorName} on ${input.event.platform}`,
    rationale: [
      input.relevanceNote,
      input.alreadyFollowing ? 'Already following — proposal records duplicate prevention.' : 'Not known to be followed yet.',
      'Manual / approval-queue only. No auto-follow. Unsupported APIs require manual completion.',
    ].join(' '),
    evidence: [`email:${input.messageId}`, `social:${input.event.id}`, ...(input.event.profileUrl ? [`url:${input.event.profileUrl}`] : [])],
    platform: input.event.platform,
    profileUrl: input.event.profileUrl,
    status: input.alreadyFollowing ? 'dismissed' : 'proposed',
    executedExternally: false,
    fingerprint: engagementFingerprint(['follow_back', input.event.platform, input.event.actorName, input.event.profileUrl ?? '']),
    createdAt: input.now,
    updatedAt: input.now,
  };
}

export function buildResearchEngagement(input: {
  id: string;
  now: string;
  messageId: string;
  event?: SocialEvent;
  title: string;
  articleUrl?: string;
  rationale: string;
  kind?: EngagementKind;
}): EngagementCandidate {
  return {
    id: input.id,
    messageId: input.messageId,
    socialEventId: input.event?.id,
    kind: input.kind ?? 'research_investigate',
    title: input.title,
    rationale: input.rationale,
    evidence: [
      `email:${input.messageId}`,
      ...(input.event ? [`social:${input.event.id}`] : []),
      ...(input.articleUrl ? [`url:${input.articleUrl}`] : []),
    ],
    platform: input.event?.platform,
    articleUrl: input.articleUrl,
    status: 'proposed',
    executedExternally: false,
    fingerprint: engagementFingerprint(['research', input.articleUrl ?? input.title, input.messageId]),
    createdAt: input.now,
    updatedAt: input.now,
  };
}

/** Propose a Channel Intelligence opportunity from email — Campaign Engine remains authority. */
export function proposeChannelOpportunityFromEmail(input: {
  libraryRoot: string;
  id: string;
  now: string;
  messageId: string;
  title: string;
  summary: string;
  topic: string;
  articleUrl?: string;
  engagementId?: string;
}): { opportunityId: string; created: boolean; duplicateNews: boolean } {
  let duplicateNews = false;
  try {
    const news = readNewsStore(input.libraryRoot, input.now);
    if (input.articleUrl) {
      const cluster = clusterIdFor({
        canonicalUrl: input.articleUrl,
        url: input.articleUrl,
        title: input.title,
        contentFingerprint: createHash('sha256').update(input.articleUrl).digest('hex'),
      });
      duplicateNews = news.items.some((item) => item.clusterId === cluster || item.canonicalUrl === input.articleUrl || item.url === input.articleUrl);
    }
  } catch {
    duplicateNews = false;
  }

  const opportunity = createOpportunity({
    id: input.id,
    now: input.now,
    type: 'engagement_opportunity',
    title: input.title,
    topic: input.topic,
    summary: [
      input.summary,
      `Source email:${input.messageId}.`,
      duplicateNews ? 'May already exist in AI News — verify before new research work.' : 'No exact news URL match found.',
      'HITL required for any public comment or post. Do not auto-promote.',
    ].join(' '),
    discussionUrl: input.articleUrl,
    evidence: [`email:${input.messageId}`, ...(input.engagementId ? [`engagement:${input.engagementId}`] : [])],
    potentialContribution: 'Assess whether a substantive, non-generic contribution is warranted.',
    valuableWithoutLink: true,
    engagementMethod: 'discuss',
    promotionalRestrictions: 'No promotional spam. Exact-content HITL required.',
    priority: duplicateNews ? 40 : 55,
  });

  const store = readChannelStore(input.libraryRoot, input.now);
  const before = store.opportunities.length;
  const merged = upsertOpportunityByFingerprint(store.opportunities, opportunity);
  const created = merged.length > before || !store.opportunities.some((o) => o.fingerprint === opportunity.fingerprint);
  writeChannelStore(
    input.libraryRoot,
    upsertOpportunity({ ...store, opportunities: merged }, opportunity, input.now),
  );
  return { opportunityId: opportunity.id, created, duplicateNews };
}
