import { randomUUID } from 'node:crypto';
import {
  assessParticipation,
  attachCampaignToOpportunity,
  createOpportunity,
  detectCoverageGaps,
  expireStaleOpportunities,
  isLowHangingFruit,
  opportunityFromNewsSignal,
  readChannelStore,
  replaceGaps,
  scoreChannel,
  upsertChannel,
  upsertOpportunity,
  writeChannelStore,
  type ChannelOpportunity,
  type ChannelIntelligenceStore,
  type MarketingChannelRecord,
  type OpportunityStatus,
} from '@mmg/domain/channelIntelligence';
import { libraryService } from './libraryService.js';
import { libraryWatcher } from './watcher.js';
import { newsIntelligenceService } from './newsIntelligenceService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

function notify(reason: string): void {
  libraryWatcher.notifyMutation(reason);
}

export const channelIntelligenceService = {
  overview(): Result<{
    store: ChannelIntelligenceStore;
    prioritised: ChannelOpportunity[];
    lowHanging: Array<{ channelId: string; title: string; total: number }>;
    message: string;
  }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readChannelStore(root, now);
    const expired = expireStaleOpportunities(store.opportunities, now);
    if (expired.some((op, i) => op.status !== store.opportunities[i]?.status)) {
      store = { ...store, opportunities: expired, updatedAt: now };
      writeChannelStore(root, store);
    }
    const prioritised = store.opportunities
      .filter((op) => !['dismissed', 'completed', 'expired'].includes(op.status))
      .slice()
      .sort((a, b) => b.priority - a.priority || b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 40);
    const lowHanging = store.channels
      .filter((ch) => ch.enabled && ch.score && isLowHangingFruit(ch.score))
      .map((ch) => ({ channelId: ch.id, title: ch.title, total: ch.score!.total }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 12);
    return {
      ok: true,
      store,
      prioritised,
      lowHanging,
      message: `${store.channels.length} channel(s); ${prioritised.length} open opportunit(ies); ${store.gaps.length} gap(s).`,
    };
  },

  upsertChannel(input: Partial<MarketingChannelRecord> & { title: string }): Result<{ store: ChannelIntelligenceStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readChannelStore(root, now);
    const existing = input.id ? store.channels.find((c) => c.id === input.id) : undefined;
    const channel: MarketingChannelRecord = {
      id: existing?.id || input.id || newId('CH'),
      title: input.title.trim(),
      kind: input.kind ?? existing?.kind ?? 'community',
      platform: input.platform ?? existing?.platform,
      marketingChannel: input.marketingChannel ?? existing?.marketingChannel,
      url: input.url ?? existing?.url,
      parentId: input.parentId ?? existing?.parentId,
      topics: input.topics ?? existing?.topics ?? [],
      audienceDescription: input.audienceDescription ?? existing?.audienceDescription,
      objectiveIds: input.objectiveIds ?? existing?.objectiveIds ?? [],
      projectIds: input.projectIds ?? existing?.projectIds ?? [],
      coverageStatus: input.coverageStatus ?? existing?.coverageStatus ?? 'unmonitored',
      integrationMethod: input.integrationMethod ?? existing?.integrationMethod ?? 'research_link',
      rules: input.rules ?? existing?.rules ?? {
        allowsSelfPromotion: 'unknown',
        requiresDisclosure: 'unknown',
        linkPolicy: 'unknown',
      },
      provenance: input.provenance ?? existing?.provenance ?? ['manual'],
      lastReviewedAt: now,
      notes: input.notes ?? existing?.notes,
      enabled: input.enabled ?? existing?.enabled ?? true,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    channel.score = scoreChannel(channel, {
      topicKeywords: channel.topics,
      weights: store.config.scoringWeights,
    });
    store = upsertChannel(store, channel, now);
    writeChannelStore(root, store);
    notify('channel-upsert');
    return { ok: true, store, message: `Saved channel “${channel.title}”.` };
  },

  removeChannel(id: string): Result<{ store: ChannelIntelligenceStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readChannelStore(root, now);
    store = {
      ...store,
      channels: store.channels.filter((c) => c.id !== id),
      opportunities: store.opportunities.map((op) =>
        op.channelId === id ? { ...op, channelId: undefined, updatedAt: now } : op,
      ),
      updatedAt: now,
    };
    writeChannelStore(root, store);
    notify('channel-removed');
    return { ok: true, store, message: 'Channel removed.' };
  },

  rescore(topicKeywords?: string[]): Result<{ store: ChannelIntelligenceStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readChannelStore(root, now);
    store = {
      ...store,
      channels: store.channels.map((channel) => ({
        ...channel,
        score: scoreChannel(channel, {
          topicKeywords: topicKeywords?.length ? topicKeywords : channel.topics,
          weights: store.config.scoringWeights,
        }),
        updatedAt: now,
      })),
      updatedAt: now,
    };
    writeChannelStore(root, store);
    notify('channel-rescore');
    return { ok: true, store, message: 'Channels rescored.' };
  },

  analyseGaps(strategicTopics?: string[]): Result<{ store: ChannelIntelligenceStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readChannelStore(root, now);
    const topics =
      strategicTopics?.filter(Boolean) ??
      [...new Set(store.channels.flatMap((c) => c.topics))].slice(0, 20);
    const gaps = detectCoverageGaps({
      now,
      channels: store.channels,
      opportunities: store.opportunities,
      strategicTopics: topics.length ? topics : ['meaningfulness', 'functional agency', 'philosophy'],
    });
    store = replaceGaps(store, gaps, now);
    writeChannelStore(root, store);
    notify('channel-gaps');
    return { ok: true, store, message: `${gaps.length} coverage gap(s) identified.` };
  },

  upsertOpportunity(input: {
    id?: string;
    type: ChannelOpportunity['type'];
    title: string;
    topic: string;
    summary: string;
    channelId?: string;
    discussionUrl?: string;
    valuableWithoutLink?: boolean;
    engagementMethod?: ChannelOpportunity['engagementMethod'];
    priority?: number;
  }): Result<{ store: ChannelIntelligenceStore; opportunity: ChannelOpportunity; assessment: ReturnType<typeof assessParticipation>; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readChannelStore(root, now);
    const channel = input.channelId ? store.channels.find((c) => c.id === input.channelId) : undefined;
    const opportunity = createOpportunity({
      id: input.id || newId('COP'),
      now,
      type: input.type,
      title: input.title,
      topic: input.topic,
      summary: input.summary,
      channelId: input.channelId,
      discussionUrl: input.discussionUrl,
      valuableWithoutLink: input.valuableWithoutLink,
      engagementMethod: input.engagementMethod,
      priority: input.priority,
      promotionalRestrictions: channel?.rules.notes,
    });
    if (channel) {
      opportunity.score = scoreChannel(channel, {
        topicKeywords: [input.topic, ...channel.topics],
        weights: store.config.scoringWeights,
      });
      opportunity.priority = Math.max(opportunity.priority, opportunity.score.total);
    }
    const assessment = assessParticipation({
      rules: channel?.rules ?? {
        allowsSelfPromotion: 'unknown',
        requiresDisclosure: 'unknown',
        linkPolicy: 'unknown',
      },
      opportunity,
      preferContributionWithoutLink: store.config.preferContributionWithoutLink,
    });
    store = upsertOpportunity(store, opportunity, now);
    writeChannelStore(root, store);
    notify('channel-opportunity');
    return {
      ok: true,
      store,
      opportunity,
      assessment,
      message: assessment.ok
        ? 'Opportunity saved. Public posts still need HITL approval.'
        : `Opportunity saved with blockers: ${assessment.blockers.join(' ')}`,
    };
  },

  setOpportunityStatus(id: string, status: OpportunityStatus, note?: string): Result<{ store: ChannelIntelligenceStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readChannelStore(root, now);
    const current = store.opportunities.find((op) => op.id === id);
    if (!current) return { ok: false, message: 'Opportunity not found.' };
    const next: ChannelOpportunity = {
      ...current,
      status,
      updatedAt: now,
      history: [...current.history, { at: now, event: status, note }],
    };
    store = upsertOpportunity(store, next, now);
    writeChannelStore(root, store);
    notify('channel-opportunity-status');
    return { ok: true, store, message: `Marked ${status.replaceAll('_', ' ')}.` };
  },

  linkCampaign(id: string, campaignId: string): Result<{ store: ChannelIntelligenceStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readChannelStore(root, now);
    const current = store.opportunities.find((op) => op.id === id);
    if (!current) return { ok: false, message: 'Opportunity not found.' };
    if (!campaignId.trim()) return { ok: false, message: 'Campaign id required.' };
    const next = attachCampaignToOpportunity(current, campaignId.trim(), now);
    store = upsertOpportunity(store, next, now);
    writeChannelStore(root, store);
    notify('channel-campaign-link');
    return {
      ok: true,
      store,
      message: `Linked campaign ${campaignId.trim()}. Public posts still need HITL approval.`,
    };
  },

  ingestNewsSignals(): Result<{ store: ChannelIntelligenceStore; imported: number; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readChannelStore(root, now);
    if (!store.config.autoIngestNewsCoverageSignals) {
      return { ok: false, message: 'News coverage ingest is disabled in channel config.' };
    }
    const news = newsIntelligenceService.overview();
    if (!news.ok) return { ok: false, message: news.message };
    let imported = 0;
    for (const item of news.store.items) {
      if (!item.relevance?.marketingCandidate && !item.relevance?.coverageGap) continue;
      if (item.dismissed || item.duplicateOfId) continue;
      const opportunity = opportunityFromNewsSignal({
        id: newId('COP'),
        now,
        newsItemId: item.id,
        title: item.title,
        summary: item.summary,
        url: item.url,
        coverageGap: item.relevance.coverageGap,
        marketingCandidate: item.relevance.marketingCandidate,
      });
      if (store.opportunities.some((op) => op.fingerprint === opportunity.fingerprint)) continue;
      store = upsertOpportunity(store, opportunity, now);
      imported += 1;
    }
    writeChannelStore(root, store);
    notify('channel-news-ingest');
    return { ok: true, store, imported, message: `Imported ${imported} news coverage signal(s).` };
  },
};
