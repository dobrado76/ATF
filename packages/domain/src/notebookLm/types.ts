/** NotebookLM Production Studio — domain types (Iteration 32). */

export const NOTEBOOKLM_SCHEMA = 'mcc.notebooklm' as const;
export const NOTEBOOKLM_SCHEMA_VERSION = 1 as const;

/** How MCC may execute a NotebookLM operation. */
export type NotebookLmExecutionMode = 'manual_assisted' | 'api' | 'unsupported';

export type NotebookLmOutputType =
  | 'audio_overview'
  | 'video_overview'
  | 'infographic'
  | 'report'
  | 'slide_deck'
  | 'mind_map'
  | 'study_guide';

export type NotebookLmCapabilityLevel =
  | 'api'
  | 'assisted'
  | 'unsupported'
  | 'unknown';

export type NotebookLmAudience =
  | 'general_public'
  | 'educated_non_specialists'
  | 'curious_non_specialist'
  | 'undergraduate'
  | 'graduate'
  | 'scientific_researcher'
  | 'software_engineer'
  | 'industry_professional'
  | 'young_adult'
  | 'executive';

export type NotebookLmDepth = 'concise' | 'standard' | 'detailed';

export type NotebookLmSourceRole =
  | 'authoritative'
  | 'supporting'
  | 'supplementary'
  | 'historical'
  | 'contradictory'
  | 'excluded';

export type NotebookLmSourceSyncStatus =
  | 'unchanged'
  | 'changed_locally'
  | 'sync_required'
  | 'synchronized'
  | 'missing'
  | 'unknown';

export type NotebookLmJobStatus =
  | 'draft'
  | 'sources_preparing'
  | 'ready'
  | 'awaiting_user_action'
  | 'submitted'
  | 'generating'
  | 'ready_for_import'
  | 'imported'
  | 'under_review'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'unknown_external';

export type NotebookLmCapabilityRow = {
  operation: string;
  consumer: NotebookLmCapabilityLevel;
  enterprise: NotebookLmCapabilityLevel;
  notes: string;
  userInteractionRequired: boolean;
  supportedFormats?: string[];
};

export type NotebookLmCapabilityMatrix = {
  auditedAt: string;
  documentationNotes: string[];
  rows: NotebookLmCapabilityRow[];
};

export type NotebookLmSourceRef = {
  id: string;
  title: string;
  role: NotebookLmSourceRole;
  originKind:
    | 'document'
    | 'wiki'
    | 'media'
    | 'deliverable'
    | 'attachment'
    | 'url'
    | 'google_doc'
    | 'local_file'
    | 'transcript'
    | 'other';
  documentId?: string;
  relativePath?: string;
  url?: string;
  mimeType?: string;
  contentHash?: string;
  revisionLabel?: string;
  syncStatus: NotebookLmSourceSyncStatus;
  notes?: string;
};

export type NotebookLmSourcePackage = {
  id: string;
  title: string;
  sources: NotebookLmSourceRef[];
  duplicatesRemoved: number;
  unsupportedFormats: string[];
  estimatedChars?: number;
  createdAt: string;
};

export type NotebookLmPromptFields = {
  objective?: string;
  audience: NotebookLmAudience;
  audiencePriorKnowledge?: string;
  depth: NotebookLmDepth;
  keyQuestions?: string[];
  requiredConcepts?: string[];
  excludedTopics?: string[];
  terminologyPolicy?: string;
  tone?: string;
  narrativeStructure?: string;
  preferredExamples?: string[];
  uncertaintyTreatment?: string;
  sourcePriority?: string;
  closingMessage?: string;
  additionalInstructions?: string;
  language?: string;
  /** Provider-facing audio format hint (Deep Dive / Brief / Critique / Debate). */
  audioFormat?: string;
  videoFormat?: string;
  visualStyle?: string;
  infographicOrientation?: 'square' | 'portrait' | 'landscape';
};

export type NotebookLmPreset = {
  id: string;
  name: string;
  description: string;
  outputTypes: NotebookLmOutputType[];
  audience: NotebookLmAudience;
  depth: NotebookLmDepth;
  tone: string;
  sourceHandling: string;
  structure: string;
  requiredConcepts?: string[];
  defaultPromptTemplate: string;
  providerOptions?: Record<string, string>;
  reviewChecklist: string[];
  builtIn: boolean;
};

export type NotebookLmChildJob = {
  id: string;
  outputType: NotebookLmOutputType;
  status: NotebookLmJobStatus;
  executionMode: NotebookLmExecutionMode;
  presetId?: string;
  effectivePrompt: string;
  mediaJobId?: string;
  externalJobId?: string;
  userActionRequired?: string;
  resultAssetIds: string[];
  error?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
};

export type NotebookLmProductionPackage = {
  id: string;
  title: string;
  libraryId: string;
  projectId?: string;
  notebookTitle?: string;
  externalNotebookId?: string;
  externalNotebookUrl?: string;
  sourcePackage: NotebookLmSourcePackage;
  promptFields: NotebookLmPromptFields;
  presetId?: string;
  composedPrompt: string;
  childJobs: NotebookLmChildJob[];
  status: NotebookLmJobStatus;
  executionMode: NotebookLmExecutionMode;
  requestingEmployeeId?: string;
  requestingHuman?: boolean;
  mediaProjectId?: string;
  deliverableId?: string;
  createdAt: string;
  updatedAt: string;
};

export type NotebookLmLinkedNotebook = {
  id: string;
  title: string;
  description?: string;
  libraryId: string;
  projectId?: string;
  externalNotebookId?: string;
  externalUrl?: string;
  sourceInventory: NotebookLmSourceRef[];
  lastSyncStatus: NotebookLmSourceSyncStatus;
  generatedOutputIds: string[];
  lastGenerationStatus?: NotebookLmJobStatus;
  updatedAt: string;
  createdAt: string;
};

export type NotebookLmStore = {
  schema: typeof NOTEBOOKLM_SCHEMA;
  schemaVersion: number;
  packages: NotebookLmProductionPackage[];
  notebooks: NotebookLmLinkedNotebook[];
  customPresets: NotebookLmPreset[];
  /** When true, Enterprise API adapter may attempt documented audioOverview calls. */
  enterpriseApiConfigured: boolean;
  updatedAt: string;
};

export function newNotebookLmId(prefix: 'NLPKG' | 'NLJOB' | 'NLSRC' | 'NLNB' | 'NLPRE'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}
