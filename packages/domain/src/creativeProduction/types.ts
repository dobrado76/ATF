/** Creative Production — Media Projects and provenance (Iteration 25). */

export const CREATIVE_PRODUCTION_SCHEMA = 'mcc.creative-production';
export const CREATIVE_PRODUCTION_SCHEMA_VERSION = 1;

export type MediaCapabilityId =
  | 'text_to_image'
  | 'image_to_image'
  | 'inpainting'
  | 'image_upscaling'
  | 'text_to_video'
  | 'image_to_video'
  | 'video_to_video'
  | 'text_to_3d'
  | 'image_to_3d'
  | 'mesh_processing'
  | 'animation_rendering'
  | 'text_to_speech'
  | 'speech_to_text'
  | 'speaker_diarization'
  | 'audio_translation'
  | 'text_translation'
  | 'subtitle_generation'
  | 'audio_mixing'
  | 'video_compositing'
  | 'presentation_generation'
  | 'media_analysis'
  | 'ffmpeg_processing';

export type MediaProjectStage =
  | 'brief'
  | 'research'
  | 'pre_production'
  | 'production'
  | 'post_production'
  | 'quality_review'
  | 'human_approval'
  | 'delivered'
  | 'abandoned';

export type MediaAssetKind =
  | 'source'
  | 'generated'
  | 'derivative'
  | 'transcript'
  | 'subtitle'
  | 'audio'
  | 'video'
  | 'image'
  | 'model_3d'
  | 'presentation'
  | 'project_file'
  | 'export'
  | 'other';

export type CreativeBrief = {
  objective: string;
  audience: string;
  mediaType: string;
  style?: string;
  brandNotes?: string;
  references?: string[];
  constraints?: string[];
  budgetNotes?: string;
  deadline?: string;
  deliverables: string[];
  qualityCriteria?: string[];
};

export type MediaAssetRef = {
  id: string;
  kind: MediaAssetKind;
  /** Library-relative path when on disk. */
  relativePath?: string;
  title: string;
  mimeType?: string;
  checksumSha256?: string;
  parentAssetId?: string;
  generatorTool?: string;
  modelOrWorkflow?: string;
  prompt?: string;
  seed?: string;
  createdAt: string;
  licenceNotes?: string;
  /** True when this is an approved export snapshot. */
  approvedExport?: boolean;
  version?: number;
};

export type MediaProjectComponent = {
  id: string;
  slot: string;
  title: string;
  status: 'empty' | 'draft' | 'ready' | 'approved' | 'needs_revision';
  assetIds: string[];
  notes?: string;
  /** Capability required to fill this slot when empty. */
  requiredCapability?: MediaCapabilityId;
};

export type CreativeReviewRecord = {
  id: string;
  kind: 'technical' | 'editorial' | 'audience';
  summary: string;
  passed: boolean;
  createdAt: string;
  reviewBoardRunId?: string;
};

export type MediaExportProfile = {
  id: string;
  label: string;
  format: string;
  aspectRatio?: string;
  resolution?: string;
  language?: string;
  destinationHint?: string;
};

export type MediaProject = {
  id: string;
  title: string;
  templateId?: string;
  stage: MediaProjectStage;
  brief: CreativeBrief;
  components: MediaProjectComponent[];
  assets: MediaAssetRef[];
  exportProfiles: MediaExportProfile[];
  reviews: CreativeReviewRecord[];
  workSpecId?: string;
  requestingUnitId?: string;
  assignedEmployeeId?: string;
  researchCampaignId?: string;
  skippedStages: MediaProjectStage[];
  createdAt: string;
  updatedAt: string;
  deliveredAt?: string;
};

export type MediaProjectTemplate = {
  id: string;
  title: string;
  description: string;
  defaultMediaType: string;
  componentSlots: Array<{ slot: string; title: string; requiredCapability?: MediaCapabilityId }>;
  defaultStages: MediaProjectStage[];
};

export type MediaCapabilityReadiness = {
  capabilityId: MediaCapabilityId;
  ready: boolean;
  adapterId?: string;
  reason: string;
  localPreferred: boolean;
};

export type MeetingRecord = {
  id: string;
  title: string;
  status: 'recording' | 'imported' | 'transcribing' | 'analysing' | 'review' | 'saved' | 'discarded';
  sourceKind: 'microphone' | 'import' | 'unknown';
  /** Library-relative recording path when persisted. */
  recordingPath?: string;
  transcriptJobId?: string;
  analysisJobId?: string;
  rawTranscript?: string;
  correctedTranscript?: string;
  summary?: string;
  decisions: Array<{ text: string; evidenceTimestamp?: string; inferred: boolean }>;
  actionItems: Array<{ text: string; ownerHint?: string; deadlineHint?: string; inferred: boolean; accepted?: boolean }>;
  openQuestions: string[];
  relatedProjectIds?: string[];
  requestingEmployeeId?: string;
  createdAt: string;
  updatedAt: string;
};

export type CreativeProductionStore = {
  schema: typeof CREATIVE_PRODUCTION_SCHEMA;
  schemaVersion: number;
  projects: MediaProject[];
  /** Universal Media Services jobs (any authorised employee). */
  jobs: import('./mediaJobs.js').MediaJob[];
  meetings: MeetingRecord[];
  updatedAt: string;
};

export function newCreativeId(prefix: 'MPROJ' | 'MASSET' | 'MCOMP' | 'MREV' | 'MEXP' | 'MJOB' | 'MMTG'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}
