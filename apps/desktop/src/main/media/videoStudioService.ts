import fs from 'node:fs';
import path from 'node:path';
import {
  applyCommandBatch,
  applyVideoCommand,
  createProductionDocument,
  createTrack,
  emptyTimeline,
  emptyUndoState,
  getProductionDocument,
  pushUndo,
  readMediaProductionStore,
  upsertProductionDocument,
  writeMediaProductionStore,
  type MediaProductionDocument,
  type VideoEditCommand,
  type VideoUndoState,
} from '@mmg/domain/mediaProduction';
import { createMediaProject, readCreativeStore, upsertProject, writeCreativeStore } from '@mmg/domain/workforce';
import {
  absoluteMediaPath,
  getMediaAsset,
  readMediaManagerStore,
  upsertMediaAsset,
  writeMediaManagerStore,
  type UniversalMediaAsset,
} from '@mmg/domain/mediaManager';
import { newId, sha256 } from '@mmg/domain/wiki';
import { assembleTimelineWithFfmpeg, ffmpegAvailable, probeMediaDurationSec } from '../workforce/mediaAdapters/ffmpegAssemble.js';
import { libraryService } from '../libraryService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

const undoByDoc = new Map<string, VideoUndoState>();

function ctx(): { root: string; libraryId: string } | null {
  const root = libraryService.getRoot();
  if (!root) return null;
  return { root, libraryId: libraryService.status().libraryId ?? path.basename(root) };
}

function saveDoc(root: string, doc: MediaProductionDocument, now: string): MediaProductionDocument {
  let store = readMediaProductionStore(root, now);
  store = upsertProductionDocument(store, doc, now);
  writeMediaProductionStore(root, store);
  return doc;
}

export const videoStudioService = {
  capabilities(): Result<{ editorReady: true; renderReady: boolean; honesty: string }> {
    const renderReady = ffmpegAvailable();
    return {
      ok: true,
      editorReady: true,
      renderReady,
      honesty: renderReady
        ? 'Video Studio M1: interactive timeline editing is ready. FFmpeg export is available.'
        : 'Video Studio M1: editing works. Install FFmpeg (or set MMG_FFMPEG) before render/export.',
    };
  },

  listProjects(limit = 40): Result<{ documents: MediaProductionDocument[] }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    return { ok: true, documents: readMediaProductionStore(opened.root).documents.slice(0, limit) };
  },

  getProject(documentId: string): Result<{ document: MediaProductionDocument }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const doc = getProductionDocument(readMediaProductionStore(opened.root), documentId);
    if (!doc) return { ok: false, message: `Video project not found: ${documentId}` };
    return { ok: true, document: doc };
  },

  createProject(input: {
    title?: string;
    width?: number;
    height?: number;
    assetIds?: string[];
  }): Result<{ document: MediaProductionDocument }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let creative = readCreativeStore(opened.root, now);
    const project = createMediaProject({
      title: input.title?.trim() || 'Video Studio project',
      templateId: 'explainer-video',
      brief: {
        objective: 'Editable multitrack video production',
        audience: 'internal',
        mediaType: 'video',
        deliverables: ['edited_video'],
      },
      now,
    });
    creative = upsertProject(creative, project, now);
    writeCreativeStore(opened.root, creative);

    const timeline = emptyTimeline({
      width: input.width ?? 1280,
      height: input.height ?? 720,
      aspectRatio: '16:9',
      frameRate: 30,
      tracks: [createTrack('video', 'V1'), createTrack('audio', 'A1'), createTrack('subtitle', 'Captions')],
    });

    let doc = createProductionDocument({
      title: project.title,
      libraryId: opened.libraryId,
      mediaProjectId: project.id,
      timeline,
      sourceAssetIds: input.assetIds ?? [],
      now,
    });

    const media = readMediaManagerStore(opened.root, opened.libraryId, now);
    const videoTrack = doc.timeline.tracks[0]!;
    let cursor = 0;
    for (const assetId of input.assetIds ?? []) {
      const asset = getMediaAsset(media, assetId);
      if (!asset?.relativePath) continue;
      const absolute = absoluteMediaPath(opened.root, asset.relativePath);
      const durationSec = probeMediaDurationSec(absolute) ?? (asset.durationMs ? asset.durationMs / 1000 : 5);
      const durationMs = Math.round(durationSec * 1000);
      const result = applyVideoCommand(doc, {
        type: 'add_clip',
        trackId: videoTrack.id,
        assetId,
        startMs: cursor,
        durationMs,
        label: asset.title,
      }, now);
      if (result.ok) {
        doc = result.document;
        cursor += durationMs;
      }
      if (!doc.sourceAssetIds.includes(assetId)) doc.sourceAssetIds = [...doc.sourceAssetIds, assetId];
    }

    saveDoc(opened.root, doc, now);
    undoByDoc.set(doc.id, emptyUndoState());
    return { ok: true, document: doc };
  },

  applyCommand(documentId: string, command: VideoEditCommand): Result<{ document: MediaProductionDocument }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const existing = getProductionDocument(readMediaProductionStore(opened.root, now), documentId);
    if (!existing) return { ok: false, message: `Video project not found: ${documentId}` };
    const result = applyVideoCommand(existing, command, now);
    if (!result.ok) return result;
    if (command.type === 'add_clip' && !result.document.sourceAssetIds.includes(command.assetId)) {
      result.document.sourceAssetIds = [...result.document.sourceAssetIds, command.assetId];
    }
    saveDoc(opened.root, result.document, now);
    const undo = undoByDoc.get(documentId) ?? emptyUndoState();
    undoByDoc.set(documentId, pushUndo(undo, result.inverse));
    return { ok: true, document: result.document };
  },

  undo(documentId: string): Result<{ document: MediaProductionDocument }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const state = undoByDoc.get(documentId) ?? emptyUndoState();
    const inverse = state.undo[state.undo.length - 1];
    if (!inverse?.length) return { ok: false, message: 'Nothing to undo.' };
    const now = new Date().toISOString();
    const existing = getProductionDocument(readMediaProductionStore(opened.root, now), documentId);
    if (!existing) return { ok: false, message: `Video project not found: ${documentId}` };
    const result = applyCommandBatch(existing, inverse, now);
    if (!result.ok) return result;
    saveDoc(opened.root, result.document, now);
    undoByDoc.set(documentId, {
      undo: state.undo.slice(0, -1),
      redo: [...state.redo, result.inverse],
    });
    return { ok: true, document: result.document };
  },

  redo(documentId: string): Result<{ document: MediaProductionDocument }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const state = undoByDoc.get(documentId) ?? emptyUndoState();
    const forward = state.redo[state.redo.length - 1];
    if (!forward?.length) return { ok: false, message: 'Nothing to redo.' };
    const now = new Date().toISOString();
    const existing = getProductionDocument(readMediaProductionStore(opened.root, now), documentId);
    if (!existing) return { ok: false, message: `Video project not found: ${documentId}` };
    const result = applyCommandBatch(existing, forward, now);
    if (!result.ok) return result;
    saveDoc(opened.root, result.document, now);
    undoByDoc.set(documentId, {
      undo: [...state.undo, result.inverse],
      redo: state.redo.slice(0, -1),
    });
    return { ok: true, document: result.document };
  },

  async render(documentId: string): Promise<Result<{ document: MediaProductionDocument; asset: UniversalMediaAsset }>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const doc = getProductionDocument(readMediaProductionStore(opened.root, now), documentId);
    if (!doc) return { ok: false, message: `Video project not found: ${documentId}` };

    const media = readMediaManagerStore(opened.root, opened.libraryId, now);
    const videoTrack = doc.timeline.tracks.find((t) => t.kind === 'video');
    const clips = [...(videoTrack?.clips ?? [])].sort((a, b) => a.startMs - b.startMs);
    if (!clips.length) return { ok: false, message: 'Add at least one video clip before rendering.' };

    const workDir = path.join(opened.root, 'media', 'video-studio', 'tmp', doc.id);
    const outputRel = `media/video-studio/renders/${doc.id}_v${doc.version}.mp4`;
    const outputAbs = absoluteMediaPath(opened.root, outputRel);

    const ffmpegClips = [];
    for (const clip of clips) {
      const asset = getMediaAsset(media, clip.assetId);
      if (!asset?.relativePath) return { ok: false, message: `Missing asset ${clip.assetId}` };
      ffmpegClips.push({
        absolutePath: absoluteMediaPath(opened.root, asset.relativePath),
        sourceInSec: (clip.sourceInMs ?? 0) / 1000,
        durationSec: clip.durationMs / 1000,
        kind: 'video' as const,
      });
    }

    const assembled = await assembleTimelineWithFfmpeg({
      workDir,
      outputPath: outputAbs,
      clips: ffmpegClips,
      width: doc.timeline.width,
      height: doc.timeline.height,
      fps: doc.timeline.frameRate,
    });
    if (!assembled.ok) return assembled;

    const bytes = fs.readFileSync(outputAbs);
    const id = newId('MMA');
    const asset: UniversalMediaAsset = {
      id,
      libraryId: opened.libraryId,
      category: 'video',
      origin: 'generated',
      title: `${doc.title} — render v${doc.version}`,
      relativePath: outputRel,
      mimeType: 'video/mp4',
      byteSize: bytes.byteLength,
      contentHash: sha256(bytes),
      createdAt: now,
      updatedAt: now,
      importedAt: now,
      tags: ['video-studio', 'render'],
      collectionIds: [],
      relations: clips.map((clip) => ({
        kind: 'rendered_from' as const,
        targetAssetId: clip.assetId,
        createdAt: now,
      })),
      usages: [{ kind: 'project', id: doc.id, label: doc.title, at: now }],
      sourceSystem: 'media_manager',
      sourceRecordId: doc.id,
      mediaProjectId: doc.mediaProjectId,
      generatorTool: 'ffmpeg',
      modelOrWorkflow: 'video-studio-m1-assemble',
      rightsKind: 'generated',
      approvalState: 'draft',
      publicationState: 'internal',
    };

    let store = media;
    store = upsertMediaAsset(store, asset, now);
    writeMediaManagerStore(opened.root, store);

    const next: MediaProductionDocument = {
      ...doc,
      renderAssetIds: [...doc.renderAssetIds, asset.id],
      updatedAt: now,
      version: doc.version + 1,
    };
    saveDoc(opened.root, next, now);
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {
      /* temp cleanup best-effort */
    }
    return { ok: true, document: next, asset };
  },

  /** Resolve a library media asset for privileged preview streaming. */
  resolveAssetFile(assetId: string): Result<{ absolutePath: string; mimeType: string }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const asset = getMediaAsset(readMediaManagerStore(opened.root, opened.libraryId), assetId);
    if (!asset?.relativePath) return { ok: false, message: 'Asset not found.' };
    const absolutePath = absoluteMediaPath(opened.root, asset.relativePath);
    if (!fs.existsSync(absolutePath)) return { ok: false, message: 'Media file missing on disk.' };
    return { ok: true, absolutePath, mimeType: asset.mimeType };
  },
};
