import type { CoverageFinding } from '../coverage.js';
import { coverageStateAfterVerification, type LinkVerificationResult, type PublicationLike } from './linkVerification.js';
import {
  labelForScientificPlatform,
  SCIENTIFIC_PAPER_PLATFORMS,
  type ScientificPaperPlatform,
} from './scientificPlatforms.js';

export type ScientificPlatformRow = {
  platform: ScientificPaperPlatform;
  label: string;
  coverageState: string;
  publicationId?: string;
  publicationStatus?: string;
  url?: string;
  doi?: string;
  verification?: LinkVerificationResult;
  latestAppealScore?: number | null;
};

export type PublicationAppealScore = {
  publicationId: string;
  overallScore: number;
  abstractAppeal: number;
  clarity: number;
  discoverability: number;
  summary: string;
  suggestions: string[];
  scoredAt: string;
};

export function buildScientificPaperPlatformRows(input: {
  assetId: string;
  publications: PublicationLike[];
  coverage: CoverageFinding[];
  verifications?: Record<string, LinkVerificationResult>;
  appealScores?: Record<string, PublicationAppealScore>;
}): ScientificPlatformRow[] {
  const pubsForAsset = input.publications.filter((p) => true);
  return SCIENTIFIC_PAPER_PLATFORMS.map((platform) => {
    const cov = input.coverage.find(
      (c) => c.assetId === input.assetId && c.kind === 'publication' && c.expectation === platform,
    );
    const pub =
      pubsForAsset.find((p) => p.platform === platform && p.status === 'published') ??
      pubsForAsset.find((p) => p.platform === platform);
    const publicationId = pub?.id ?? cov?.relatedIds?.[0];
    const verification = publicationId ? input.verifications?.[publicationId] : undefined;
    const appeal = publicationId ? input.appealScores?.[publicationId] : undefined;
    return {
      platform,
      label: labelForScientificPlatform(platform),
      coverageState: coverageStateAfterVerification(cov?.state ?? 'missing', verification),
      publicationId: pub?.id ?? publicationId,
      publicationStatus: pub?.status,
      url: pub?.url,
      doi: pub?.doi,
      verification,
      latestAppealScore: appeal?.overallScore ?? null,
    };
  });
}
