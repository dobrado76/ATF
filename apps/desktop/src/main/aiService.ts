import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import {
  buildContextPackage,
  decideMarketingVariant,
  describeDisclosure,
  inspectSourcePaths,
  isMarketingAnalysisPayload,
  isMarketingVariantsPayload,
  listOpenAiCompatibleModels,
  MAX_MARKETING_BRAND_GUIDANCE,
  MAX_MARKETING_CONTEXT_CHARS,
  MAX_MARKETING_IDEAS,
  MAX_MARKETING_SOURCE_DOCUMENTS,
  MARKETING_VARIANTS_TASK_VERSION,
  marketingContextSize,
  normalizeMarketingChannels,
  readIndex,
  rebuildIndex,
  runBoundedAiTask,
  type AiProposal,
  type AiProviderConfig,
  type BoundedAiTask,
  type ContextScope,
  type ContextPackage,
  type MarketingGenerationContext,
  type MarketingAnalysisContext,
  type MarketingClaim,
  type MarketingContextRecord,
  type MarketingProfileContext,
  type MarketingVariantDraft,
  type MarketingVariantsPayload,
} from '@mmg/domain';
import { serializeCanonicalJson } from '@mmg/schemas';
import type {
  AiDisclosureDto,
  AiListModelsResultDto,
  AiProposalDto,
  AiRunTaskResultDto,
  MarketingAnalysisApplyResultDto,
  MarketingGenerationRequestDto,
  MarketingProposalApplyResultDto,
  MarketingVariantPatchDto,
  MarketingVariantStatusDto,
} from '../shared/contracts.js';
import { libraryService } from './libraryService.js';
import { loadSettings } from './settingsStore.js';
import {
  applyMarketingPromotionDraft,
  applyMarketingStrategyDraft,
  applySummary,
  applyRelationships,
  applyNewAsset,
  assetDirOf,
} from './proposalApply.js';
import { documentsService } from './documentsService.js';
import { marketingInsightsService } from './marketingInsightsService.js';
import { demoLiveAiAllowed } from './demoIsolation.js';

function proposalsPath(): string {
  return path.join(app.getPath('userData'), 'ai-proposals.json');
}

function toConfig(): AiProviderConfig {
  if (
    (process.env.MMG_E2E_AI_MOCK === '1' &&
    typeof process.env.MMG_E2E_LIBRARY_ROOT === 'string')
    || !demoLiveAiAllowed()
  ) {
    return { enabled: true, kind: 'mock', model: 'mock-1.0' };
  }
  const s = loadSettings();
  return {
    enabled: s.aiEnabled,
    kind: s.aiProvider,
    baseUrl: s.aiBaseUrl,
    model: s.aiModel,
    apiKey: s.aiApiKey || undefined,
  };
}

/** Discover models from the configured (or draft) OpenAI-compatible endpoint. */
export async function listAiModels(input?: {
  baseUrl?: string;
  apiKey?: string;
}): Promise<AiListModelsResultDto> {
  const s = loadSettings();
  return listOpenAiCompatibleModels({
    baseUrl: (input?.baseUrl ?? s.aiBaseUrl).trim(),
    apiKey: (input?.apiKey ?? s.aiApiKey) || undefined,
  });
}

function readProposals(): AiProposal[] {
  const file = proposalsPath();
  if (!fs.existsSync(file)) return [];
  return JSON.parse(fs.readFileSync(file, 'utf8')) as AiProposal[];
}

export function listAiProposals(): AiProposalDto[] {
  return readProposals().map(({ rawText: _rawText, ...proposal }) => proposal);
}

function persistProposals(rows: AiProposal[]): void {
  fs.mkdirSync(path.dirname(proposalsPath()), { recursive: true });
  fs.writeFileSync(proposalsPath(), serializeCanonicalJson(rows), 'utf8');
}

export function previewDisclosure(input: {
  scope: ContextScope;
  focusId?: string;
  sourcePaths?: string[];
}): AiDisclosureDto {
  const root = libraryService.assertOpen();
  const index = readIndex(root) ?? rebuildIndex(root);
  const context = buildContextPackage({
    libraryRoot: root,
    index,
    scope: input.scope,
    focusId: input.focusId,
    includeRecords: false,
  });
  return describeDisclosure({
    config: toConfig(),
    context,
    extraPaths: input.sourcePaths,
  });
}

function recordText(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function recordStrings(record: Record<string, unknown>, key: string): string[] {
  const value = record[key];
  return Array.isArray(value)
    ? value
        .filter((candidate): candidate is string => typeof candidate === 'string')
        .map((candidate) => candidate.trim())
        .filter(Boolean)
    : [];
}

function recordSummary(record: Record<string, unknown>): string | undefined {
  return (
    recordText(record, 'summary') ??
    recordText(record, 'description') ??
    recordText(record, 'notes')
  )?.slice(0, 1_200);
}

function marketingClaims(value: unknown): MarketingClaim[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 24).flatMap((candidate) => {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return [];
    const claim = candidate as Record<string, unknown>;
    const text = recordText(claim, 'text');
    const grounding = recordText(claim, 'grounding');
    if (
      !text ||
      !grounding ||
      !['grounded', 'creative', 'needs_human_verification'].includes(grounding)
    ) {
      return [];
    }
    return [{
      text: text.slice(0, 1_000),
      grounding: grounding as MarketingClaim['grounding'],
      sourceRefs: recordStrings(claim, 'sourceRefs').slice(0, 20),
    }];
  });
}

function profileDocumentRefs(
  record: Record<string, unknown>,
): Array<{ categoryId: string; entryId: string }> {
  return Array.isArray(record.documentRefs)
    ? record.documentRefs.slice(0, MAX_MARKETING_BRAND_GUIDANCE).flatMap((candidate) => {
        if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return [];
        const ref = candidate as Record<string, unknown>;
        const categoryId = recordText(ref, 'categoryId');
        const entryId = recordText(ref, 'entryId');
        return categoryId && entryId ? [{ categoryId, entryId }] : [];
      })
    : [];
}

function documentRefKey(ref: { categoryId: string; entryId: string }): string {
  return `${ref.categoryId}/${ref.entryId}`;
}

function buildMarketingGenerationContext(request: MarketingGenerationRequestDto): {
  context: ReturnType<typeof buildContextPackage>;
  marketingContext: MarketingGenerationContext;
} {
  if (request.sourceDocuments.length > MAX_MARKETING_SOURCE_DOCUMENTS) {
    throw new Error(`Select at most ${MAX_MARKETING_SOURCE_DOCUMENTS} source documents.`);
  }
  if (request.brandGuidance.length > MAX_MARKETING_BRAND_GUIDANCE) {
    throw new Error(`Select at most ${MAX_MARKETING_BRAND_GUIDANCE} brand-guidance documents.`);
  }
  const ideaIds = [...new Set(request.ideaIds ?? [])];
  if (ideaIds.length > MAX_MARKETING_IDEAS) {
    throw new Error(`Select at most ${MAX_MARKETING_IDEAS} marketing Ideas.`);
  }
  const campaign = libraryService.get(request.campaignId);
  if (!campaign || campaign.summary.entityType !== 'campaign') {
    throw new Error(`Campaign not found: ${request.campaignId}`);
  }
  const asset = libraryService.get(request.assetId);
  if (!asset || asset.summary.entityType !== 'asset') {
    throw new Error(`Asset not found: ${request.assetId}`);
  }
  const channels = normalizeMarketingChannels(request.channels);
  if (channels.length === 0) throw new Error('Select at least one supported marketing channel.');
  if (channels.length !== new Set(request.channels).size) {
    throw new Error('One or more selected marketing channels are unknown or duplicated.');
  }

  const profileId = recordText(campaign.record, 'marketingProfileId');
  const profile = profileId ? libraryService.get(profileId) : null;
  if (profileId && (!profile || profile.summary.entityType !== 'marketing_profile')) {
    throw new Error(`Marketing profile not found: ${profileId}`);
  }
  const automaticBrandGuidance = profile
    ? profileDocumentRefs(profile.record)
    : [];
  const allBrandGuidance = [
    ...new Map(
      [...automaticBrandGuidance, ...request.brandGuidance].map((ref) => [
        documentRefKey(ref),
        ref,
      ]),
    ).values(),
  ];
  if (allBrandGuidance.length > MAX_MARKETING_BRAND_GUIDANCE) {
    throw new Error(
      `Campaign profile and selected guidance exceed the ${MAX_MARKETING_BRAND_GUIDANCE}-document brand limit.`,
    );
  }
  const selectedIdeas = ideaIds.map((ideaId) => {
    const idea = libraryService.get(ideaId);
    if (!idea || idea.summary.entityType !== 'marketing_idea') {
      throw new Error(`Marketing Idea not found: ${ideaId}`);
    }
    return idea;
  });

  const requestedSources = [
    ...request.sourceDocuments.map((ref) => ({ ref, role: 'source' as const })),
    ...allBrandGuidance.map((ref) => ({ ref, role: 'brand_guidance' as const })),
  ];
  const seenRefs = new Set<string>();
  const resolvedSources = requestedSources.map(({ ref, role }) => {
    const key = documentRefKey(ref);
    if (seenRefs.has(key)) throw new Error(`Document selected more than once: ${key}`);
    seenRefs.add(key);
    const resolved = documentsService.resolveEntryLink(
      `mmg://documents/${encodeURIComponent(ref.categoryId)}/${encodeURIComponent(ref.entryId)}`,
    );
    if (!resolved.ok) throw new Error(`${key}: ${resolved.message}`);
    if (resolved.kind !== 'file') throw new Error(`${key}: select a document file, not a folder.`);
    return { ref, role, resolved };
  });
  const inspections = inspectSourcePaths(
    resolvedSources.map((source) => source.resolved.absolutePath),
  );
  const inspectionByPath = new Map(
    inspections
      .filter((inspection) => inspection.path)
      .map((inspection) => [path.normalize(inspection.path), inspection]),
  );
  const sources = resolvedSources.map(({ ref, role, resolved }) => {
    const inspection = inspectionByPath.get(path.normalize(resolved.absolutePath));
    if (!inspection || inspection.kind === 'missing') {
      throw new Error(`${documentRefKey(ref)}: document could not be inspected.`);
    }
    const excerpt = inspection.textExcerpt ?? '';
    return {
      ref: { ...ref },
      role,
      title: resolved.title ?? path.basename(resolved.absolutePath),
      path: resolved.absolutePath,
      excerpt,
      truncated: excerpt.endsWith('…[truncated]'),
    };
  });

  const root = libraryService.assertOpen();
  const index = readIndex(root) ?? rebuildIndex(root);
  const ipId =
    recordText(campaign.record, 'ipId') ?? recordText(asset.record, 'ipId');
  const projectId = recordText(campaign.record, 'projectId');
  const ip = ipId ? libraryService.get(ipId) : null;
  const project = projectId ? libraryService.get(projectId) : null;
  const publications = libraryService
    .query({ entityType: 'publication' })
    .filter((candidate) => candidate.assetId === asset.summary.id)
    .slice(0, 20)
    .flatMap((candidate) => {
      const publication = libraryService.get(candidate.id);
      return publication ? [publication] : [];
    });
  const relatedRecords: MarketingContextRecord[] = [
    {
      id: campaign.summary.id,
      entityType: 'campaign',
      role: 'campaign',
      title: campaign.summary.title,
      status: campaign.summary.status,
      summary: recordSummary(campaign.record),
    },
    ...(ip && ip.summary.entityType === 'ip'
      ? [{
          id: ip.summary.id,
          entityType: 'ip',
          role: 'ip' as const,
          title: ip.summary.title,
          status: ip.summary.status,
          summary: recordSummary(ip.record),
        }]
      : []),
    {
      id: asset.summary.id,
      entityType: 'asset',
      role: 'asset',
      title: asset.summary.title,
      status: asset.summary.status,
      summary: recordSummary(asset.record),
    },
    ...(project && project.summary.entityType === 'project'
      ? [{
          id: project.summary.id,
          entityType: 'project',
          role: 'project' as const,
          title: project.summary.title,
          status: project.summary.status,
          summary: recordSummary(project.record),
        }]
      : []),
    ...publications.map((publication) => ({
      id: publication.summary.id,
      entityType: 'publication',
      role: 'publication' as const,
      title: publication.summary.title,
      status: publication.summary.status,
      summary: recordSummary(publication.record),
    })),
    ...selectedIdeas.map((idea) => ({
      id: idea.summary.id,
      entityType: 'marketing_idea',
      role: 'idea' as const,
      title: idea.summary.title,
      status: idea.summary.status,
      summary: recordSummary(idea.record) ?? recordText(idea.record, 'content'),
    })),
  ];
  const context = buildContextPackage({
    libraryRoot: root,
    index,
    scope: 'asset',
    focusId: asset.summary.id,
    includeRecords: false,
  });
  for (const related of relatedRecords) {
    if (context.entities.some((entity) => entity.id === related.id)) continue;
    const summary = index.entities.find((entity) => entity.id === related.id);
    if (!summary) continue;
    context.entities.push({
      id: related.id,
      entityType: related.entityType,
      title: related.title,
      path: summary.path,
      status: related.status,
    });
  }
  context.summary.entityCount = context.entities.length;
  context.summary.includedIds = context.entities.map((entity) => entity.id);
  context.notes.push(
    'Marketing context includes relationship-driven Campaign, IP, Asset, Publication, Project, selected Idea, profile, and document context.',
  );

  const profileContext: MarketingProfileContext | undefined = profile
    ? {
        id: profile.summary.id,
        title: recordText(profile.record, 'title') ?? profile.summary.id,
        voiceRules: recordStrings(profile.record, 'voiceRules').slice(0, 100),
        exclusions: recordStrings(profile.record, 'exclusions').slice(0, 100),
        defaultChannels: normalizeMarketingChannels(
          recordStrings(profile.record, 'defaultChannels'),
        ),
        documentRefs: automaticBrandGuidance,
      }
    : undefined;
  const sourceRecordIds = [
    ...new Set([
      ...relatedRecords.map((record) => record.id),
      ...(profile ? [profile.summary.id] : []),
    ]),
  ];

  const marketingContext: MarketingGenerationContext = {
    taskVersion: MARKETING_VARIANTS_TASK_VERSION,
    campaignId: campaign.summary.id,
    assetId: asset.summary.id,
    sourceRecordIds,
    campaign: {
      title: recordText(campaign.record, 'title') ?? campaign.summary.id,
      ...(recordText(campaign.record, 'objective')
        ? { objective: recordText(campaign.record, 'objective') }
        : {}),
      ...(recordText(campaign.record, 'audience')
        ? { audience: recordText(campaign.record, 'audience') }
        : {}),
      ...(recordText(campaign.record, 'keyMessage')
        ? { keyMessage: recordText(campaign.record, 'keyMessage') }
        : {}),
      ...(recordText(campaign.record, 'callToAction')
        ? { callToAction: recordText(campaign.record, 'callToAction') }
        : {}),
      ...(recordText(campaign.record, 'notes')
        ? { notes: recordText(campaign.record, 'notes') }
        : {}),
    },
    asset: {
      title: recordText(asset.record, 'title') ?? asset.summary.id,
      ...(recordText(asset.record, 'assetType')
        ? { assetType: recordText(asset.record, 'assetType') }
        : {}),
      ...(recordText(asset.record, 'status')
        ? { status: recordText(asset.record, 'status') }
        : {}),
      ...(context.markdownExcerpts[0]?.excerpt
        ? { summary: context.markdownExcerpts[0].excerpt }
        : {}),
    },
    sources,
    relatedRecords,
    ...(profileContext ? { profile: profileContext } : {}),
    ideas: selectedIdeas.map((idea) => ({
      id: idea.summary.id,
      title: recordText(idea.record, 'title') ?? idea.summary.id,
      content: recordText(idea.record, 'content') ?? '',
      tags: recordStrings(idea.record, 'tags').slice(0, 50),
      claims: marketingClaims(idea.record.claims),
    })),
    channels,
  };
  if (marketingContextSize(marketingContext) > MAX_MARKETING_CONTEXT_CHARS) {
    throw new Error(
      `Selected context exceeds the ${MAX_MARKETING_CONTEXT_CHARS.toLocaleString()} character limit.`,
    );
  }
  return { context, marketingContext };
}

export function previewMarketingDisclosure(
  request: MarketingGenerationRequestDto,
): AiDisclosureDto {
  const { context, marketingContext } = buildMarketingGenerationContext(request);
  const disclosure = describeDisclosure({
    config: toConfig(),
    context,
    extraPaths: marketingContext.sources.map((source) => source.path),
  });
  return {
    ...disclosure,
    sourceRecordIds: marketingContext.sourceRecordIds,
    documentRefs: marketingContext.sources.map((source) => ({ ...source.ref })),
    truncated: marketingContext.sources.some((source) => source.truncated),
    contextRecords: marketingContext.relatedRecords.map((record) => ({
      id: record.id,
      entityType: record.entityType,
      title: record.title,
      role: record.role,
    })),
    ...(marketingContext.profile
      ? {
          marketingProfile: {
            id: marketingContext.profile.id,
            title: marketingContext.profile.title,
            voiceRuleCount: marketingContext.profile.voiceRules.length,
            exclusionCount: marketingContext.profile.exclusions.length,
            documentRefs: marketingContext.profile.documentRefs.map((ref) => ({
              ...ref,
            })),
          },
        }
      : {}),
  };
}

export async function runMarketingGeneration(input: {
  request: MarketingGenerationRequestDto;
  disclosureAccepted?: boolean;
}): Promise<AiRunTaskResultDto> {
  let assembled: ReturnType<typeof buildMarketingGenerationContext>;
  try {
    assembled = buildMarketingGenerationContext(input.request);
  } catch (error) {
    return {
      ok: false,
      code: 'invalid_context',
      message: error instanceof Error ? error.message : String(error),
    };
  }
  const result = await runBoundedAiTask({
    config: toConfig(),
    task: 'generate_marketing_variants',
    entityId: input.request.campaignId,
    entityType: 'campaign',
    context: assembled.context,
    marketingContext: assembled.marketingContext,
    disclosureAccepted: input.disclosureAccepted,
  });
  if (!result.ok) return result;
  const all = readProposals();
  all.unshift(result.proposal);
  persistProposals(all.slice(0, 200));
  return { ok: true, proposal: proposalDto(result.proposal) };
}

function buildMarketingAnalysisContext(
  campaignId: string,
):
  | {
      ok: true;
      context: ContextPackage;
      analysis: MarketingAnalysisContext;
    }
  | { ok: false; code: string; message: string } {
  const root = libraryService.assertOpen();
  const index = readIndex(root) ?? rebuildIndex(root);
  const campaign = index.entities.find(
    (entity) => entity.id === campaignId && entity.entityType === 'campaign',
  );
  if (!campaign) {
    return {
      ok: false,
      code: 'not_found',
      message: `Campaign not found: ${campaignId}`,
    };
  }
  const insights = marketingInsightsService.summary(campaignId);
  if (!insights) {
    return {
      ok: false,
      code: 'not_found',
      message: `Campaign insights are unavailable: ${campaignId}`,
    };
  }
  const promotionIds = new Set(
    index.entities
      .filter(
        (entity) =>
          entity.entityType === 'promotion' &&
          entity.campaignId === campaignId,
      )
      .map((entity) => entity.id),
  );
  const metricIds = new Set(
    insights.metrics.map((metric) => metric.metricId),
  );
  const selected = index.entities.filter(
    (entity) =>
      entity.id === campaignId ||
      promotionIds.has(entity.id) ||
      (entity.entityType === 'metric_definition' &&
        metricIds.has(entity.id)) ||
      (entity.entityType === 'metric_observation' &&
        (entity.campaignId === campaignId ||
          Boolean(entity.promotionId && promotionIds.has(entity.promotionId)))),
  );
  const context: ContextPackage = {
    scope: 'global',
    focusId: campaignId,
    generatedAt: new Date().toISOString(),
    bounded: true,
    summary: {
      libraryId: index.libraryId,
      entityCount: selected.length,
      includedIds: selected.map((entity) => entity.id),
    },
    entities: selected.map((entity) => ({
      id: entity.id,
      entityType: entity.entityType,
      title: entity.title,
      path: entity.path,
      status: entity.status,
    })),
    markdownExcerpts: [],
    relationships: [],
    notes: [
      'Marketing analysis receives deterministic derived insights; raw canonical records are not included.',
    ],
  };
  return {
    ok: true,
    context,
    analysis: {
      taskVersion: insights.taskVersion,
      campaignId,
      campaignTitle: campaign.title ?? campaignId,
      insights,
    },
  };
}

export function previewMarketingAnalysisDisclosure(
  campaignId: string,
): AiDisclosureDto {
  const assembled = buildMarketingAnalysisContext(campaignId);
  if (!assembled.ok) throw new Error(assembled.message);
  return {
    ...describeDisclosure({
      config: toConfig(),
      context: assembled.context,
    }),
    sourceRecordIds: assembled.context.summary.includedIds,
    contextRecords: assembled.context.entities.map((entity) => ({
      id: entity.id,
      entityType: entity.entityType,
      title: entity.title,
      role:
        entity.id === campaignId
          ? 'campaign'
          : entity.entityType === 'promotion'
            ? 'compared promotion'
            : 'metric evidence',
    })),
  };
}

export async function runMarketingAnalysis(input: {
  campaignId: string;
  disclosureAccepted?: boolean;
}): Promise<AiRunTaskResultDto> {
  const assembled = buildMarketingAnalysisContext(input.campaignId);
  if (!assembled.ok) return assembled;
  const result = await runBoundedAiTask({
    config: toConfig(),
    task: 'analyze_marketing_effectiveness',
    entityId: input.campaignId,
    entityType: 'campaign',
    context: assembled.context,
    marketingAnalysisContext: assembled.analysis,
    disclosureAccepted: input.disclosureAccepted,
  });
  if (!result.ok) return result;
  const all = readProposals();
  all.unshift(result.proposal);
  persistProposals(all.slice(0, 200));
  return { ok: true, proposal: proposalDto(result.proposal) };
}

export function acceptMarketingAnalysis(
  proposalId: string,
): MarketingAnalysisApplyResultDto {
  const all = readProposals();
  const proposalIndex = all.findIndex((proposal) => proposal.id === proposalId);
  if (proposalIndex < 0) {
    return { ok: false, message: `Proposal not found: ${proposalId}` };
  }
  const proposal = all[proposalIndex]!;
  if (
    proposal.task !== 'analyze_marketing_effectiveness' ||
    !isMarketingAnalysisPayload(proposal.payload)
  ) {
    return { ok: false, message: 'Proposal is not a marketing analysis.' };
  }
  if (proposal.status === 'rejected') {
    return {
      ok: false,
      message: 'A rejected marketing analysis cannot be accepted.',
      proposal: proposalDto(proposal),
    };
  }
  if (proposal.status === 'applied') {
    return {
      ok: false,
      message: 'This analysis has already been saved as a report.',
      proposal: proposalDto(proposal),
    };
  }
  const campaign = libraryService.get(proposal.payload.campaignId);
  if (!campaign || campaign.summary.entityType !== 'campaign') {
    return { ok: false, message: 'The source Campaign no longer exists.' };
  }
  const created = libraryService.create({
    entityType: 'report',
    record: {
      title: `${campaign.summary.title ?? campaign.summary.id} — marketing effectiveness`,
      reportType: 'marketing_effectiveness',
      status: 'final',
      generatedAt: new Date().toISOString(),
      summary: proposal.payload.summary,
      extensions: {
        campaignId: campaign.summary.id,
        proposalId,
        provider: proposal.provider,
        model: proposal.model,
        analysis: proposal.payload,
        deterministicInsights: proposal.payload.sourceInsights,
      },
    },
  });
  if (!created.ok) return { ok: false, message: created.message };
  const next: AiProposal = { ...proposal, status: 'applied' };
  all[proposalIndex] = next;
  persistProposals(all);
  return {
    ok: true,
    message: 'Marketing analysis accepted and saved as a canonical report.',
    report: created.detail,
    proposal: proposalDto(next),
  };
}

export async function runAiTask(input: {
  task: BoundedAiTask;
  entityId: string;
  scope?: ContextScope;
  disclosureAccepted?: boolean;
  sourcePaths?: string[];
}): Promise<AiRunTaskResultDto> {
  const root = libraryService.assertOpen();
  const index = readIndex(root) ?? rebuildIndex(root);

  if (input.task === 'add_new_asset') {
    return runAddNewAssetTask(input);
  }

  const entity = index.entities.find((e) => e.id === input.entityId);
  if (!entity) {
    return { ok: false, code: 'not_found', message: `Entity not found: ${input.entityId}` };
  }

  const scope: ContextScope =
    input.scope ?? (entity.entityType === 'ip' ? 'ip' : 'asset');
  const context = buildContextPackage({
    libraryRoot: root,
    index,
    scope,
    focusId: input.entityId,
    includeRecords: true,
  });

  const result = await runBoundedAiTask({
    config: toConfig(),
    task: input.task,
    entityId: input.entityId,
    entityType: entity.entityType,
    context,
    coverage: index.coverage,
    disclosureAccepted: input.disclosureAccepted,
  });

  if (!result.ok) return result;

  const all = readProposals();
  all.unshift(result.proposal);
  persistProposals(all.slice(0, 200));
  return { ok: true, proposal: proposalDto(result.proposal) };
}

async function runAddNewAssetTask(input: {
  entityId: string;
  disclosureAccepted?: boolean;
  sourcePaths?: string[];
}): Promise<AiRunTaskResultDto> {
  const paths = (input.sourcePaths ?? []).map((p) => p.trim()).filter(Boolean);
  if (paths.length === 0) {
    return {
      ok: false,
      code: 'missing_sources',
      message: 'Select one or more files or folders to inspect.',
    };
  }

  const root = libraryService.assertOpen();
  const index = readIndex(root) ?? rebuildIndex(root);
  const ip = index.entities.find((e) => e.id === input.entityId && e.entityType === 'ip');
  if (!ip) {
    return { ok: false, code: 'not_found', message: `IP class not found: ${input.entityId}` };
  }

  const inspections = inspectSourcePaths(paths);
  const availableIps = index.entities
    .filter((e) => e.entityType === 'ip')
    .map((e) => {
      const slugMatch = /^ip\/([^/]+)\//.exec(e.path.replaceAll('\\', '/'));
      return {
        id: e.id,
        title: e.title ?? e.id,
        slug: slugMatch?.[1] ?? e.id,
      };
    });

  const context = buildContextPackage({
    libraryRoot: root,
    index,
    scope: 'ip',
    focusId: input.entityId,
    includeRecords: false,
  });

  const result = await runBoundedAiTask({
    config: toConfig(),
    task: 'add_new_asset',
    entityId: input.entityId,
    entityType: 'ip',
    context,
    disclosureAccepted: input.disclosureAccepted,
    sourceInspections: inspections,
    availableIps,
  });

  if (!result.ok) return result;

  // Attach source paths into payload for review UI (does not create canonical data).
  result.proposal.payload = {
    ...result.proposal.payload,
    sourcePaths: paths,
  };

  const all = readProposals();
  all.unshift(result.proposal);
  persistProposals(all.slice(0, 200));
  return { ok: true, proposal: proposalDto(result.proposal) };
}

export function setAiProposalStatus(
  id: string,
  status: 'approved' | 'rejected',
): AiProposalDto {
  const all = readProposals();
  const idx = all.findIndex((p) => p.id === id);
  if (idx < 0) throw new Error(`Proposal not found: ${id}`);
  all[idx] = { ...all[idx]!, status };
  persistProposals(all);
  return proposalDto(all[idx]!);
}

function marketingPayloadOf(proposal: AiProposal): MarketingVariantsPayload {
  if (proposal.task !== 'generate_marketing_variants' || !isMarketingVariantsPayload(proposal.payload)) {
    throw new Error('Proposal is not a marketing-generation proposal.');
  }
  return proposal.payload;
}

function proposalDto(proposal: AiProposal): AiProposalDto {
  const { rawText: _rawText, ...dto } = proposal;
  return dto;
}

function updateStoredProposal(
  proposalId: string,
  update: (proposal: AiProposal) => AiProposal,
): AiProposalDto {
  const all = readProposals();
  const index = all.findIndex((proposal) => proposal.id === proposalId);
  if (index < 0) throw new Error(`Proposal not found: ${proposalId}`);
  all[index] = update(all[index]!);
  persistProposals(all);
  return proposalDto(all[index]!);
}

export function updateMarketingVariant(
  proposalId: string,
  variantId: string,
  patch: MarketingVariantPatchDto,
): AiProposalDto {
  return updateStoredProposal(proposalId, (proposal) => {
    const payload = marketingPayloadOf(proposal);
    const index = payload.variants.findIndex((variant) => variant.id === variantId);
    if (index < 0) throw new Error(`Marketing variant not found: ${variantId}`);
    const current = payload.variants[index]!;
    if (current.status === 'applied') throw new Error('An applied variant cannot be edited.');
    const title = patch.title == null ? current.title : patch.title.trim().slice(0, 200);
    const body = patch.body == null ? current.body : patch.body.trim().slice(0, 8_000);
    if (!title || !body) throw new Error('Variant title and body are required.');
    const targetUrl =
      patch.targetUrl == null ? current.targetUrl : patch.targetUrl.trim().slice(0, 2_000);
    if (targetUrl && !/^https?:\/\//i.test(targetUrl)) {
      throw new Error('Target URL must start with http:// or https://.');
    }
    const next: MarketingVariantDraft = {
      ...current,
      title,
      body,
      ...(patch.callToAction == null
        ? {}
        : { callToAction: patch.callToAction.trim().slice(0, 1_000) || undefined }),
      ...(patch.targetUrl == null ? {} : { targetUrl: targetUrl || undefined }),
      status: 'pending',
      editedAt: new Date().toISOString(),
    };
    const variants = [...payload.variants];
    variants[index] = next;
    return {
      ...proposal,
      status: 'pending',
      payload: { ...payload, variants } as unknown as Record<string, unknown>,
    };
  });
}

export function setMarketingVariantStatus(
  proposalId: string,
  variantId: string,
  status: MarketingVariantStatusDto,
): AiProposalDto {
  return updateStoredProposal(proposalId, (proposal) => {
    const payload = marketingPayloadOf(proposal);
    const nextPayload = decideMarketingVariant(payload, variantId, status);
    return {
      ...proposal,
      payload: nextPayload as unknown as Record<string, unknown>,
    };
  });
}

export function applyMarketingVariant(
  proposalId: string,
  variantId: string,
): MarketingProposalApplyResultDto {
  const all = readProposals();
  const proposalIndex = all.findIndex((proposal) => proposal.id === proposalId);
  if (proposalIndex < 0) return { ok: false, message: `Proposal not found: ${proposalId}` };
  const proposal = all[proposalIndex]!;
  let payload: MarketingVariantsPayload;
  try {
    payload = marketingPayloadOf(proposal);
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
  const variantIndex = payload.variants.findIndex((variant) => variant.id === variantId);
  if (variantIndex < 0) return { ok: false, message: `Marketing variant not found: ${variantId}` };
  const variant = payload.variants[variantIndex]!;
  if (variant.status === 'applied' && variant.createdPromotionId) {
    return {
      ok: true,
      message: 'This variant was already applied.',
      created: [variant.createdPromotionId],
      proposal: proposalDto(proposal),
    };
  }
  if (variant.status !== 'accepted') {
    return { ok: false, message: 'Accept the variant before creating a draft Promotion.' };
  }
  const outcome = applyMarketingPromotionDraft({
    proposalId,
    provider: proposal.provider,
    model: proposal.model,
    payload,
    variant,
  });
  if (!outcome.ok) return outcome;

  const variants = [...payload.variants];
  variants[variantIndex] = {
    ...variant,
    status: 'applied',
    createdPromotionId: outcome.created?.[0],
  };
  const next: AiProposal = {
    ...proposal,
    status: variants.every((candidate) =>
      candidate.status === 'applied' || candidate.status === 'rejected'
    )
      ? 'applied'
      : 'pending',
    payload: { ...payload, variants } as unknown as Record<string, unknown>,
  };
  all[proposalIndex] = next;
  persistProposals(all);
  return { ...outcome, proposal: proposalDto(next) };
}

export function applyMarketingStrategy(
  proposalId: string,
): MarketingProposalApplyResultDto {
  const all = readProposals();
  const proposalIndex = all.findIndex((proposal) => proposal.id === proposalId);
  if (proposalIndex < 0) return { ok: false, message: `Proposal not found: ${proposalId}` };
  const proposal = all[proposalIndex]!;
  let payload: MarketingVariantsPayload;
  try {
    payload = marketingPayloadOf(proposal);
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
  if (payload.strategy.status === 'applied') {
    return { ok: true, message: 'This strategy draft was already applied.', proposal: proposalDto(proposal) };
  }
  const outcome = applyMarketingStrategyDraft({
    campaignId: payload.campaignId,
    strategy: payload.strategy,
  });
  if (!outcome.ok) return outcome;
  const next: AiProposal = {
    ...proposal,
    payload: {
      ...payload,
      strategy: {
        ...payload.strategy,
        status: 'applied',
        appliedAt: new Date().toISOString(),
      },
    } as unknown as Record<string, unknown>,
  };
  all[proposalIndex] = next;
  persistProposals(all);
  return { ...outcome, proposal: proposalDto(next) };
}

/**
 * Apply an approved AI proposal to canonical records. Summaries write to `summary.md`;
 * proposed relationships become validated relationship entities. New-asset proposals
 * create a validated asset via libraryService.create — never from the model alone.
 */
export function applyAiProposal(id: string): { ok: boolean; message: string; created?: string[] } {
  const all = readProposals();
  const idx = all.findIndex((p) => p.id === id);
  if (idx < 0) return { ok: false, message: `Proposal not found: ${id}` };
  const proposal = all[idx]!;
  const provenance = `${proposal.provider}/${proposal.model}`;

  let outcome: { ok: boolean; message: string; created?: string[] };
  if (proposal.task === 'summarise_asset') {
    outcome = applySummary(proposal.entityId, String(proposal.payload.summary ?? ''), provenance);
  } else if (proposal.task === 'propose_relationships') {
    const rels = Array.isArray(proposal.payload.relationships) ? proposal.payload.relationships : [];
    outcome = applyRelationships(proposal.entityId, rels, assetDirOf(proposal.entityId));
  } else if (proposal.task === 'add_new_asset') {
    outcome = applyNewAsset(proposal.payload, provenance);
  } else {
    outcome = {
      ok: false,
      message: `Task '${proposal.task}' is review-only; no canonical target field exists yet.`,
    };
  }

  if (outcome.ok) {
    all[idx] = { ...proposal, status: 'applied' };
    persistProposals(all);
  }
  return outcome;
}
