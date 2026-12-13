import type {
  MarketingStrategyDraft,
  MarketingVariantDraft,
  MarketingVariantsPayload,
} from '@mmg/domain';
import {
  slugifyLibraryFolder,
  validateIntegrationProposal,
  type ValidatedIntegrationProposal,
} from '@mmg/domain';
import { libraryService } from './libraryService.js';

export interface ApplyOutcome {
  ok: boolean;
  message: string;
  created?: string[];
}

function assetDirFor(entityId: string): { dir?: string } {
  const detail = libraryService.get(entityId);
  if (!detail) return {};
  return { dir: detail.summary.path.replace(/\/[^/]+$/, '') };
}

type ProposalEntities = Pick<typeof libraryService, 'get' | 'create' | 'save'>;

function assetDirFromPath(pathValue: string): string | undefined {
  const normalized = pathValue.replaceAll('\\', '/');
  const slash = normalized.lastIndexOf('/');
  return slash > 0 ? normalized.slice(0, slash) : undefined;
}

function ipSlugFromPath(pathValue: string): string | undefined {
  return /^ip\/([^/]+)\//.exec(pathValue.replaceAll('\\', '/'))?.[1];
}

/** Write an AI/agent-produced summary to the entity's `summary.md` (canonical Markdown). */
export function applySummary(entityId: string, summary: string, provenance: string): ApplyOutcome {
  const { dir } = assetDirFor(entityId);
  if (!dir) return { ok: false, message: `Entity not found: ${entityId}` };
  const stamp = `\n\n<!-- Applied ${new Date().toISOString()} · provenance: ${provenance} (review-approved) -->\n`;
  const res = libraryService.writeMarkdown(`${dir}/summary.md`, `# Summary\n\n${summary.trim()}${stamp}`);
  return res.ok ? { ok: true, message: 'Summary written to summary.md' } : { ok: false, message: res.message ?? 'Write failed' };
}

/** Create canonical relationship records for each proposed edge that resolves to real entities. */
export function applyRelationships(
  fromId: string | undefined,
  rels: unknown[],
  assetDir: string | undefined,
): ApplyOutcome {
  const created: string[] = [];
  const skipped: string[] = [];
  for (const r of rels) {
    if (!r || typeof r !== 'object') continue;
    const rec = r as Record<string, unknown>;
    const toId =
      typeof rec.toId === 'string'
        ? rec.toId
        : typeof (rec.to as { entityId?: unknown } | undefined)?.entityId === 'string'
          ? String((rec.to as { entityId?: unknown }).entityId)
          : undefined;
    const from = fromId ?? (typeof rec.fromId === 'string' ? rec.fromId : undefined);
    const relType =
      typeof rec.relationshipType === 'string'
        ? rec.relationshipType
        : typeof rec.type === 'string'
          ? rec.type
          : 'related_media';
    if (!toId || !from) {
      skipped.push(JSON.stringify(rec).slice(0, 60));
      continue;
    }
    const result = libraryService.create({
      entityType: 'relationship',
      assetDir,
      record: { relationshipType: relType, from: { entityId: from }, to: { entityId: toId } },
    });
    if (result.ok) created.push(result.detail.summary.id);
    else skipped.push(result.message ?? 'create failed');
  }
  return {
    ok: created.length > 0,
    message: created.length
      ? `Created ${created.length} relationship(s)${skipped.length ? `; skipped ${skipped.length}` : ''}`
      : `No valid relationships created${skipped.length ? ` (skipped ${skipped.length})` : ''}`,
    created,
  };
}

/**
 * Create a new asset from an add_new_asset proposal payload.
 * Never copies source files into the library — only writes validated canonical JSON (+ optional summary.md).
 */
export function applyNewAsset(payload: Record<string, unknown>, provenance: string): ApplyOutcome {
  const assetRaw = payload.asset;
  if (!assetRaw || typeof assetRaw !== 'object' || Array.isArray(assetRaw)) {
    return { ok: false, message: 'Proposal payload missing asset object' };
  }
  const asset = assetRaw as Record<string, unknown>;
  const ipId = typeof asset.ipId === 'string' ? asset.ipId : '';
  const ip = libraryService.get(ipId);
  if (!ip || ip.summary.entityType !== 'ip') {
    return { ok: false, message: `IP class not found: ${ipId || '(missing)'}` };
  }
  const ipSlug =
    (typeof ip.record.slug === 'string' && ip.record.slug) ||
    /^ip\/([^/]+)\//.exec(ip.summary.path.replaceAll('\\', '/'))?.[1];
  if (!ipSlug) return { ok: false, message: 'IP class is missing a slug' };

  const record: Record<string, unknown> = {
    title: asset.title,
    slug: asset.slug,
    assetType: asset.assetType,
    status: asset.status,
    ipId,
  };
  if (typeof asset.priority === 'string') record.priority = asset.priority;
  if (typeof asset.code === 'string' && asset.code.trim()) record.code = asset.code.trim();
  if (Array.isArray(asset.tags)) {
    record.tags = asset.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0);
  }
  if (typeof asset.externalAssetFolder === 'string' && asset.externalAssetFolder.trim()) {
    record.externalAssetFolder = asset.externalAssetFolder.trim();
  }
  record.createdAt = new Date().toISOString();

  const created = libraryService.create({
    entityType: 'asset',
    ipSlug,
    record,
  });
  if (!created.ok) {
    return { ok: false, message: created.message ?? 'Failed to create asset' };
  }

  const newId = created.detail.summary.id;
  const summaryMd =
    typeof payload.summaryMarkdown === 'string' ? payload.summaryMarkdown.trim() : '';
  if (summaryMd) {
    applySummary(newId, summaryMd, provenance);
  }

  return {
    ok: true,
    message: `Created asset ${created.detail.summary.title} (${newId})`,
    created: [newId],
  };
}

export function applyMarketingPromotionDraft(input: {
  proposalId: string;
  provider: string;
  model: string;
  payload: MarketingVariantsPayload;
  variant: MarketingVariantDraft;
}): ApplyOutcome {
  const asset = libraryService.get(input.payload.assetId);
  if (!asset || asset.summary.entityType !== 'asset') {
    return { ok: false, message: `Source Asset not found: ${input.payload.assetId}` };
  }
  const campaign = libraryService.get(input.payload.campaignId);
  if (!campaign || campaign.summary.entityType !== 'campaign') {
    return { ok: false, message: `Campaign not found: ${input.payload.campaignId}` };
  }
  const assetDir = assetDirOf(asset.summary.id);
  if (!assetDir) return { ok: false, message: 'Source Asset directory could not be resolved.' };

  const acceptedAt = new Date().toISOString();
  const selectedAngle = input.payload.angles.find(
    (angle) => angle.id === input.variant.angleId,
  );
  const sourceIdeaId =
    input.payload.ideaIds?.length === 1 ? input.payload.ideaIds[0] : undefined;
  const sourceIdea = sourceIdeaId ? libraryService.get(sourceIdeaId) : null;
  const record: Record<string, unknown> = {
    title: input.variant.title,
    assetId: asset.summary.id,
    campaignId: campaign.summary.id,
    channel: input.variant.channel,
    status: 'planned',
    approvalState: 'draft',
    body: input.variant.body,
    provenance: {
      sourceKind: 'ai',
      proposalId: input.proposalId,
      provider: input.provider,
      model: input.model,
      taskVersion: input.payload.taskVersion,
      acceptedAt,
      sourceRecordIds: input.payload.sourceRecordIds,
    },
    ...(selectedAngle
      ? {
          selectedAngle: {
            id: selectedAngle.id,
            title: selectedAngle.title,
            rationale: selectedAngle.rationale,
          },
        }
      : {}),
    ...(input.variant.claims.length > 0
      ? {
          claimLineage: input.variant.claims.map((claim) => ({
            text: claim.text,
            grounding: claim.grounding,
            sourceRefs: claim.sourceRefs,
          })),
        }
      : {}),
    ...(sourceIdeaId ? { sourceIdeaId } : {}),
    ...(sourceIdea && Array.isArray(sourceIdea.record.tags)
      ? { tags: sourceIdea.record.tags }
      : {}),
  };
  if (input.variant.callToAction) record.callToAction = input.variant.callToAction;
  if (input.variant.targetUrl) record.targetUrl = input.variant.targetUrl;

  const created = libraryService.create({
    entityType: 'promotion',
    assetDir,
    record,
  });
  if (!created.ok) {
    return { ok: false, message: created.message ?? 'Failed to create draft Promotion.' };
  }
  return {
    ok: true,
    message: `Created draft Promotion ${created.detail.summary.title}.`,
    created: [created.detail.summary.id],
  };
}

export function applyMarketingStrategyDraft(input: {
  campaignId: string;
  strategy: MarketingStrategyDraft;
}): ApplyOutcome {
  const campaign = libraryService.get(input.campaignId);
  if (!campaign || campaign.summary.entityType !== 'campaign') {
    return { ok: false, message: `Campaign not found: ${input.campaignId}` };
  }
  const saved = libraryService.save({
    id: campaign.summary.id,
    expectedRevision: campaign.revision,
    record: {
      objective: input.strategy.objective,
      audience: input.strategy.audience,
      keyMessage: input.strategy.keyMessage,
      callToAction: input.strategy.callToAction,
    },
  });
  if (!saved.ok) {
    return { ok: false, message: saved.message ?? 'Failed to apply Campaign strategy.' };
  }
  return { ok: true, message: 'Applied the AI strategy draft to the Campaign.' };
}

function applyValidatedIntegrationProposal(
  proposal: ValidatedIntegrationProposal,
  input: {
    proposalId: string;
    integrationId: string;
    acceptedAt: string;
  },
  entities: ProposalEntities,
): ApplyOutcome {
  if (proposal.kind === 'campaign_strategy_update') {
    const campaign = entities.get(proposal.update.campaignId);
    if (!campaign || campaign.summary.entityType !== 'campaign') {
      return {
        ok: false,
        message: `Campaign not found: ${proposal.update.campaignId}`,
      };
    }
    const saved = entities.save({
      id: campaign.summary.id,
      expectedRevision: proposal.update.expectedRevision,
      record: proposal.update.strategy,
    });
    return saved.ok
      ? { ok: true, message: `Updated Campaign strategy for ${campaign.summary.id}.` }
      : { ok: false, message: saved.message ?? 'Failed to update Campaign strategy.' };
  }

  if (proposal.kind === 'campaign_create') {
    const ip = entities.get(proposal.record.ipId);
    if (!ip || ip.summary.entityType !== 'ip') {
      return { ok: false, message: `IP class not found: ${proposal.record.ipId}` };
    }
    const ipSlug = ipSlugFromPath(ip.summary.path);
    if (!ipSlug) return { ok: false, message: 'IP class path is invalid.' };
    if (proposal.record.projectId) {
      const project = entities.get(proposal.record.projectId);
      if (!project || project.summary.entityType !== 'project') {
        return { ok: false, message: `Project not found: ${proposal.record.projectId}` };
      }
    }
    for (const assetId of proposal.record.assetIds ?? []) {
      const asset = entities.get(assetId);
      if (!asset || asset.summary.entityType !== 'asset') {
        return { ok: false, message: `Asset not found: ${assetId}` };
      }
    }
    const slug = slugifyLibraryFolder(proposal.record.title);
    if (!slug) return { ok: false, message: 'Campaign title cannot form a valid slug.' };
    const created = entities.create({
      entityType: 'campaign',
      ipSlug,
      record: { ...proposal.record, slug },
    });
    return created.ok
      ? {
          ok: true,
          message: `Created pending-review Campaign ${created.detail.summary.title}.`,
          created: [created.detail.summary.id],
        }
      : { ok: false, message: created.message ?? 'Failed to create Campaign.' };
  }

  const asset = entities.get(proposal.record.assetId);
  if (!asset || asset.summary.entityType !== 'asset') {
    return { ok: false, message: `Source Asset not found: ${proposal.record.assetId}` };
  }
  if (proposal.record.campaignId) {
    const campaign = entities.get(proposal.record.campaignId);
    if (!campaign || campaign.summary.entityType !== 'campaign') {
      return { ok: false, message: `Campaign not found: ${proposal.record.campaignId}` };
    }
  }
  const assetDir = assetDirFromPath(asset.summary.path);
  if (!assetDir) return { ok: false, message: 'Source Asset directory could not be resolved.' };
  const sourceRecordIds = [
    proposal.record.assetId,
    ...(proposal.record.campaignId ? [proposal.record.campaignId] : []),
  ];
  const created = entities.create({
    entityType: 'promotion',
    assetDir,
    record: {
      ...proposal.record,
      status: 'planned',
      approvalState: 'draft',
      provenance: {
        sourceKind: 'integration',
        proposalId: input.proposalId,
        provider: input.integrationId,
        acceptedAt: input.acceptedAt,
        sourceRecordIds,
      },
    },
  });
  return created.ok
    ? {
        ok: true,
        message: `Created draft Promotion ${created.detail.summary.title}.`,
        created: [created.detail.summary.id],
      }
    : { ok: false, message: created.message ?? 'Failed to create Promotion.' };
}

/**
 * Validate and apply one supported generic integration proposal through the
 * canonical LibraryService create/save path. No transport client is reachable here.
 */
export function applyGenericIntegrationProposal(
  input: {
    proposalId: string;
    integrationId: string;
    title: string;
    kind: string;
    payload: unknown;
    acceptedAt?: string;
  },
  entities: ProposalEntities = libraryService,
): ApplyOutcome {
  const validated = validateIntegrationProposal({
    kind: input.kind,
    title: input.title,
    payload: input.payload,
  });
  if (!validated.ok) return { ok: false, message: validated.message };
  return applyValidatedIntegrationProposal(
    validated.value,
    {
      proposalId: input.proposalId,
      integrationId: input.integrationId,
      acceptedAt: input.acceptedAt ?? new Date().toISOString(),
    },
    entities,
  );
}

/** Get the derived asset directory for an entity (for placing new nested records). */
export function assetDirOf(entityId: string): string | undefined {
  return assetDirFor(entityId).dir;
}
