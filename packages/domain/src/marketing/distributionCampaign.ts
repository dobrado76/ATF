import { applyChannelGuideline, guidelineForChannel } from './channelGuidelines.js';

export const DISTRIBUTION_PACKAGE_VERSION = 'distribution-package-v1';
export const DISTRIBUTION_SCHEDULE_INTERVAL_HOURS = 48;

export const DISTRIBUTION_ANGLE_IDS = [
  'announcement',
  'contribution',
  'application',
  'implication',
  'example',
  'related_work',
  'evergreen',
] as const;

export type DistributionAngleId = (typeof DISTRIBUTION_ANGLE_IDS)[number];

export type DistributionSource = {
  kind: 'journal' | 'publication' | 'asset';
  id: string;
  title: string;
  description?: string;
  fullText?: string;
  permalink?: string;
  doi?: string;
  publishedAt?: string;
  author?: string;
  topics?: string[];
  keywords?: string[];
  relatedTitles?: string[];
  imageUrl?: string;
  audienceHint?: string;
};

export type DistributionDestination = {
  channelId: string;
  label: string;
  platform: string;
  providerId: string;
  destinationKey: string;
};

export type DistributionClaim = {
  text: string;
  grounding: 'grounded' | 'creative' | 'needs_human_verification';
  sourceRefs: string[];
};

export type DistributionVariant = {
  id: string;
  angleId: DistributionAngleId;
  channelId: string;
  platform: string;
  providerId: string;
  destinationKey: string;
  title: string;
  body: string;
  callToAction?: string;
  targetUrl?: string;
  scheduledAt: string;
  claims: DistributionClaim[];
  status: 'pending' | 'accepted' | 'rejected';
};

export type DistributionPackage = {
  version: typeof DISTRIBUTION_PACKAGE_VERSION;
  source: DistributionSource;
  contributions: string[];
  audiences: string[];
  angles: Array<{ id: DistributionAngleId; title: string; rationale: string }>;
  variants: DistributionVariant[];
  warnings: string[];
};

const ANGLE_COPY: Record<DistributionAngleId, { title: string; opener: (source: DistributionSource) => string }> = {
  announcement: {
    title: 'Initial announcement',
    opener: (source) => `Now published: ${source.title}.`,
  },
  contribution: {
    title: 'Major contribution',
    opener: (source) => source.description?.trim()
      ? `The core contribution of ${source.title}: ${source.description.trim()}`
      : `${source.title} records a contribution that is worth a second look.`,
  },
  application: {
    title: 'Practical application',
    opener: (source) => `A practical way to use ${source.title}.`,
  },
  implication: {
    title: 'Interesting implication',
    opener: (source) => `One implication of ${source.title}.`,
  },
  example: {
    title: 'Example or demonstration',
    opener: (source) => `An example from ${source.title}.`,
  },
  related_work: {
    title: 'Related MMG work',
    opener: (source) => source.relatedTitles?.[0]
      ? `${source.title} sits beside ${source.relatedTitles[0]}.`
      : `${source.title} belongs with the wider MMG library.`,
  },
  evergreen: {
    title: 'Later resurfacing',
    opener: (source) => `Still worth reading: ${source.title}.`,
  },
};

export function canonicalSourceUrl(source: DistributionSource): string | undefined {
  if (source.doi && /^https:\/\//i.test(source.doi)) return source.doi;
  if (source.doi && source.doi.trim()) {
    const compact = source.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
    return `https://doi.org/${compact}`;
  }
  if (source.permalink && /^https:\/\//i.test(source.permalink)) return source.permalink;
  return undefined;
}

export function sourceFacts(source: DistributionSource): string[] {
  const facts: string[] = [];
  if (source.title.trim()) facts.push(source.title.trim());
  if (source.description?.trim()) facts.push(source.description.trim());
  if (source.author?.trim()) facts.push(`Author: ${source.author.trim()}`);
  if (source.publishedAt?.trim()) facts.push(`Published: ${source.publishedAt.trim()}`);
  const url = canonicalSourceUrl(source);
  if (url) facts.push(`Canonical URL: ${url}`);
  for (const topic of source.topics ?? []) {
    if (topic.trim()) facts.push(`Topic: ${topic.trim()}`);
  }
  return facts;
}

export function planDistributionTimes(input: {
  start: string;
  count: number;
  intervalHours?: number;
}): string[] {
  const start = Date.parse(input.start);
  if (!Number.isFinite(start) || input.count <= 0) return [];
  const step = (input.intervalHours ?? DISTRIBUTION_SCHEDULE_INTERVAL_HOURS) * 60 * 60 * 1000;
  return Array.from({ length: input.count }, (_, index) => new Date(start + index * step).toISOString());
}

export function buildDistributionPackage(input: {
  source: DistributionSource;
  destinations: DistributionDestination[];
  start: string;
  intervalHours?: number;
}): DistributionPackage {
  const warnings: string[] = [];
  const url = canonicalSourceUrl(input.source);
  if (!input.source.title.trim()) warnings.push('Source title is missing.');
  if (!url) warnings.push('Source has no https permalink or DOI. Variants will not carry a canonical link.');
  if (input.destinations.length === 0) warnings.push('No configured destinations. Add channels on Settings → Integrations.');

  const contributions = sourceFacts(input.source).slice(0, 8);
  const audiences = [...new Set(
    input.destinations
      .map((destination) => guidelineForChannel(destination.platform)?.audience)
      .filter((value): value is string => Boolean(value)),
  )];
  if (input.source.audienceHint?.trim()) audiences.unshift(input.source.audienceHint.trim());

  const usableDestinations = input.destinations.filter((destination) => destination.destinationKey && destination.providerId !== 'none');
  const angleIds = selectAngles(input.source, usableDestinations.length);
  const times = planDistributionTimes({
    start: input.start,
    count: usableDestinations.length * angleIds.length,
    intervalHours: input.intervalHours,
  });

  const variants: DistributionVariant[] = [];
  let slot = 0;
  for (const angleId of angleIds) {
    for (const destination of usableDestinations) {
      const scheduledAt = times[slot] ?? input.start;
      slot += 1;
      const opener = ANGLE_COPY[angleId].opener(input.source);
      const body = applyChannelGuideline(destination.platform, opener, url);
      variants.push({
        id: `${destination.channelId}-${angleId}`,
        angleId,
        channelId: destination.channelId,
        platform: destination.platform,
        providerId: destination.providerId,
        destinationKey: destination.destinationKey,
        title: `${ANGLE_COPY[angleId].title}: ${input.source.title}`.slice(0, 200),
        body,
        ...(url ? { targetUrl: url, callToAction: 'Read the original' } : {}),
        scheduledAt,
        claims: contributions.slice(0, 3).map((text) => ({
          text,
          grounding: 'grounded' as const,
          sourceRefs: [input.source.id],
        })),
        status: 'pending',
      });
    }
  }

  return {
    version: DISTRIBUTION_PACKAGE_VERSION,
    source: input.source,
    contributions,
    audiences,
    angles: angleIds.map((id) => ({ id, title: ANGLE_COPY[id].title, rationale: ANGLE_COPY[id].opener(input.source) })),
    variants,
    warnings,
  };
}

export function acceptDistributionVariants(
  pack: DistributionPackage,
  acceptedIds: readonly string[],
): DistributionPackage {
  const accepted = new Set(acceptedIds);
  return {
    ...pack,
    variants: pack.variants.map((variant) => ({
      ...variant,
      status: accepted.has(variant.id) ? 'accepted' : variant.status === 'rejected' ? 'rejected' : 'rejected',
    })),
  };
}

export function promotionDraftsFromPackage(pack: DistributionPackage): Array<Record<string, unknown>> {
  return pack.variants
    .filter((variant) => variant.status === 'accepted')
    .map((variant) => ({
      title: variant.title,
      channel: variant.platform,
      destinationKey: variant.destinationKey,
      status: 'planned',
      approvalState: 'pending_review',
      body: variant.body,
      scheduledAt: variant.scheduledAt,
      ...(variant.callToAction ? { callToAction: variant.callToAction } : {}),
      ...(variant.targetUrl ? { targetUrl: variant.targetUrl } : {}),
      transport: { provider: variant.providerId },
      selectedAngle: {
        id: variant.angleId,
        title: pack.angles.find((angle) => angle.id === variant.angleId)?.title ?? variant.angleId,
        rationale: pack.angles.find((angle) => angle.id === variant.angleId)?.rationale ?? '',
      },
      claimLineage: variant.claims,
      provenance: {
        sourceKind: 'human',
        sourceRecordIds: [pack.source.id],
      },
    }));
}

function selectAngles(source: DistributionSource, destinationCount: number): DistributionAngleId[] {
  if (destinationCount === 0) return [];
  const angles: DistributionAngleId[] = ['announcement'];
  if (source.description?.trim()) angles.push('contribution');
  if (source.fullText?.trim() && source.fullText.trim().length > 400) angles.push('application');
  if (source.relatedTitles?.length) angles.push('related_work');
  angles.push('evergreen');
  return angles.slice(0, source.description?.trim() ? 4 : 2);
}
