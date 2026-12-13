import {
  MARKETING_CHANNELS,
  resolveMarketingChannel,
  type MarketingChannel,
} from '@mmg/schemas';

export const MARKETING_VARIANTS_TASK_VERSION = 'marketing-variants-v2';
export const LEGACY_MARKETING_VARIANTS_TASK_VERSIONS = [
  'marketing-variants-v1',
] as const;
export const MAX_MARKETING_SOURCE_DOCUMENTS = 8;
export const MAX_MARKETING_BRAND_GUIDANCE = 4;
export const MAX_MARKETING_IDEAS = 8;
export const MAX_MARKETING_CONTEXT_CHARS = 24_000;

export type MarketingDocumentRef = {
  categoryId: string;
  entryId: string;
};

export type MarketingContextSource = {
  ref: MarketingDocumentRef;
  role: 'source' | 'brand_guidance';
  title: string;
  path: string;
  excerpt: string;
  truncated: boolean;
};

export type MarketingContextRecord = {
  id: string;
  entityType: string;
  role: 'campaign' | 'ip' | 'asset' | 'publication' | 'project' | 'idea';
  title?: string;
  status?: string;
  summary?: string;
};

export type MarketingProfileContext = {
  id: string;
  title: string;
  voiceRules: string[];
  exclusions: string[];
  defaultChannels: MarketingChannel[];
  documentRefs: MarketingDocumentRef[];
};

export type MarketingGenerationContext = {
  taskVersion: typeof MARKETING_VARIANTS_TASK_VERSION;
  campaignId: string;
  assetId: string;
  sourceRecordIds: string[];
  campaign: {
    title: string;
    objective?: string;
    audience?: string;
    keyMessage?: string;
    callToAction?: string;
    notes?: string;
  };
  asset: {
    title: string;
    assetType?: string;
    status?: string;
    summary?: string;
  };
  sources: MarketingContextSource[];
  relatedRecords: MarketingContextRecord[];
  profile?: MarketingProfileContext;
  ideas: Array<{
    id: string;
    title: string;
    content: string;
    tags: string[];
    claims: MarketingClaim[];
  }>;
  channels: MarketingChannel[];
};

export type MarketingClaim = {
  text: string;
  grounding: 'grounded' | 'creative' | 'needs_human_verification';
  sourceRefs: string[];
};

export type MarketingStrategyDraft = {
  objective: string;
  audience: string;
  keyMessage: string;
  callToAction: string;
  rationale: string;
  status: 'pending' | 'applied';
  appliedAt?: string;
};

export type MarketingAngle = {
  id: string;
  title: string;
  rationale: string;
  claims: MarketingClaim[];
};

export type MarketingVariantDraft = {
  id: string;
  angleId: string;
  channel: MarketingChannel;
  title: string;
  body: string;
  callToAction?: string;
  targetUrl?: string;
  claims: MarketingClaim[];
  status: 'pending' | 'accepted' | 'rejected' | 'applied';
  editedAt?: string;
  createdPromotionId?: string;
};

export type MarketingVariantsPayload = {
  taskVersion:
    | typeof MARKETING_VARIANTS_TASK_VERSION
    | (typeof LEGACY_MARKETING_VARIANTS_TASK_VERSIONS)[number];
  campaignId: string;
  assetId: string;
  sourceRecordIds: string[];
  ideaIds?: string[];
  documentRefs: MarketingDocumentRef[];
  brandGuidanceRefs: MarketingDocumentRef[];
  strategy: MarketingStrategyDraft;
  angles: MarketingAngle[];
  variants: MarketingVariantDraft[];
};

type ValidationResult =
  | { ok: true; payload: MarketingVariantsPayload; notes: string[] }
  | { ok: false; message: string };

function text(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function refsForSources(
  sources: MarketingContextSource[],
  role: MarketingContextSource['role'],
): MarketingDocumentRef[] {
  return sources
    .filter((source) => source.role === role)
    .map((source) => ({ ...source.ref }));
}

function sourceKey(ref: MarketingDocumentRef): string {
  return `${ref.categoryId}/${ref.entryId}`;
}

function claimsFrom(
  value: unknown,
  knownSources: Set<string>,
  notes: string[],
): MarketingClaim[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 12).flatMap((candidate) => {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return [];
    const raw = candidate as Record<string, unknown>;
    const claimText = text(raw.text, 500);
    if (!claimText) return [];
    const requestedGrounding = text(raw.grounding ?? raw.marker, 40);
    const sourceRefs = Array.isArray(raw.sourceRefs)
      ? raw.sourceRefs
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim())
          .filter((item) => knownSources.has(item))
          .slice(0, 8)
      : typeof raw.sourceRef === 'string' && knownSources.has(raw.sourceRef)
        ? [raw.sourceRef]
        : [];
    let grounding: MarketingClaim['grounding'];
    if (requestedGrounding === 'creative') grounding = 'creative';
    else if (
      requestedGrounding === 'grounded' &&
      sourceRefs.length > 0
    ) {
      grounding = 'grounded';
    } else {
      grounding = 'needs_human_verification';
      if (requestedGrounding === 'grounded') {
        notes.push(`Downgraded unsupported grounded claim: ${claimText.slice(0, 80)}`);
      }
    }
    return [{ text: claimText, grounding, sourceRefs }];
  });
}

export function normalizeMarketingChannels(values: string[]): MarketingChannel[] {
  const channels = values.flatMap((value) => {
    const resolved = resolveMarketingChannel(value);
    return resolved ? [resolved.channel] : [];
  });
  return [...new Set(channels)].filter((channel) =>
    (MARKETING_CHANNELS as readonly string[]).includes(channel),
  );
}

export function validateMarketingVariantsPayload(
  rawPayload: Record<string, unknown>,
  context: MarketingGenerationContext,
): ValidationResult {
  const rawAngles = Array.isArray(rawPayload.angles) ? rawPayload.angles : [];
  const rawVariants = Array.isArray(rawPayload.variants) ? rawPayload.variants : [];
  const rawStrategy =
    rawPayload.strategy && typeof rawPayload.strategy === 'object' && !Array.isArray(rawPayload.strategy)
      ? (rawPayload.strategy as Record<string, unknown>)
      : {};
  if (rawAngles.length === 0) return { ok: false, message: 'Marketing response requires angles' };
  if (rawVariants.length === 0) {
    return { ok: false, message: 'Marketing response requires channel variants' };
  }

  const notes: string[] = [];
  const knownSources = new Set([
    ...context.sourceRecordIds,
    ...context.sources
      .filter((source) => source.excerpt.trim().length > 0)
      .map((source) => sourceKey(source.ref)),
  ]);
  const angles: MarketingAngle[] = rawAngles.slice(0, 4).flatMap((candidate, index) => {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return [];
    const raw = candidate as Record<string, unknown>;
    const title = text(raw.title, 160);
    const rationale = text(raw.rationale, 1_200);
    if (!title || !rationale) return [];
    return [
      {
        id: text(raw.id, 80) || `angle-${index + 1}`,
        title,
        rationale,
        claims: claimsFrom(raw.claims, knownSources, notes),
      },
    ];
  });
  if (angles.length === 0) {
    return { ok: false, message: 'Marketing response contains no valid angles' };
  }

  const angleIds = new Set(angles.map((angle) => angle.id));
  const allowedChannels = new Set(context.channels);
  const variants: MarketingVariantDraft[] = rawVariants
    .slice(0, Math.max(1, context.channels.length * angles.length))
    .flatMap((candidate, index) => {
      if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return [];
      const raw = candidate as Record<string, unknown>;
      const channel = normalizeMarketingChannels([text(raw.channel, 80)])[0];
      const angleId = text(raw.angleId, 80);
      const title = text(raw.title, 200);
      const body = text(raw.body, 8_000);
      if (!channel || !allowedChannels.has(channel) || !angleIds.has(angleId) || !title || !body) {
        return [];
      }
      const targetUrl = text(raw.targetUrl, 2_000);
      if (targetUrl && !/^https?:\/\//i.test(targetUrl)) {
        notes.push(`Removed invalid target URL from ${channel} variant`);
      }
      return [
        {
          id: text(raw.id, 80) || `variant-${index + 1}`,
          angleId,
          channel,
          title,
          body,
          ...(text(raw.callToAction, 1_000)
            ? { callToAction: text(raw.callToAction, 1_000) }
            : {}),
          ...(targetUrl && /^https?:\/\//i.test(targetUrl) ? { targetUrl } : {}),
          claims: claimsFrom(raw.claims, knownSources, notes),
          status: 'pending' as const,
        },
      ];
    });
  if (variants.length === 0) {
    return {
      ok: false,
      message: 'Marketing response contains no valid variants for the selected channels',
    };
  }

  const strategy: MarketingStrategyDraft = {
    objective: text(rawStrategy.objective, 2_000),
    audience: text(rawStrategy.audience, 2_000),
    keyMessage: text(rawStrategy.keyMessage, 2_000),
    callToAction: text(rawStrategy.callToAction, 2_000),
    rationale: text(rawStrategy.rationale, 2_000),
    status: 'pending',
  };
  if (!strategy.objective || !strategy.audience || !strategy.keyMessage) {
    return { ok: false, message: 'Marketing response requires a usable strategy draft' };
  }

  notes.push(`${angles.length} angles and ${variants.length} channel variants validated`);
  if (
    'scheduledAt' in rawPayload ||
    'approvalState' in rawPayload ||
    'transport' in rawPayload ||
    'requestedSideEffects' in rawPayload
  ) {
    notes.push('Ignored requested approval, schedule, transport, or external side effects');
  }

  return {
    ok: true,
    payload: {
      taskVersion: MARKETING_VARIANTS_TASK_VERSION,
      campaignId: context.campaignId,
      assetId: context.assetId,
      sourceRecordIds: [...context.sourceRecordIds],
      ideaIds: context.ideas.map((idea) => idea.id),
      documentRefs: refsForSources(context.sources, 'source'),
      brandGuidanceRefs: refsForSources(context.sources, 'brand_guidance'),
      strategy,
      angles,
      variants,
    },
    notes,
  };
}

export function marketingContextSize(context: MarketingGenerationContext): number {
  return JSON.stringify(context).length;
}

export function isMarketingVariantsPayload(value: unknown): value is MarketingVariantsPayload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const payload = value as Partial<MarketingVariantsPayload>;
  return (
    (payload.taskVersion === MARKETING_VARIANTS_TASK_VERSION ||
      (LEGACY_MARKETING_VARIANTS_TASK_VERSIONS as readonly string[]).includes(
        String(payload.taskVersion),
      )) &&
    typeof payload.campaignId === 'string' &&
    typeof payload.assetId === 'string' &&
    Array.isArray(payload.angles) &&
    Array.isArray(payload.variants)
  );
}

export function decideMarketingVariant(
  payload: MarketingVariantsPayload,
  variantId: string,
  status: 'accepted' | 'rejected',
): MarketingVariantsPayload {
  const index = payload.variants.findIndex((variant) => variant.id === variantId);
  if (index < 0) throw new Error(`Marketing variant not found: ${variantId}`);
  if (payload.variants[index]!.status === 'applied') {
    throw new Error('An applied marketing variant cannot be changed.');
  }
  const variants = [...payload.variants];
  variants[index] = { ...variants[index]!, status };
  return { ...payload, variants };
}
