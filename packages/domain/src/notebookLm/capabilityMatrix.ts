import type {
  NotebookLmCapabilityLevel,
  NotebookLmCapabilityMatrix,
  NotebookLmExecutionMode,
  NotebookLmOutputType,
} from './types.js';

/**
 * Audited against Google Cloud Gemini Notebook Enterprise docs (audioOverviews)
 * and consumer NotebookLM Studio UI. Video/infographic lack documented Enterprise RPCs
 * as of this matrix date — do not promote them to `api` without a docs re-audit.
 */
export const NOTEBOOKLM_CAPABILITY_MATRIX: NotebookLmCapabilityMatrix = {
  auditedAt: '2026-11-15',
  documentationNotes: [
    'Consumer NotebookLM (notebooklm.google.com): Studio UI for Audio/Video Overviews and Infographics; no public generation API.',
    'Gemini Notebook Enterprise (Discovery Engine v1alpha): notebooks, sources, audioOverviews.create/delete documented.',
    'Audio overview: one per notebook; generationOptions.sourceIds, episodeFocus, languageCode.',
    'Video Overview / Infographic: consumer UI only at audit time — assisted handoff, not autonomous API.',
    'Do not use unofficial browser/RPC reverse-engineering as the stable MCC provider.',
  ],
  rows: [
    {
      operation: 'notebook.create',
      consumer: 'assisted',
      enterprise: 'api',
      notes: 'Enterprise notebooks.create; consumer creates in UI or assisted open.',
      userInteractionRequired: true,
    },
    {
      operation: 'notebook.list',
      consumer: 'assisted',
      enterprise: 'api',
      notes: 'Enterprise list; consumer link inventory only.',
      userInteractionRequired: false,
    },
    {
      operation: 'source.ingest',
      consumer: 'assisted',
      enterprise: 'api',
      notes: 'Enterprise sources API; consumer upload/import in UI after MCC packages files.',
      userInteractionRequired: true,
    },
    {
      operation: 'source.select',
      consumer: 'assisted',
      enterprise: 'api',
      notes: 'MCC always selects locally; remote selection follows provider mode.',
      userInteractionRequired: false,
    },
    {
      operation: 'audio_overview.generate',
      consumer: 'assisted',
      enterprise: 'api',
      notes: 'Enterprise audioOverviews.create (async). Consumer Deep Dive / Brief / Critique / Debate in Studio.',
      userInteractionRequired: true,
      supportedFormats: ['Deep Dive', 'Brief', 'Critique', 'Debate'],
    },
    {
      operation: 'video_overview.generate',
      consumer: 'assisted',
      enterprise: 'unsupported',
      notes: 'Consumer Explainer / Short / Cinematic where eligible. No documented Enterprise VideoOverview RPC at audit.',
      userInteractionRequired: true,
      supportedFormats: ['Explainer', 'Short', 'Cinematic'],
    },
    {
      operation: 'infographic.generate',
      consumer: 'assisted',
      enterprise: 'unsupported',
      notes: 'Consumer Concise/Standard/Detailed + orientation. No documented Enterprise API at audit.',
      userInteractionRequired: true,
      supportedFormats: ['Concise', 'Standard', 'Detailed'],
    },
    {
      operation: 'prompt.customize',
      consumer: 'assisted',
      enterprise: 'assisted',
      notes: 'Steering / episodeFocus / custom instructions — MCC compiles; provider accepts where UI/API allows.',
      userInteractionRequired: false,
    },
    {
      operation: 'status.monitor',
      consumer: 'assisted',
      enterprise: 'api',
      notes: 'Enterprise audio status enums; consumer progress not exposed — do not invent percentages.',
      userInteractionRequired: false,
    },
    {
      operation: 'output.retrieve',
      consumer: 'assisted',
      enterprise: 'assisted',
      notes: 'Download from Studio or Enterprise UI; programmatic byte retrieval not assumed.',
      userInteractionRequired: true,
    },
  ],
};

export function capabilityFor(
  operation: string,
  enterpriseConfigured: boolean,
): { level: NotebookLmCapabilityLevel; mode: NotebookLmExecutionMode; userInteractionRequired: boolean; notes: string } {
  const row = NOTEBOOKLM_CAPABILITY_MATRIX.rows.find((item) => item.operation === operation);
  if (!row) {
    return {
      level: 'unknown',
      mode: 'unsupported',
      userInteractionRequired: true,
      notes: 'Operation not in audited matrix.',
    };
  }
  const level = enterpriseConfigured ? row.enterprise : row.consumer;
  const mode: NotebookLmExecutionMode =
    level === 'api' ? 'api' : level === 'assisted' ? 'manual_assisted' : 'unsupported';
  return {
    level,
    mode,
    userInteractionRequired: row.userInteractionRequired || level !== 'api',
    notes: row.notes,
  };
}

export function executionModeForOutput(
  outputType: NotebookLmOutputType,
  enterpriseConfigured: boolean,
): NotebookLmExecutionMode {
  const op =
    outputType === 'audio_overview' ? 'audio_overview.generate'
      : outputType === 'video_overview' ? 'video_overview.generate'
        : outputType === 'infographic' ? 'infographic.generate'
          : 'prompt.customize';
  const preferred = capabilityFor(op, enterpriseConfigured).mode;
  if (preferred === 'api') return 'api';
  // Enterprise may lack a documented RPC while consumer Studio still supports the output —
  // fall back to assisted handoff rather than dead-ending the package.
  const consumer = capabilityFor(op, false);
  if (consumer.level === 'assisted') return 'manual_assisted';
  return preferred;
}

export function describeCapabilityHonesty(enterpriseConfigured: boolean): string {
  if (enterpriseConfigured) {
    return 'Enterprise API configured for documented notebook/source/audio operations. Video and infographic remain assisted UI handoffs until Cloud docs expose methods.';
  }
  return 'Consumer / assisted mode: MCC prepares sources and prompts, opens NotebookLM, and imports results. No autonomous generation API is claimed.';
}
