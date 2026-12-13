import { BrowserWindow, clipboard } from 'electron';
import {
  JARVIS_OWNER_PRINCIPAL_ID,
  JARVIS_REALTIME_MODEL_OPTIONS,
  buildJarvisRealtimeSession,
  composeJarvisSystemPrompt,
  formatJarvisScreenContext,
  getJarvisRealtimeVendor,
  inferAutoNavigationRoute,
  inferRouteFromJarvisTool,
  isJarvisToolAllowedForMode,
  jarvisOpenAiToolsForMode,
  jarvisToolsEnabledForMode,
  localJarvisReply,
  nextSpeechAttempt,
  normaliseJarvisBrowserUrl,
  normaliseJarvisVoice,
  streamJarvisChat,
  validateJarvisNavigationRoute,
  type CreateJarvisPersonaInput,
  type JarvisChatMode,
  type JarvisMessage,
  type JarvisMessageAttachmentMeta,
  type JarvisPersona,
  type JarvisRealtimeModel,
  type JarvisRealtimeToolDef,
  type JarvisRealtimeVendor,
  type JarvisRealtimeVoice,
  type JarvisScreenContext,
  type JarvisThread,
  type JarvisTurnAttachment,
  type UpdateJarvisPersonaInput,
} from '@mmg/domain/jarvis';
import { parseSlashSkillIds } from '@mmg/domain/workforce/workbench';
import { formatSlashSkillsForPrompt, resolveSlashSkillsForChat } from '../../../../../packages/domain/src/workforce/skillSlash.js';
import { normalizeAiConnectionsSettings, providerMeta } from '../../shared/aiConnections.js';
import { IPC } from '../../shared/contracts.js';
import { libraryService } from '../libraryService.js';
import { loadSettings, saveSettings } from '../settingsStore.js';
import { jarvisStorage } from './jarvisStorage.js';
import { runJarvisTool } from './jarvisToolRunner.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string; code?: string };

const OPENAI_DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const JARVIS_MAX_ATTACHMENTS = 5;
const JARVIS_MAX_IMAGE_DATA_URL_CHARS = 3_500_000;
const JARVIS_MAX_TEXT_ATTACHMENT_BYTES = 24 * 1024;
const ALLOWED_IMAGE_DATA_URL_RE = /^data:(image\/(?:png|jpeg|webp|gif));base64,/i;
const DEFAULT_ATTACHMENT_PROMPT = 'Analyze the attached image(s)/file(s).';

function estimateDataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return 0;
  const b64 = dataUrl.slice(comma + 1).trim();
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

function validateTurnAttachments(
  rawAttachments: unknown,
  rawImageDataUrl: unknown,
):
  | {
      ok: true;
      attachments: JarvisTurnAttachment[];
      meta: JarvisMessageAttachmentMeta[];
      imageDataUrl?: string;
    }
  | { ok: false; message: string } {
  let imageDataUrl: string | undefined;
  if (typeof rawImageDataUrl === 'string' && rawImageDataUrl.trim()) {
    const trimmed = rawImageDataUrl.trim();
    if (!ALLOWED_IMAGE_DATA_URL_RE.test(trimmed)) {
      return {
        ok: false,
        message: 'Attached screen snapshot must be a PNG, JPEG, WebP, or GIF image.',
      };
    }
    if (trimmed.length > JARVIS_MAX_IMAGE_DATA_URL_CHARS) {
      return {
        ok: false,
        message: 'Attached screen snapshot exceeds the maximum allowed size.',
      };
    }
    imageDataUrl = trimmed;
  }

  if (rawAttachments === undefined || rawAttachments === null) {
    return { ok: true, attachments: [], meta: [], imageDataUrl };
  }
  if (!Array.isArray(rawAttachments)) {
    return { ok: false, message: 'Invalid attachments payload.' };
  }
  if (rawAttachments.length > JARVIS_MAX_ATTACHMENTS) {
    return {
      ok: false,
      message: `Too many attachments (maximum ${JARVIS_MAX_ATTACHMENTS} per message).`,
    };
  }

  const attachments: JarvisTurnAttachment[] = [];
  const meta: JarvisMessageAttachmentMeta[] = [];

  for (const raw of rawAttachments) {
    if (!raw || typeof raw !== 'object') {
      return { ok: false, message: 'Invalid attachment entry.' };
    }
    const row = raw as Record<string, unknown>;
    const name = String(row.name ?? 'attachment').trim().slice(0, 160) || 'attachment';
    const kind = row.kind === 'image' ? 'image' : row.kind === 'text' ? 'text' : null;
    if (!kind) {
      return { ok: false, message: `Unsupported attachment kind for "${name}".` };
    }

    if (kind === 'image') {
      const dataUrl = typeof row.dataUrl === 'string' ? row.dataUrl.trim() : '';
      const match = ALLOWED_IMAGE_DATA_URL_RE.exec(dataUrl);
      if (!match) {
        return {
          ok: false,
          message: `Unsupported image format for "${name}". Use PNG, JPEG, WebP, or GIF.`,
        };
      }
      if (dataUrl.length > JARVIS_MAX_IMAGE_DATA_URL_CHARS) {
        return {
          ok: false,
          message: `Image "${name}" exceeds the maximum allowed size.`,
        };
      }
      const mimeType = match[1]!.toLowerCase();
      const sizeBytes = estimateDataUrlBytes(dataUrl);
      attachments.push({ name, mimeType, kind: 'image', sizeBytes, dataUrl });
      meta.push({ name, mimeType, kind: 'image', sizeBytes });
    } else {
      if (typeof row.textContent !== 'string') {
        return { ok: false, message: `Missing text content for "${name}".` };
      }
      const textContent = row.textContent;
      const sizeBytes = Buffer.byteLength(textContent, 'utf8');
      if (sizeBytes > JARVIS_MAX_TEXT_ATTACHMENT_BYTES) {
        return {
          ok: false,
          message: `Text file "${name}" exceeds the 24 KB limit.`,
        };
      }
      const mimeType =
        String(row.mimeType ?? 'text/plain').trim().slice(0, 80) || 'text/plain';
      attachments.push({ name, mimeType, kind: 'text', sizeBytes, textContent });
      meta.push({ name, mimeType, kind: 'text', sizeBytes });
    }
  }

  return { ok: true, attachments, meta, imageDataUrl };
}

function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

function resolveVoiceBaseUrl(baseUrl: string): string {
  const trimmed = trimTrailingSlash(baseUrl.trim());
  return trimmed || OPENAI_DEFAULT_BASE_URL;
}

function extensionForMime(mimeType: string): string {
  if (mimeType.includes('wav')) return 'wav';
  if (mimeType.includes('ogg')) return 'ogg';
  if (mimeType.includes('mp4') || mimeType.includes('m4a') || mimeType.includes('aac')) return 'm4a';
  if (mimeType.includes('3gpp') || mimeType.includes('3gp')) return '3gp';
  if (mimeType.includes('mpeg') || mimeType.includes('mp3')) return 'mp3';
  return 'webm';
}

let activeAbort: AbortController | null = null;
let activeTurnId: string | null = null;

function broadcast(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload);
  }
}

function resolveAi(): {
  enabled: boolean;
  baseUrl: string;
  model: string;
  apiKey: string;
  connectionId: string | null;
} {
  const settings = loadSettings();
  const normalized = normalizeAiConnectionsSettings(settings);
  const jarvisConnectionId = settings.jarvisConnectionId?.trim() || '';
  const jarvisModel = settings.jarvisModel?.trim() || '';
  const connection =
    (jarvisConnectionId
      ? normalized.aiConnections.find((c) => c.id === jarvisConnectionId)
      : null) ??
    normalized.aiConnections.find((c) => c.id === normalized.aiActiveConnectionId) ??
    normalized.aiConnections[0] ??
    null;
  return {
    enabled: settings.aiEnabled === true,
    baseUrl: (connection?.baseUrl || settings.aiBaseUrl || '').trim(),
    model: jarvisModel || connection?.model || settings.aiModel || '',
    apiKey: connection?.apiKey || settings.aiApiKey || '',
    connectionId: connection?.id ?? null,
  };
}

function isLocalBaseUrl(baseUrl: string): boolean {
  const lower = baseUrl.trim().toLowerCase();
  return (
    lower.includes('127.0.0.1') ||
    lower.includes('localhost') ||
    lower.includes('://0.0.0.0') ||
    lower.includes('://192.168.') ||
    lower.includes('://10.')
  );
}

function resolveVendorApiKey(vendor: JarvisRealtimeVendor): string {
  const settings = loadSettings();
  const normalized = normalizeAiConnectionsSettings(settings);
  const conns = normalized.aiConnections;
  const preferredId = settings.jarvisConnectionId?.trim() || normalized.aiActiveConnectionId || '';

  const matchesVendor = (c: (typeof conns)[number]): boolean => {
    const url = (c.baseUrl || '').toLowerCase();
    const label = (c.name || '').toLowerCase();
    if (vendor === 'google') {
      return c.provider === 'gemini' || url.includes('generativelanguage.googleapis.com') || label.includes('gemini');
    }
    return c.provider === 'openai' || url.includes('api.openai.com');
  };

  const preferred = preferredId ? conns.find((c) => c.id === preferredId && matchesVendor(c) && c.apiKey?.trim()) : null;
  if (preferred?.apiKey?.trim()) return preferred.apiKey.trim();

  const anyMatching = conns.find((c) => matchesVendor(c) && c.apiKey?.trim());
  if (anyMatching?.apiKey?.trim()) return anyMatching.apiKey.trim();

  if (vendor === 'google') {
    return (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
  }
  const fallbackKey = settings.aiApiKey?.trim() || process.env.OPENAI_API_KEY?.trim() || '';
  return fallbackKey;
}

function isChatCapableModelId(raw: string): boolean {
  const m = raw.trim().toLowerCase();
  if (!m) return false;
  if (
    m.includes('embedding') ||
    m.includes('whisper') ||
    m.includes('tts') ||
    m.includes('dall-e') ||
    m.includes('moderation') ||
    m.includes('realtime') ||
    m.includes('transcribe') ||
    m.includes('imagen') ||
    m.includes('veo') ||
    m.includes('aqa') ||
    m.includes('babbage') ||
    m.includes('davinci')
  ) {
    return false;
  }
  return true;
}

function mapVoiceToGeminiPrebuilt(voice: string): string {
  switch (voice) {
    case 'cedar':
    case 'echo':
      return 'Charon';
    case 'marin':
    case 'sage':
      return 'Aoede';
    case 'ash':
    case 'ballad':
      return 'Fenrir';
    case 'coral':
    case 'shimmer':
      return 'Kore';
    default:
      return 'Puck';
  }
}

async function fetchConnectionModels(baseUrl: string, apiKey: string): Promise<string[]> {
  const root = trimTrailingSlash(baseUrl.trim());
  if (!root) return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const headers: Record<string, string> = {};
    if (apiKey.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`;
    const res = await fetch(`${root}/models`, { headers, signal: controller.signal });
    if (!res.ok) return [];
    const body = (await res.json()) as { data?: Array<{ id?: string }> };
    if (!Array.isArray(body.data)) return [];
    return body.data
      .map((item) => (typeof item?.id === 'string' ? item.id.trim() : ''))
      .filter((id) => isChatCapableModelId(id));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Normalise an SDP payload to strict CRLF (`\r\n`) line endings with a
 * guaranteed trailing `\r\n`. OpenAI Realtime's Pion WebRTC parser rejects
 * offers whose final line lacks `\r\n` (`failed to unmarshal SDP: EOF`).
 */
function normaliseSdp(raw: unknown): string {
  const stripped = String(raw ?? '').trim();
  if (!stripped) return '';
  return `${stripped.replace(/\r\n|\r|\n/g, '\r\n')}\r\n`;
}

export const jarvisService = {
  status(): Result<{
    principalId: string;
    aiEnabled: boolean;
    hasApiKey: boolean;
    model: string;
    connectionId: string | null;
    threadCount: number;
  }> {
    if (!jarvisStorage.ensureRoot()) return { ok: false, message: 'Open a library first.' };
    const ai = resolveAi();
    return {
      ok: true,
      principalId: JARVIS_OWNER_PRINCIPAL_ID,
      aiEnabled: ai.enabled,
      hasApiKey: Boolean(ai.apiKey),
      model: ai.model,
      connectionId: ai.connectionId,
      threadCount: jarvisStorage.listThreads().length,
    };
  },

  async listModels(): Promise<
    Result<{
      activeConnectionId: string | null;
      activeModel: string;
      activeRealtimeModel: JarvisRealtimeModel;
      activeVoice: JarvisRealtimeVoice;
      connections: Array<{
        id: string;
        name: string;
        provider: string;
        providerLabel: string;
        isLocal: boolean;
        hasKey: boolean;
        defaultModel: string;
        models: string[];
      }>;
      realtimeModels: Array<{
        id: JarvisRealtimeModel;
        vendor: JarvisRealtimeVendor;
        vendorLabel: string;
        transport: string;
        label: string;
        costLabel: string;
        hint: string;
        available: boolean;
      }>;
    }>
  > {
    const settings = loadSettings();
    const normalized = normalizeAiConnectionsSettings(settings);
    const ai = resolveAi();
    const voice = normaliseJarvisVoice(settings.jarvisVoice);
    const hasOpenAiKey = Boolean(resolveVendorApiKey('openai'));
    const hasGeminiKey = Boolean(resolveVendorApiKey('google'));

    const connections = await Promise.all(
      normalized.aiConnections.map(async (conn) => {
        const isLocal = conn.provider === 'lm_studio' || isLocalBaseUrl(conn.baseUrl || '');
        const hasKey = Boolean(conn.apiKey?.trim()) || isLocal;
        const seed = new Set<string>();
        if (conn.model?.trim()) seed.add(conn.model.trim());
        if (conn.id === ai.connectionId && ai.model?.trim()) seed.add(ai.model.trim());

        const live = hasKey && conn.baseUrl ? await fetchConnectionModels(conn.baseUrl, conn.apiKey || '') : [];
        for (const id of live) seed.add(id);

        // Curated popular fallbacks when a provider has a key configured but /models timed out or returned empty
        if (seed.size <= 1 && hasKey) {
          if (conn.provider === 'openai') {
            for (const m of ['gpt-5', 'gpt-5-mini', 'gpt-5-nano', 'gpt-4.1', 'gpt-4.1-mini', 'gpt-4o-mini']) seed.add(m);
          } else if (conn.provider === 'gemini') {
            for (const m of ['gemini-4-argon', 'gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.5-flash-lite', 'gemini-2.0-flash']) seed.add(m);
          }
        }

        return {
          id: conn.id,
          name: conn.name?.trim() || providerMeta(conn.provider).label,
          provider: conn.provider,
          providerLabel: providerMeta(conn.provider).label,
          isLocal,
          hasKey,
          defaultModel: conn.model?.trim() || '',
          models: [...seed].slice(0, 60),
        };
      }),
    );

    const realtimeModels = JARVIS_REALTIME_MODEL_OPTIONS.map((opt) => ({
      ...opt,
      available: opt.vendor === 'google' ? hasGeminiKey : hasOpenAiKey,
    }));

    return {
      ok: true,
      activeConnectionId: ai.connectionId,
      activeModel: ai.model,
      activeRealtimeModel: voice.realtimeModel,
      activeVoice: voice.voice,
      connections,
      realtimeModels,
    };
  },

  setModel(input: {
    connectionId?: string | null;
    model?: string;
    realtimeModel?: string;
    voice?: string;
  }): Result<{
    activeConnectionId: string | null;
    activeModel: string;
    activeRealtimeModel: JarvisRealtimeModel;
    activeVoice: JarvisRealtimeVoice;
  }> {
    const current = loadSettings();
    const patch: Record<string, unknown> = {};
    if (input.connectionId !== undefined) {
      patch.jarvisConnectionId = input.connectionId ? String(input.connectionId).trim() : null;
    }
    if (input.model !== undefined) {
      patch.jarvisModel = String(input.model).trim();
    }
    if (input.realtimeModel !== undefined || input.voice !== undefined) {
      const nextVoice = normaliseJarvisVoice({
        ...current.jarvisVoice,
        ...(input.realtimeModel ? { realtimeModel: input.realtimeModel as JarvisRealtimeModel } : {}),
        ...(input.voice ? { voice: input.voice as JarvisRealtimeVoice } : {}),
      });
      patch.jarvisVoice = nextVoice;
    }
    saveSettings(patch);
    const ai = resolveAi();
    const updatedVoice = normaliseJarvisVoice(loadSettings().jarvisVoice);
    return {
      ok: true,
      activeConnectionId: ai.connectionId,
      activeModel: ai.model,
      activeRealtimeModel: updatedVoice.realtimeModel,
      activeVoice: updatedVoice.voice,
    };
  },

  listThreads(input: { principalId?: string } = {}): Result<{ threads: JarvisThread[] }> {
    if (!jarvisStorage.ensureRoot()) return { ok: false, message: 'Open a library first.' };
    return {
      ok: true,
      threads: jarvisStorage.listThreads(input.principalId || JARVIS_OWNER_PRINCIPAL_ID),
    };
  },

  getThread(threadId: string): Result<{ thread: JarvisThread; messages: JarvisMessage[] }> {
    const found = jarvisStorage.getThread(String(threadId ?? ''));
    if (!found) return { ok: false, message: 'Jarvis thread not found.' };
    return { ok: true, thread: found.thread, messages: found.messages };
  },

  ensureThread(input: { threadId?: string; principalId?: string; title?: string } = {}): Result<{
    thread: JarvisThread;
    messages: JarvisMessage[];
  }> {
    try {
      const thread = jarvisStorage.ensureThread(input);
      const found = jarvisStorage.getThread(thread.id);
      return { ok: true, thread, messages: found?.messages ?? [] };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  },

  createThread(input: { title?: string; principalId?: string } = {}): Result<{ thread: JarvisThread }> {
    try {
      const thread = jarvisStorage.createThread(
        input.principalId || JARVIS_OWNER_PRINCIPAL_ID,
        input.title || 'Conversation',
      );
      return { ok: true, thread };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  },

  renameThread(input: { threadId: string; title: string }): Result<{ thread: JarvisThread }> {
    const thread = jarvisStorage.renameThread(input.threadId, input.title);
    if (!thread) return { ok: false, message: 'Jarvis thread not found.' };
    return { ok: true, thread };
  },

  deleteThread(threadId: string): Result<{ removed: boolean }> {
    return { ok: true, removed: jarvisStorage.deleteThread(threadId) };
  },

  listPersonas(): Result<{ activePersonaId: string; personas: JarvisPersona[] }> {
    if (!jarvisStorage.ensureRoot()) return { ok: false, message: 'Open a library first.' };
    const store = jarvisStorage.getPersonaStore();
    return { ok: true, activePersonaId: store.activePersonaId, personas: store.personas };
  },

  setActivePersona(personaId: string): Result<{ activePersonaId: string; personas: JarvisPersona[] }> {
    try {
      const store = jarvisStorage.setActivePersona(personaId);
      return { ok: true, activePersonaId: store.activePersonaId, personas: store.personas };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  },

  createPersona(input: CreateJarvisPersonaInput): Result<{
    persona: JarvisPersona;
    activePersonaId: string;
    personas: JarvisPersona[];
  }> {
    try {
      const { store, persona } = jarvisStorage.createPersona(input);
      return { ok: true, persona, activePersonaId: store.activePersonaId, personas: store.personas };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  },

  duplicatePersona(personaId: string): Result<{
    persona: JarvisPersona;
    activePersonaId: string;
    personas: JarvisPersona[];
  }> {
    try {
      const { store, persona } = jarvisStorage.duplicatePersona(personaId);
      return { ok: true, persona, activePersonaId: store.activePersonaId, personas: store.personas };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  },

  updatePersona(input: UpdateJarvisPersonaInput): Result<{
    persona: JarvisPersona;
    activePersonaId: string;
    personas: JarvisPersona[];
  }> {
    try {
      const { store, persona } = jarvisStorage.updatePersona(input);
      return { ok: true, persona, activePersonaId: store.activePersonaId, personas: store.personas };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  },

  resetPersona(personaId: string): Result<{
    persona: JarvisPersona;
    activePersonaId: string;
    personas: JarvisPersona[];
  }> {
    try {
      const { store, persona } = jarvisStorage.resetBuiltInPersona(personaId);
      return { ok: true, persona, activePersonaId: store.activePersonaId, personas: store.personas };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  },

  deletePersona(personaId: string): Result<{
    removed: boolean;
    activePersonaId: string;
    personas: JarvisPersona[];
  }> {
    try {
      const { store, removed } = jarvisStorage.deletePersona(personaId);
      return { ok: true, removed, activePersonaId: store.activePersonaId, personas: store.personas };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  },

  cancel(): Result<{ cancelled: boolean }> {
    if (!activeAbort) return { ok: true, cancelled: false };
    activeAbort.abort();
    activeAbort = null;
    activeTurnId = null;
    return { ok: true, cancelled: true };
  },

  async send(input: {
    threadId?: string;
    text?: string;
    principalId?: string;
    /** Stable client-generated idempotency key so durable mobile retries never duplicate a turn. */
    clientRequestId?: string;
    /** Agent (default) = read + BCC prepare/calendar write/handoff tools. Ask = read-only BCC lookup tools. */
    mode?: JarvisChatMode;
    /** Lightweight active-screen context so Jarvis knows which BCC view the owner is viewing. */
    screenContext?: Partial<JarvisScreenContext>;
    /** Optional BCC window screenshot (data:image/jpeg;base64,...) attached to this turn. */
    imageDataUrl?: string;
    /** Optional user-attached images and text files for this turn. */
    attachments?: Array<{
      name: string;
      mimeType: string;
      kind: 'image' | 'text';
      sizeBytes?: number;
      dataUrl?: string;
      textContent?: string;
    }>;
    /** When true (default), allow automatic UI view-switching for this turn. */
    autoNavigate?: boolean;
  }): Promise<
    Result<{
      threadId: string;
      turnId: string;
      reply: string;
      provider: string;
      model: string;
      mode: JarvisChatMode;
      navigateTo?: string;
      browserUrl?: string;
    }>
  > {
    const validated = validateTurnAttachments(input.attachments, input.imageDataUrl);
    if (!validated.ok) return { ok: false, message: validated.message };

    const rawText = String(input.text ?? '').trim();
    const hasAttachments =
      validated.attachments.length > 0 || Boolean(validated.imageDataUrl);
    if (!rawText && !hasAttachments) {
      return { ok: false, message: 'Type a message or attach a file first.' };
    }
    const text = rawText || DEFAULT_ATTACHMENT_PROMPT;
    if (!jarvisStorage.ensureRoot()) return { ok: false, message: 'Open a library first.' };
    const mode: JarvisChatMode = input.mode === 'ask' ? 'ask' : 'agent';
    const toolsEnabled = jarvisToolsEnabledForMode(mode);

    let thread: JarvisThread;
    try {
      thread = jarvisStorage.ensureThread({
        threadId: input.threadId,
        principalId: input.principalId || JARVIS_OWNER_PRINCIPAL_ID,
      });
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }

    const clientRequestId = typeof input.clientRequestId === 'string' ? input.clientRequestId.trim() : '';
    if (clientRequestId) {
      const existingMessages = jarvisStorage.getThread(thread.id)?.messages ?? [];
      const priorIdx = existingMessages.findIndex(
        (m) => m.role === 'user' && m.clientRequestId === clientRequestId,
      );
      if (priorIdx >= 0) {
        const followingAssistant = existingMessages
          .slice(priorIdx + 1)
          .find((m) => m.role === 'assistant');
        return {
          ok: true,
          threadId: thread.id,
          turnId: `dedupe-${clientRequestId}`,
          reply: followingAssistant?.content ?? '',
          provider: followingAssistant?.provider ?? 'local',
          model: followingAssistant?.model ?? 'deduped',
          mode,
        };
      }
    }

    if (activeAbort) {
      activeAbort.abort();
      activeAbort = null;
    }
    const abort = new AbortController();
    activeAbort = abort;
    const turnId = `turn-${Date.now().toString(36)}`;
    activeTurnId = turnId;

    const userMessage = jarvisStorage.makeMessage('user', text, {
      ...(clientRequestId ? { clientRequestId } : {}),
      ...(validated.meta.length > 0 ? { attachments: validated.meta } : {}),
    });
    jarvisStorage.appendMessages(thread.id, [userMessage]);
    broadcast(IPC.jarvisDelta, {
      turnId,
      threadId: thread.id,
      kind: 'user',
      content: text,
    });

    const history = (jarvisStorage.getThread(thread.id)?.messages ?? [])
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .slice(0, -1)
      .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));

    const ai = resolveAi();
    const autoNavigateEnabled =
      input.autoNavigate !== undefined
        ? input.autoNavigate
        : loadSettings().jarvisVoice?.autoNavigate !== false;
    let reply = '';
    let provider = 'local';
    let model = 'jarvis-offline';
    let navigateTo: string | undefined;
    let browserUrl: string | undefined;
    let inferredToolNavigate: { route: string; label: string } | null = null;
    const currentScreenRoute = input.screenContext?.pathname
      ? `${input.screenContext.pathname}${input.screenContext.search ?? ''}`
      : '';

    const screenNote = formatJarvisScreenContext(input.screenContext);
    const libraryRoot = libraryService.getRoot();
    const slashIds = parseSlashSkillIds(text);
    const slashSkills = libraryRoot && slashIds.length
      ? resolveSlashSkillsForChat({
        libraryRoot,
        skillIds: slashIds,
        requireAssignment: false,
      }).skills
      : [];
    const skillBlock = formatSlashSkillsForPrompt(slashSkills);

    try {
      if (!ai.enabled || !ai.baseUrl || !ai.model) {
        const offlineInferred = autoNavigateEnabled ? inferAutoNavigationRoute(text) : null;
        if (offlineInferred) {
          navigateTo = offlineInferred.route;
          broadcast(IPC.jarvisDelta, {
            turnId,
            threadId: thread.id,
            kind: 'navigate',
            navigateTo: offlineInferred.route,
            content: offlineInferred.label,
          });
          reply = `Opening ${offlineInferred.label} (${offlineInferred.route}). (AI is currently offline in Settings → AI.)`;
        } else if (screenNote && /what\s+screen|which\s+screen|where\s+am\s+i|current\s+screen/i.test(text)) {
          reply = `${screenNote} (AI is currently offline in Settings → AI.)`;
        } else {
          reply = localJarvisReply(text);
        }
        for (const chunk of reply.match(/.{1,24}/g) ?? [reply]) {
          if (abort.signal.aborted) break;
          broadcast(IPC.jarvisDelta, {
            turnId,
            threadId: thread.id,
            kind: 'delta',
            content: chunk,
          });
        }
      } else {
        const activePersona = jarvisStorage.getActivePersona();
        const basePrompt = composeJarvisSystemPrompt(activePersona);
        const withScreen = screenNote
          ? `${basePrompt}\n\nCurrent UI context:\n${screenNote}`
          : basePrompt;
        const systemPrompt = skillBlock
          ? `${withScreen}\n\n${skillBlock}`
          : withScreen;
        const outcome = await streamJarvisChat({
          baseUrl: ai.baseUrl,
          apiKey: ai.apiKey || undefined,
          model: ai.model,
          ...(activePersona.temperature !== undefined
            ? { temperature: activePersona.temperature }
            : {}),
          systemPrompt,
          history,
          userText: text,
          imageDataUrl: validated.imageDataUrl,
          attachments: validated.attachments.length > 0 ? validated.attachments : undefined,
          signal: abort.signal,
          toolsEnabled,
          mode,
          onDelta: (delta) => {
            broadcast(IPC.jarvisDelta, {
              turnId,
              threadId: thread.id,
              kind: 'delta',
              content: delta,
            });
          },
          onToolNote: (note) => {
            broadcast(IPC.jarvisDelta, {
              turnId,
              threadId: thread.id,
              kind: 'tool',
              content: note,
            });
          },
          runTool: async (name, argsJson) => {
            const detail = await runJarvisTool(name, argsJson, thread.principalId);
            if (name === 'navigateToView' || name === 'prepareAttentionOpen') {
              try {
                const parsed = JSON.parse(detail) as { ok?: boolean; route?: string; label?: string };
                if (parsed.ok && typeof parsed.route === 'string') {
                  const checked = validateJarvisNavigationRoute(parsed.route);
                  if (checked.ok) {
                    navigateTo = checked.route;
                    broadcast(IPC.jarvisDelta, {
                      turnId,
                      threadId: thread.id,
                      kind: 'navigate',
                      navigateTo: checked.route,
                      content: parsed.label || checked.label,
                    });
                  }
                }
              } catch {
                // ignore
              }
            } else if (name === 'navigateWebBrowser') {
              try {
                const parsed = JSON.parse(detail) as { ok?: boolean; url?: string };
                if (parsed.ok && typeof parsed.url === 'string') {
                  const checked = normaliseJarvisBrowserUrl(parsed.url);
                  if (checked.ok) {
                    browserUrl = checked.url;
                    broadcast(IPC.jarvisDelta, {
                      turnId,
                      threadId: thread.id,
                      kind: 'browser',
                      browserUrl: checked.url,
                      content: checked.url,
                    });
                  }
                }
              } catch {
                // ignore
              }
            } else if (autoNavigateEnabled && !navigateTo) {
              const inferred = inferRouteFromJarvisTool(name, argsJson);
              if (inferred) inferredToolNavigate = inferred;
            }
            return detail;
          },
        });
        if (autoNavigateEnabled && !navigateTo) {
          const autoTarget = inferAutoNavigationRoute(text) ?? inferredToolNavigate;
          if (autoTarget && autoTarget.route !== currentScreenRoute) {
            navigateTo = autoTarget.route;
            broadcast(IPC.jarvisDelta, {
              turnId,
              threadId: thread.id,
              kind: 'navigate',
              navigateTo: autoTarget.route,
              content: autoTarget.label,
            });
          }
        }
        reply = outcome.content;
        provider = outcome.provider;
        model = outcome.model;
      }
    } catch (err) {
      if (abort.signal.aborted) {
        return { ok: false, message: 'Cancelled.' };
      }
      reply = err instanceof Error ? err.message : String(err);
      broadcast(IPC.jarvisDelta, {
        turnId,
        threadId: thread.id,
        kind: 'error',
        content: reply,
      });
    } finally {
      if (activeTurnId === turnId) {
        activeAbort = null;
        activeTurnId = null;
      }
    }

    const assistant = jarvisStorage.makeMessage('assistant', reply, { provider, model });
    jarvisStorage.appendMessages(thread.id, [assistant]);
    broadcast(IPC.jarvisDelta, {
      turnId,
      threadId: thread.id,
      kind: 'done',
      content: reply,
      provider,
      model,
      ...(navigateTo ? { navigateTo } : {}),
      ...(browserUrl ? { browserUrl } : {}),
    });

    return {
      ok: true,
      threadId: thread.id,
      turnId,
      reply,
      provider,
      model,
      mode,
      ...(navigateTo ? { navigateTo } : {}),
      ...(browserUrl ? { browserUrl } : {}),
    };
  },

  /**
   * Full-duplex Live voice:
   * - OpenAI Realtime: trade the renderer's SDP offer for an OpenAI Realtime WebRTC answer.
   * - Google Gemini Live: return a WebSocket setup bundle for the Multimodal Live API.
   */
  async voiceConnect(input: {
    offerSdp?: string;
    threadId?: string;
    mode?: JarvisChatMode;
    realtimeModel?: string;
    voice?: string;
  }): Promise<
    Result<{
      transport?: 'openai-webrtc' | 'gemini-live';
      answerSdp?: string;
      wsUrl?: string;
      systemPrompt?: string;
      tools?: JarvisRealtimeToolDef[];
      model: string;
      voice: string;
    }>
  > {
    const mode: JarvisChatMode = input.mode === 'ask' ? 'ask' : 'agent';
    const activePersona = jarvisStorage.getActivePersona();
    const settingsVoice = loadSettings().jarvisVoice;
    const voice = normaliseJarvisVoice({
      ...settingsVoice,
      ...(activePersona.voice ? { voice: activePersona.voice } : {}),
      ...(input.realtimeModel ? { realtimeModel: input.realtimeModel as JarvisRealtimeModel } : {}),
      ...(input.voice ? { voice: input.voice as JarvisRealtimeVoice } : {}),
    });
    const vendor = getJarvisRealtimeVendor(voice.realtimeModel);

    let systemPrompt = composeJarvisSystemPrompt(activePersona);
    if (input.threadId) {
      try {
        const recent = (jarvisStorage.getThread(input.threadId)?.messages ?? [])
          .filter((msg) => msg.role === 'user' || msg.role === 'assistant')
          .slice(-8);
        if (recent.length > 0) {
          const transcript = recent
            .map((msg) => `${msg.role === 'user' ? 'Owner' : 'Jarvis'}: ${msg.content.slice(0, 320)}`)
            .join('\n');
          systemPrompt += `\n\nRecent conversation context (continue naturally from this):\n${transcript}`;
        }
      } catch {
        // Non-fatal if thread history cannot be read
      }
    }
    const tools: JarvisRealtimeToolDef[] = jarvisOpenAiToolsForMode(mode).map((tool) => ({
      type: 'function',
      name: tool.function.name,
      description: tool.function.description,
      parameters: tool.function.parameters,
    }));
    const liveModeNote = mode === 'agent'
      ? 'You are in LIVE VOICE Agent mode with the same full read tools as text chat (Tasks, Board via listBoard/getBoard, Calendar via listCalendarEvents, Documents, Deliverables, Skills, Mission Control, Wiki, Projects, Work Log, Workforce, News Folio via listNewsFeeds/searchNews/getNewsItem/getNewsFolioSummary/refreshNewsFolio, Attention, searchLibrary, Live Web Access via searchWeb, fetchWebPage, extractWebPageImages, and navigateWebBrowser, navigateToView) plus prepare/handoff tools (including importWebImage to save validated public web images into Media Manager). For any owner work request or engineering/ops ask, ALWAYS send it to Chief of Staff (Cosner) via prepareChiefOfStaffHandoff — NEVER assign directly to Softeng or other staff unless the owner explicitly asks to assign directly to Softeng.'
      : 'You are in LIVE VOICE Ask mode with the same read-only BCC lookup tools as text Ask mode (Tasks, Board, Calendar, Documents, Deliverables, Skills, Mission Control, Wiki, Projects, Work Log, Workforce, News Folio via listNewsFeeds/searchNews/getNewsItem/getNewsFolioSummary/refreshNewsFolio, Attention, searchLibrary, Live Web Access via searchWeb, fetchWebPage, extractWebPageImages, and navigateWebBrowser, navigateToView). prepareChiefOfStaffHandoff, importWebImage, and write tools are NOT available. If the owner asks you to send a handoff to Cosner, import a web image, or create tasks/assignments, tell them plainly that Jarvis is currently in Ask mode and to switch to Agent mode — NEVER pretend you sent it.';
    systemPrompt += `\n\nLive voice tool rules:\n- ${liveModeNote}\n- Whenever the owner asks to open, show, view, or switch to ANY BCC screen, tab, or view (e.g. Org Chart, Work Log, Board, Gantt, Calendar, Model Router/AI, Mission Control, Executive Command, Video Studio, Settings, etc.), CALL navigateToView IMMEDIATELY.\n- Whenever the owner asks to open, show, or browse a public website or URL side-by-side in Jarvis's built-in web browser pane, CALL navigateWebBrowser IMMEDIATELY.\n- Whenever the owner asks about Tasks, Board, Calendar, News Folio, or any BCC surface, CALL THE MATCHING READ TOOL IMMEDIATELY in this turn (including refreshNewsFolio when the owner asks to refresh the news or update their feeds). NEVER say you cannot see Tasks/Board/Calendar/News when the tools exist, and never invent a “no news access” limitation when Folio has sources or articles. NEVER say "give me a moment to look it up" and end your response without emitting a tool call.\n- Whenever the owner asks about current events, live facts, documentation, or a public URL, CALL searchWeb (and fetchWebPage when reading a specific URL, extractWebPageImages when inspecting images on a web page, or importWebImage in Agent mode when asked to save a public web image into Media Manager) IMMEDIATELY and cite the sources clearly.\n- NEVER claim you checked, sent, or handed off anything unless a tool call in this session actually returned ok: true.`;

    if (vendor === 'google') {
      const geminiKey = resolveVendorApiKey('google');
      if (!geminiKey) {
        return {
          ok: false,
          message:
            'Gemini Live needs a Google Gemini API key. Add a Google Gemini connection in Settings → AI (or set GEMINI_API_KEY).',
        };
      }
      const ALLOWED_SCHEMA_KEYS = new Set([
        'type',
        'format',
        'title',
        'description',
        'nullable',
        'enum',
        'maxItems',
        'minItems',
        'properties',
        'required',
        'items',
      ]);
      const sanitizeGeminiSchema = (node: unknown): Record<string, unknown> | undefined => {
        if (!node || typeof node !== 'object' || Array.isArray(node)) return undefined;
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
          if (!ALLOWED_SCHEMA_KEYS.has(k)) continue;
          if (k === 'properties' && v && typeof v === 'object' && !Array.isArray(v)) {
            const props: Record<string, unknown> = {};
            for (const [pk, pv] of Object.entries(v as Record<string, unknown>)) {
              const clean = sanitizeGeminiSchema(pv);
              if (clean) props[pk] = clean;
            }
            if (Object.keys(props).length > 0) out.properties = props;
          } else if (k === 'items') {
            const clean = sanitizeGeminiSchema(v);
            if (clean) out.items = clean;
          } else if (k === 'type' && typeof v === 'string') {
            out.type = v.toUpperCase();
          } else {
            out[k] = v;
          }
        }
        if (out.type === 'OBJECT' && (!out.properties || Object.keys(out.properties as Record<string, unknown>).length === 0)) {
          return undefined;
        }
        return out;
      };
      const geminiTools = tools.map((t) => {
        const cleanParams = sanitizeGeminiSchema(t.parameters);
        return {
          ...t,
          parameters: cleanParams ?? {},
        };
      });
      const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(geminiKey)}`;
      return {
        ok: true,
        transport: 'gemini-live',
        wsUrl,
        model: voice.realtimeModel,
        voice: mapVoiceToGeminiPrebuilt(voice.voice),
        systemPrompt,
        tools: geminiTools,
      };
    }

    const offerSdp = normaliseSdp(String(input.offerSdp ?? ''));
    if (!offerSdp.startsWith('v=')) return { ok: false, message: 'The voice session did not produce an SDP offer.' };
    const openAiKey = resolveVendorApiKey('openai');
    if (!openAiKey) {
      return {
        ok: false,
        message: 'OpenAI Live needs an OpenAI API key. Add an OpenAI connection in Settings → AI.',
      };
    }
    const session = buildJarvisRealtimeSession(voice, systemPrompt, { tools });
    const form = new FormData();
    form.set('sdp', offerSdp);
    form.set('session', JSON.stringify(session));
    let response: Response;
    try {
      response = await fetch('https://api.openai.com/v1/realtime/calls', {
        method: 'POST',
        headers: { Authorization: `Bearer ${openAiKey}` },
        body: form,
      });
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : 'Could not reach OpenAI Realtime.' };
    }
    const rawAnswer = await response.text();
    if (!response.ok) {
      let detail = rawAnswer.slice(0, 240);
      try {
        const parsed = JSON.parse(rawAnswer) as { error?: { message?: string } };
        if (parsed.error?.message) detail = parsed.error.message;
      } catch {
        // keep the raw snippet
      }
      return { ok: false, message: `Full-duplex refused (${response.status}): ${detail}` };
    }
    const answerSdp = normaliseSdp(rawAnswer);
    if (!answerSdp.startsWith('v=')) {
      return { ok: false, message: 'OpenAI Realtime returned an unexpected answer.' };
    }
    return { ok: true, transport: 'openai-webrtc', answerSdp, model: String(session.model), voice: voice.voice };
  },

  async voiceRunTool(input: {
    name: string;
    arguments?: string;
    mode?: JarvisChatMode;
    autoNavigate?: boolean;
  }): Promise<Result<{ output: string; navigateTo?: string; browserUrl?: string }>> {
    const name = String(input.name ?? '').trim();
    const mode: JarvisChatMode = input.mode === 'ask' ? 'ask' : 'agent';
    if (!name || !isJarvisToolAllowedForMode(name, mode)) {
      return {
        ok: false,
        message: `Tool "${name || 'unknown'}" is not available in ${mode === 'agent' ? 'Agent' : 'Ask'} mode.`,
      };
    }
    const autoNavigateEnabled =
      input.autoNavigate !== undefined
        ? input.autoNavigate
        : loadSettings().jarvisVoice?.autoNavigate !== false;
    try {
      const rawArgs = String(input.arguments ?? '{}');
      const output = await runJarvisTool(name, rawArgs, JARVIS_OWNER_PRINCIPAL_ID);
      let navigateTo: string | undefined;
      let browserUrl: string | undefined;
      if (name === 'navigateToView' || name === 'prepareAttentionOpen') {
        try {
          const parsed = JSON.parse(output) as { ok?: boolean; route?: string };
          if (parsed.ok && typeof parsed.route === 'string') {
            const validated = validateJarvisNavigationRoute(parsed.route);
            if (validated.ok) navigateTo = validated.route;
          }
        } catch {
          // ignore non-JSON tool output
        }
      } else if (name === 'navigateWebBrowser') {
        try {
          const parsed = JSON.parse(output) as { ok?: boolean; url?: string };
          if (parsed.ok && typeof parsed.url === 'string') {
            const validated = normaliseJarvisBrowserUrl(parsed.url);
            if (validated.ok) browserUrl = validated.url;
          }
        } catch {
          // ignore non-JSON tool output
        }
      } else if (autoNavigateEnabled) {
        const inferred = inferRouteFromJarvisTool(name, rawArgs);
        if (inferred) navigateTo = inferred.route;
      }
      return {
        ok: true,
        output,
        ...(navigateTo ? { navigateTo } : {}),
        ...(browserUrl ? { browserUrl } : {}),
      };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  },

  voiceAppend(input: { threadId: string; role: 'user' | 'assistant'; text: string }): Result<{
    messages: JarvisMessage[];
  }> {
    const text = String(input.text ?? '').trim();
    if (!text) return { ok: false, message: 'Empty voice turn.' };
    const role = input.role === 'assistant' ? 'assistant' : 'user';
    try {
      const messages = jarvisStorage.appendMessages(String(input.threadId ?? ''), [
        jarvisStorage.makeMessage(role, text, { provider: 'voice' }),
      ]);
      return { ok: true, messages };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  },

  /** Transcribe recorded audio via OpenAI Whisper (or compatible endpoint). Key stays in main. */
  async voiceTranscribe(input: {
    audioBase64: string;
    mimeType?: string;
    language?: string;
  }): Promise<Result<{ text: string; provider: string; model: string }>> {
    const audioBase64 = String(input.audioBase64 ?? '').trim();
    if (!audioBase64) {
      return { ok: false, code: 'voice.emptyAudio', message: 'No audio recording was captured.' };
    }
    const ai = resolveAi();
    if (!ai.apiKey) {
      return {
        ok: false,
        code: 'voice.missingKey',
        message: 'OpenAI API key is required for Whisper transcription. Add one in Settings → AI, or switch to Offline Local + OS Voice.',
      };
    }
    const voice = normaliseJarvisVoice(loadSettings().jarvisVoice);
    const baseUrl = resolveVoiceBaseUrl(ai.baseUrl);
    const mimeType = String(input.mimeType ?? 'audio/webm').trim() || 'audio/webm';
    const ext = extensionForMime(mimeType);
    const audioBuffer = Buffer.from(audioBase64, 'base64');
    const model = voice.sttModel || 'whisper-1';

    const form = new FormData();
    form.append('file', new Blob([audioBuffer], { type: mimeType }), `recording.${ext}`);
    form.append('model', model);
    const lang = String(input.language ?? '').trim();
    if (lang) form.append('language', lang);

    let response: Response;
    try {
      response = await fetch(`${baseUrl}/audio/transcriptions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${ai.apiKey}` },
        body: form,
      });
    } catch (err) {
      return {
        ok: false,
        code: 'voice.sttFailed',
        message: err instanceof Error ? err.message : 'Whisper transcription request failed.',
      };
    }
    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      return {
        ok: false,
        code: 'voice.sttFailed',
        message: `Transcription failed (${response.status}): ${errText.slice(0, 220) || response.statusText}`,
      };
    }
    const data = (await response.json()) as { text?: string };
    return {
      ok: true,
      text: (data.text ?? '').trim(),
      provider: 'openai',
      model,
    };
  },

  /** Synthesize speech via OpenAI TTS (gpt-4o-mini-tts) with natural voices. Key stays in main. */
  async voiceSynthesize(input: {
    text: string;
    voice?: string;
    speed?: number;
  }): Promise<Result<{ audioBase64: string; mimeType: string; provider: string; model: string; voice: string }>> {
    const text = String(input.text ?? '').trim();
    if (!text) {
      return { ok: false, code: 'voice.emptyText', message: 'Nothing to speak.' };
    }
    const ai = resolveAi();
    if (!ai.apiKey) {
      return {
        ok: false,
        code: 'voice.missingKey',
        message: 'OpenAI API key is required for OpenAI TTS. Add one in Settings → AI, or switch to Offline Local + OS Voice.',
      };
    }
    const settingsVoice = normaliseJarvisVoice(loadSettings().jarvisVoice);
    const activePersonaVoice = jarvisStorage.getActivePersona().voice;
    const baseUrl = resolveVoiceBaseUrl(ai.baseUrl);
    const rawSpeed = Number(input.speed ?? settingsVoice.speechRate ?? 1);
    const speed = Number.isFinite(rawSpeed) ? Math.min(4, Math.max(0.25, rawSpeed)) : 1;

    let model = settingsVoice.ttsModel || 'gpt-4o-mini-tts';
    let chosenVoice =
      String(input.voice ?? (activePersonaVoice || settingsVoice.voice) ?? 'cedar')
        .trim()
        .toLowerCase() || 'cedar';
    const fallbackVoice = settingsVoice.voice || 'cedar';
    const tried = new Set<string>();
    let response: Response | null = null;
    let lastStatus = 0;
    let lastError = '';

    for (let attempt = 0; attempt < 4; attempt += 1) {
      const attemptKey = `${model}|${chosenVoice}`;
      if (tried.has(attemptKey)) break;
      tried.add(attemptKey);

      try {
        const ttsBody: Record<string, unknown> = {
          model,
          voice: chosenVoice,
          speed,
          input: text.slice(0, 4096),
          response_format: 'mp3',
        };
        if (model.startsWith('gpt-4o-mini-tts')) {
          ttsBody.instructions =
            'Speak with natural, crisp conversational pacing and smooth transitions between sentences without long pauses.';
        }
        response = await fetch(`${baseUrl}/audio/speech`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${ai.apiKey}`,
          },
          body: JSON.stringify(ttsBody),
        });
      } catch (err) {
        return {
          ok: false,
          code: 'voice.ttsFailed',
          message: err instanceof Error ? err.message : 'Speech synthesis request failed.',
        };
      }
      if (response.ok) break;

      lastStatus = response.status;
      lastError = await response.text().catch(() => '');
      const retry =
        response.status === 400
          ? nextSpeechAttempt({
              model,
              voice: chosenVoice,
              fallbackVoice,
              errorText: lastError,
            })
          : null;
      if (!retry) break;
      model = retry.model;
      chosenVoice = retry.voice;
      response = null;
    }

    if (!response || !response.ok) {
      let detail = lastError.slice(0, 220) || response?.statusText || 'The speech request was rejected.';
      if (lastError) {
        try {
          const parsed = JSON.parse(lastError) as { error?: { message?: string } };
          if (parsed.error?.message) detail = parsed.error.message;
        } catch {
          // keep raw snippet
        }
      }
      return {
        ok: false,
        code: 'voice.ttsFailed',
        message: `Speech synthesis failed (${lastStatus || response?.status || 0}): ${detail}`,
      };
    }

    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length === 0) {
      return {
        ok: false,
        code: 'voice.ttsEmpty',
        message: 'Speech synthesis returned empty audio.',
      };
    }
    const rawContentType = (response.headers.get('content-type') || '').split(';')[0]?.trim().toLowerCase() ?? '';
    const mimeType = rawContentType.startsWith('audio/') ? rawContentType : 'audio/mpeg';
    return {
      ok: true,
      audioBase64: bytes.toString('base64'),
      mimeType,
      provider: 'openai',
      model,
      voice: chosenVoice,
    };
  },

  /**
   * Capture ONLY the active Business Control Centre Electron window.
   * Optionally copies the full-resolution image to the OS clipboard and/or persists
   * the full-resolution PNG to the open library's Screenshots store (+ Media Manager),
   * while always returning a compact resized JPEG data URL (<= 1280px) for Jarvis vision.
   */
  async captureScreen(options?: {
    saveToScreenshots?: boolean;
    copyToClipboard?: boolean;
    screenLabel?: string;
  }): Promise<
    Result<{
      dataUrl: string;
      width: number;
      height: number;
      capturedAt: string;
      copiedToClipboard: boolean;
      screenshotAssetId?: string;
    }>
  > {
    const win =
      BrowserWindow.getFocusedWindow() ??
      BrowserWindow.getAllWindows().find((w) => !w.isDestroyed());
    if (!win || win.isDestroyed()) {
      return { ok: false, message: 'No Business Control Centre window is available to capture.' };
    }
    try {
      const fullImage = await win.webContents.capturePage();
      const origSize = fullImage.getSize();
      if (origSize.width <= 0 || origSize.height <= 0) {
        return { ok: false, message: 'Captured screen image was empty.' };
      }

      let copiedToClipboard = false;
      if (options?.copyToClipboard === true) {
        try {
          clipboard.writeImage(fullImage);
          copiedToClipboard = true;
        } catch {
          copiedToClipboard = false;
        }
      }

      let screenshotAssetId: string | undefined;
      if (options?.saveToScreenshots === true) {
        try {
          const png = fullImage.toPNG();
          if (png && png.byteLength > 0) {
            const { screenshotService } = await import('../screenshot/screenshotService.js');
            const saved = screenshotService.saveCapturedImage({
              png,
              width: origSize.width,
              height: origSize.height,
              screenLabel: options.screenLabel,
              tags: ['topbar'],
            });
            if (saved.ok) {
              screenshotAssetId = saved.assetId;
            }
          }
        } catch {
          // Best-effort: still return Jarvis JPEG even if Screenshots save fails.
        }
      }

      const image =
        origSize.width > 1280
          ? fullImage.resize({ width: 1280, quality: 'good' })
          : fullImage;
      const size = image.getSize();
      const jpeg = image.toJPEG(78);
      const dataUrl = `data:image/jpeg;base64,${jpeg.toString('base64')}`;
      return {
        ok: true,
        dataUrl,
        width: size.width,
        height: size.height,
        capturedAt: new Date().toISOString(),
        copiedToClipboard,
        ...(screenshotAssetId ? { screenshotAssetId } : {}),
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Could not capture BCC screen.',
      };
    }
  },

  /** Audition the selected natural OpenAI voice. */
  async voicePreview(input?: {
    voice?: string;
    speed?: number;
  }): Promise<Result<{ audioBase64: string; mimeType: string; provider: string; model: string; voice: string }>> {
    return this.voiceSynthesize({
      text: 'Systems online. Jarvis voice is ready.',
      voice: input?.voice,
      speed: input?.speed,
    });
  },
};
