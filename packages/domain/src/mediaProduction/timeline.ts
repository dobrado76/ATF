import {
  MEDIA_TIMELINE_SCHEMA,
  MEDIA_TIMELINE_SCHEMA_VERSION,
  newMediaProductionId,
  type MediaProductionDocument,
  type MediaTimelineClip,
  type MediaTimelineDocument,
  type MediaTimelineTrack,
} from './types.js';

export function emptyTimeline(partial?: Partial<MediaTimelineDocument>): MediaTimelineDocument {
  return {
    schema: MEDIA_TIMELINE_SCHEMA,
    schemaVersion: MEDIA_TIMELINE_SCHEMA_VERSION,
    frameRate: partial?.frameRate ?? 30,
    width: partial?.width ?? 1920,
    height: partial?.height ?? 1080,
    aspectRatio: partial?.aspectRatio ?? '16:9',
    durationMs: partial?.durationMs ?? 0,
    tracks: partial?.tracks ?? [],
    markers: partial?.markers ?? [],
  };
}

export function createTrack(
  kind: MediaTimelineTrack['kind'],
  name: string,
  clips: MediaTimelineClip[] = [],
): MediaTimelineTrack {
  return {
    id: newMediaProductionId('MTRK'),
    kind,
    name,
    clips,
  };
}

export function createClip(input: {
  assetId: string;
  startMs: number;
  durationMs: number;
  sourceInMs?: number;
  label?: string;
}): MediaTimelineClip {
  return {
    id: newMediaProductionId('MCLIP'),
    assetId: input.assetId,
    startMs: Math.max(0, input.startMs),
    durationMs: Math.max(0, input.durationMs),
    sourceInMs: input.sourceInMs,
    label: input.label,
  };
}

export function validateTimeline(timeline: MediaTimelineDocument): string[] {
  const issues: string[] = [];
  if (timeline.schema !== MEDIA_TIMELINE_SCHEMA) {
    issues.push('Unknown timeline schema.');
  }
  if (!Array.isArray(timeline.tracks)) {
    issues.push('Timeline tracks must be an array.');
    return issues;
  }
  for (const track of timeline.tracks) {
    if (!track.id || !track.kind) issues.push('Track missing id or kind.');
    for (const clip of track.clips ?? []) {
      if (!clip.assetId) issues.push(`Clip ${clip.id ?? '?'} missing assetId.`);
      if (clip.durationMs < 0 || clip.startMs < 0) {
        issues.push(`Clip ${clip.id} has invalid timing.`);
      }
    }
  }
  return issues;
}

/** Seed a simple podcast→video project: narration audio + optional stills track. */
export function seedPodcastVideoTimeline(input: {
  audioAssetId: string;
  audioDurationMs: number;
  imageAssetIds?: string[];
}): MediaTimelineDocument {
  const audio = createTrack('audio', 'Narration', [
    createClip({
      assetId: input.audioAssetId,
      startMs: 0,
      durationMs: input.audioDurationMs,
      label: 'Podcast audio',
    }),
  ]);
  const images = input.imageAssetIds ?? [];
  const videoClips = images.length
    ? images.map((assetId, index) => createClip({
      assetId,
      startMs: Math.floor((input.audioDurationMs / images.length) * index),
      durationMs: Math.floor(input.audioDurationMs / images.length),
      label: `Slide ${index + 1}`,
    }))
    : [];
  const video = createTrack('video', 'Visuals', videoClips);
  const subtitles = createTrack('subtitle', 'Captions', []);
  return emptyTimeline({
    durationMs: input.audioDurationMs,
    tracks: [video, audio, subtitles],
  });
}

export function createProductionDocument(input: {
  title: string;
  libraryId: string;
  mediaProjectId: string;
  timeline?: MediaTimelineDocument;
  sourceAssetIds?: string[];
  notebookLmPackageId?: string;
  now?: string;
}): MediaProductionDocument {
  const now = input.now ?? new Date().toISOString();
  const timeline = input.timeline ?? emptyTimeline();
  return {
    id: newMediaProductionId('MPDOC'),
    title: input.title.trim() || 'Media production project',
    mediaProjectId: input.mediaProjectId,
    libraryId: input.libraryId,
    timeline,
    sourceAssetIds: [...new Set(input.sourceAssetIds ?? [])],
    notebookLmPackageId: input.notebookLmPackageId,
    exportPresetIds: [],
    renderJobIds: [],
    renderAssetIds: [],
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
}
