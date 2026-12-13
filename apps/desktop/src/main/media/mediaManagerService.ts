import fs from 'node:fs';
import path from 'node:path';
import { nativeImage } from 'electron';
import {
  actionsForAsset,
  absoluteMediaPath,
  getMediaAsset,
  readMediaManagerStore,
  resolveCollectionAssets,
  searchMediaAssets,
  syncMediaManagerCatalog,
  upsertCollection,
  upsertMediaAsset,
  writeMediaManagerStore,
  fromCreativeAssetRef,
  fromScreenshotAsset,
  type MediaCollection,
  type MediaManagerCategory,
  type UniversalMediaAsset,
} from '@mmg/domain/mediaManager';
import { readCreativeStore, unavailableMediaCapabilities, resolveMediaCapabilityReadiness } from '@mmg/domain/workforce';
import { readScreenshotStore } from '@mmg/domain/screenshots';
import { newId, sha256, writeAtomic } from '@mmg/domain/wiki';
import { libraryService } from '../libraryService.js';
import { mediaServicesService } from '../workforce/mediaServicesService.js';
import { creativeProductionService } from '../workforce/creativeProductionService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function ctx(): { root: string; libraryId: string } | null {
  const root = libraryService.getRoot();
  if (!root) return null;
  const libraryId = libraryService.status().libraryId ?? path.basename(root);
  return { root, libraryId };
}

function probeReadiness() {
  try {
    const caps = creativeProductionService.capabilities();
    if (caps.ok && Array.isArray(caps.readiness)) {
      return caps.readiness as ReturnType<typeof resolveMediaCapabilityReadiness>;
    }
  } catch {
    /* fall through */
  }
  return unavailableMediaCapabilities('Media adapters not probed');
}

/** Rebuild catalog from screenshots + creative project assets. */
export function rebuildMediaManagerIndex(): Result<{ assetCount: number }> {
  const opened = ctx();
  if (!opened) return { ok: false, message: 'Open a library first.' };
  const now = new Date().toISOString();
  const shots = readScreenshotStore(opened.root, opened.libraryId).assets;
  const creative = readCreativeStore(opened.root, now);
  const creativeAssets = creative.projects.flatMap((project) =>
    project.assets.map((asset) => ({
      asset,
      mediaProjectId: project.id,
      mediaJobId: undefined as string | undefined,
      requestingEmployeeId: undefined as string | undefined,
    })));
  for (const job of creative.jobs) {
    for (const assetId of job.outputAssetIds) {
      const found = creativeAssets.find((row) => row.asset.id === assetId);
      if (found) {
        found.mediaJobId = job.id;
        if (job.requestingEmployeeId) found.requestingEmployeeId = job.requestingEmployeeId;
      }
    }
  }
  let store = readMediaManagerStore(opened.root, opened.libraryId, now);
  store = syncMediaManagerCatalog({
    store,
    libraryId: opened.libraryId,
    screenshots: shots,
    creativeAssets,
    now,
  });
  writeMediaManagerStore(opened.root, store);
  return { ok: true, assetCount: store.assets.length };
}

export function registerScreenshotInMediaManager(shotId: string): void {
  const opened = ctx();
  if (!opened) return;
  const shot = readScreenshotStore(opened.root, opened.libraryId).assets.find((item) => item.id === shotId);
  if (!shot) return;
  const now = new Date().toISOString();
  let store = readMediaManagerStore(opened.root, opened.libraryId, now);
  store = upsertMediaAsset(store, fromScreenshotAsset(shot, opened.libraryId), now);
  writeMediaManagerStore(opened.root, store);
}

export function registerCreativeAssetInMediaManager(
  asset: Parameters<typeof fromCreativeAssetRef>[0],
  context?: { mediaProjectId?: string; mediaJobId?: string; requestingEmployeeId?: string },
): UniversalMediaAsset | null {
  const opened = ctx();
  if (!opened || !asset.relativePath) return null;
  const now = new Date().toISOString();
  let store = readMediaManagerStore(opened.root, opened.libraryId, now);
  const isGenerated = Boolean(asset.generatorTool) || asset.kind === 'generated';
  const generatedCollectionId = store.collections.find((c) => c.systemKey === 'generated')?.id;
  const universal = fromCreativeAssetRef(asset, opened.libraryId, {
    ...context,
    ...(isGenerated && generatedCollectionId ? { collectionIds: [generatedCollectionId] } : {}),
  });
  store = upsertMediaAsset(store, universal, now);
  writeMediaManagerStore(opened.root, store);
  return universal;
}

export const mediaManagerService = {
  rebuild(): Result<{ assetCount: number }> {
    return rebuildMediaManagerIndex();
  },

  list(input?: {
    q?: string;
    category?: string;
    origin?: string;
    tag?: string;
    collectionId?: string;
    limit?: number;
  }): Result<{ assets: UniversalMediaAsset[]; collections: MediaCollection[] }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    rebuildMediaManagerIndex();
    const store = readMediaManagerStore(opened.root, opened.libraryId);
    return {
      ok: true,
      assets: searchMediaAssets(store, input ?? {}),
      collections: store.collections,
    };
  },

  get(assetId: string): Result<{ asset: UniversalMediaAsset; actions: ReturnType<typeof actionsForAsset> }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    rebuildMediaManagerIndex();
    const store = readMediaManagerStore(opened.root, opened.libraryId);
    const asset = getMediaAsset(store, assetId);
    if (!asset) return { ok: false, message: 'Media asset not found.' };
    return { ok: true, asset, actions: actionsForAsset(asset, probeReadiness()) };
  },

  collection(collectionId: string): Result<{ collection: MediaCollection; assets: UniversalMediaAsset[] }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    rebuildMediaManagerIndex();
    const store = readMediaManagerStore(opened.root, opened.libraryId);
    const collection = store.collections.find((item) => item.id === collectionId || item.systemKey === collectionId);
    if (!collection) return { ok: false, message: 'Collection not found.' };
    return { ok: true, collection, assets: resolveCollectionAssets(store, collection) };
  },

  createCollection(input: { title: string; description?: string; assetIds?: string[] }): Result<{ collection: MediaCollection }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const collection: MediaCollection = {
      id: newId('mcol'),
      title: input.title.trim() || 'Untitled collection',
      description: input.description,
      kind: 'manual',
      assetIds: input.assetIds ?? [],
      createdAt: now,
      updatedAt: now,
    };
    const store = upsertCollection(readMediaManagerStore(opened.root, opened.libraryId, now), collection, now);
    writeMediaManagerStore(opened.root, store);
    return { ok: true, collection };
  },

  updateAsset(input: {
    assetId: string;
    title?: string;
    description?: string;
    tags?: string[];
    favourite?: boolean;
    archived?: boolean;
  }): Result<{ asset: UniversalMediaAsset }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readMediaManagerStore(opened.root, opened.libraryId, now);
    const existing = getMediaAsset(store, input.assetId);
    if (!existing) return { ok: false, message: 'Media asset not found.' };
    const asset: UniversalMediaAsset = {
      ...existing,
      title: input.title?.trim() || existing.title,
      description: input.description ?? existing.description,
      tags: input.tags ?? existing.tags,
      favourite: input.favourite ?? existing.favourite,
      archived: input.archived ?? existing.archived,
      updatedAt: now,
    };
    store = upsertMediaAsset(store, asset, now);
    writeMediaManagerStore(opened.root, store);
    return { ok: true, asset };
  },

  readDataUrl(assetId: string, thumb = false): Result<{ dataUrl: string; mimeType: string }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    let store = readMediaManagerStore(opened.root, opened.libraryId);
    let asset = getMediaAsset(store, assetId);
    if (!asset) {
      rebuildMediaManagerIndex();
      store = readMediaManagerStore(opened.root, opened.libraryId);
      asset = getMediaAsset(store, assetId);
    }
    if (!asset) return { ok: false, message: 'Media asset not found.' };
    const relative = thumb && asset.thumbnailRelativePath ? asset.thumbnailRelativePath : asset.relativePath;
    if (!relative) return { ok: false, message: 'Asset has no file path.' };
    try {
      const absolute = absoluteMediaPath(opened.root, relative);
      if (!fs.existsSync(absolute)) return { ok: false, message: 'Media file is missing on disk.' };
      if (asset.mimeType.startsWith('image/') || relative.endsWith('.png') || relative.endsWith('.jpg') || relative.endsWith('.webp')) {
        const image = nativeImage.createFromPath(absolute);
        if (image.isEmpty()) return { ok: false, message: 'Could not decode image.' };
        return { ok: true, dataUrl: image.toDataURL(), mimeType: asset.mimeType };
      }
      const bytes = fs.readFileSync(absolute);
      const b64 = bytes.toString('base64');
      return { ok: true, dataUrl: `data:${asset.mimeType};base64,${b64}`, mimeType: asset.mimeType };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Could not read media.' };
    }
  },

  async importFiles(absolutePaths: string[]): Promise<Result<{ assets: UniversalMediaAsset[] }> > {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readMediaManagerStore(opened.root, opened.libraryId, now);
    const created: UniversalMediaAsset[] = [];
    for (const absolute of absolutePaths) {
      if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) continue;
      const bytes = fs.readFileSync(absolute);
      const hash = sha256(bytes);
      const ext = path.extname(absolute).toLowerCase() || '.bin';
      const id = newId('MMA');
      const fileName = `${id}${ext}`;
      const relative = `media/imports/${fileName}`;
      const target = absoluteMediaPath(opened.root, relative);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      writeAtomic(target, bytes);
      const mime = mimeFromExt(ext);
      const category = categoryFromExt(ext);
      let width: number | undefined;
      let height: number | undefined;
      let thumbnailRelativePath: string | undefined;
      if (mime.startsWith('image/')) {
        try {
          const image = nativeImage.createFromBuffer(bytes);
          if (!image.isEmpty()) {
            const size = image.getSize();
            width = size.width;
            height = size.height;
            const thumb = image.resize({ width: 320, height: 180, quality: 'better' }).toPNG();
            const thumbRel = `media/imports/thumbs/${id}.png`;
            writeAtomic(absoluteMediaPath(opened.root, thumbRel), thumb);
            thumbnailRelativePath = thumbRel;
          }
        } catch {
          /* ignore thumb failures */
        }
      }
      const asset: UniversalMediaAsset = {
        id,
        libraryId: opened.libraryId,
        category,
        origin: 'import',
        title: path.basename(absolute),
        originalFilename: path.basename(absolute),
        relativePath: relative,
        thumbnailRelativePath,
        mimeType: mime,
        byteSize: bytes.byteLength,
        contentHash: hash,
        width,
        height,
        createdAt: now,
        updatedAt: now,
        importedAt: now,
        tags: [],
        collectionIds: [],
        relations: [],
        usages: [],
        sourceSystem: 'media_manager',
        sourceRecordId: id,
        rightsKind: 'unknown',
        approvalState: 'draft',
      };
      store = upsertMediaAsset(store, asset, now);
      created.push(asset);
    }
    writeMediaManagerStore(opened.root, store);
    return { ok: true, assets: created };
  },

  importWebImageBuffer(input: {
    bytes: Buffer;
    mimeType: string;
    sourceUrl: string;
    pageUrl?: string;
    title?: string;
    alt?: string;
    tags?: string[];
    collectionId?: string;
    requestingEmployeeId?: string;
  }): Result<{ asset: UniversalMediaAsset; deduplicated: boolean }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readMediaManagerStore(opened.root, opened.libraryId, now);
    const hash = sha256(input.bytes);

    // Deduplicate by SHA-256 content hash when the file is still present on disk.
    const existing = store.assets.find((item) => {
      if (item.contentHash !== hash || !item.relativePath) return false;
      try {
        return fs.existsSync(absoluteMediaPath(opened.root, item.relativePath));
      } catch {
        return false;
      }
    });
    if (existing) {
      return { ok: true, asset: existing, deduplicated: true };
    }

    const ext = extFromImageMime(input.mimeType);
    const id = newId('MMA');
    const fileName = `${id}${ext}`;
    const relative = `media/imports/${fileName}`;
    const target = absoluteMediaPath(opened.root, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    writeAtomic(target, input.bytes);

    let width: number | undefined;
    let height: number | undefined;
    let thumbnailRelativePath: string | undefined;
    if (input.mimeType !== 'image/svg+xml') {
      try {
        const image = nativeImage.createFromBuffer(input.bytes);
        if (!image.isEmpty()) {
          const size = image.getSize();
          width = size.width;
          height = size.height;
          const thumb = image.resize({ width: 320, height: 180, quality: 'better' }).toPNG();
          const thumbRel = `media/imports/thumbs/${id}.png`;
          const thumbAbs = absoluteMediaPath(opened.root, thumbRel);
          fs.mkdirSync(path.dirname(thumbAbs), { recursive: true });
          writeAtomic(thumbAbs, thumb);
          thumbnailRelativePath = thumbRel;
        }
      } catch {
        /* ignore thumbnail failures in headless or unsupported codec environments */
      }
    }

    const urlBaseName = (() => {
      try {
        const base = path.basename(new URL(input.sourceUrl).pathname);
        return base && base !== '/' ? decodeURIComponent(base).slice(0, 120) : undefined;
      } catch {
        return undefined;
      }
    })();
    const resolvedTitle =
      input.title?.trim() ||
      input.alt?.trim().slice(0, 120) ||
      urlBaseName ||
      `Web image ${id}`;
    const cleanTags = Array.from(
      new Set(
        ['web-import', ...(input.tags ?? [])]
          .map((t) => String(t ?? '').trim())
          .filter(Boolean),
      ),
    );
    const collectionIds =
      input.collectionId?.trim() && store.collections.some((c) => c.id === input.collectionId?.trim())
        ? [input.collectionId.trim()]
        : [];

    const asset: UniversalMediaAsset = {
      id,
      libraryId: opened.libraryId,
      category: 'image',
      origin: 'web_import',
      title: resolvedTitle,
      description: input.alt?.trim() || undefined,
      originalFilename: urlBaseName ?? fileName,
      relativePath: relative,
      thumbnailRelativePath,
      mimeType: input.mimeType,
      byteSize: input.bytes.byteLength,
      contentHash: hash,
      width,
      height,
      createdAt: now,
      updatedAt: now,
      importedAt: now,
      tags: cleanTags,
      collectionIds,
      relations: [],
      usages: [],
      sourceSystem: 'import',
      sourceRecordId: id,
      sourceUrl: input.sourceUrl,
      ...(input.pageUrl ? { pageUrl: input.pageUrl } : {}),
      ...(input.alt?.trim() ? { alt: input.alt.trim() } : {}),
      ...(input.requestingEmployeeId ? { requestingEmployeeId: input.requestingEmployeeId } : {}),
      rightsKind: 'unknown',
      approvalState: 'draft',
    };
    store = upsertMediaAsset(store, asset, now);
    writeMediaManagerStore(opened.root, store);
    return { ok: true, asset, deduplicated: false };
  },

  async runAction(input: {
    assetId: string;
    actionId: string;
    prompt?: string;
  }): Promise<Result<{ message: string; jobId?: string; assets?: unknown[] }>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = mediaManagerService.get(input.assetId);
    if (!got.ok) return got;
    const action = got.actions.find((item) => item.id === input.actionId);
    if (!action) return { ok: false, message: 'That action is not available for this asset.' };
    if (!action.available) {
      return { ok: false, message: action.reason ?? 'Capability is not ready. Configure a media provider first.' };
    }

    if (input.actionId === 'generate_similar' || input.actionId === 'recreate') {
      const prompt = (input.prompt ?? got.asset.prompt ?? got.asset.title).trim();
      if (!prompt) return { ok: false, message: 'A prompt is required.' };
      const result = await mediaServicesService.submitImage({
        prompt,
        requestingHuman: true,
        intendedUse: `Media Manager · ${got.asset.title}`,
        mediaProjectId: got.asset.mediaProjectId,
      });
      if (!result.ok) return result;
      for (const asset of result.assets) {
        registerCreativeAssetInMediaManager(asset, {
          mediaProjectId: got.asset.mediaProjectId,
          mediaJobId: result.job.id,
        });
      }
      return {
        ok: true,
        message: result.message,
        jobId: result.job.id,
        assets: result.assets,
      };
    }

    if (input.actionId === 'open_in_creative') {
      return { ok: true, message: 'Open Creative Studio from the sidebar to assemble this asset into a Media Project.' };
    }
    if (input.actionId === 'send_to_cosner') {
      return { ok: true, message: 'Use Screenshot → Cosner or attach this asset from Workforce chat.' };
    }
    if (input.actionId === 'attach_to_work' || input.actionId === 'use_as_reference' || input.actionId === 'use_as_narration' || input.actionId === 'export' || input.actionId === 'copy_clipboard' || input.actionId === 'preview_3d') {
      return { ok: true, message: `Action “${action.label}” is available in the Media Manager UI.` };
    }

    return {
      ok: false,
      message: `“${action.label}” needs a ready media adapter (${action.capabilityId ?? 'tool'}). Configure it in Creative Studio / Settings.`,
    };
  },
};

function mimeFromExt(ext: string): string {
  switch (ext) {
    case '.png': return 'image/png';
    case '.jpg':
    case '.jpeg': return 'image/jpeg';
    case '.webp': return 'image/webp';
    case '.gif': return 'image/gif';
    case '.avif': return 'image/avif';
    case '.svg': return 'image/svg+xml';
    case '.mp4': return 'video/mp4';
    case '.webm': return 'video/webm';
    case '.mp3': return 'audio/mpeg';
    case '.wav': return 'audio/wav';
    case '.ogg': return 'audio/ogg';
    case '.gltf':
    case '.glb': return 'model/gltf-binary';
    case '.vtt': return 'text/vtt';
    case '.srt': return 'application/x-subrip';
    default: return 'application/octet-stream';
  }
}

function categoryFromExt(ext: string): MediaManagerCategory {
  if (['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif', '.svg'].includes(ext)) return 'image';
  if (['.mp4', '.webm', '.mov', '.mkv'].includes(ext)) return 'video';
  if (['.mp3', '.wav', '.ogg', '.flac', '.m4a'].includes(ext)) return 'audio';
  if (['.glb', '.gltf', '.obj', '.fbx'].includes(ext)) return 'model_3d';
  if (['.vtt', '.srt'].includes(ext)) return 'subtitle';
  return 'other';
}

function extFromImageMime(mimeType: string): string {
  switch (mimeType.toLowerCase()) {
    case 'image/png': return '.png';
    case 'image/jpeg': return '.jpg';
    case 'image/webp': return '.webp';
    case 'image/gif': return '.gif';
    case 'image/avif': return '.avif';
    case 'image/svg+xml': return '.svg';
    default: return '.img';
  }
}
