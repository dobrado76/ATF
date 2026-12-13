/**
 * Universal Media Services tools for any authorised workforce employee.
 * Preparation verbs only — never publish, send, deploy, delete or approve.
 */

export const MEDIA_READ_TOOLS = [
  'listMediaJobs',
  'getMediaJob',
  'listMediaAssets',
  'getMediaAsset',
  'getMeetingRecord',
  'listMeetingRecords',
  'searchMediaManager',
  'getMediaManagerAsset',
  'listMediaCollections',
  'extractWebPageImages',
] as const;
export const MEDIA_WRITE_TOOLS = [
  'submitMediaImage',
  'importWebImage',
  'prepareMeetingNotes',
  'submitMeetingImport',
  'submitMediaSpeech',
  'submitMediaTranscript',
] as const;
export const MEDIA_TOOL_NAMES = [...MEDIA_READ_TOOLS, ...MEDIA_WRITE_TOOLS] as const;

export const MEDIA_LOOP_SYSTEM = [
  'Universal Media Services + Media Manager tools (any authorised employee): submitMediaImage, extractWebPageImages, importWebImage, listMediaJobs, getMediaJob, listMediaAssets, getMediaAsset, searchMediaManager, getMediaManagerAsset, listMediaCollections, prepareMeetingNotes, submitMeetingImport, getMeetingRecord, listMeetingRecords, submitMediaSpeech, submitMediaTranscript.',
  'Media Manager is the canonical catalog for screenshots, imports, web image imports, generated images/video/audio and creative outputs. Prefer searchMediaManager / getMediaManagerAsset for discovery; use asset ids, not provider temp paths.',
  'Inspect images on a public web page: {"tool":"extractWebPageImages","url":"https://...","maxImages":12,"render":false}. Save a validated public web image directly into Media Manager with full provenance: {"tool":"importWebImage","imageUrl":"https://...","pageUrl":"https://...","title":"...","alt":"...","tags":["..."]}. You can display discovered public image URLs inline in chat via Markdown `![alt](url)`.',
  'Generate an illustration: {"tool":"submitMediaImage","prompt":"...","size":"1024x1024","intendedUse":"blog illustration"}. Returns a job id and asset references — not binary blobs. Outputs register in Media Manager automatically.',
  'Poll with {"tool":"getMediaJob","jobId":"..."}. List project assets with listMediaAssets; browse the hub with {"tool":"searchMediaManager","q":"...","category":"image|screenshot|video|audio"}.',
  'Meeting notes: {"tool":"prepareMeetingNotes","title":"..."} then the human starts recording, or {"tool":"submitMeetingImport","title":"...","relativePath":"media/meetings/..."}.',
  'Speech: {"tool":"submitMediaSpeech","text":"..."} when TTS is ready. Transcription: {"tool":"submitMediaTranscript","relativePath":"..."}.',
  'Media preparation is not publication. HITL still gates public posts. Prefer Design/Media specialists for complex multi-asset productions; simple images may run directly.',
].join(' ');

export type MediaToolResult = { ok: boolean; output: unknown };

export type MediaToolView = {
  listJobs: (input: { limit?: number }) => Array<Record<string, unknown>>;
  getJob: (jobId: string) => Record<string, unknown> | null;
  listAssets: (input: { limit?: number; kind?: string }) => Array<Record<string, unknown>>;
  getAsset: (assetId: string) => Record<string, unknown> | null;
  submitImage: (input: {
    prompt: string;
    size?: string;
    quality?: string;
    model?: string;
    intendedUse?: string;
    mediaProjectId?: string;
    costCeilingUsd?: number;
  }, actor: { employeeId: string }) => Promise<Record<string, unknown>>;
  prepareMeetingNotes: (input: { title: string }, actor: { employeeId: string }) => Record<string, unknown>;
  submitMeetingImport: (input: { title: string; relativePath: string }, actor: { employeeId: string }) => Record<string, unknown>;
  getMeeting: (meetingId: string) => Record<string, unknown> | null;
  listMeetings: (input: { limit?: number }) => Array<Record<string, unknown>>;
  submitSpeech: (input: { text: string; voiceProfileId?: string; language?: string }, actor: { employeeId: string }) => Promise<Record<string, unknown>>;
  submitTranscript: (input: { relativePath: string; language?: string }, actor: { employeeId: string }) => Promise<Record<string, unknown>>;
  searchMediaManager?: (input: { q?: string; category?: string; limit?: number }) => Array<Record<string, unknown>>;
  getMediaManagerAsset?: (assetId: string) => Record<string, unknown> | null;
  listMediaCollections?: () => Array<Record<string, unknown>>;
  extractWebPageImages?: (input: { url: string; maxImages?: number; render?: boolean }) => Promise<Record<string, unknown>>;
  importWebImage?: (input: {
    imageUrl: string;
    pageUrl?: string;
    title?: string;
    alt?: string;
    tags?: string[];
    collectionId?: string;
  }, actor: { employeeId: string }) => Promise<Record<string, unknown>>;
};

const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export async function executeMediaTool(
  view: MediaToolView,
  request: Record<string, unknown>,
  options: { actorEmployeeId: string; allowWrites?: boolean },
): Promise<MediaToolResult> {
  const tool = str(request.tool);
  if ((MEDIA_WRITE_TOOLS as readonly string[]).includes(tool) && options.allowWrites === false) {
    return { ok: false, output: { message: 'Write tools are not available for this actor.' } };
  }
  const actor = { employeeId: options.actorEmployeeId };
  switch (tool) {
    case 'listMediaJobs':
      return { ok: true, output: { jobs: view.listJobs({ limit: Number(request.limit) || 20 }) } };
    case 'getMediaJob': {
      const jobId = str(request.jobId);
      if (!jobId) return { ok: false, output: { message: 'getMediaJob needs jobId.' } };
      const job = view.getJob(jobId);
      return job ? { ok: true, output: { job } } : { ok: false, output: { message: `Job not found: ${jobId}` } };
    }
    case 'listMediaAssets':
      return { ok: true, output: { assets: view.listAssets({ limit: Number(request.limit) || 50, kind: str(request.kind) || undefined }) } };
    case 'getMediaAsset': {
      const assetId = str(request.assetId);
      if (!assetId) return { ok: false, output: { message: 'getMediaAsset needs assetId.' } };
      const asset = view.getAsset(assetId);
      return asset ? { ok: true, output: { asset } } : { ok: false, output: { message: `Asset not found: ${assetId}` } };
    }
    case 'submitMediaImage': {
      const prompt = str(request.prompt);
      if (!prompt) return { ok: false, output: { message: 'submitMediaImage needs prompt.' } };
      const result = await view.submitImage({
        prompt,
        size: str(request.size) || undefined,
        quality: str(request.quality) || undefined,
        model: str(request.model) || undefined,
        intendedUse: str(request.intendedUse) || undefined,
        mediaProjectId: str(request.mediaProjectId) || undefined,
        ...(typeof request.costCeilingUsd === 'number' ? { costCeilingUsd: request.costCeilingUsd } : {}),
      }, actor);
      return { ok: result.ok === true, output: result };
    }
    case 'prepareMeetingNotes': {
      const title = str(request.title) || 'Meeting notes';
      return { ok: true, output: view.prepareMeetingNotes({ title }, actor) };
    }
    case 'submitMeetingImport': {
      const title = str(request.title) || 'Imported meeting';
      const relativePath = str(request.relativePath);
      if (!relativePath) return { ok: false, output: { message: 'submitMeetingImport needs relativePath inside the library.' } };
      return { ok: true, output: view.submitMeetingImport({ title, relativePath }, actor) };
    }
    case 'getMeetingRecord': {
      const meetingId = str(request.meetingId);
      if (!meetingId) return { ok: false, output: { message: 'getMeetingRecord needs meetingId.' } };
      const meeting = view.getMeeting(meetingId);
      return meeting ? { ok: true, output: { meeting } } : { ok: false, output: { message: `Meeting not found: ${meetingId}` } };
    }
    case 'listMeetingRecords':
      return { ok: true, output: { meetings: view.listMeetings({ limit: Number(request.limit) || 20 }) } };
    case 'submitMediaSpeech': {
      const text = str(request.text);
      if (!text) return { ok: false, output: { message: 'submitMediaSpeech needs text.' } };
      const result = await view.submitSpeech({
        text,
        voiceProfileId: str(request.voiceProfileId) || undefined,
        language: str(request.language) || undefined,
      }, actor);
      return { ok: result.ok === true, output: result };
    }
    case 'submitMediaTranscript': {
      const relativePath = str(request.relativePath);
      if (!relativePath) return { ok: false, output: { message: 'submitMediaTranscript needs relativePath.' } };
      const result = await view.submitTranscript({
        relativePath,
        language: str(request.language) || undefined,
      }, actor);
      return { ok: result.ok === true, output: result };
    }
    case 'searchMediaManager': {
      if (!view.searchMediaManager) return { ok: false, output: { message: 'Media Manager search is unavailable.' } };
      return {
        ok: true,
        output: {
          assets: view.searchMediaManager({
            q: str(request.q) || undefined,
            category: str(request.category) || undefined,
            limit: Number(request.limit) || 40,
          }),
        },
      };
    }
    case 'getMediaManagerAsset': {
      if (!view.getMediaManagerAsset) return { ok: false, output: { message: 'Media Manager is unavailable.' } };
      const assetId = str(request.assetId);
      if (!assetId) return { ok: false, output: { message: 'getMediaManagerAsset needs assetId.' } };
      const asset = view.getMediaManagerAsset(assetId);
      return asset ? { ok: true, output: { asset } } : { ok: false, output: { message: `Media Manager asset not found: ${assetId}` } };
    }
    case 'listMediaCollections': {
      if (!view.listMediaCollections) return { ok: false, output: { message: 'Media Manager collections are unavailable.' } };
      return { ok: true, output: { collections: view.listMediaCollections() } };
    }
    case 'extractWebPageImages': {
      if (!view.extractWebPageImages) return { ok: false, output: { message: 'Web page image extraction is unavailable.' } };
      const url = str(request.url);
      if (!url) return { ok: false, output: { message: 'extractWebPageImages needs url.' } };
      const result = await view.extractWebPageImages({
        url,
        ...(typeof request.maxImages === 'number' ? { maxImages: request.maxImages } : {}),
        ...(typeof request.render === 'boolean' ? { render: request.render } : {}),
      });
      return { ok: result.ok === true, output: result };
    }
    case 'importWebImage': {
      if (!view.importWebImage) return { ok: false, output: { message: 'Web image import is unavailable.' } };
      const imageUrl = str(request.imageUrl);
      if (!imageUrl) return { ok: false, output: { message: 'importWebImage needs imageUrl.' } };
      const tags = Array.isArray(request.tags)
        ? request.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).map((t) => t.trim())
        : undefined;
      const result = await view.importWebImage({
        imageUrl,
        pageUrl: str(request.pageUrl) || undefined,
        title: str(request.title) || undefined,
        alt: str(request.alt) || undefined,
        ...(tags && tags.length > 0 ? { tags } : {}),
        collectionId: str(request.collectionId) || undefined,
      }, actor);
      return { ok: result.ok === true, output: result };
    }
    default:
      return { ok: false, output: { message: 'Unknown Media Services tool.' } };
  }
}
