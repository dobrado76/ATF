import {
  channelConnectorPolicy,
  connectorModeFor,
  describeConnectorMode,
  type ConnectorAccessMode,
} from '../marketing/connectorAccess.js';
import { defaultProfileForFormat, pipelineForFormat } from './pipeline.js';
import { rankCampaignOpportunities, type RankableSignal } from './opportunityRank.js';
import { proposeCampaignStrategy } from './strategy.js';
import type {
  CampaignContentItem,
  CampaignEngineRun,
  CampaignItemResult,
  CampaignOpportunityRank,
  ContentFormat,
  MarketingOpportunityProposal,
  NextCampaignRecommendation,
  OpportunityProposalEntry,
} from './types.js';

export const AWARENESS_INSTRUCTION =
  'Review our current marketing coverage, recent news and relevant community discussions. Identify the three best opportunities to increase awareness of Meaningfulness and our research. Have Marketing prepare appropriate campaigns, including original content where beneficial. Bring me the publication-ready material for approval.';

export type ChannelAccess = Record<
  string,
  { apiConnected: boolean; platformApprovalConfirmed?: boolean; paidPlanAuthorized?: boolean }
>;

export type TopOpportunitiesInput = {
  idPrefix: string;
  now: string;
  instruction?: string;
  signals: readonly RankableSignal[];
  count?: number;
  channelAccess?: ChannelAccess;
  existingContentTitles?: readonly string[];
  /** Signals already driving an open run; skipped so the same opportunity is not promoted twice. */
  excludeSignalIds?: readonly string[];
  availableEmployees?: Array<{ employeeId: string; templateKey?: string; title?: string }>;
};

function normaliseTitle(title: string): string {
  return title.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function significantWords(title: string): Set<string> {
  return new Set(normaliseTitle(title).split(' ').filter((word) => word.length > 4));
}

/** True when the library already holds a piece on this topic, so new original content adds little. */
export function inventoryCoversTopic(title: string, existing: readonly string[]): boolean {
  const words = significantWords(title);
  if (words.size === 0) return false;
  return existing.some((other) => {
    const otherWords = significantWords(other);
    let shared = 0;
    for (const word of words) if (otherWords.has(word)) shared += 1;
    return shared >= Math.min(2, words.size);
  });
}

function item(input: {
  id: string;
  format: ContentFormat;
  title: string;
  body: string;
  channel: string;
  sources: string[];
  connectorMode: ConnectorAccessMode;
  valuableWithoutLink: boolean;
}): CampaignContentItem {
  return {
    id: input.id,
    format: input.format,
    editorialProfile: defaultProfileForFormat(input.format),
    title: input.title,
    body: input.body,
    channelHint: input.channel,
    stage: pipelineForFormat(input.format)[0]!,
    valuableWithoutLink: input.valuableWithoutLink,
    sources: input.sources,
    approvalState: 'draft',
    connectorMode: input.connectorMode,
    authoredBy: 'template',
  };
}

function modeFor(channel: string, access: ChannelAccess | undefined): ConnectorAccessMode {
  return connectorModeFor(channel, access?.[channel] ?? { apiConnected: false });
}

function scaffold(lines: Array<string | undefined | false>): string {
  return lines.filter(Boolean).join('\n');
}

/** Channel-appropriate content for one opportunity. Bodies are scaffolds for the Content Writer. */
export function contentForOpportunity(input: {
  runId: string;
  rank: CampaignOpportunityRank;
  signal?: RankableSignal;
  originalBeneficial: boolean;
  channelAccess?: ChannelAccess;
}): CampaignContentItem[] {
  const { runId, rank, signal } = input;
  const platform = (signal?.platform ?? '').toLowerCase() || 'community';
  const sources = rank.sourceRefs;
  const linkAllowed = signal?.linkPolicy === 'allowed';
  const items: CampaignContentItem[] = [];

  if (rank.kind === 'community_engagement') {
    items.push(
      item({
        id: `${runId}_contribution`,
        format: 'community_contribution',
        title: `Contribution: ${rank.title}`,
        body: scaffold([
          `Discussion: ${signal?.discussionUrl ?? 'see sources'}`,
          signal?.summary ? `What is being asked: ${signal.summary}` : undefined,
          signal?.potentialContribution ? `Angle: ${signal.potentialContribution}` : undefined,
          'Answer the question on its own terms first. Disclose MMG affiliation if research is mentioned.',
          linkAllowed ? 'A link is allowed by the community rules; include one only if it adds evidence.' : 'No promotional link. The reply must stand on its own.',
        ]),
        channel: platform,
        sources,
        connectorMode: modeFor(platform, input.channelAccess),
        valuableWithoutLink: true,
      }),
    );
  }

  if (input.originalBeneficial || rank.kind === 'coverage_gap') {
    items.push(
      item({
        id: `${runId}_article`,
        format: rank.kind === 'coverage_gap' ? 'full_article' : 'short_essay',
        title: `Original piece: ${rank.title}`,
        body: scaffold([
          `Purpose: fill the gap on "${rank.title}" with MMG's own position and research.`,
          signal?.summary ? `Context: ${signal.summary}` : undefined,
          'Cite only sources listed below. Do not invent findings or figures.',
        ]),
        channel: 'mmg_website',
        sources,
        connectorMode: modeFor('mmg_website', input.channelAccess),
        valuableWithoutLink: true,
      }),
    );
  }

  if (rank.kind !== 'community_engagement' || input.originalBeneficial) {
    items.push(
      item({
        id: `${runId}_linkedin`,
        format: 'linkedin_post',
        title: `LinkedIn: ${rank.title}`,
        body: scaffold([
          `One professional insight from "${rank.title}", written for LinkedIn rather than pasted from the article.`,
          signal?.summary ? `Starting point: ${signal.summary}` : undefined,
        ]),
        channel: 'linkedin',
        sources,
        connectorMode: modeFor('linkedin', input.channelAccess),
        valuableWithoutLink: true,
      }),
      item({
        id: `${runId}_mastodon`,
        format: 'social_thread',
        title: `Mastodon: ${rank.title}`,
        body: scaffold([
          `Short post on "${rank.title}" with plain-language framing and a content warning only if the topic needs one.`,
        ]),
        channel: 'mastodon',
        sources,
        connectorMode: modeFor('mastodon', input.channelAccess),
        valuableWithoutLink: true,
      }),
    );
  }
  return items;
}

function whyNow(rank: CampaignOpportunityRank, signal?: RankableSignal): string {
  if (rank.newsItemId) return 'Recent news item marked relevant to MMG research.';
  if (rank.kind === 'community_engagement') {
    return `Active discussion${signal?.platform ? ` on ${channelConnectorPolicy(signal.platform).label}` : ''} where a substantive contribution fits.`;
  }
  if (rank.kind === 'coverage_gap') return 'Coverage gap: audiences ask about this and MMG has no current piece.';
  return 'Ranked highly on relevance, effort and strategic fit.';
}

function benefitText(rank: CampaignOpportunityRank): string {
  const level = rank.expectedBenefit >= 70 ? 'High' : rank.expectedBenefit >= 50 ? 'Moderate' : 'Modest';
  return `${level} expected awareness benefit (${rank.expectedBenefit}/100, estimated from relevance and fit, not measured).`;
}

/**
 * Cosner's awareness brief: rank everything, take the best distinct
 * opportunities, prepare one campaign each and summarise what awaits approval.
 * Nothing here publishes or authorises publication.
 */
export function prepareTopOpportunities(input: TopOpportunitiesInput): {
  runs: CampaignEngineRun[];
  proposal: MarketingOpportunityProposal;
} {
  const count = Math.max(1, Math.min(input.count ?? 3, 5));
  const excluded = new Set(input.excludeSignalIds ?? []);
  const signalById = new Map(input.signals.map((signal) => [signal.id, signal]));
  const ranked = rankCampaignOpportunities(input.signals.filter((signal) => !excluded.has(signal.id)));

  const picks: CampaignOpportunityRank[] = [];
  const seenTitles = new Set<string>();
  for (const rank of ranked) {
    const key = normaliseTitle(rank.title);
    if (seenTitles.has(key)) continue;
    seenTitles.add(key);
    picks.push(rank);
    if (picks.length >= count) break;
  }

  const existing = input.existingContentTitles ?? [];
  const runs: CampaignEngineRun[] = [];
  const entries: OpportunityProposalEntry[] = [];

  picks.forEach((rank, index) => {
    const signal = rank.signalId ? signalById.get(rank.signalId) : undefined;
    const runId = `${input.idPrefix}_${index + 1}`;
    const { run } = proposeCampaignStrategy({
      id: runId,
      now: input.now,
      objective: `Increase awareness of Meaningfulness and MMG research: ${rank.title}`,
      theme: rank.title,
      signals: signal ? [signal] : [],
      availableEmployees: input.availableEmployees,
      existingContentTitles: [...existing],
    });
    const originalBeneficial = !inventoryCoversTopic(rank.title, existing);
    const contentPlan = contentForOpportunity({
      runId,
      rank,
      signal,
      originalBeneficial,
      channelAccess: input.channelAccess,
    });
    const focused: CampaignEngineRun = {
      ...run,
      ...(rank.signalId ? { focusSignalId: rank.signalId } : {}),
      contentPlan,
      rankedOpportunities: [rank],
      opportunityIds: [rank.id],
      channelIds: [...new Set(contentPlan.map((c) => c.channelHint ?? 'other'))],
      history: [
        ...run.history,
        { at: input.now, event: 'prepared_from_awareness_brief', note: `Rank ${index + 1} of ${picks.length}` },
      ],
    };
    runs.push(focused);

    const channels = [...new Set(contentPlan.map((c) => c.channelHint ?? 'other'))];
    entries.push({
      rank: index + 1,
      runId,
      title: rank.title,
      kind: rank.kind,
      score: rank.score,
      confidence: rank.confidence,
      whyNow: whyNow(rank, signal),
      recommendedChannels: channels.map((channel) => {
        const mode = contentPlan.find((c) => c.channelHint === channel)?.connectorMode ?? 'manual_assisted';
        return {
          channel,
          label: channelConnectorPolicy(channel).label,
          connectorMode: mode,
          shipping: describeConnectorMode(channel, mode),
        };
      }),
      content: contentPlan.map((c) => ({ itemId: c.id, format: c.format, title: c.title, channel: c.channelHint ?? 'other' })),
      expectedBenefit: benefitText(rank),
      uncertainty: rank.uncertaintyNotes,
    });
  });

  const proposal = buildProposal({
    id: `${input.idPrefix}_proposal`,
    now: input.now,
    instruction: input.instruction ?? AWARENESS_INSTRUCTION,
    runs,
    entries,
    rankedCount: ranked.length,
  });
  return { runs, proposal };
}

function buildProposal(input: {
  id: string;
  now: string;
  instruction: string;
  runs: readonly CampaignEngineRun[];
  entries: OpportunityProposalEntry[];
  rankedCount: number;
}): MarketingOpportunityProposal {
  const awaitingApproval = input.runs.flatMap((run) =>
    run.contentPlan
      .filter((c) => c.approvalState !== 'rejected')
      .map((c) => ({
        runId: run.id,
        itemId: c.id,
        channel: c.channelHint ?? 'other',
        connectorMode: c.connectorMode ?? 'manual_assisted',
        title: c.title,
        body: c.body,
        readiness: (c.authoredBy === 'template' || !c.authoredBy ? 'needs_writer' : 'ready_for_review') as
          | 'needs_writer'
          | 'ready_for_review',
      })),
  );
  const ready = awaitingApproval.filter((row) => row.readiness === 'ready_for_review').length;
  const manual = awaitingApproval.filter((row) => row.connectorMode !== 'api').length;
  const summary =
    input.entries.length === 0
      ? 'No ranked opportunities. Add channel opportunities, coverage gaps or relevant news first.'
      : [
          `${input.entries.length} opportunit${input.entries.length === 1 ? 'y' : 'ies'} chosen from ${input.rankedCount} ranked signal(s): ${input.entries.map((e) => `${e.rank}. ${e.title}`).join('; ')}.`,
          `${awaitingApproval.length} item(s) prepared; ${ready} written and ready for your review, ${awaitingApproval.length - ready} still need the Content Writer.`,
          `${manual} item(s) will be posted by a person after approval; the rest send through a connected API only after you approve the exact text.`,
        ].join(' ');
  return {
    id: input.id,
    createdAt: input.now,
    instruction: input.instruction,
    summary,
    opportunities: input.entries,
    awaitingApproval,
    measurementPlan: [
      { name: 'Approved items published (with URL)', availability: 'measured' },
      { name: 'Replies and interactions on the item', availability: 'estimated' },
      { name: 'Referral visits to MMG', availability: 'unavailable' },
    ],
    notes: [
      'Preparation only. Nothing is published until you approve each exact item.',
      'Reddit and community contributions are posted by a person; MCC never posts, comments or messages there.',
      'LinkedIn sends through the API only from a connected personal destination; otherwise it is a manual draft.',
    ],
  };
}

/** Re-derives the proposal from the current state of its runs (after writing or decisions). */
export function refreshProposal(
  proposal: MarketingOpportunityProposal,
  runs: readonly CampaignEngineRun[],
): MarketingOpportunityProposal {
  const runIds = new Set(proposal.opportunities.map((o) => o.runId));
  const current = runs.filter((run) => runIds.has(run.id));
  const rebuilt = buildProposal({
    id: proposal.id,
    now: proposal.createdAt,
    instruction: proposal.instruction,
    runs: current,
    entries: proposal.opportunities,
    rankedCount: proposal.opportunities.length,
  });
  return { ...rebuilt, summary: rebuilt.summary.replace(/from \d+ ranked signal\(s\)/, 'from the ranked signals') };
}

/** Content Writer output. Moves the item to internal review; it is still not approved. */
export function writeContentItem(
  run: CampaignEngineRun,
  itemId: string,
  draft: { title?: string; body: string; sources?: string[]; authoredBy: 'employee' | 'human' },
  now: string,
): { ok: true; run: CampaignEngineRun } | { ok: false; message: string } {
  const target = run.contentPlan.find((c) => c.id === itemId);
  if (!target) return { ok: false, message: 'Content item not found.' };
  if (target.approvalState === 'approved') {
    return { ok: false, message: 'Approved items cannot be rewritten. Reject or defer it first, then rewrite.' };
  }
  if (!draft.body.trim()) return { ok: false, message: 'Body required.' };
  return {
    ok: true,
    run: {
      ...run,
      contentPlan: run.contentPlan.map((c) =>
        c.id === itemId
          ? {
              ...c,
              ...(draft.title?.trim() ? { title: draft.title.trim() } : {}),
              body: draft.body.trim(),
              sources: draft.sources ?? c.sources,
              authoredBy: draft.authoredBy,
              stage: 'internal_review',
              approvalState: 'draft',
            }
          : c,
      ),
      updatedAt: now,
      history: [...run.history, { at: now, event: 'content_written', note: itemId }],
    },
  };
}

type HitlStateLike =
  | 'draft'
  | 'ready_for_review'
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'revision_requested'
  | 'deferred'
  | 'scheduled'
  | 'executing'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'expired';

/** Mirrors the HITL queue decision onto the plan. The HITL record stays the authority. */
export function syncItemsWithHitl(
  run: CampaignEngineRun,
  stateOf: (hitlActionId: string) => HitlStateLike | undefined,
  now: string,
): { run: CampaignEngineRun; changed: boolean } {
  let changed = false;
  const contentPlan = run.contentPlan.map((c): CampaignContentItem => {
    if (!c.hitlActionId) return c;
    const state = stateOf(c.hitlActionId);
    if (!state) return c;
    let next: CampaignContentItem = c;
    if (['approved', 'scheduled', 'executing', 'completed'].includes(state)) {
      if (c.approvalState !== 'approved') next = { ...c, approvalState: 'approved', stage: 'scheduled_or_published' };
    } else if (['rejected', 'cancelled', 'expired'].includes(state)) {
      if (c.approvalState !== 'rejected') next = { ...c, approvalState: 'rejected' };
    } else if (state === 'deferred') {
      if (c.approvalState !== 'deferred') next = { ...c, approvalState: 'deferred' };
    } else if (state === 'revision_requested') {
      const revised: CampaignContentItem = { ...c, approvalState: 'draft', stage: 'revision' };
      delete revised.hitlActionId;
      next = revised;
    }
    if (next !== c) changed = true;
    return next;
  });
  if (!changed) return { run, changed };
  return {
    run: { ...run, contentPlan, updatedAt: now, history: [...run.history, { at: now, event: 'hitl_synced' }] },
    changed,
  };
}

export function recordItemResult(
  run: CampaignEngineRun,
  itemId: string,
  result: Omit<CampaignItemResult, 'recordedAt'>,
  now: string,
): CampaignEngineRun {
  return {
    ...run,
    status: run.status === 'awaiting_publication_approvals' || run.status === 'publishing' ? 'monitoring' : run.status,
    contentPlan: run.contentPlan.map((c) =>
      c.id === itemId ? { ...c, stage: 'performance_evaluation', result: { ...result, recordedAt: now } } : c,
    ),
    updatedAt: now,
    history: [...run.history, { at: now, event: 'result_recorded', note: itemId }],
  };
}

/**
 * Evidence-driven next step: learn from recorded results (measured beats
 * estimated; unavailable is never counted) and pick the best unused opportunity.
 */
export function recommendNextCampaign(input: {
  now: string;
  runs: readonly CampaignEngineRun[];
  signals: readonly RankableSignal[];
}): NextCampaignRecommendation {
  const evidence: NextCampaignRecommendation['evidence'] = [];
  const channelScore = new Map<string, { measured: number; estimated: number }>();
  for (const run of input.runs) {
    for (const c of run.contentPlan) {
      if (!c.result) continue;
      const channel = c.channelHint ?? 'other';
      const totals = channelScore.get(channel) ?? { measured: 0, estimated: 0 };
      for (const metric of [c.result.interactions, c.result.referrals]) {
        if (!metric || metric.availability === 'unavailable') continue;
        totals[metric.availability] += metric.value;
      }
      channelScore.set(channel, totals);
      const interactions = c.result.interactions;
      evidence.push({
        runId: run.id,
        itemId: c.id,
        channel,
        observation: interactions
          ? `${interactions.value} interaction(s)${c.result.qualitative ? `; ${c.result.qualitative}` : ''}`
          : c.result.qualitative ?? 'Published; no interaction figure recorded.',
        availability: interactions?.availability ?? 'unavailable',
      });
    }
  }

  const used = new Set(input.runs.map((run) => run.focusSignalId).filter((id): id is string => Boolean(id)));
  const remaining = rankCampaignOpportunities(input.signals.filter((s) => !used.has(s.id)));
  const best = [...channelScore.entries()].sort(
    (a, b) => b[1].measured - a[1].measured || b[1].estimated - a[1].estimated,
  )[0];
  const measuredAny = evidence.some((e) => e.availability === 'measured');
  const signalById = new Map(input.signals.map((s) => [s.id, s]));
  const preferred = best
    ? remaining.find((r) => (signalById.get(r.signalId ?? '')?.platform ?? '').toLowerCase() === best[0]) ?? remaining[0]
    : remaining[0];

  const recommendation = !evidence.length
    ? 'No results recorded yet. Record the URL and any visible interactions after each approved item is posted before judging what worked.'
    : best && (best[1].measured > 0 || best[1].estimated > 0)
      ? `${channelConnectorPolicy(best[0]).label} produced the most ${measuredAny ? 'measured' : 'estimated'} engagement. Prefer it for the next campaign${preferred ? `: "${preferred.title}"` : ''}.`
      : 'Results recorded but no engagement figures yet. Keep the next campaign small and comparable.';

  return {
    createdAt: input.now,
    basedOnRunIds: [...new Set(evidence.map((e) => e.runId))],
    evidence,
    recommendation,
    ...(preferred
      ? {
          nextOpportunity: {
            title: preferred.title,
            score: preferred.score,
            reason: best && preferred.signalId && signalById.get(preferred.signalId)?.platform?.toLowerCase() === best[0]
              ? 'Highest-ranked unused opportunity on the best-performing channel.'
              : 'Highest-ranked unused opportunity.',
          },
        }
      : {}),
    confidence: measuredAny && evidence.length >= 3 ? 'medium' : 'low',
  };
}
