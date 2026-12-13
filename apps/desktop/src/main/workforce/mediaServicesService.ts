import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  createMediaJob,
  createMeetingRecord,
  findOpenDuplicate,
  geminiGenerateImage,
  getJob,
  getMeeting,
  isGptImageModel,
  openAiGenerateImage,
  projectAssetRelativePath,
  readCreativeStore,
  resolveGeminiImageModel,
  resolveMediaPath,
  resolveOpenAiImageModel,
  transitionMediaJob,
  upsertMediaJob,
  upsertMeeting,
  writeCreativeStore,
  type MediaAssetRef,
  type MediaJob,
  type MeetingRecord,
} from '@mmg/domain/workforce';
import { writeAtomic } from '@mmg/domain/wiki';
import type { AiConnection } from '../../shared/contracts.js';
import { loadSettings } from '../settingsStore.js';
import { libraryService } from '../libraryService.js';
import { demoLiveAiAllowed } from '../demoIsolation.js';
import { modelIntelligenceService } from './modelIntelligenceService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

export type ResolvedImageProviderConfig =
  | { ok: true; provider: 'openai'; baseUrl: string; apiKey?: string; model: string }
  | { ok: true; provider: 'gemini'; baseUrl: string; apiKey: string; model: string }
  | { ok: false; message: string };

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function saveJob(root: string, job: MediaJob, now: string): MediaJob {
  writeCreativeStore(root, upsertMediaJob(readCreativeStore(root, now), job, now));
  return getJob(readCreativeStore(root, now), job.id)!;
}

function saveMeeting(root: string, meeting: MeetingRecord, now: string): MeetingRecord {
  writeCreativeStore(root, upsertMeeting(readCreativeStore(root, now), meeting, now));
  return getMeeting(readCreativeStore(root, now), meeting.id)!;
}

function isOpenAiImageModel(model?: string): boolean {
  return typeof model === 'string' && /(?:gpt-image|dall-e)/i.test(model.trim());
}

function isGeminiImageModel(model?: string): boolean {
  return typeof model === 'string' && /^(?:imagen|gemini.*image)/i.test(model.trim());
}

function isOpenAiConnection(conn: AiConnection): boolean {
  const url = (conn.baseUrl || '').toLowerCase();
  return conn.provider === 'openai' || url.includes('api.openai.com');
}

function isGeminiConnection(conn: AiConnection): boolean {
  const url = (conn.baseUrl || '').toLowerCase();
  const name = (conn.name || '').toLowerCase();
  return conn.provider === 'gemini' || url.includes('generativelanguage.googleapis.com') || name.includes('gemini');
}

function pickConnection(
  conns: readonly AiConnection[],
  activeId: string | null | undefined,
  predicate: (conn: AiConnection) => boolean,
): AiConnection | undefined {
  if (activeId) {
    const active = conns.find((conn) => conn.id === activeId && predicate(conn));
    if (active) return active;
  }
  return conns.find(predicate);
}

/**
 * Resolve an image-capable provider (OpenAI or Google Gemini) from Settings `aiConnections`,
 * with fallback to legacy flat `aiApiKey` / `aiBaseUrl` fields.
 */
export function resolveImageProviderConfig(preferredModel?: string): ResolvedImageProviderConfig {
  if (
    (process.env.MMG_E2E_AI_MOCK === '1' && typeof process.env.MMG_E2E_LIBRARY_ROOT === 'string')
    || !demoLiveAiAllowed()
  ) {
    return { ok: false, message: 'Live image generation is disabled in this environment.' };
  }
  const s = loadSettings();
  if (!s.aiEnabled) {
    return {
      ok: false,
      message: 'AI is disabled in Settings. Enable AI assistance and configure an OpenAI or Google Gemini connection with an API key.',
    };
  }

  const conns = Array.isArray(s.aiConnections) ? s.aiConnections : [];
  const activeId = s.aiActiveConnectionId;
  const preferGemini = Boolean(preferredModel && /^(?:imagen|gemini)/i.test(preferredModel.trim()));

  const resolveOpenAiFromConns = (): ResolvedImageProviderConfig | null => {
    const conn = pickConnection(conns, activeId, (c) => isOpenAiConnection(c) && Boolean(c.apiKey?.trim()));
    if (!conn) return null;
    const baseUrl = (conn.baseUrl || 'https://api.openai.com/v1').trim().replace(/\/+$/, '');
    const model = resolveOpenAiImageModel(
      isOpenAiImageModel(preferredModel)
        ? preferredModel
        : isOpenAiImageModel(conn.model)
          ? conn.model
          : undefined,
    );
    return { ok: true, provider: 'openai', baseUrl, apiKey: conn.apiKey.trim(), model };
  };

  const resolveGeminiFromConns = (): ResolvedImageProviderConfig | null => {
    const conn = pickConnection(conns, activeId, (c) => isGeminiConnection(c) && Boolean(c.apiKey?.trim()));
    if (!conn) return null;
    const baseUrl = (conn.baseUrl || 'https://generativelanguage.googleapis.com/v1beta').trim().replace(/\/+$/, '');
    const model = resolveGeminiImageModel(
      isGeminiImageModel(preferredModel)
        ? preferredModel
        : isGeminiImageModel(conn.model)
          ? conn.model
          : undefined,
    );
    return { ok: true, provider: 'gemini', baseUrl, apiKey: conn.apiKey.trim(), model };
  };

  const ordered = preferGemini
    ? [resolveGeminiFromConns, resolveOpenAiFromConns]
    : [resolveOpenAiFromConns, resolveGeminiFromConns];
  for (const resolver of ordered) {
    const resolved = resolver();
    if (resolved) return resolved;
  }

  // Custom OpenAI-compatible connection (cloud with key, or explicit custom local server)
  const customConn = pickConnection(conns, activeId, (c) => {
    if (c.provider !== 'custom') return false;
    const url = (c.baseUrl || '').trim();
    if (!url) return false;
    return Boolean(c.apiKey?.trim()) || /localhost|127\.0\.0\.1/i.test(url);
  });
  if (customConn) {
    return {
      ok: true,
      provider: 'openai',
      baseUrl: customConn.baseUrl.trim().replace(/\/+$/, ''),
      apiKey: customConn.apiKey?.trim() || undefined,
      model: resolveOpenAiImageModel(
        isOpenAiImageModel(preferredModel)
          ? preferredModel
          : isOpenAiImageModel(customConn.model)
            ? customConn.model
            : undefined,
      ),
    };
  }

  // Fallback to legacy flat aiApiKey / aiBaseUrl when OpenAI-compatible or Gemini
  const legacyKey = (s.aiApiKey || '').trim();
  const legacyBaseUrl = (s.aiBaseUrl || '').trim().replace(/\/+$/, '');
  if (legacyKey) {
    if (legacyBaseUrl.toLowerCase().includes('generativelanguage.googleapis.com')) {
      return {
        ok: true,
        provider: 'gemini',
        baseUrl: legacyBaseUrl,
        apiKey: legacyKey,
        model: resolveGeminiImageModel(
          isGeminiImageModel(preferredModel)
            ? preferredModel
            : isGeminiImageModel(s.aiModel)
              ? s.aiModel
              : undefined,
        ),
      };
    }
    if (!legacyBaseUrl.toLowerCase().includes('openrouter.ai')) {
      return {
        ok: true,
        provider: 'openai',
        baseUrl: legacyBaseUrl || 'https://api.openai.com/v1',
        apiKey: legacyKey,
        model: resolveOpenAiImageModel(
          isOpenAiImageModel(preferredModel)
            ? preferredModel
            : isOpenAiImageModel(s.aiModel)
              ? s.aiModel
              : undefined,
        ),
      };
    }
  } else if (conns.length === 0 && legacyBaseUrl && /localhost|127\.0\.0\.1/i.test(legacyBaseUrl)) {
    return {
      ok: true,
      provider: 'openai',
      baseUrl: legacyBaseUrl,
      apiKey: undefined,
      model: resolveOpenAiImageModel(
        isOpenAiImageModel(preferredModel)
          ? preferredModel
          : isOpenAiImageModel(s.aiModel)
            ? s.aiModel
            : undefined,
      ),
    };
  }

  return {
    ok: false,
    message: 'No image-capable AI provider is configured. Add an OpenAI or Google Gemini connection with an API key in Settings → AI Connections.',
  };
}

function openaiConfig(preferredModel?: string): ResolvedImageProviderConfig {
  return resolveImageProviderConfig(preferredModel);
}

function extForMime(mimeType?: string): string {
  const mime = (mimeType || '').toLowerCase();
  if (mime.includes('jpeg') || mime.includes('jpg')) return '.jpg';
  if (mime.includes('webp')) return '.webp';
  return '.png';
}

async function materialiseImageBytes(image: { b64?: string; url?: string }, fetchImpl: typeof fetch): Promise<Buffer | { ok: false; message: string }> {
  if (image.b64) return Buffer.from(image.b64, 'base64');
  if (image.url) {
    try {
      const response = await fetchImpl(image.url);
      if (!response.ok) return { ok: false, message: `Could not download image URL (HTTP ${response.status}).` };
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  }
  return { ok: false, message: 'Provider returned neither b64 nor url.' };
}

function collectAssets(store: ReturnType<typeof readCreativeStore>): MediaAssetRef[] {
  return store.projects.flatMap((project) => project.assets);
}

export const mediaServicesService = {
  listJobs(limit = 40): Result<{ jobs: MediaJob[] }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    return { ok: true, jobs: readCreativeStore(root).jobs.slice(0, limit) };
  },

  getJob(jobId: string): Result<{ job: MediaJob }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const job = getJob(readCreativeStore(root), jobId);
    if (!job) return { ok: false, message: 'Media job not found.' };
    return { ok: true, job };
  },

  listAssets(input?: { limit?: number; kind?: string }): Result<{ assets: MediaAssetRef[] }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    let assets = collectAssets(readCreativeStore(root));
    if (input?.kind) assets = assets.filter((item) => item.kind === input.kind);
    return { ok: true, assets: assets.slice(0, input?.limit ?? 50) };
  },

  getAsset(assetId: string): Result<{ asset: MediaAssetRef }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const asset = collectAssets(readCreativeStore(root)).find((item) => item.id === assetId);
    if (!asset) return { ok: false, message: 'Media asset not found.' };
    return { ok: true, asset };
  },

  async submitImage(input: {
    prompt: string;
    size?: string;
    quality?: string;
    model?: string;
    intendedUse?: string;
    mediaProjectId?: string;
    costCeilingUsd?: number;
    requestingEmployeeId?: string;
    requestingHuman?: boolean;
    fetchImpl?: typeof fetch;
  }): Promise<Result<{ job: MediaJob; assets: MediaAssetRef[]; mediaManagerAssetIds?: string[]; message: string }>> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let job = createMediaJob({
      operation: 'image.generate',
      prompt: input.prompt,
      size: input.size ?? '1024x1024',
      quality: input.quality,
      modelPreference: input.model,
      mediaProjectId: input.mediaProjectId,
      requestingEmployeeId: input.requestingEmployeeId,
      requestingHuman: input.requestingHuman ?? !input.requestingEmployeeId,
      providerPreference: 'openai',
      privacy: 'cloud_ok',
      costCeilingUsd: input.costCeilingUsd,
      providerParams: input.intendedUse ? { intendedUse: input.intendedUse } : undefined,
      now,
    });
    const existing = findOpenDuplicate(readCreativeStore(root, now).jobs, job.fingerprint);
    if (existing?.status === 'completed') {
      const reusedAssets = collectAssets(readCreativeStore(root)).filter((item) => existing.outputAssetIds.includes(item.id));
      return {
        ok: true,
        job: existing,
        assets: reusedAssets,
        mediaManagerAssetIds: reusedAssets.map((item) => (item.id.startsWith('MMA_') ? item.id : `MMA_${item.id}`)),
        message: 'Reused a completed job with the same fingerprint (no duplicate paid generation).',
      };
    }
    if (existing && existing.status !== 'failed' && existing.status !== 'cancelled') {
      return { ok: true, job: existing, assets: [], message: 'An identical media job is already in progress.' };
    }

    job = saveJob(root, transitionMediaJob(job, 'validated', {}, now), now);
    let routedModelId: string | undefined;
    let routedDecisionId: string | undefined;
    if (!input.model?.trim()) {
      try {
        const route = await modelIntelligenceService.resolveForDispatchWithJev({
          title: input.intendedUse
            ? `Generate image: ${input.intendedUse}`
            : `Generate image: ${input.prompt.slice(0, 100)}`,
          description: input.prompt.slice(0, 400),
          workKind: 'creative',
          dispatchRuntime: 'image_generation',
          mode: 'router',
          ...(input.requestingEmployeeId
            ? { employee: { id: input.requestingEmployeeId, modelSelection: 'router' } }
            : {}),
          ...(input.costCeilingUsd !== undefined
            ? { taskPolicy: { maxExecutionCostUsd: input.costCeilingUsd } }
            : {}),
        });
        if (route.ok && !route.blocked && route.providerModelId) {
          routedModelId = route.providerModelId;
          routedDecisionId = route.decisionId;
        }
      } catch {
        // Fall back cleanly to resolveImageProviderConfig when router/store is unavailable.
      }
    }
    const config = openaiConfig(input.model?.trim() || routedModelId);
    if (!config.ok) {
      job = saveJob(root, transitionMediaJob(job, 'failed', { error: config.message }, now), now);
      return { ok: false, message: config.message };
    }
    const model = config.provider === 'gemini'
      ? resolveGeminiImageModel(input.model ?? config.model)
      : resolveOpenAiImageModel(input.model ?? config.model);
    job = saveJob(root, transitionMediaJob(job, 'running', {
      providerId: config.provider,
      modelId: model,
      estimatedCostUsd: undefined,
    }, now), now);

    const started = Date.now();
    const generated = config.provider === 'gemini'
      ? await geminiGenerateImage({
        baseUrl: config.baseUrl,
        apiKey: config.apiKey,
        model,
        prompt: input.prompt,
        size: input.size ?? '1024x1024',
        fetchImpl: input.fetchImpl,
      })
      : await openAiGenerateImage({
        baseUrl: config.baseUrl,
        apiKey: config.apiKey,
        model,
        prompt: input.prompt,
        size: input.size ?? '1024x1024',
        quality: input.quality,
        ...(!isGptImageModel(model) ? { responseFormat: 'b64_json' as const } : {}),
        fetchImpl: input.fetchImpl,
      });
    if (!generated.ok) {
      job = saveJob(root, transitionMediaJob(job, 'failed', { error: generated.message }, now), now);
      return { ok: false, message: generated.message };
    }

    const fetchImpl = input.fetchImpl ?? fetch;
    const assets: MediaAssetRef[] = [];
    for (let index = 0; index < generated.images.length; index += 1) {
      const imageItem = generated.images[index]! as { b64?: string; url?: string; mimeType?: string; revisedPrompt?: string };
      const bytes = await materialiseImageBytes(imageItem, fetchImpl);
      if ('ok' in bytes && bytes.ok === false) {
        job = saveJob(root, transitionMediaJob(job, 'failed', { error: bytes.message }, now), now);
        return { ok: false, message: bytes.message };
      }
      const buffer = bytes as Buffer;
      const checksum = crypto.createHash('sha256').update(buffer).digest('hex');
      const mimeType = imageItem.mimeType || 'image/png';
      const fileName = `${job.id}_${index + 1}${extForMime(mimeType)}`;
      const relative = projectAssetRelativePath(job.mediaProjectId ?? 'jobs', fileName);
      const located = resolveMediaPath(root, relative);
      if (!located.ok) {
        job = saveJob(root, transitionMediaJob(job, 'failed', { error: located.message }, now), now);
        return { ok: false, message: located.message };
      }
      fs.mkdirSync(path.dirname(located.absolute), { recursive: true });
      writeAtomic(located.absolute, buffer);
      const asset: MediaAssetRef = {
        id: `MASSET_${checksum.slice(0, 12)}`,
        kind: 'image',
        title: input.intendedUse ? `${input.intendedUse} (${index + 1})` : `Generated image ${index + 1}`,
        relativePath: located.relative,
        mimeType,
        checksumSha256: checksum,
        generatorTool: config.provider === 'gemini' ? 'gemini_images' : 'openai_images',
        modelOrWorkflow: generated.model,
        prompt: input.prompt,
        createdAt: new Date().toISOString(),
        version: 1,
      };
      assets.push(asset);
    }

    // Attach assets onto a lightweight project bucket via store projects list when mediaProjectId set;
    // otherwise keep job.outputAssetIds and stash assets on a synthetic project "jobs" record is avoided —
    // we append to the first matching project or create ephemeral listing via jobs only.
    let store = readCreativeStore(root);
    if (job.mediaProjectId) {
      const project = store.projects.find((item) => item.id === job.mediaProjectId);
      if (project) {
        const nextProject = { ...project, assets: [...project.assets, ...assets], updatedAt: new Date().toISOString() };
        store = { ...store, projects: store.projects.map((item) => (item.id === project.id ? nextProject : item)) };
        writeCreativeStore(root, store);
      }
    } else {
      // Ensure assets remain discoverable: attach to a dedicated library-media project row.
      const bucketId = 'MPROJ_library_media_bucket';
      const existing = store.projects.find((item) => item.id === bucketId);
      const bucket = existing ?? {
        id: bucketId,
        title: 'Library media assets',
        stage: 'production' as const,
        brief: {
          objective: 'Universal Media Services outputs not tied to a Media Project',
          audience: 'internal',
          mediaType: 'mixed',
          deliverables: ['Generated media'],
        },
        components: [],
        assets: [],
        exportProfiles: [],
        reviews: [],
        skippedStages: [],
        createdAt: now,
        updatedAt: now,
      };
      const nextBucket = { ...bucket, assets: [...bucket.assets, ...assets], updatedAt: new Date().toISOString() };
      store = {
        ...store,
        projects: existing
          ? store.projects.map((item) => (item.id === bucketId ? nextBucket : item))
          : [nextBucket, ...store.projects],
      };
      writeCreativeStore(root, store);
    }

    const finished = new Date().toISOString();
    job = saveJob(root, transitionMediaJob(job, 'completed', {
      outputAssetIds: assets.map((item) => item.id),
      providerId: config.provider,
      modelId: generated.model,
      usage: 'usage' in generated ? (generated.usage as Record<string, number | string> | undefined) : undefined,
      warnings: generated.images.some((item) => item.revisedPrompt)
        ? ['Provider revised the prompt for at least one image.']
        : undefined,
    }, finished), finished);

    const mediaManagerAssetIds: string[] = [];
    try {
      const { registerCreativeAssetInMediaManager } = await import('../media/mediaManagerService.js');
      for (const asset of assets) {
        const registered = registerCreativeAssetInMediaManager(asset, {
          mediaProjectId: job.mediaProjectId,
          mediaJobId: job.id,
          requestingEmployeeId: input.requestingEmployeeId,
        });
        if (registered) mediaManagerAssetIds.push(registered.id);
      }
    } catch {
      /* Media Manager index is best-effort. */
    }

    try {
      modelIntelligenceService.recordUsage({
        employeeId: input.requestingEmployeeId,
        providerId: config.provider,
        modelId: generated.model || model,
        decisionId: routedDecisionId,
        confidence: 'unknown',
        estimatedCostUsd: null,
        workKind: 'creative',
      });
    } catch {
      /* Usage telemetry is best-effort. */
    }

    return {
      ok: true,
      job,
      assets,
      mediaManagerAssetIds,
      message: `Generated ${assets.length} image(s) via ${generated.model} in ${Date.now() - started}ms. Not published.`,
    };
  },

  prepareMeetingNotes(input: { title: string; requestingEmployeeId?: string }): Result<{ meeting: MeetingRecord; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const meeting = saveMeeting(root, createMeetingRecord({
      title: input.title,
      sourceKind: 'microphone',
      requestingEmployeeId: input.requestingEmployeeId,
      now,
    }), now);
    return {
      ok: true,
      meeting,
      message: 'Meeting record created. Start recording explicitly in the UI — the microphone never opens by itself. Import a file with submitMeetingImport if you already have audio.',
    };
  },

  submitMeetingImport(input: {
    title: string;
    relativePath: string;
    requestingEmployeeId?: string;
  }): Result<{ meeting: MeetingRecord; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const located = resolveMediaPath(root, input.relativePath);
    if (!located.ok) return { ok: false, message: located.message };
    if (!fs.existsSync(located.absolute)) return { ok: false, message: 'Recording file not found in the library.' };
    const now = new Date().toISOString();
    const meeting = saveMeeting(root, createMeetingRecord({
      title: input.title,
      sourceKind: 'import',
      recordingPath: located.relative,
      requestingEmployeeId: input.requestingEmployeeId,
      now,
    }), now);
    return {
      ok: true,
      meeting,
      message: 'Meeting import recorded. Transcription adapters run when STT is configured; review before accepting action items.',
    };
  },

  listMeetings(limit = 20): Result<{ meetings: MeetingRecord[] }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    return { ok: true, meetings: readCreativeStore(root).meetings.slice(0, limit) };
  },

  getMeeting(meetingId: string): Result<{ meeting: MeetingRecord }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const meeting = getMeeting(readCreativeStore(root), meetingId);
    if (!meeting) return { ok: false, message: 'Meeting not found.' };
    return { ok: true, meeting };
  },

  async submitSpeech(_input: {
    text: string;
    voiceProfileId?: string;
    language?: string;
    requestingEmployeeId?: string;
  }): Promise<Result<{ message: string }>> {
    return {
      ok: false,
      message: 'Text-to-speech adapter is registered but not ready. Configure a TTS provider; the submitMediaSpeech contract will not change.',
    };
  },

  async submitTranscript(_input: {
    relativePath: string;
    language?: string;
    requestingEmployeeId?: string;
  }): Promise<Result<{ message: string }>> {
    return {
      ok: false,
      message: 'Speech-to-text adapter is registered but not ready. Configure Whisper or a cloud STT provider; the submitMediaTranscript contract will not change.',
    };
  },
};
