import { capabilityForPlatform } from './platformCapabilities.js';
import { assertExplicitVisibility, hitlActionForVisibility, packagePlatformVisibility } from './governance.js';
import {
  newMediaProductionId,
  type MediaDistributionPlatform,
  type MediaVisibility,
  type PublicationPackage,
  type PublicationRecord,
  type PublicationSharedMetadata,
} from './types.js';

export function createPublicationPackage(input: {
  libraryId: string;
  title: string;
  mediaAssetId: string;
  mediaContentHash?: string;
  shared: PublicationSharedMetadata;
  platforms: MediaDistributionPlatform[];
  overrides?: PublicationPackage['overrides'];
  deliverableId?: string;
  productionDocumentId?: string;
  mediaProjectId?: string;
  notebookLmPackageId?: string;
  defaultVisibility?: MediaVisibility;
  now?: string;
}): { package: PublicationPackage; warnings: string[] } {
  const now = input.now ?? new Date().toISOString();
  const warnings: string[] = [];
  const defaultVisibility = input.defaultVisibility ?? 'private';
  const platforms = [...new Set(input.platforms)];
  if (!platforms.length) warnings.push('No platforms selected.');
  if (!input.mediaAssetId) warnings.push('Publication package needs a Media Manager asset id.');
  if (!input.shared.title.trim()) warnings.push('Shared title is required.');

  const overrides = platforms.map((platform) => {
    const existing = input.overrides?.find((row) => row.platform === platform);
    return {
      platform,
      visibility: existing?.visibility ?? defaultVisibility,
      title: existing?.title,
      description: existing?.description,
      scheduledAt: existing?.scheduledAt,
      tags: existing?.tags,
      playlistOrShowId: existing?.playlistOrShowId,
      extra: existing?.extra,
    };
  });

  for (const row of overrides) {
    const vis = assertExplicitVisibility(row.visibility);
    if (!vis.ok) warnings.push(`${row.platform}: ${vis.message}`);
  }

  const pkg: PublicationPackage = {
    id: newMediaProductionId('PUBPKG'),
    libraryId: input.libraryId,
    title: input.title.trim() || input.shared.title.trim() || 'Publication package',
    status: 'draft',
    deliverableId: input.deliverableId,
    mediaAssetId: input.mediaAssetId,
    mediaContentHash: input.mediaContentHash,
    productionDocumentId: input.productionDocumentId,
    mediaProjectId: input.mediaProjectId,
    notebookLmPackageId: input.notebookLmPackageId,
    shared: {
      ...input.shared,
      title: input.shared.title.trim(),
    },
    platforms,
    overrides,
    hitlAuthorisationIds: [],
    records: [],
    createdAt: now,
    updatedAt: now,
  };

  return { package: pkg, warnings };
}

export function createPublicationRecordsForPackage(
  pkg: PublicationPackage,
  configured: {
    youtubeConfigured?: boolean;
    podcastHostConfigured?: boolean;
    spotifyPartnerConfigured?: boolean;
  } = {},
  now = new Date().toISOString(),
): PublicationRecord[] {
  return pkg.platforms.map((platform) => {
    const cap = capabilityForPlatform(platform, configured);
    const visibility = packagePlatformVisibility(pkg, platform, 'private');
    return {
      id: newMediaProductionId('PUBREC'),
      packageId: pkg.id,
      platform,
      connectorMode: cap.connectorMode,
      status: cap.connectorMode === 'api' ? 'awaiting_approval' : 'awaiting_user_action',
      visibility,
      mediaAssetId: pkg.mediaAssetId,
      mediaContentHash: pkg.mediaContentHash,
      userActionRequired: cap.connectorMode === 'api'
        ? undefined
        : cap.notes,
      createdAt: now,
      updatedAt: now,
    };
  });
}

export function validatePublicationPackage(
  pkg: PublicationPackage,
  configured: {
    youtubeConfigured?: boolean;
    podcastHostConfigured?: boolean;
    spotifyPartnerConfigured?: boolean;
  } = {},
): { ok: boolean; issues: string[]; requiredHitlActions: Array<{ platform: string; actionType: string; visibility: MediaVisibility }> } {
  const issues: string[] = [];
  if (!pkg.mediaAssetId) issues.push('Missing mediaAssetId.');
  if (!pkg.shared.title.trim()) issues.push('Missing shared title.');
  if (!pkg.platforms.length) issues.push('Select at least one platform.');

  const requiredHitlActions: Array<{ platform: string; actionType: string; visibility: MediaVisibility }> = [];
  for (const platform of pkg.platforms) {
    const override = pkg.overrides.find((row) => row.platform === platform);
    const visCheck = assertExplicitVisibility(override?.visibility);
    if (!visCheck.ok) {
      issues.push(`${platform}: ${visCheck.message}`);
      continue;
    }
    const cap = capabilityForPlatform(platform, configured);
    if (cap.connectorMode === 'unsupported') {
      issues.push(`${platform}: ${cap.notes}`);
    }
    requiredHitlActions.push({
      platform,
      actionType: hitlActionForVisibility(visCheck.visibility),
      visibility: visCheck.visibility,
    });
  }

  return { ok: issues.length === 0, issues, requiredHitlActions };
}

export function attachRecordsToPackage(
  pkg: PublicationPackage,
  records: PublicationRecord[],
  now = new Date().toISOString(),
): PublicationPackage {
  return {
    ...pkg,
    records: records.map((row) => row.id),
    status: 'ready_for_review',
    updatedAt: now,
  };
}
