import type { CoverageFinding } from '../coverage.js';
import { coverageStateAfterVerification, type LinkVerificationResult } from './linkVerification.js';
import {
  labelForOutreachChannel,
  promotionMatchesChannel,
  SCIENTIFIC_PAPER_SHOUTOUT_CHANNELS,
  SCIENTIFIC_PAPER_VIDEO_CHANNELS,
  type ScientificPaperShoutoutChannel,
  type ScientificPaperVideoChannel,
} from './outreachChannels.js';

export type PromotionLike = {
  id: string;
  channel: string;
  url?: string;
  title?: string;
  status?: string;
};

export type PromotionChannelRow = {
  channel: string;
  label: string;
  coverageState: string;
  promotionId?: string;
  promotionStatus?: string;
  url?: string;
  verification?: LinkVerificationResult;
};

function buildRows(
  assetId: string,
  channels: readonly string[],
  promotions: PromotionLike[],
  coverage: CoverageFinding[],
  verifications?: Record<string, LinkVerificationResult>,
): PromotionChannelRow[] {
  return channels.map((channel) => {
    const cov = inputCoverage(coverage, assetId, channel);
    const promo =
      promotions.find(
        (p) => promotionMatchesChannel(p.channel, channel) && p.status === 'published',
      ) ?? promotions.find((p) => promotionMatchesChannel(p.channel, channel));
    const promotionId = promo?.id ?? cov?.relatedIds?.[0];
    const verification = promotionId ? verifications?.[promotionId] : undefined;
    return {
      channel,
      label: labelForOutreachChannel(channel),
      coverageState: coverageStateAfterVerification(cov?.state ?? 'missing', verification),
      promotionId: promo?.id ?? promotionId,
      promotionStatus: promo?.status,
      url: promo?.url,
      verification,
    };
  });
}

function inputCoverage(
  coverage: CoverageFinding[],
  assetId: string,
  channel: string,
): CoverageFinding | undefined {
  return coverage.find(
    (c) => c.assetId === assetId && c.kind === 'promotion' && c.expectation === channel,
  );
}

export function buildShoutoutChannelRows(input: {
  assetId: string;
  promotions: PromotionLike[];
  coverage: CoverageFinding[];
  verifications?: Record<string, LinkVerificationResult>;
}): PromotionChannelRow[] {
  return buildRows(
    input.assetId,
    SCIENTIFIC_PAPER_SHOUTOUT_CHANNELS,
    input.promotions,
    input.coverage,
    input.verifications,
  );
}

export function buildVideoChannelRows(input: {
  assetId: string;
  promotions: PromotionLike[];
  coverage: CoverageFinding[];
  verifications?: Record<string, LinkVerificationResult>;
}): PromotionChannelRow[] {
  return buildRows(
    input.assetId,
    SCIENTIFIC_PAPER_VIDEO_CHANNELS,
    input.promotions,
    input.coverage,
    input.verifications,
  );
}

export type { ScientificPaperShoutoutChannel, ScientificPaperVideoChannel };
