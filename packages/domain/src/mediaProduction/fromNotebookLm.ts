import { createProductionDocument, seedPodcastVideoTimeline } from './timeline.js';
import type { MediaProductionDocument } from './types.js';

/**
 * Bridge NotebookLM package outputs into a future editable production project.
 * Does not invent renders — only seeds timeline relationships when asset ids exist.
 */
export function productionDocumentFromNotebookLm(input: {
  libraryId: string;
  mediaProjectId: string;
  notebookLmPackageId: string;
  title: string;
  audioAssetId?: string;
  audioDurationMs?: number;
  imageAssetIds?: string[];
  videoAssetId?: string;
  now?: string;
}): MediaProductionDocument {
  const sourceAssetIds = [
    input.audioAssetId,
    input.videoAssetId,
    ...(input.imageAssetIds ?? []),
  ].filter((id): id is string => Boolean(id));

  const timeline = input.audioAssetId
    ? seedPodcastVideoTimeline({
      audioAssetId: input.audioAssetId,
      audioDurationMs: input.audioDurationMs ?? 0,
      imageAssetIds: input.imageAssetIds,
    })
    : undefined;

  return createProductionDocument({
    title: input.title,
    libraryId: input.libraryId,
    mediaProjectId: input.mediaProjectId,
    notebookLmPackageId: input.notebookLmPackageId,
    sourceAssetIds,
    timeline,
    now: input.now,
  });
}
