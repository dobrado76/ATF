import type { MediaCapabilityId } from '../creativeProduction/types.js';

export const MEDIA_MANAGER_SCHEMA = 'mcc.media-manager' as const;
export const MEDIA_MANAGER_SCHEMA_VERSION = 1 as const;

/** Browse categories in Media Manager (not the same as MediaAssetKind on projects). */
export type MediaManagerCategory =
  | 'image'
  | 'screenshot'
  | 'video'
  | 'audio'
  | 'soundtrack'
  | 'sound_effect'
  | 'voice'
  | 'animation'
  | 'model_3d'
  | 'transcript'
  | 'subtitle'
  | 'presentation'
  | 'other';

export type MediaManagerOrigin =
  | 'import'
  | 'web_import'
  | 'screenshot'
  | 'generated'
  | 'derivative'
  | 'recording'
  | 'creative_project'
  | 'clipboard'
  | 'sync';

export type MediaRelationKind =
  | 'derived_from'
  | 'edited_from'
  | 'upscaled_from'
  | 'transcribed_from'
  | 'translated_from'
  | 'extracted_from'
  | 'rendered_from'
  | 'used_in'
  | 'published_as'
  | 'annotated_from'
  | 'screenshot_of';

export type MediaAssetRelation = {
  kind: MediaRelationKind;
  targetAssetId: string;
  createdAt: string;
  note?: string;
};

export type MediaUsageRef = {
  kind: 'blog' | 'campaign' | 'work_spec' | 'conversation' | 'project' | 'task' | 'wiki' | 'other';
  id: string;
  label?: string;
  at: string;
};

export type UniversalMediaAsset = {
  id: string;
  libraryId: string;
  category: MediaManagerCategory;
  origin: MediaManagerOrigin;
  title: string;
  description?: string;
  originalFilename?: string;
  relativePath: string;
  thumbnailRelativePath?: string;
  mimeType: string;
  byteSize: number;
  contentHash: string;
  width?: number;
  height?: number;
  durationMs?: number;
  frameRate?: number;
  codec?: string;
  audioChannels?: number;
  sampleRateHz?: number;
  createdAt: string;
  updatedAt: string;
  importedAt?: string;
  tags: string[];
  collectionIds: string[];
  favourite?: boolean;
  archived?: boolean;
  privacyClass?: 'business' | 'sensitive' | 'restricted';
  licenceNotes?: string;
  rightsKind?: 'original' | 'owned' | 'generated' | 'licensed' | 'public_domain' | 'unknown';
  /** Where this row was first registered (screenshot id, creative MASSET id, …). */
  sourceSystem?: 'screenshots' | 'creative' | 'media_manager' | 'import';
  sourceRecordId?: string;
  /** Original public image URL when imported from the web. */
  sourceUrl?: string;
  /** Referring public web page URL when imported from the web. */
  pageUrl?: string;
  /** Accessible alt text captured at import time. */
  alt?: string;
  parentAssetId?: string;
  relations: MediaAssetRelation[];
  usages: MediaUsageRef[];
  generatorTool?: string;
  modelOrWorkflow?: string;
  prompt?: string;
  seed?: string;
  generationParams?: Record<string, unknown>;
  mediaJobId?: string;
  mediaProjectId?: string;
  workSpecId?: string;
  requestingEmployeeId?: string;
  conversationId?: string;
  messageEventId?: string;
  approvalState?: 'draft' | 'reviewed' | 'approved' | 'rejected';
  publicationState?: 'internal' | 'pending_hitl' | 'published' | 'withdrawn';
};

export type MediaCollectionKind = 'manual' | 'smart' | 'system';

export type MediaSmartRule = {
  /** Simple filter DSL evaluated in-process. */
  category?: MediaManagerCategory;
  origin?: MediaManagerOrigin;
  tag?: string;
  generatorTool?: string;
  createdAfterIso?: string;
  favouriteOnly?: boolean;
  unreviewedOnly?: boolean;
  screenshotOnly?: boolean;
  missingTranscript?: boolean;
};

export type MediaCollection = {
  id: string;
  title: string;
  description?: string;
  kind: MediaCollectionKind;
  assetIds: string[];
  smartRule?: MediaSmartRule;
  systemKey?: 'screenshots' | 'generated' | 'recent' | 'favourites' | 'unreviewed';
  createdAt: string;
  updatedAt: string;
};

export type MediaManagerActionId =
  | 'generate_similar'
  | 'edit'
  | 'inpaint'
  | 'outpaint'
  | 'upscale'
  | 'remove_background'
  | 'analyse'
  | 'animate'
  | 'convert_format'
  | 'use_as_reference'
  | 'transcribe'
  | 'summarise'
  | 'extract_frames'
  | 'generate_subtitles'
  | 'translate'
  | 'create_voiceover'
  | 'trim'
  | 'create_short'
  | 'analyse_scenes'
  | 'clean_up'
  | 'normalise'
  | 'mix'
  | 'use_as_narration'
  | 'preview_3d'
  | 'render'
  | 'generate_turntable'
  | 'extract_preview'
  | 'attach_to_work'
  | 'send_to_cosner'
  | 'open_in_creative'
  | 'recreate'
  | 'export'
  | 'copy_clipboard';

export type MediaManagerAction = {
  id: MediaManagerActionId;
  label: string;
  /** Capability required when this is a processing action. */
  capabilityId?: MediaCapabilityId;
  categories: MediaManagerCategory[];
  /** When true, show even if capability is not ready — with configure hint. */
  showWhenUnavailable?: boolean;
};

export type MediaManagerStore = {
  schema: typeof MEDIA_MANAGER_SCHEMA;
  schemaVersion: typeof MEDIA_MANAGER_SCHEMA_VERSION;
  libraryId: string;
  assets: UniversalMediaAsset[];
  collections: MediaCollection[];
  updatedAt: string;
};
