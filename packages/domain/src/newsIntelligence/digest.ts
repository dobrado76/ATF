import { createHash } from 'node:crypto';
import { primaryItems } from './dedupe.js';
import type { NewsDigest, NewsInterestProfile, NewsItem } from './types.js';

export type DigestWindow = '8h' | '12h' | '24h' | '7d' | 'all';

export function windowMs(window: DigestWindow): number | null {
  if (window === '8h') return 8 * 3_600_000;
  if (window === '12h') return 12 * 3_600_000;
  if (window === '24h') return 24 * 3_600_000;
  if (window === '7d') return 7 * 24 * 3_600_000;
  return null;
}

export function buildNewsDigest(input: {
  items: readonly NewsItem[];
  now: string;
  window: DigestWindow;
  profile?: NewsInterestProfile;
  limit?: number;
}): NewsDigest {
  const ms = windowMs(input.window);
  const nowMs = Date.parse(input.now) || Date.now();
  let pool = primaryItems(input.items).filter((item) => !item.dismissed);
  if (ms != null) {
    pool = pool.filter((item) => {
      const stamp = Date.parse(item.publishedAt ?? item.fetchedAt);
      return Number.isFinite(stamp) && nowMs - stamp <= ms;
    });
  }
  if (input.profile) {
    pool = pool.filter((item) => item.relevance?.profileIds?.includes(input.profile!.id) || (item.relevance?.score ?? 0) >= input.profile!.relevanceThreshold);
  }
  pool = pool
    .slice()
    .sort((a, b) => (b.relevance?.score ?? 0) - (a.relevance?.score ?? 0))
    .slice(0, input.limit ?? 12);

  const lines = [
    `# News digest (${input.window})`,
    '',
    input.profile ? `Profile: **${input.profile.title}**` : 'Profile: organisation interests',
    '',
  ];
  if (!pool.length) {
    lines.push('_No high-priority stories in this window._');
  }
  for (const item of pool) {
    lines.push(`## ${item.title}`);
    if (item.url) lines.push(`Source: ${item.url}`);
    if (item.summary) lines.push(item.summary.slice(0, 400));
    const why = item.relevance?.reasons?.slice(0, 3).join('; ') || 'Matched configured interests.';
    lines.push(`Why it matters: ${why}`);
    if (item.relevance?.uncertainty) lines.push(`Uncertainty: ${item.relevance.uncertainty}`);
    if (item.relevance?.marketingCandidate) lines.push('Follow-up: consider a marketing coverage brief (requires HITL to publish).');
    if (item.relevance?.researchCandidate) lines.push('Follow-up: consider a research task.');
    lines.push('');
  }

  const markdown = lines.join('\n');
  const id = `NDIG_${createHash('sha256').update(`${input.window}:${input.profile?.id ?? ''}:${pool.map((i) => i.id).join(',')}`).digest('hex').slice(0, 14)}`;
  return {
    id,
    title: `Digest ${input.window}${input.profile ? ` — ${input.profile.title}` : ''}`,
    createdAt: input.now,
    windowLabel: input.window,
    ...(input.profile ? { profileId: input.profile.id } : {}),
    itemIds: pool.map((item) => item.id),
    markdown,
  };
}

export type NewsActionProposal = {
  kind: 'attention' | 'research' | 'strategic_opportunity' | 'marketing_coverage' | 'product_evolution';
  itemId: string;
  title: string;
  reason: string;
};

/** Propose follow-ups — never authorises publication. */
export function proposeNewsActions(item: NewsItem): NewsActionProposal[] {
  const score = item.relevance?.score ?? 0;
  if (score < 18 || item.duplicateOfId) return [];
  const proposals: NewsActionProposal[] = [];
  if (score >= 30) {
    proposals.push({
      kind: 'attention',
      itemId: item.id,
      title: `Review: ${item.title}`,
      reason: item.relevance?.reasons?.[0] ?? 'High relevance score',
    });
  }
  if (item.relevance?.researchCandidate) {
    proposals.push({
      kind: 'research',
      itemId: item.id,
      title: `Research lead: ${item.title}`,
      reason: 'Marked as research candidate',
    });
  }
  if (item.relevance?.marketingCandidate) {
    proposals.push({
      kind: 'marketing_coverage',
      itemId: item.id,
      title: `Coverage opportunity: ${item.title}`,
      reason: item.relevance.coverageGap ? 'Possible coverage gap in community channels' : 'Marketing-relevant story',
    });
  }
  if (item.relevance?.strategicSignificance && item.relevance.strategicSignificance >= 20) {
    proposals.push({
      kind: 'strategic_opportunity',
      itemId: item.id,
      title: `Strategic signal: ${item.title}`,
      reason: 'Strategic significance from interest profile',
    });
  }
  return proposals.slice(0, 3);
}
