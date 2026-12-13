/**
 * Multimedia production lifecycle — assets ≠ projects ≠ deliverables ≠ publications.
 * Iteration 32 addendum.
 */

export const MEDIA_PRODUCTION_SCHEMA = 'mcc.media-production' as const;
export const MEDIA_PRODUCTION_SCHEMA_VERSION = 1 as const;

export const MEDIA_TIMELINE_SCHEMA = 'mcc.media-timeline' as const;
export const MEDIA_TIMELINE_SCHEMA_VERSION = 1 as const;

export type MediaLifecycleLayer =
  | 'asset'
  | 'production_project'
  | 'rendered_deliverable'
  | 'publication_record';

export type MediaVisibility = 'private' | 'unlisted' | 'public';

export type MediaDistributionPlatform =
  | 'youtube'
  | 'spotify_audio'
  | 'spotify_video'
  | 'podcast_rss'
  | 'other';

export type MediaTimelineTrackKind = 'video' | 'audio' | 'subtitle' | 'overlay' | 'title';

export type MediaTimelineClip = {
  id: string;
  assetId: string;
  /** Timeline start in milliseconds. */
  startMs: number;
  /** Duration on the timeline in milliseconds. */
  durationMs: number;
  /** In-point within the source asset. */
  sourceInMs?: number;
  sourceOutMs?: number;
  label?: string;
  volume?: number;
  muted?: boolean;
  transitionIn?: string;
  transitionOut?: string;
};

export type MediaTimelineTrack = {
  id: string;
  kind: MediaTimelineTrackKind;
  name: string;
  clips: MediaTimelineClip[];
  locked?: boolean;
};

export type MediaTimelineDocument = {
  schema: typeof MEDIA_TIMELINE_SCHEMA;
  schemaVersion: typeof MEDIA_TIMELINE_SCHEMA_VERSION;
  frameRate?: number;
  width?: number;
  height?: number;
  aspectRatio?: string;
  durationMs?: number;
  tracks: MediaTimelineTrack[];
  markers?: Array<{ id: string; atMs: number; label: string; kind?: 'chapter' | 'cue' | 'note' }>;
};

export type MediaProductionDocument = {
  id: string;
  title: string;
  /** Links to Creative Production MediaProject (slot/brief owner). */
  mediaProjectId: string;
  libraryId: string;
  timeline: MediaTimelineDocument;
  sourceAssetIds: string[];
  notebookLmPackageId?: string;
  brandPresetId?: string;
  introTemplateId?: string;
  outroTemplateId?: string;
  exportPresetIds: string[];
  renderJobIds: string[];
  renderAssetIds: string[];
  version: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
};

export type PublicationSharedMetadata = {
  title: string;
  description?: string;
  keywords?: string[];
  category?: string;
  language?: string;
  thumbnailAssetId?: string;
  coverAssetId?: string;
  captionsAssetId?: string;
  chapters?: Array<{ title: string; startMs: number }>;
  attribution?: string;
  rightsNotes?: string;
  showId?: string;
  episodeNumber?: number;
  seasonNumber?: number;
};

export type PublicationPlatformOverride = {
  platform: MediaDistributionPlatform;
  title?: string;
  description?: string;
  visibility?: MediaVisibility;
  scheduledAt?: string;
  tags?: string[];
  playlistOrShowId?: string;
  extra?: Record<string, string>;
};

export type PublicationPackageStatus =
  | 'draft'
  | 'ready_for_review'
  | 'awaiting_approval'
  | 'approved_private_upload'
  | 'approved_public'
  | 'submitted'
  | 'published'
  | 'failed'
  | 'cancelled';

export type PublicationPackage = {
  id: string;
  libraryId: string;
  title: string;
  status: PublicationPackageStatus;
  /** Deliverables Registry id when registered. */
  deliverableId?: string;
  /** Canonical Media Manager asset approved for distribution. */
  mediaAssetId: string;
  mediaContentHash?: string;
  productionDocumentId?: string;
  mediaProjectId?: string;
  notebookLmPackageId?: string;
  shared: PublicationSharedMetadata;
  platforms: MediaDistributionPlatform[];
  overrides: PublicationPlatformOverride[];
  hitlAuthorisationIds: string[];
  records: string[];
  createdAt: string;
  updatedAt: string;
};

export type PublicationRecordStatus =
  | 'draft'
  | 'awaiting_user_action'
  | 'awaiting_approval'
  | 'uploading'
  | 'uploaded_private'
  | 'processing'
  | 'published'
  | 'failed'
  | 'withdrawn'
  | 'unknown_external';

export type PublicationRecord = {
  id: string;
  packageId: string;
  platform: MediaDistributionPlatform;
  connectorMode: 'api' | 'draft_only' | 'manual_assisted' | 'unsupported';
  status: PublicationRecordStatus;
  visibility: MediaVisibility;
  mediaAssetId: string;
  mediaContentHash?: string;
  hitlAuthorisationId?: string;
  externalId?: string;
  publicUrl?: string;
  rssGuid?: string;
  feedStatus?: string;
  userActionRequired?: string;
  lastError?: string;
  submittedAt?: string;
  publishedAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type MediaProductionStore = {
  schema: typeof MEDIA_PRODUCTION_SCHEMA;
  schemaVersion: number;
  documents: MediaProductionDocument[];
  packages: PublicationPackage[];
  records: PublicationRecord[];
  youtubeConfigured: boolean;
  podcastHostConfigured: boolean;
  spotifyPartnerConfigured: boolean;
  updatedAt: string;
};

export function newMediaProductionId(
  prefix: 'MPDOC' | 'PUBPKG' | 'PUBREC' | 'MTRK' | 'MCLIP',
): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}
