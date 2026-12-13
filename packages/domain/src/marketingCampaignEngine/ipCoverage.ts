import type { ChannelOpportunity, CoverageGap, MarketingChannelRecord } from '../channelIntelligence/types.js';
import type { CampaignEngineRun } from './types.js';

export type IpCoverageStatus = 'covered' | 'partial' | 'uncovered';

export type IpRecordSummary = {
  id: string;
  title: string;
  slug?: string;
  status?: string;
  classification?: string;
  tags?: string[];
  createdAt?: string;
  updatedAt?: string;
};

export type IpCampaignSummary = {
  id: string;
  title: string;
  ipId?: string;
  status?: string;
  channels?: string[];
  startsAt?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type IpPromotionSummary = {
  id: string;
  campaignId?: string;
  ipId?: string;
  channel?: string;
  status?: string;
  approvalState?: string;
  publishedAt?: string;
  scheduledAt?: string;
  updatedAt?: string;
};

export type IpProjectSummary = {
  id: string;
  ipId?: string;
  title?: string;
};

export type IpCoverageAssessment = {
  ipId: string;
  title: string;
  slug?: string;
  ipStatus?: string;
  classification?: string;
  coverageStatus: IpCoverageStatus;
  coveredChannels: string[];
  missingChannels: string[];
  activeCampaigns: Array<{ id: string; title: string; status: string; channels: string[] }>;
  activeProposals: Array<{ id: string; title: string; status: string; channels: string[]; contentItems: number }>;
  openOpportunities: number;
  lastActivityAt: string | null;
};

export type IpCoverageReport = {
  assessedAt: string;
  totalIps: number;
  summary: {
    covered: number;
    partial: number;
    uncovered: number;
  };
  baselineChannels: string[];
  assessments: IpCoverageAssessment[];
};

export type AssessIpCoverageInput = {
  ips: readonly IpRecordSummary[];
  channels?: readonly Pick<
    MarketingChannelRecord,
    'id' | 'title' | 'platform' | 'marketingChannel' | 'coverageStatus' | 'enabled' | 'projectIds' | 'lastReviewedAt' | 'updatedAt'
  >[];
  opportunities?: readonly Pick<ChannelOpportunity, 'id' | 'channelId' | 'status' | 'relevantIpIds' | 'updatedAt'>[];
  gaps?: readonly Pick<CoverageGap, 'id' | 'title' | 'topic' | 'relatedChannelIds'>[];
  campaigns?: readonly IpCampaignSummary[];
  promotions?: readonly IpPromotionSummary[];
  engineRuns?: readonly CampaignEngineRun[];
  projects?: readonly IpProjectSummary[];
  ipId?: string;
  now?: string;
};

function normaliseChannel(raw: string | undefined): string | null {
  if (!raw) return null;
  const clean = raw.trim().toLowerCase();
  return clean || null;
}

function channelKeyForRecord(
  channel: Pick<MarketingChannelRecord, 'id' | 'title' | 'platform' | 'marketingChannel'>,
): string {
  return (
    normaliseChannel(channel.marketingChannel) ??
    normaliseChannel(channel.platform) ??
    normaliseChannel(channel.title) ??
    channel.id.toLowerCase()
  );
}

function latestIso(dates: ReadonlyArray<string | undefined | null>): string | null {
  let latest: string | null = null;
  for (const d of dates) {
    if (!d || typeof d !== 'string') continue;
    const trimmed = d.trim();
    if (!trimmed) continue;
    if (!latest || trimmed > latest) latest = trimmed;
  }
  return latest;
}

const CLOSED_OPPORTUNITY_STATUSES = new Set(['dismissed', 'completed', 'expired']);
const INACTIVE_CAMPAIGN_STATUSES = new Set(['archived', 'cancelled']);
const INACTIVE_RUN_STATUSES = new Set(['cancelled']);

/**
 * Shared IP-coverage assessment mapper.
 * Evaluates each IP against configured channels, library campaigns/promotions,
 * and Marketing Campaign Engine runs/proposals. Read-only; never mutates state.
 */
export function assessIpCoverage(input: AssessIpCoverageInput): IpCoverageReport {
  const assessedAt = input.now ?? new Date().toISOString();
  const channels = input.channels ?? [];
  const opportunities = input.opportunities ?? [];
  const campaigns = input.campaigns ?? [];
  const promotions = input.promotions ?? [];
  const engineRuns = input.engineRuns ?? [];
  const projects = input.projects ?? [];

  const channelById = new Map(channels.map((ch) => [ch.id, ch]));

  // Build baseline channels from enabled non-declined channel intelligence records,
  // plus any channels already active across campaigns or engine runs so workspaces
  // without a populated Channel Intelligence registry still detect gaps between IPs.
  const baselineSet = new Set<string>();
  for (const ch of channels) {
    if (ch.enabled !== false && ch.coverageStatus !== 'declined') {
      baselineSet.add(channelKeyForRecord(ch));
    }
  }
  for (const camp of campaigns) {
    if (camp.status && INACTIVE_CAMPAIGN_STATUSES.has(camp.status)) continue;
    for (const ch of camp.channels ?? []) {
      const key = normaliseChannel(ch);
      if (key) baselineSet.add(key);
    }
  }
  for (const run of engineRuns) {
    if (INACTIVE_RUN_STATUSES.has(run.status)) continue;
    for (const ch of run.channelIds) {
      const mapped = channelById.get(ch);
      const key = mapped ? channelKeyForRecord(mapped) : normaliseChannel(ch);
      if (key) baselineSet.add(key);
    }
  }
  const baselineChannels = [...baselineSet].sort();

  const targetIps = input.ipId
    ? input.ips.filter((ip) => ip.id === input.ipId || ip.slug === input.ipId)
    : [...input.ips];

  const assessments: IpCoverageAssessment[] = targetIps.map((ip) => {
    const ipProjectIds = new Set(projects.filter((p) => p.ipId === ip.id).map((p) => p.id));

    const ipCampaigns = campaigns.filter(
      (c) => c.ipId === ip.id && !(c.status && INACTIVE_CAMPAIGN_STATUSES.has(c.status)),
    );
    const ipCampaignIds = new Set(ipCampaigns.map((c) => c.id));

    const ipPromotions = promotions.filter(
      (p) => p.ipId === ip.id || (p.campaignId && ipCampaignIds.has(p.campaignId)),
    );

    const ipRuns = engineRuns.filter(
      (r) => !INACTIVE_RUN_STATUSES.has(r.status) && r.ipIds.includes(ip.id),
    );

    const ipOpportunities = opportunities.filter((op) => op.relevantIpIds.includes(ip.id));
    const openOpportunities = ipOpportunities.filter((op) => !CLOSED_OPPORTUNITY_STATUSES.has(op.status));

    const coveredSet = new Set<string>();
    const activityDates: Array<string | undefined> = [];

    // 1. Active or completed library campaigns & non-rejected promotions
    for (const camp of ipCampaigns) {
      activityDates.push(camp.updatedAt, camp.startsAt, camp.createdAt);
      const isOperational = camp.status === 'active' || camp.status === 'completed';
      if (isOperational) {
        for (const ch of camp.channels ?? []) {
          const key = normaliseChannel(ch);
          if (key) coveredSet.add(key);
        }
      }
    }
    for (const promo of ipPromotions) {
      activityDates.push(promo.publishedAt, promo.updatedAt, promo.scheduledAt);
      if (promo.status === 'published' || promo.approvalState === 'approved') {
        const key = normaliseChannel(promo.channel);
        if (key) coveredSet.add(key);
      }
    }

    // 2. Marketing Campaign Engine runs with active/written/approved items
    for (const run of ipRuns) {
      activityDates.push(run.updatedAt, run.createdAt);
      const isActiveRun =
        run.status === 'in_progress' ||
        run.status === 'awaiting_publication_approvals' ||
        run.status === 'publishing' ||
        run.status === 'monitoring' ||
        run.status === 'completed';
      if (isActiveRun) {
        for (const item of run.contentPlan) {
          if (item.approvalState === 'rejected') continue;
          if (item.authoredBy === 'employee' || item.authoredBy === 'human' || item.approvalState === 'approved' || item.approvalState === 'pending_review') {
            const key = normaliseChannel(item.channelHint);
            if (key) coveredSet.add(key);
          }
        }
      }
    }

    // 3. Enabled active channels explicitly linked to this IP's projects
    for (const ch of channels) {
      if (ch.enabled === false) continue;
      const linked = ch.projectIds.some((pid) => ipProjectIds.has(pid));
      if (!linked) continue;
      activityDates.push(ch.lastReviewedAt, ch.updatedAt);
      if (ch.coverageStatus === 'active') {
        coveredSet.add(channelKeyForRecord(ch));
      }
    }

    // 4. Completed channel opportunities for this IP
    for (const op of ipOpportunities) {
      activityDates.push(op.updatedAt);
      if (op.status === 'completed' && op.channelId) {
        const ch = channelById.get(op.channelId);
        if (ch) coveredSet.add(channelKeyForRecord(ch));
      }
    }

    const coveredChannels = [...coveredSet].sort();

    // Missing/unaddressed channels: baseline channels not yet covered + channels of open opportunities
    const missingSet = new Set<string>();
    for (const ch of baselineChannels) {
      if (!coveredSet.has(ch)) missingSet.add(ch);
    }
    for (const op of openOpportunities) {
      if (op.channelId) {
        const ch = channelById.get(op.channelId);
        const key = ch ? channelKeyForRecord(ch) : normaliseChannel(op.channelId);
        if (key && !coveredSet.has(key)) missingSet.add(key);
      }
    }
    const missingChannels = [...missingSet].sort();

    const activeCampaigns = ipCampaigns.map((c) => ({
      id: c.id,
      title: c.title,
      status: c.status ?? 'planned',
      channels: [...new Set((c.channels ?? []).map((ch) => normaliseChannel(ch)).filter((ch): ch is string => Boolean(ch)))].sort(),
    }));

    const activeProposals = ipRuns.map((r) => ({
      id: r.id,
      title: r.title,
      status: r.status,
      channels: [...new Set(r.channelIds.map((ch) => normaliseChannel(ch)).filter((ch): ch is string => Boolean(ch)))].sort(),
      contentItems: r.contentPlan.length,
    }));

    let coverageStatus: IpCoverageStatus;
    if (coveredChannels.length === 0 && activeCampaigns.length === 0 && activeProposals.length === 0) {
      coverageStatus = 'uncovered';
    } else if (coveredChannels.length > 0 && missingChannels.length === 0) {
      coverageStatus = 'covered';
    } else {
      coverageStatus = 'partial';
    }

    return {
      ipId: ip.id,
      title: ip.title,
      ...(ip.slug ? { slug: ip.slug } : {}),
      ...(ip.status ? { ipStatus: ip.status } : {}),
      ...(ip.classification ? { classification: ip.classification } : {}),
      coverageStatus,
      coveredChannels,
      missingChannels,
      activeCampaigns,
      activeProposals,
      openOpportunities: openOpportunities.length,
      lastActivityAt: latestIso(activityDates),
    };
  });

  return {
    assessedAt,
    totalIps: assessments.length,
    summary: {
      covered: assessments.filter((a) => a.coverageStatus === 'covered').length,
      partial: assessments.filter((a) => a.coverageStatus === 'partial').length,
      uncovered: assessments.filter((a) => a.coverageStatus === 'uncovered').length,
    },
    baselineChannels,
    assessments,
  };
}
