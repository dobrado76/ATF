import type { MediaAssetRef } from '../creativeProduction/types.js';
import type { ScreenshotAsset } from '../screenshots/types.js';
import { upsertMediaAsset } from './records.js';
import type { MediaManagerStore, UniversalMediaAsset } from './types.js';

export function fromScreenshotAsset(shot: ScreenshotAsset, libraryId: string): UniversalMediaAsset {
  return {
    id: shot.id.startsWith('MMA_') ? shot.id : `MMA_${shot.id}`,
    libraryId,
    category: 'screenshot',
    origin: 'screenshot',
    title: shot.title,
    description: shot.notes,
    relativePath: shot.relativePath,
    thumbnailRelativePath: shot.thumbnailRelativePath,
    mimeType: shot.mimeType,
    byteSize: shot.byteSize,
    contentHash: shot.contentHash,
    width: shot.width,
    height: shot.height,
    createdAt: shot.createdAt,
    updatedAt: shot.updatedAt,
    tags: [...shot.tags, 'screenshot'],
    collectionIds: shot.collectionId ? [shot.collectionId] : [],
    archived: shot.archived,
    privacyClass: shot.privacyClass,
    sourceSystem: 'screenshots',
    sourceRecordId: shot.id,
    parentAssetId: shot.parentAssetId ?? shot.annotationOf,
    relations: shot.annotationOf
      ? [{ kind: 'annotated_from', targetAssetId: shot.annotationOf, createdAt: shot.createdAt }]
      : [],
    usages: [
      ...(shot.conversationId
        ? [{ kind: 'conversation' as const, id: shot.conversationId, at: shot.updatedAt, label: 'Cosner conversation' }]
        : []),
      ...(shot.workSpecId
        ? [{ kind: 'work_spec' as const, id: shot.workSpecId, at: shot.updatedAt }]
        : []),
    ],
    workSpecId: shot.workSpecId,
    conversationId: shot.conversationId,
    messageEventId: shot.messageEventId,
    rightsKind: 'original',
  };
}

export function fromCreativeAssetRef(
  asset: MediaAssetRef,
  libraryId: string,
  context?: {
    mediaProjectId?: string;
    mediaJobId?: string;
    requestingEmployeeId?: string;
    collectionIds?: string[];
  },
): UniversalMediaAsset {
  const category = asset.kind === 'video' || asset.kind === 'audio' || asset.kind === 'image'
    || asset.kind === 'model_3d' || asset.kind === 'transcript' || asset.kind === 'subtitle'
    || asset.kind === 'presentation'
    ? asset.kind
    : asset.kind === 'generated' || asset.kind === 'derivative' || asset.kind === 'source' || asset.kind === 'export'
      ? 'image'
      : 'other';
  const isGenerated = Boolean(asset.generatorTool) || asset.kind === 'generated';
  return {
    id: asset.id.startsWith('MMA_') ? asset.id : `MMA_${asset.id}`,
    libraryId,
    category,
    origin: asset.kind === 'derivative' ? 'derivative' : isGenerated ? 'generated' : 'creative_project',
    title: asset.title,
    relativePath: asset.relativePath ?? '',
    mimeType: asset.mimeType ?? 'application/octet-stream',
    byteSize: 0,
    contentHash: asset.checksumSha256 ?? '',
    createdAt: asset.createdAt,
    updatedAt: asset.createdAt,
    tags: isGenerated ? ['generated'] : [],
    collectionIds: context?.collectionIds ? [...new Set(context.collectionIds)] : [],
    sourceSystem: 'creative',
    sourceRecordId: asset.id,
    parentAssetId: asset.parentAssetId,
    relations: asset.parentAssetId
      ? [{ kind: 'derived_from', targetAssetId: asset.parentAssetId, createdAt: asset.createdAt }]
      : [],
    usages: context?.mediaProjectId
      ? [{ kind: 'project', id: context.mediaProjectId, at: asset.createdAt, label: 'Media Project' }]
      : [],
    generatorTool: asset.generatorTool,
    modelOrWorkflow: asset.modelOrWorkflow,
    prompt: asset.prompt,
    seed: asset.seed,
    licenceNotes: asset.licenceNotes,
    mediaProjectId: context?.mediaProjectId,
    mediaJobId: context?.mediaJobId,
    requestingEmployeeId: context?.requestingEmployeeId,
    approvalState: asset.approvedExport ? 'approved' : 'draft',
    rightsKind: isGenerated ? 'generated' : 'unknown',
  };
}

/** Merge screenshot + creative sources into the Media Manager catalog without duplicating binaries. */
export function syncMediaManagerCatalog(input: {
  store: MediaManagerStore;
  libraryId: string;
  screenshots?: ScreenshotAsset[];
  creativeAssets?: Array<{ asset: MediaAssetRef; mediaProjectId?: string; mediaJobId?: string; requestingEmployeeId?: string }>;
  now?: string;
}): MediaManagerStore {
  const now = input.now ?? new Date().toISOString();
  let store = input.store;
  const generatedCollectionId = store.collections.find((c) => c.systemKey === 'generated')?.id;
  for (const shot of input.screenshots ?? []) {
    store = upsertMediaAsset(store, fromScreenshotAsset(shot, input.libraryId), now);
  }
  for (const row of input.creativeAssets ?? []) {
    if (!row.asset.relativePath) continue;
    const isGenerated = Boolean(row.asset.generatorTool) || row.asset.kind === 'generated';
    store = upsertMediaAsset(
      store,
      fromCreativeAssetRef(row.asset, input.libraryId, {
        mediaProjectId: row.mediaProjectId,
        mediaJobId: row.mediaJobId,
        requestingEmployeeId: row.requestingEmployeeId,
        ...(isGenerated && generatedCollectionId ? { collectionIds: [generatedCollectionId] } : {}),
      }),
      now,
    );
  }
  return { ...store, libraryId: input.libraryId, updatedAt: now };
}
