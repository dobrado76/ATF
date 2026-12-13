import { createHash } from 'node:crypto';
import type { CampaignOpportunityRank } from './types.js';

export type RankableSignal = {
  id: string;
  title: string;
  kind?: CampaignOpportunityRank['kind'];
  audienceRelevance?: number;
  availableContent?: number;
  preparationEffortInverse?: number;
  distributionDifficultyInverse?: number;
  channelRestrictionFit?: number;
  expectedBenefit?: number;
  potentialReach?: number;
  historicEngagement?: number;
  strategicAlignment?: number;
  opportunityCostNote?: string;
  evidenceQuality?: number;
  sourceRefs?: string[];
  channelOpportunityId?: string;
  newsItemId?: string;
  /** Semantic channel where the discussion lives, e.g. `reddit` or `mastodon`. */
  platform?: string;
  summary?: string;
  potentialContribution?: string;
  linkPolicy?: 'allowed' | 'restricted' | 'discouraged' | 'forbidden' | 'unknown';
  discussionUrl?: string;
};

function clamp(n: number): number {
  return Math.min(100, Math.max(0, Math.round(n)));
}

/**
 * Rank campaign opportunities. Popularity alone does not win.
 * Sparse evidence → lower confidence and uncertainty notes — not invented ROI.
 */
export function rankCampaignOpportunities(signals: readonly RankableSignal[]): CampaignOpportunityRank[] {
  return signals
    .map((signal) => {
      const dims = {
        audienceRelevance: clamp(signal.audienceRelevance ?? 40),
        availableContent: clamp(signal.availableContent ?? 35),
        preparationEffortInverse: clamp(signal.preparationEffortInverse ?? 50),
        distributionDifficultyInverse: clamp(signal.distributionDifficultyInverse ?? 45),
        channelRestrictionFit: clamp(signal.channelRestrictionFit ?? 50),
        expectedBenefit: clamp(signal.expectedBenefit ?? 40),
        potentialReach: clamp(signal.potentialReach ?? 30),
        historicEngagement: clamp(signal.historicEngagement ?? 25),
        strategicAlignment: clamp(signal.strategicAlignment ?? 50),
        evidenceQuality: clamp(signal.evidenceQuality ?? 40),
      };
      // Reach weighted lightly so popularity ≠ business value.
      const score = clamp(
        dims.audienceRelevance * 0.18 +
          dims.availableContent * 0.12 +
          dims.preparationEffortInverse * 0.1 +
          dims.distributionDifficultyInverse * 0.08 +
          dims.channelRestrictionFit * 0.12 +
          dims.expectedBenefit * 0.14 +
          dims.potentialReach * 0.05 +
          dims.historicEngagement * 0.05 +
          dims.strategicAlignment * 0.1 +
          dims.evidenceQuality * 0.06,
      );
      const uncertaintyNotes: string[] = [];
      if (signal.historicEngagement == null) uncertaintyNotes.push('No historic engagement metrics.');
      if (signal.potentialReach == null) uncertaintyNotes.push('Reach unknown — not inventing follower counts.');
      if ((signal.evidenceQuality ?? 40) < 50) uncertaintyNotes.push('Evidence quality is limited.');
      const confidence: CampaignOpportunityRank['confidence'] =
        uncertaintyNotes.length >= 3 ? 'low' : uncertaintyNotes.length >= 1 ? 'medium' : 'high';
      let kind = signal.kind ?? 'other';
      if (!signal.kind) {
        if (score >= 60 && dims.preparationEffortInverse >= 60) kind = 'quick_win';
        else if (dims.strategicAlignment >= 70 && dims.preparationEffortInverse < 50) kind = 'strategic';
      }
      return {
        id: `COR_${createHash('sha256').update(signal.id).digest('hex').slice(0, 12)}`,
        signalId: signal.id,
        title: signal.title,
        kind,
        score,
        confidence,
        audienceRelevance: dims.audienceRelevance,
        preparationEffortInverse: dims.preparationEffortInverse,
        expectedBenefit: dims.expectedBenefit,
        strategicAlignment: dims.strategicAlignment,
        evidenceQuality: dims.evidenceQuality,
        opportunityCostNote: signal.opportunityCostNote ?? 'Choosing this delays other marketing preparation.',
        uncertaintyNotes,
        sourceRefs: signal.sourceRefs ?? [signal.id],
        ...(signal.channelOpportunityId ? { channelOpportunityId: signal.channelOpportunityId } : {}),
        ...(signal.newsItemId ? { newsItemId: signal.newsItemId } : {}),
      } satisfies CampaignOpportunityRank;
    })
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
}

export function classifyQuickWins(ranks: readonly CampaignOpportunityRank[]): CampaignOpportunityRank[] {
  return ranks.filter((r) => r.kind === 'quick_win' || (r.score >= 55 && r.preparationEffortInverse >= 55 && r.confidence !== 'low'));
}
