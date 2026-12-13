import {
  acceptDistributionVariants,
  buildDistributionPackage,
  promotionDraftsFromPackage,
  type DistributionDestination,
  type DistributionPackage,
  type DistributionSource,
} from '@mmg/domain/marketing/distributionCampaign';
import { collectDistributionExceptions } from '@mmg/domain/marketing/distributionExceptions';
import { approveReadyItems } from '@mmg/domain/marketing/campaignBulkReview';
import { providerReadiness } from '@mmg/domain/marketing/providerReadiness';
import { setupGuideFor } from '@mmg/domain/marketing/providerSetup';
import { publishingProviders } from '@mmg/domain/marketing/publishingProvider';
import { loadSettings } from './settingsStore.js';
import { libraryService } from './libraryService.js';
import { marketingTransportService } from './marketingTransportService.js';
import { publishingAccounts } from './publishingAccounts.js';
import { loadAutomationMeasures, recordAutomationMeasures } from './automationMeasuresStore.js';
import { marketingPublishingService } from './marketingPublishingService.js';
import { listProviderValidations } from './providerValidationStore.js';
import { publishingExecutor } from './publishingExecutorInstance.js';
import { assetDirOf } from './proposalApply.js';

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function sourceFromEntity(id: string): DistributionSource | { error: string } {
  const detail = libraryService.get(id);
  if (!detail) return { error: `Record not found: ${id}` };
  const record = detail.record;
  const kind = detail.summary.entityType;
  if (kind === 'publication') {
    return {
      kind: 'publication',
      id,
      title: text(record.title) || detail.summary.title || id,
      permalink: text(record.url) || undefined,
      doi: text(record.doi) || undefined,
      publishedAt: text(record.publishedAt) || undefined,
    };
  }
  if (kind === 'asset') {
    return {
      kind: 'asset',
      id,
      title: text(record.title) || detail.summary.title || id,
      description: text(record.summary) || undefined,
    };
  }
  return {
    kind: 'asset',
    id,
    title: text(record.title) || detail.summary.title || id,
    description: text(record.summary) || text(record.description) || undefined,
    permalink: text(record.url) || undefined,
    publishedAt: text(record.publishedAt) || undefined,
    author: text(record.author) || undefined,
    topics: Array.isArray(record.topics) ? record.topics.filter((item): item is string => typeof item === 'string') : undefined,
  };
}

export function configuredDestinations(): DistributionDestination[] {
  const channels = loadSettings().integrationChannels ?? [];
  return channels
    .filter((channel) => channel.providerId !== 'none' && (channel.destinationKey || channel.providerId === 'manual'))
    .map((channel) => ({
      channelId: channel.id,
      label: channel.label,
      platform: channel.platform,
      providerId: channel.providerId,
      destinationKey: channel.destinationKey || channel.id,
    }));
}

export function previewDistributionCampaign(input: {
  sourceId: string;
  start?: string;
  campaignId?: string;
}): { ok: true; pack: DistributionPackage } | { ok: false; message: string } {
  const source = sourceFromEntity(input.sourceId);
  if ('error' in source) return { ok: false, message: source.error };
  const start = input.start ?? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  return { ok: true, pack: buildDistributionPackage({ source, destinations: configuredDestinations(), start }) };
}

export function applyDistributionCampaign(input: {
  sourceId: string;
  campaignId: string;
  acceptedVariantIds: string[];
  start?: string;
}): { ok: true; created: string[]; pack: DistributionPackage } | { ok: false; message: string } {
  const preview = previewDistributionCampaign(input);
  if (!preview.ok) return preview;
  const campaign = libraryService.get(input.campaignId);
  if (!campaign || campaign.summary.entityType !== 'campaign') {
    return { ok: false, message: 'Select a campaign before creating promotions.' };
  }
  const source = libraryService.get(input.sourceId);
  const campaignAssets = Array.isArray(campaign.record.assetIds) ? campaign.record.assetIds : [];
  const assetId = source?.summary.entityType === 'asset'
    ? source.summary.id
    : text(source?.record.assetId) || text(campaignAssets[0]);
  if (!assetId) return { ok: false, message: 'Link an asset on the source or campaign first.' };
  const assetDir = assetDirOf(assetId);
  if (!assetDir) return { ok: false, message: 'The source asset directory could not be resolved.' };
  const accepted = acceptDistributionVariants(preview.pack, input.acceptedVariantIds);
  const created: string[] = [];
  for (const draft of promotionDraftsFromPackage(accepted)) {
    const result = libraryService.create({
      entityType: 'promotion',
      assetDir,
      record: {
        ...draft,
        assetId,
        campaignId: input.campaignId,
      },
    });
    if (!result.ok) return { ok: false, message: result.message ?? 'A promotion draft could not be created.' };
    created.push(result.detail.summary.id);
  }
  recordAutomationMeasures({
    publicationsPrepared: 1,
    draftVariantsGenerated: created.length,
  });
  return { ok: true, created, pack: accepted };
}

export function reviewCampaignPromotions(campaignId: string): {
  ok: boolean;
  reviewed: number;
  failures: string[];
} {
  const promotions = libraryService.query({ entityType: 'promotion' })
    .map((summary) => libraryService.get(summary.id))
    .filter((detail) => detail && text(detail.record.campaignId) === campaignId);
  const planned = approveReadyItems(
    promotions.flatMap((detail) => detail ? [{
      promotionId: detail.summary.id,
      expectedRevision: detail.revision,
      approvalState: text(detail.record.approvalState) || 'draft',
    }] : []),
  );
  const failures: string[] = [];
  let reviewed = 0;
  for (const item of planned) {
    const current = libraryService.get(item.promotionId);
    const result = libraryService.reviewPromotion({
      ...item,
      expectedRevision: current?.revision ?? item.expectedRevision,
    });
    if (result.ok) reviewed += 1;
    else failures.push(result.message ?? item.promotionId);
  }
  recordAutomationMeasures({ manualInteractions: 1 });
  return { ok: failures.length === 0, reviewed, failures };
}

export function listProviderReadiness() {
  const destinations = configuredDestinations();
  const accounts = publishingAccounts.list();
  const validations = listProviderValidations();
  return publishingProviders.list().map((provider) => {
    const configured = destinations.some((destination) => destination.providerId === provider.id)
      || (provider.id === 'buffer' && marketingTransportService.status().connected);
    const secretPresent = provider.id === 'buffer'
      ? marketingTransportService.status().connected
      : accounts.some((account) => account.providerId === provider.id);
    const validation = validations.find((item) => item.providerId === provider.id);
    return {
      ...providerReadiness({
        providerId: provider.id,
        destinationConfigured: configured,
        secretPresent,
        lastLiveAuth: validation?.ok === true,
        lastLiveFailure: validation?.ok === false,
        billingBlocked: provider.id === 'x',
      }),
      guide: setupGuideFor(provider.id),
      validation,
    };
  });
}

export function listDistributionExceptions() {
  const promotions = libraryService.query({ entityType: 'promotion' }).flatMap((summary) => {
    const detail = libraryService.get(summary.id);
    if (!detail) return [];
    const record = detail.record;
    return [{
      id: summary.id,
      title: text(record.title) || summary.title || summary.id,
      campaignId: text(record.campaignId) || undefined,
      approvalState: text(record.approvalState) || undefined,
      status: text(record.status) || undefined,
      destinationKey: text(record.destinationKey) || undefined,
      providerId: text((record.transport as { provider?: string } | undefined)?.provider) || undefined,
      remotePostId: text((record.transport as { remotePostId?: string } | undefined)?.remotePostId) || undefined,
      remoteStatus: text((record.transport as { remoteStatus?: string } | undefined)?.remoteStatus) || undefined,
      deliveryError: text(record.deliveryError) || undefined,
      scheduledAt: text(record.scheduledAt) || undefined,
    }];
  });
  const missing = listProviderReadiness()
    .filter((item) => item.state === 'awaiting_credentials' || item.state === 'not_configured')
    .filter((item) => item.capabilities.length > 0)
    .map((item) => ({ providerId: item.providerId, label: item.label }));
  const queue = marketingPublishingService.lastBufferQueue();
  return collectDistributionExceptions({
    promotions,
    missingCredentials: missing,
    quotaLimited: (queue?.occupancies ?? [])
      .filter((row) => row.available === 0)
      .map((row) => ({ destinationKey: row.destinationKey, label: row.label })),
    schedulerOnline: publishingExecutor.status().running,
  });
}

export function automationStatus() {
  return {
    measures: loadAutomationMeasures(),
    scheduler: publishingExecutor.status().message,
  };
}

export { collectDistributionExceptions };
