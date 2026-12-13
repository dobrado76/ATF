import type { LibrarySnapshot, LoadedEntity } from './loadLibrary.js';
import { allScientificPaperPromotionChannels } from './publication/outreachChannels.js';
import { promotionMatchesChannel } from './publication/outreachChannels.js';
import { SCIENTIFIC_PAPER_PLATFORMS } from './publication/scientificPlatforms.js';

export type CoverageState =
  | 'satisfied'
  | 'planned'
  | 'scheduled'
  | 'missing'
  | 'unassessed'
  | 'not_applicable';

export interface CoverageFinding {
  assetId: string;
  kind: 'publication' | 'promotion' | 'media';
  expectation: string;
  state: CoverageState;
  evidence?: string;
  relatedIds?: string[];
}

const DEFAULT_PUBLICATION_PLATFORMS = ['mmg_website', 'github', 'zenodo'] as const;
const DEFAULT_PROMOTION_CHANNELS = ['x', 'linkedin', 'newsletter'] as const;

export function calculateCoverage(snapshot: LibrarySnapshot): CoverageFinding[] {
  const findings: CoverageFinding[] = [];
  const assets = snapshot.byType.get('asset') ?? [];
  const publications = snapshot.byType.get('publication') ?? [];
  const promotions = snapshot.byType.get('promotion') ?? [];
  const relationships = snapshot.byType.get('relationship') ?? [];

  for (const asset of assets) {
    const assetType = String(asset.record.assetType ?? '');
    const pubs = publications.filter((p) => p.record.assetId === asset.id);
    const promos = promotions.filter((p) => p.record.assetId === asset.id);

    const expectedPlatforms = expectedPlatformsFor(assetType);
    for (const platform of expectedPlatforms) {
      findings.push(publicationFinding(asset, pubs, platform));
    }

    const expectedChannels = expectedChannelsFor(assetType);
    for (const channel of expectedChannels) {
      findings.push(promotionFinding(asset, promos, channel));
    }

    const media = mediaFinding(asset, relationships, promos);
    if (media) findings.push(media);
  }

  return findings;
}

/** A confirmed live link satisfies coverage even when the record is still a draft. */
export type CoverageVerification = {
  publicationId: string;
  live: boolean;
  httpStatus: number | null;
  articleMatch: string;
};

export function applyVerificationToCoverage(
  findings: CoverageFinding[],
  verifications: Record<string, CoverageVerification>,
): CoverageFinding[] {
  return findings.map((finding) => {
    if (finding.state === 'satisfied') return finding;
    const hit = (finding.relatedIds ?? [])
      .map((id) => verifications[id])
      .find((item) => item?.live && item.articleMatch === 'match');
    if (!hit) return finding;
    const status = hit.httpStatus != null ? ` ${hit.httpStatus}` : '';
    const noun = finding.kind === 'promotion' ? 'Promotion' : 'Publication';
    return {
      ...finding,
      state: 'satisfied',
      evidence: `${noun} ${hit.publicationId} verified live${status} · match`,
    };
  });
}

function expectedPlatformsFor(assetType: string): string[] {
  switch (assetType) {
    case 'software':
      return ['github'];
    case 'scientific_paper':
      return [...SCIENTIFIC_PAPER_PLATFORMS];
    case 'article':
      return ['mmg_website'];
    case 'book':
      return ['book_retailer'];
    case 'website':
    case 'documentation':
    case 'media_collection':
    case 'diagram':
    case 'book_series':
      return [];
    default:
      return [...DEFAULT_PUBLICATION_PLATFORMS];
  }
}

function expectedChannelsFor(assetType: string): string[] {
  if (assetType === 'scientific_paper') {
    return allScientificPaperPromotionChannels();
  }
  if (assetType === 'software' || assetType === 'article') {
    return [...DEFAULT_PROMOTION_CHANNELS];
  }
  return [];
}

function publicationFinding(
  asset: LoadedEntity,
  pubs: LoadedEntity[],
  platform: string,
): CoverageFinding {
  const matches = pubs.filter((p) => p.record.platform === platform);
  if (matches.length === 0) {
    return {
      assetId: asset.id,
      kind: 'publication',
      expectation: platform,
      state: 'missing',
      evidence: `No publication record for platform ${platform}`,
    };
  }
  const published = matches.find((p) => p.record.status === 'published');
  if (published) {
    return {
      assetId: asset.id,
      kind: 'publication',
      expectation: platform,
      state: 'satisfied',
      evidence: `Publication ${published.id} status=published`,
      relatedIds: [published.id],
    };
  }
  const scheduled = matches.find((p) => p.record.status === 'scheduled');
  if (scheduled) {
    return {
      assetId: asset.id,
      kind: 'publication',
      expectation: platform,
      state: 'scheduled',
      relatedIds: [scheduled.id],
    };
  }
  const draft = matches.find((p) => p.record.status === 'draft');
  return {
    assetId: asset.id,
    kind: 'publication',
    expectation: platform,
    state: draft ? 'planned' : 'unassessed',
    relatedIds: matches.map((m) => m.id),
  };
}

function promotionFinding(
  asset: LoadedEntity,
  promos: LoadedEntity[],
  channel: string,
): CoverageFinding {
  const matches = promos.filter((p) =>
    promotionMatchesChannel(String(p.record.channel ?? ''), channel),
  );
  if (matches.length === 0) {
    return {
      assetId: asset.id,
      kind: 'promotion',
      expectation: channel,
      state: 'missing',
      evidence: `No promotion record for channel ${channel}`,
    };
  }
  const published = matches.find((p) => p.record.status === 'published');
  if (published) {
    return {
      assetId: asset.id,
      kind: 'promotion',
      expectation: channel,
      state: 'satisfied',
      relatedIds: [published.id],
    };
  }
  const planned = matches.find(
    (p) => p.record.status === 'planned' || p.record.status === 'scheduled',
  );
  return {
    assetId: asset.id,
    kind: 'promotion',
    expectation: channel,
    state: planned?.record.status === 'scheduled' ? 'scheduled' : 'planned',
    relatedIds: matches.map((m) => m.id),
  };
}

function mediaFinding(
  asset: LoadedEntity,
  relationships: LoadedEntity[],
  promos: LoadedEntity[],
): CoverageFinding | null {
  const mediaRels = relationships.filter(
    (r) =>
      (r.record.from as { entityId?: string } | undefined)?.entityId === asset.id &&
      (r.record.relationshipType === 'related_media' ||
        r.record.relationshipType === 'explained_by'),
  );
  if (mediaRels.length > 0) {
    return {
      assetId: asset.id,
      kind: 'media',
      expectation: 'supporting_media',
      state: 'satisfied',
      relatedIds: mediaRels.map((r) => r.id),
    };
  }
  if (asset.record.assetType === 'scientific_paper') {
    const hasVideoPromo = promos.some((p) =>
      ['youtube', 'spotify', 'dailymotion', 'tiktok'].includes(String(p.record.channel ?? '')),
    );
    if (hasVideoPromo) {
      return {
        assetId: asset.id,
        kind: 'media',
        expectation: 'video_explainer',
        state: 'satisfied',
        evidence: 'Video explainer promotion recorded',
      };
    }
    return {
      assetId: asset.id,
      kind: 'media',
      expectation: 'video_explainer',
      state: 'missing',
      evidence: 'No video explainer published on Spotify/YouTube/Dailymotion/TikTok',
    };
  }
  if (asset.record.assetType === 'software') {
    return {
      assetId: asset.id,
      kind: 'media',
      expectation: 'supporting_media',
      state: 'missing',
      evidence: 'No related_media / explained_by relationship',
    };
  }
  // Books, articles, sites, etc.: no media coverage expectation — omit the row.
  return null;
}
