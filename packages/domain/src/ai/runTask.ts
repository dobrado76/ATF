import type { ContextPackage } from '../search/contextPackage.js';
import type { CoverageFinding } from '../coverage.js';
import { createProposalId } from '../import/session.js';
import { assertNoSilentEscalation, createAiProvider } from './createProvider.js';
import {
  formatInspectionsForPrompt,
  type SourceInspection,
} from './sourceInspection.js';
import {
  MAX_MARKETING_CONTEXT_CHARS,
  marketingContextSize,
  validateMarketingVariantsPayload,
  type MarketingGenerationContext,
} from './marketingGeneration.js';
import {
  MAX_MARKETING_ANALYSIS_CONTEXT_CHARS,
  marketingAnalysisContextSize,
  validateMarketingAnalysisPayload,
  type MarketingAnalysisContext,
} from './marketingAnalysis.js';
import {
  buildJournalRemixPrompt,
  journalRemixSourceSize,
  MAX_JOURNAL_REMIX_SOURCE_CHARS,
  validateJournalRemixPayload,
  type JournalRemixRewriteContext,
} from './journalRemixRewrite.js';
import type {
  AiProposal,
  AiProviderConfig,
  BoundedAiTask,
} from './types.js';

const ASSET_TYPES = [
  'software',
  'website',
  'documentation',
  'scientific_paper',
  'article',
  'book',
  'book_series',
  'media_collection',
  'video',
  'diagram',
  'other',
] as const;

const ASSET_STATUSES = [
  'idea',
  'research',
  'drafting',
  'active_development',
  'review',
  'ready',
  'published',
  'maintained',
  'superseded',
  'archived',
] as const;

const ASSET_PRIORITIES = ['critical', 'high', 'medium', 'low', 'someday'] as const;

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type AvailableIpHint = {
  id: string;
  title: string;
  slug: string;
};

export type RunAiTaskInput = {
  config: AiProviderConfig;
  task: BoundedAiTask;
  entityId: string;
  entityType: string;
  context: ContextPackage;
  /** Coverage rows when explaining gaps. */
  coverage?: CoverageFinding[];
  /** User acknowledged external disclosure when sentExternally would be true. */
  disclosureAccepted?: boolean;
  /** Inspected source files/folders for add_new_asset. */
  sourceInspections?: SourceInspection[];
  /** IP classes the model may assign the new asset to. */
  availableIps?: AvailableIpHint[];
  /** Main-process assembled, bounded context for grounded marketing generation. */
  marketingContext?: MarketingGenerationContext;
  /** Deterministic canonical metric summary for proposal-only effectiveness analysis. */
  marketingAnalysisContext?: MarketingAnalysisContext;
  /** Parent article and the current channel draft for one remix pass. */
  journalRemix?: JournalRemixRewriteContext;
};

export type RunAiTaskResult =
  | { ok: true; proposal: AiProposal }
  | { ok: false; code: string; message: string };

export function describeDisclosure(input: {
  config: AiProviderConfig;
  context: ContextPackage;
  /** Extra absolute paths (e.g. dropped source files) included in the request. */
  extraPaths?: string[];
}): {
  sentExternally: boolean;
  provider: string;
  paths: string[];
  entityCount: number;
  warning: string;
} {
  const sentExternally = Boolean(input.config.enabled && input.config.kind === 'openai_compatible');
  const paths = [
    ...input.context.entities.map((e) => e.path),
    ...input.context.markdownExcerpts.map((e) => e.provenance),
    ...(input.extraPaths ?? []).filter(Boolean),
  ];
  return {
    sentExternally,
    provider: input.config.kind,
    paths,
    entityCount: input.context.entities.length,
    warning: !input.config.enabled
      ? 'AI assistance is disabled in Settings.'
      : sentExternally
        ? 'Selected content will be sent to the configured OpenAI-compatible endpoint.'
        : 'Provider runs locally — no external network call for this configuration.',
  };
}

export async function runBoundedAiTask(input: RunAiTaskInput): Promise<RunAiTaskResult> {
  if (!input.config.enabled) {
    return { ok: false, code: 'disabled', message: 'AI assistance is disabled in settings.' };
  }

  if (input.task === 'add_new_asset') {
    if (!input.sourceInspections || input.sourceInspections.length === 0) {
      return {
        ok: false,
        code: 'missing_sources',
        message: 'Add New Asset requires at least one source file or folder to inspect.',
      };
    }
  }
  if (input.task === 'generate_marketing_variants') {
    if (!input.marketingContext) {
      return {
        ok: false,
        code: 'missing_context',
        message: 'Marketing generation requires an assembled Campaign context.',
      };
    }
    if (marketingContextSize(input.marketingContext) > MAX_MARKETING_CONTEXT_CHARS) {
      return {
        ok: false,
        code: 'context_too_large',
        message: 'Selected marketing context exceeds the safe request budget.',
      };
    }
  }
  if (input.task === 'rewrite_journal_remix') {
    if (!input.journalRemix) {
      return {
        ok: false,
        code: 'missing_context',
        message: 'Remixing needs the parent article and the current channel draft.',
      };
    }
    const source = `${input.journalRemix.parent.markdown}${input.journalRemix.current.markdown}`.trim();
    if (!source) {
      return {
        ok: false,
        code: 'missing_context',
        message: 'Write the article before remixing it.',
      };
    }
    if (journalRemixSourceSize(input.journalRemix) > MAX_JOURNAL_REMIX_SOURCE_CHARS) {
      return {
        ok: false,
        code: 'context_too_large',
        message: 'This article is too long to remix in one request.',
      };
    }
  }
  if (input.task === 'analyze_marketing_effectiveness') {
    if (!input.marketingAnalysisContext) {
      return {
        ok: false,
        code: 'missing_context',
        message: 'Marketing effectiveness analysis requires deterministic insights.',
      };
    }
    if (
      marketingAnalysisContextSize(input.marketingAnalysisContext) >
      MAX_MARKETING_ANALYSIS_CONTEXT_CHARS
    ) {
      return {
        ok: false,
        code: 'context_too_large',
        message: 'Marketing analysis context exceeds the safe request budget.',
      };
    }
  }

  const disclosure = describeDisclosure({
    config: input.config,
    context: input.context,
    extraPaths: [
      ...(input.sourceInspections?.map((s) => s.path).filter(Boolean) ?? []),
      ...(input.marketingContext?.sources.map((source) => source.path) ?? []),
    ],
  });
  if (disclosure.sentExternally && !input.disclosureAccepted) {
    return {
      ok: false,
      code: 'disclosure_required',
      message: 'Accept the external disclosure before running this task.',
    };
  }

  let provider;
  try {
    provider = createAiProvider(input.config);
  } catch (err) {
    return {
      ok: false,
      code: 'provider_error',
      message: err instanceof Error ? err.message : String(err),
    };
  }
  if (!provider) {
    return { ok: false, code: 'disabled', message: 'AI assistance is disabled in settings.' };
  }

  const prompt = buildPrompt(input);
  const completion = await provider.complete({
    messages: [
      {
        role: 'system',
        content:
          'You are an assistant for MMG Control Centre. Return JSON only. Never claim to have written canonical files. Outputs are proposals for human review only.',
      },
      { role: 'user', content: prompt },
    ],
    responseFormat: 'json',
    temperature: input.task === 'rewrite_journal_remix' ? 0.7 : 0.2,
    maxTokens: input.task === 'rewrite_journal_remix' ? 8192 : undefined,
  });

  if (!completion.ok) {
    return { ok: false, code: completion.code, message: completion.message };
  }

  try {
    assertNoSilentEscalation(input.config.kind, completion.provider);
  } catch (err) {
    return {
      ok: false,
      code: 'escalation_blocked',
      message: err instanceof Error ? err.message : String(err),
    };
  }

  const parsed = parseJsonObject(completion.text);
  if (!parsed.ok) {
    return { ok: false, code: 'invalid_response', message: parsed.message };
  }

  const validation = validateTaskPayload(input.task, parsed.value, input);
  if (!validation.ok) {
    return { ok: false, code: 'invalid_response', message: validation.message };
  }

  const proposal: AiProposal = {
    id: createProposalId(),
    task: input.task,
    entityId: input.entityId,
    entityType: input.entityType,
    status: 'pending',
    createdAt: new Date().toISOString(),
    provider: completion.provider,
    model: completion.model,
    provenance: {
      contextScope: input.context.scope,
      focusId: input.context.focusId,
      disclosedPaths: disclosure.paths,
      sentExternally: disclosure.sentExternally,
    },
    payload: validation.payload ?? parsed.value,
    rawText: completion.text,
    validationNotes: validation.notes,
  };

  return { ok: true, proposal };
}

function buildPrompt(input: RunAiTaskInput): string {
  if (input.task === 'rewrite_journal_remix' && input.journalRemix) {
    return buildJournalRemixPrompt(input.journalRemix);
  }
  if (
    input.task === 'analyze_marketing_effectiveness' &&
    input.marketingAnalysisContext
  ) {
    return [
      'task: analyze_marketing_effectiveness',
      `campaignId: ${input.marketingAnalysisContext.campaignId}`,
      `campaignTitle: ${input.marketingAnalysisContext.campaignTitle}`,
      'Use only the deterministic insight summary below.',
      'Recommendations are review proposals. Do not modify campaigns, promotions, schedules, approvals, or publishing state.',
      'Do not infer website visits, conversions, causality, demographics, or revenue from Buffer metrics.',
      'Every evidence metricId and promotionId must appear in the supplied summary.',
      'Return JSON: {"summary":string,"recommendations":[{"title":string,"rationale":string,"action":string,"confidence":"low"|"medium"|"high","evidence":[{"metricId":string,"promotionIds":string[]}]}],"limitations":string[]}',
      `deterministicInsights:\n${JSON.stringify(input.marketingAnalysisContext.insights, null, 2)}`,
    ].join('\n\n');
  }
  if (input.task === 'generate_marketing_variants' && input.marketingContext) {
    const context = {
      ...input.marketingContext,
      sources: input.marketingContext.sources.map(({ path: _path, ...source }) => source),
    };
    const sourceRefs = [
      ...input.marketingContext.sourceRecordIds,
      ...input.marketingContext.sources
        .filter((source) => source.excerpt.trim().length > 0)
        .map((source) => `${source.ref.categoryId}/${source.ref.entryId}`),
    ];
    return [
      'task: generate_marketing_variants',
      `title: ${input.marketingContext.campaign.title}`,
      `selectedChannels: ${input.marketingContext.channels.join(', ')}`,
      `knownSourceRefs: ${sourceRefs.join(', ')}`,
      'Use only the supplied context for factual claims. Creative positioning is allowed when marked "creative".',
      'Any factual claim without a known sourceRef must use grounding "needs_human_verification".',
      'Never include approvalState, scheduledAt, transport, publishing, messaging, or other side effects.',
      'Return JSON with this shape:',
      '{"strategy":{"objective":string,"audience":string,"keyMessage":string,"callToAction":string,"rationale":string},"angles":[{"id":string,"title":string,"rationale":string,"claims":[{"text":string,"grounding":"grounded"|"creative"|"needs_human_verification","sourceRefs":string[]}]}],"variants":[{"id":string,"angleId":string,"channel":string,"title":string,"body":string,"callToAction"?:string,"targetUrl"?:string,"claims":[{"text":string,"grounding":string,"sourceRefs":string[]}]}]}',
      `context:\n${JSON.stringify(context, null, 2)}`,
    ].join('\n\n');
  }

  if (input.task === 'add_new_asset') {
    const ips =
      input.availableIps
        ?.map((ip) => `- ${ip.id} | slug=${ip.slug} | ${ip.title}`)
        .join('\n') ?? '';
    const preferredIp = input.entityId;
    return [
      `task: add_new_asset`,
      `preferredIpId: ${preferredIp}`,
      `availableIps:\n${ips}`,
      'Inspect the source materials below and propose fields for a NEW asset.',
      'Do not invent paths inside the MMG library. Do not claim the asset was created.',
      'Return JSON: {"asset":{"title":string,"slug":string,"assetType":string,"status":string,"ipId":string,"priority"?:string,"code"?:string,"tags"?:string[],"externalAssetFolder"?:string},"rationale":string,"evidence":string[],"summaryMarkdown"?:string}',
      `assetType must be one of: ${ASSET_TYPES.join(', ')}`,
      `status must be one of: ${ASSET_STATUSES.join(', ')}`,
      'slug must be lowercase kebab-case (a-z, 0-9, hyphens).',
      'Prefer status "idea" unless the sources clearly show further progress.',
      'If sources share a common parent folder, you may set externalAssetFolder to that absolute path.',
      'ipId must be one of availableIps (prefer preferredIpId when sensible).',
      `sources:\n${formatInspectionsForPrompt(input.sourceInspections ?? [])}`,
    ].join('\n\n');
  }

  const focus = input.context.entities.find((e) => e.id === input.entityId);
  const title = focus?.title ?? input.entityId;
  const excerpt = input.context.markdownExcerpts
    .map((e) => `${e.provenance}: ${e.excerpt.slice(0, 400)}`)
    .join('\n');
  const coverage =
    input.coverage
      ?.filter((c) => c.assetId === input.entityId && c.state === 'missing')
      .slice(0, 12)
      .map((c) => `${c.kind}/${c.expectation}`)
      .join(', ') ?? '';

  return [
    `task: ${input.task}`,
    `entityId: ${input.entityId}`,
    `title: ${title}`,
    `contextScope: ${input.context.scope}`,
    `markdown:\n${excerpt}`,
    coverage ? `missingCoverage: ${coverage}` : '',
    'Respond with a JSON object matching the task schema.',
  ]
    .filter(Boolean)
    .join('\n');
}

function parseJsonObject(
  text: string,
): { ok: true; value: Record<string, unknown> } | { ok: false; message: string } {
  try {
    const cleaned = text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const value = JSON.parse(cleaned) as unknown;
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return { ok: false, message: 'Expected a JSON object' };
    }
    return { ok: true, value: value as Record<string, unknown> };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'JSON parse failed',
    };
  }
}

function validateTaskPayload(
  task: BoundedAiTask,
  payload: Record<string, unknown>,
  input: RunAiTaskInput,
):
  | { ok: true; notes: string[]; payload?: Record<string, unknown> }
  | { ok: false; message: string } {
  const notes: string[] = [];
  switch (task) {
    case 'summarise_asset':
      if (typeof payload.summary !== 'string' || payload.summary.length < 8) {
        return { ok: false, message: 'summarise_asset requires string summary' };
      }
      break;
    case 'suggest_tags':
      if (!Array.isArray(payload.tags) || payload.tags.length === 0) {
        return { ok: false, message: 'suggest_tags requires non-empty tags array' };
      }
      notes.push(`${payload.tags.length} tags proposed`);
      break;
    case 'propose_relationships':
      if (!Array.isArray(payload.relationships)) {
        return { ok: false, message: 'propose_relationships requires relationships array' };
      }
      break;
    case 'explain_coverage_gaps':
      if (!Array.isArray(payload.gaps)) {
        return { ok: false, message: 'explain_coverage_gaps requires gaps array' };
      }
      break;
    case 'score_publication_appeal': {
      const scores = ['overallScore', 'abstractAppeal', 'clarity', 'discoverability'] as const;
      for (const key of scores) {
        const v = payload[key];
        if (typeof v !== 'number' || v < 0 || v > 100) {
          return { ok: false, message: `score_publication_appeal requires ${key} 0–100` };
        }
      }
      if (typeof payload.summary !== 'string' || payload.summary.length < 8) {
        return { ok: false, message: 'score_publication_appeal requires summary string' };
      }
      if (!Array.isArray(payload.suggestions)) {
        return { ok: false, message: 'score_publication_appeal requires suggestions array' };
      }
      notes.push(`appeal overall ${payload.overallScore}`);
      break;
    }
    case 'add_new_asset': {
      const asset = payload.asset;
      if (!asset || typeof asset !== 'object' || Array.isArray(asset)) {
        return { ok: false, message: 'add_new_asset requires asset object' };
      }
      const a = asset as Record<string, unknown>;
      if (typeof a.title !== 'string' || !a.title.trim()) {
        return { ok: false, message: 'add_new_asset.asset.title is required' };
      }
      if (typeof a.slug !== 'string' || !SLUG_RE.test(a.slug)) {
        return { ok: false, message: 'add_new_asset.asset.slug must be kebab-case' };
      }
      if (typeof a.assetType !== 'string' || !(ASSET_TYPES as readonly string[]).includes(a.assetType)) {
        return { ok: false, message: 'add_new_asset.asset.assetType is invalid' };
      }
      if (typeof a.status !== 'string' || !(ASSET_STATUSES as readonly string[]).includes(a.status)) {
        return { ok: false, message: 'add_new_asset.asset.status is invalid' };
      }
      if (typeof a.ipId !== 'string' || !a.ipId.trim()) {
        return { ok: false, message: 'add_new_asset.asset.ipId is required' };
      }
      const knownIps = new Set((input.availableIps ?? []).map((ip) => ip.id));
      if (knownIps.size > 0 && !knownIps.has(a.ipId)) {
        return { ok: false, message: 'add_new_asset.asset.ipId must match an available IP class' };
      }
      if (a.priority != null && !(ASSET_PRIORITIES as readonly string[]).includes(String(a.priority))) {
        return { ok: false, message: 'add_new_asset.asset.priority is invalid' };
      }
      if (a.code != null && (typeof a.code !== 'string' || !a.code.trim())) {
        return { ok: false, message: 'add_new_asset.asset.code must be a non-empty string when set' };
      }
      if (a.tags != null && !Array.isArray(a.tags)) {
        return { ok: false, message: 'add_new_asset.asset.tags must be an array when set' };
      }
      if (
        a.externalAssetFolder != null &&
        (typeof a.externalAssetFolder !== 'string' || !a.externalAssetFolder.trim())
      ) {
        return {
          ok: false,
          message: 'add_new_asset.asset.externalAssetFolder must be a path string when set',
        };
      }
      // Strip privileged identity fields if the model invented them — apply fills these.
      delete a.id;
      delete a.$schema;
      delete a.schemaVersion;
      delete a.entityType;
      notes.push(`Proposed asset "${a.title}" (${a.slug})`);
      break;
    }
    case 'generate_marketing_variants': {
      if (!input.marketingContext) {
        return { ok: false, message: 'Marketing context is missing' };
      }
      const result = validateMarketingVariantsPayload(payload, input.marketingContext);
      if (!result.ok) return result;
      return {
        ok: true,
        notes: result.notes,
        payload: result.payload as unknown as Record<string, unknown>,
      };
    }
    case 'rewrite_journal_remix': {
      const result = validateJournalRemixPayload(payload, {
        selectionOnly: Boolean(input.journalRemix?.selection?.trim()),
      });
      if (!result.ok) return result;
      return { ok: true, notes: result.notes, payload: result.payload };
    }
    case 'analyze_marketing_effectiveness': {
      if (!input.marketingAnalysisContext) {
        return { ok: false, message: 'Marketing analysis context is missing' };
      }
      const result = validateMarketingAnalysisPayload(
        payload,
        input.marketingAnalysisContext,
      );
      if (!result.ok) return result;
      return {
        ok: true,
        notes: result.notes,
        payload: result.payload as unknown as Record<string, unknown>,
      };
    }
    default:
      return { ok: false, message: `Unknown task` };
  }
  return { ok: true, notes };
}
