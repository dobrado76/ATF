import fs from 'node:fs';
import path from 'node:path';
import { newId, sha256, writeAtomic } from '../wiki/paths.js';
import type {
  ScreenshotAsset,
  ScreenshotCaptureDraft,
  ScreenshotCaptureMode,
  ScreenshotStore,
} from './types.js';
import { SCREENSHOT_SCHEMA, SCREENSHOT_SCHEMA_VERSION } from './types.js';

export function screenshotsRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'media', 'screenshots');
}

export function screenshotFilesRoot(libraryRoot: string): string {
  return path.join(screenshotsRoot(libraryRoot), 'files');
}

export function screenshotThumbsRoot(libraryRoot: string): string {
  return path.join(screenshotsRoot(libraryRoot), 'thumbs');
}

function storePath(libraryRoot: string): string {
  return path.join(screenshotsRoot(libraryRoot), 'registry.json');
}

export function emptyScreenshotStore(libraryId: string, now = new Date().toISOString()): ScreenshotStore {
  return {
    schema: SCREENSHOT_SCHEMA,
    schemaVersion: SCREENSHOT_SCHEMA_VERSION,
    libraryId,
    assets: [],
    drafts: [],
    updatedAt: now,
  };
}

function isStore(value: unknown): value is ScreenshotStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as ScreenshotStore;
  return row.schema === SCREENSHOT_SCHEMA && Array.isArray(row.assets) && Array.isArray(row.drafts);
}

export function readScreenshotStore(libraryRoot: string, libraryId: string, now = new Date().toISOString()): ScreenshotStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyScreenshotStore(libraryId, now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyScreenshotStore(libraryId, now);
    return {
      ...parsed,
      libraryId: parsed.libraryId || libraryId,
      schemaVersion: SCREENSHOT_SCHEMA_VERSION,
      assets: parsed.assets.filter((item) => item && typeof item.id === 'string'),
      drafts: parsed.drafts.filter((item) => item && typeof item.id === 'string'),
    };
  } catch {
    return emptyScreenshotStore(libraryId, now);
  }
}

export function writeScreenshotStore(libraryRoot: string, store: ScreenshotStore): void {
  fs.mkdirSync(screenshotsRoot(libraryRoot), { recursive: true });
  const next: ScreenshotStore = {
    ...store,
    schema: SCREENSHOT_SCHEMA,
    schemaVersion: SCREENSHOT_SCHEMA_VERSION,
  };
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}

export function absoluteScreenshotPath(libraryRoot: string, relativePath: string): string {
  const normalised = relativePath.replaceAll('\\', '/');
  if (!normalised.startsWith('media/screenshots/')) {
    throw new Error('Screenshot path must stay under media/screenshots/.');
  }
  return path.join(libraryRoot, ...normalised.split('/'));
}

export function writeScreenshotBinary(
  libraryRoot: string,
  assetId: string,
  bytes: Buffer,
  kind: 'file' | 'thumb' = 'file',
): { relativePath: string; absolutePath: string; contentHash: string; byteSize: number } {
  const root = kind === 'thumb' ? screenshotThumbsRoot(libraryRoot) : screenshotFilesRoot(libraryRoot);
  fs.mkdirSync(root, { recursive: true });
  const fileName = `${assetId}.png`;
  const absolutePath = path.join(root, fileName);
  writeAtomic(absolutePath, bytes);
  const relativePath = kind === 'thumb'
    ? `media/screenshots/thumbs/${fileName}`
    : `media/screenshots/files/${fileName}`;
  return {
    relativePath,
    absolutePath,
    contentHash: sha256(bytes),
    byteSize: bytes.byteLength,
  };
}

export function createScreenshotAsset(input: {
  libraryId: string;
  title: string;
  captureMode: ScreenshotCaptureMode;
  relativePath: string;
  thumbnailRelativePath?: string;
  width: number;
  height: number;
  byteSize: number;
  contentHash: string;
  draftId?: string;
  monitorLabel?: string;
  windowTitle?: string;
  parentAssetId?: string;
  annotationOf?: string;
  collectionId?: string;
  collectionLabel?: string;
  now?: string;
}): ScreenshotAsset {
  const now = input.now ?? new Date().toISOString();
  return {
    id: newId('shot'),
    libraryId: input.libraryId,
    createdAt: now,
    updatedAt: now,
    title: input.title,
    captureMode: input.captureMode,
    relativePath: input.relativePath,
    thumbnailRelativePath: input.thumbnailRelativePath,
    mimeType: 'image/png',
    width: input.width,
    height: input.height,
    byteSize: input.byteSize,
    contentHash: input.contentHash,
    monitorLabel: input.monitorLabel,
    windowTitle: input.windowTitle,
    draftId: input.draftId,
    parentAssetId: input.parentAssetId,
    annotationOf: input.annotationOf,
    annotations: [],
    tags: [],
    collectionId: input.collectionId,
    collectionLabel: input.collectionLabel,
  };
}

export function upsertScreenshotAsset(store: ScreenshotStore, asset: ScreenshotAsset, now: string): ScreenshotStore {
  const others = store.assets.filter((item) => item.id !== asset.id);
  return {
    ...store,
    assets: [asset, ...others].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    updatedAt: now,
  };
}

export function upsertScreenshotDraft(store: ScreenshotStore, draft: ScreenshotCaptureDraft, now: string): ScreenshotStore {
  const others = store.drafts.filter((item) => item.id !== draft.id);
  return {
    ...store,
    drafts: [draft, ...others].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    updatedAt: now,
  };
}

export function getScreenshotAsset(store: ScreenshotStore, id: string): ScreenshotAsset | undefined {
  return store.assets.find((item) => item.id === id);
}

export function getScreenshotDraft(store: ScreenshotStore, id: string): ScreenshotCaptureDraft | undefined {
  return store.drafts.find((item) => item.id === id);
}

/** Active draft for a destination — composing, dismissed, or send_failed (resumable). */
export function findResumableDraft(
  store: ScreenshotStore,
  destinationEmployeeId: string | null,
): ScreenshotCaptureDraft | undefined {
  return store.drafts.find((draft) => {
    if (draft.destinationEmployeeId !== destinationEmployeeId) return false;
    return draft.state === 'composing' || draft.state === 'dismissed' || draft.state === 'send_failed';
  });
}
