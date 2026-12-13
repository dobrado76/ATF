import { createHash } from 'node:crypto';
import type { ChannelOpportunity, CoverageGap, MarketingChannelRecord } from './types.js';

/**
 * Compare strategic audiences/topics against active coverage.
 * Verified = channel exists and is unmonitored/declined with matching topics.
 * Inferred = topic interest with no matching channel at all.
 */
export function detectCoverageGaps(input: {
  now: string;
  channels: readonly MarketingChannelRecord[];
  opportunities: readonly ChannelOpportunity[];
  strategicTopics: readonly string[];
  strategicAudiences?: readonly string[];
}): CoverageGap[] {
  const gaps: CoverageGap[] = [];
  const topics = input.strategicTopics.map((t) => t.trim()).filter(Boolean);
  const audiences = input.strategicAudiences ?? [];

  for (const topic of topics) {
    const key = topic.toLowerCase();
    const matching = input.channels.filter((ch) =>
      ch.enabled && ch.topics.some((t) => t.toLowerCase().includes(key) || key.includes(t.toLowerCase())),
    );
    const active = matching.filter((ch) => ch.coverageStatus === 'active' || ch.coverageStatus === 'monitored');
    if (active.length === 0) {
      const verified = matching.length > 0;
      const id = `CGAP_${createHash('sha256').update(`topic:${key}`).digest('hex').slice(0, 12)}`;
      gaps.push({
        id,
        title: verified ? `Under-covered topic: ${topic}` : `Missing channel coverage: ${topic}`,
        audience: audiences[0] ?? 'Strategic audience',
        topic,
        verified,
        evidence: verified
          ? matching.map((ch) => `${ch.title} is ${ch.coverageStatus}`)
          : [`No enabled channel lists topic “${topic}”`],
        relatedChannelIds: matching.map((ch) => ch.id),
        relatedOpportunityIds: input.opportunities
          .filter((op) => op.topic.toLowerCase().includes(key) || op.type === 'coverage_gap')
          .map((op) => op.id)
          .slice(0, 8),
        createdAt: input.now,
      });
    }
  }

  for (const channel of input.channels.filter((ch) => ch.enabled && ch.coverageStatus === 'unmonitored')) {
    const id = `CGAP_${createHash('sha256').update(`channel:${channel.id}`).digest('hex').slice(0, 12)}`;
    if (gaps.some((g) => g.relatedChannelIds.includes(channel.id))) continue;
    gaps.push({
      id,
      title: `Unmonitored channel: ${channel.title}`,
      audience: channel.audienceDescription ?? 'Unknown audience',
      topic: channel.topics[0] ?? 'general',
      verified: true,
      evidence: [`${channel.title} is registered but unmonitored`],
      relatedChannelIds: [channel.id],
      relatedOpportunityIds: [],
      createdAt: input.now,
    });
  }

  return gaps;
}
