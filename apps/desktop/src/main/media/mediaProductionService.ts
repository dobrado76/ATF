import path from 'node:path';
import {
  MEDIA_PLATFORM_CAPABILITIES,
  attachRecordsToPackage,
  createPublicationPackage,
  createPublicationRecordsForPackage,
  describeMultimediaLifecycle,
  describePlatformHonesty,
  getProductionDocument,
  getPublicationPackage,
  productionDocumentFromNotebookLm,
  readMediaProductionStore,
  upsertProductionDocument,
  upsertPublicationPackage,
  upsertPublicationRecord,
  validatePublicationPackage,
  writeMediaProductionStore,
  type MediaDistributionPlatform,
  type MediaVisibility,
} from '@mmg/domain/mediaProduction';
import { createMediaProject, readCreativeStore, upsertProject, writeCreativeStore } from '@mmg/domain/workforce';
import { getPackage as getNotebookLmPackage, readNotebookLmStore, upsertPackage as upsertNotebookLmPackage, writeNotebookLmStore } from '@mmg/domain/notebookLm';
import { libraryService } from '../libraryService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function ctx(): { root: string; libraryId: string } | null {
  const root = libraryService.getRoot();
  if (!root) return null;
  const libraryId = libraryService.status().libraryId ?? path.basename(root);
  return { root, libraryId };
}

function configuredFlags(store: ReturnType<typeof readMediaProductionStore>) {
  return {
    youtubeConfigured: store.youtubeConfigured,
    podcastHostConfigured: store.podcastHostConfigured,
    spotifyPartnerConfigured: store.spotifyPartnerConfigured,
  };
}

export const mediaProductionService = {
  capabilities(): Result<{
    lifecycle: string;
    honesty: string;
    platforms: typeof MEDIA_PLATFORM_CAPABILITIES;
    configured: ReturnType<typeof configuredFlags>;
    editorReady: true;
    youtubeUploadReady: boolean;
    spotifyVideoReady: false;
  }> {
    const opened = ctx();
    const store = opened ? readMediaProductionStore(opened.root) : undefined;
    const configured = store
      ? configuredFlags(store)
      : { youtubeConfigured: false, podcastHostConfigured: false, spotifyPartnerConfigured: false };
    return {
      ok: true,
      lifecycle: describeMultimediaLifecycle(),
      honesty: describePlatformHonesty(configured),
      platforms: MEDIA_PLATFORM_CAPABILITIES,
      configured,
      editorReady: true,
      youtubeUploadReady: configured.youtubeConfigured,
      spotifyVideoReady: false,
    };
  },

  prepareProject(input: Record<string, unknown>): Result<{ document: ReturnType<typeof productionDocumentFromNotebookLm>; mediaProjectId: string }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let creative = readCreativeStore(opened.root, now);
    const project = createMediaProject({
      title: String(input.title ?? 'Media production project'),
      templateId: typeof input.templateId === 'string' ? input.templateId : 'explainer-video',
      brief: {
        objective: String(input.objective ?? 'Assemble generated media into an editable production project.'),
        audience: String(input.audience ?? 'internal'),
        mediaType: 'video',
        deliverables: ['timeline_project'],
      },
      now,
    });
    creative = upsertProject(creative, project, now);
    writeCreativeStore(opened.root, creative);

    const imageAssetIds = Array.isArray(input.imageAssetIds)
      ? input.imageAssetIds.map(String).filter(Boolean)
      : undefined;
    const doc = productionDocumentFromNotebookLm({
      libraryId: opened.libraryId,
      mediaProjectId: project.id,
      notebookLmPackageId: typeof input.notebookLmPackageId === 'string' ? input.notebookLmPackageId : 'pending',
      title: project.title,
      audioAssetId: typeof input.audioAssetId === 'string' ? input.audioAssetId : undefined,
      audioDurationMs: typeof input.audioDurationMs === 'number' ? input.audioDurationMs : undefined,
      imageAssetIds,
      videoAssetId: typeof input.videoAssetId === 'string' ? input.videoAssetId : undefined,
      now,
    });
    if (typeof input.notebookLmPackageId !== 'string') {
      doc.notebookLmPackageId = undefined;
    }

    let store = readMediaProductionStore(opened.root, now);
    store = upsertProductionDocument(store, doc, now);
    writeMediaProductionStore(opened.root, store);

    if (typeof input.notebookLmPackageId === 'string' && input.notebookLmPackageId) {
      let nlStore = readNotebookLmStore(opened.root, now);
      const nlPkg = getNotebookLmPackage(nlStore, input.notebookLmPackageId);
      if (nlPkg) {
        nlStore = upsertNotebookLmPackage(nlStore, {
          ...nlPkg,
          mediaProjectId: project.id,
          updatedAt: now,
        }, now);
        writeNotebookLmStore(opened.root, nlStore);
      }
    }

    return { ok: true, document: doc, mediaProjectId: project.id };
  },

  preparePublication(input: Record<string, unknown>): Result<{
    package: ReturnType<typeof createPublicationPackage>['package'];
    records: ReturnType<typeof createPublicationRecordsForPackage>;
    warnings: string[];
  }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const platforms = (Array.isArray(input.platforms) ? input.platforms.map(String) : ['youtube']) as MediaDistributionPlatform[];
    const visibility = (typeof input.visibility === 'string' ? input.visibility : 'private') as MediaVisibility;
    const { package: pkg, warnings } = createPublicationPackage({
      libraryId: opened.libraryId,
      title: String(input.title ?? 'Publication package'),
      mediaAssetId: String(input.mediaAssetId ?? ''),
      mediaContentHash: typeof input.mediaContentHash === 'string' ? input.mediaContentHash : undefined,
      shared: {
        title: String(input.sharedTitle ?? input.title ?? 'Untitled'),
        description: typeof input.description === 'string' ? input.description : undefined,
        language: typeof input.language === 'string' ? input.language : 'en',
        keywords: Array.isArray(input.keywords) ? input.keywords.map(String) : undefined,
      },
      platforms,
      defaultVisibility: visibility,
      deliverableId: typeof input.deliverableId === 'string' ? input.deliverableId : undefined,
      productionDocumentId: typeof input.productionDocumentId === 'string' ? input.productionDocumentId : undefined,
      mediaProjectId: typeof input.mediaProjectId === 'string' ? input.mediaProjectId : undefined,
      notebookLmPackageId: typeof input.notebookLmPackageId === 'string' ? input.notebookLmPackageId : undefined,
      now,
    });
    if (!pkg.mediaAssetId) return { ok: false, message: 'preparePublicationPackage needs mediaAssetId from Media Manager.' };

    let store = readMediaProductionStore(opened.root, now);
    const records = createPublicationRecordsForPackage(pkg, configuredFlags(store), now);
    const nextPkg = attachRecordsToPackage(pkg, records, now);
    store = upsertPublicationPackage(store, nextPkg, now);
    for (const record of records) store = upsertPublicationRecord(store, record, now);
    writeMediaProductionStore(opened.root, store);
    return { ok: true, package: nextPkg, records, warnings };
  },

  analysePublication(packageId: string): Result<ReturnType<typeof validatePublicationPackage> & { packageId: string }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const store = readMediaProductionStore(opened.root);
    const pkg = getPublicationPackage(store, packageId);
    if (!pkg) return { ok: false, message: `Package not found: ${packageId}` };
    const validated = validatePublicationPackage(pkg, configuredFlags(store));
    return { ...validated, packageId, ok: true as const };
  },

  listPackages(limit = 40): Result<{ packages: ReturnType<typeof readMediaProductionStore>['packages'] }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    return { ok: true, packages: readMediaProductionStore(opened.root).packages.slice(0, limit) };
  },

  getPackage(packageId: string): Result<{ package: NonNullable<ReturnType<typeof getPublicationPackage>> }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const pkg = getPublicationPackage(readMediaProductionStore(opened.root), packageId);
    if (!pkg) return { ok: false, message: `Package not found: ${packageId}` };
    return { ok: true, package: pkg };
  },

  listDocuments(limit = 40): Result<{ documents: ReturnType<typeof readMediaProductionStore>['documents'] }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    return { ok: true, documents: readMediaProductionStore(opened.root).documents.slice(0, limit) };
  },

  getDocument(documentId: string): Result<{ document: NonNullable<ReturnType<typeof getProductionDocument>> }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const doc = getProductionDocument(readMediaProductionStore(opened.root), documentId);
    if (!doc) return { ok: false, message: `Document not found: ${documentId}` };
    return { ok: true, document: doc };
  },

  setConfigured(input: {
    youtubeConfigured?: boolean;
    podcastHostConfigured?: boolean;
    spotifyPartnerConfigured?: boolean;
  }): Result<ReturnType<typeof configuredFlags>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const store = {
      ...readMediaProductionStore(opened.root, now),
      ...(typeof input.youtubeConfigured === 'boolean' ? { youtubeConfigured: input.youtubeConfigured } : {}),
      ...(typeof input.podcastHostConfigured === 'boolean' ? { podcastHostConfigured: input.podcastHostConfigured } : {}),
      ...(typeof input.spotifyPartnerConfigured === 'boolean' ? { spotifyPartnerConfigured: input.spotifyPartnerConfigured } : {}),
      updatedAt: now,
    };
    writeMediaProductionStore(opened.root, store);
    return { ...configuredFlags(store) , ok: true as const };
  },
};
