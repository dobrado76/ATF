/**
 * OpenAI-compatible streaming chat with request adaptation (ported from MyJarvis patterns).
 * Domain-pure: no Electron. Desktop injects fetch and tool runners.
 */

import {
  adaptChatBody,
  applyRememberedPatches,
  buildOpenAiChatBody,
  chatRequestKey,
  rememberChatAdaptation,
  type ChatRequestBody,
} from './openAiChatRequest.js';
import {
  JARVIS_SYSTEM_PROMPT,
  isJarvisToolAllowedForMode,
  isJarvisToolName,
  jarvisOpenAiToolsForMode,
  type JarvisChatMode,
} from './tools.js';
import type { JarvisTurnAttachment } from './types.js';

export type JarvisChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string; detail?: 'auto' | 'low' | 'high' } };

export type JarvisChatMessage = {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | JarvisChatContentPart[];
  tool_call_id?: string;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
};

export type JarvisToolCall = {
  id: string;
  name: string;
  arguments: string;
};

export const DEFAULT_JARVIS_REQUEST_TIMEOUT_MS = 45_000;
export const MAX_JARVIS_TOOL_RESULT_CHARS = 16_000;

export function jarvisToolActivityLabel(toolName: string): string {
  switch (toolName) {
    case 'searchWiki':
    case 'readWikiPage':
    case 'getBacklinks':
      return 'Searching Wiki…';
    case 'getWorkforceDeskStatus':
    case 'getWorkforceOrgChart':
      return 'Checking Workforce…';
    case 'listTasks':
    case 'getTask':
    case 'createTask':
    case 'scheduleTask':
      return 'Checking Tasks…';
    case 'listBoard':
    case 'getBoard':
      return 'Checking Board…';
    case 'listCalendarEvents':
      return 'Checking Calendar…';
    case 'createCalendarEvent':
    case 'updateCalendarEvent':
      return 'Updating Calendar…';
    case 'listProjects':
    case 'getProject':
      return 'Checking Projects…';
    case 'listAttention':
    case 'getAttentionItem':
    case 'prepareAttentionOpen':
      return 'Checking Attention…';
    case 'searchKnowledgeFoundations':
    case 'getKnowledgeEntry':
      return 'Searching Knowledge Foundations…';
    case 'listAppsAndIps':
    case 'getAppOrIp':
      return 'Checking Apps & IPs…';
    case 'listDocuments':
      return 'Checking Documents…';
    case 'listDeliverables':
    case 'getDeliverable':
      return 'Checking Deliverables…';
    case 'listSkills':
      return 'Checking Skills…';
    case 'searchLibrary':
      return 'Searching Library…';
    case 'getMissionControlSummary':
      return 'Checking Mission Control…';
    case 'listWorkLog':
      return 'Checking Work Log…';
    case 'listNewsFeeds':
    case 'searchNews':
    case 'getNewsItem':
    case 'getNewsFolioSummary':
      return 'Checking News…';
    case 'refreshNewsFolio':
      return 'Refreshing News Folio…';
    case 'searchWeb':
      return 'Searching the web…';
    case 'fetchWebPage':
      return 'Reading web page…';
    case 'extractWebPageImages':
      return 'Extracting web page images…';
    case 'importWebImage':
      return 'Importing web image…';
    case 'navigateWebBrowser':
      return 'Opening web page…';
    case 'getLibraryOverview':
      return 'Checking Library…';
    case 'navigateToView':
      return 'Opening view…';
    case 'createAssignment':
    case 'prepareDelegation':
    case 'prepareChiefOfStaffHandoff':
      return 'Preparing Workforce handoff…';
    default:
      return `Running ${toolName}…`;
  }
}

export function formatJarvisNetworkError(err: unknown, baseUrl: string): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const cause =
    err instanceof Error && 'cause' in err && (err as { cause?: unknown }).cause instanceof Error
      ? ((err as { cause?: Error }).cause?.message ?? '')
      : '';
  const combined = `${raw} ${cause}`.trim();
  const target = trimTrailingSlash(baseUrl || 'the AI provider');

  if (/ECONNREFUSED/i.test(combined)) {
    return `Could not connect to AI provider at ${target} (connection refused). Make sure the provider is running or check Settings → AI.`;
  }
  if (/ENOTFOUND|EAI_AGAIN/i.test(combined)) {
    return `Could not resolve AI provider host at ${target}. Check your internet connection and Base URL in Settings → AI.`;
  }
  if (/ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT|UND_ERR_HEADERS_TIMEOUT|UND_ERR_BODY_TIMEOUT/i.test(combined)) {
    return `Connection to AI provider at ${target} timed out. Check your network and Settings → AI, then try again.`;
  }
  if (/ECONNRESET|socket hang up|UND_ERR_SOCKET/i.test(combined)) {
    return `Connection to AI provider at ${target} was interrupted. Try again or check Settings → AI.`;
  }
  if (!raw || /^fetch failed$/i.test(raw.trim())) {
    const detail = cause && !/^fetch failed$/i.test(cause.trim()) ? ` (${cause.slice(0, 140)})` : '';
    return `Network error while contacting AI provider at ${target}${detail}. Check your connection and Settings → AI, then try again.`;
  }
  return `AI request failed while contacting ${target}: ${raw.slice(0, 220)}`;
}

function capToolDetail(detail: string, maxChars = MAX_JARVIS_TOOL_RESULT_CHARS): string {
  if (detail.length <= maxChars) return detail;
  const previewBudget = Math.max(256, maxChars - 220);
  return JSON.stringify({
    ok: true,
    truncated: true,
    originalLength: detail.length,
    preview: detail.slice(0, previewBudget),
    note: `Tool result exceeded ${maxChars} characters and was truncated.`,
  });
}

export type StreamJarvisParams = {
  baseUrl: string;
  apiKey?: string;
  model: string;
  temperature?: number;
  maxTokens?: number;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  userText: string;
  signal: AbortSignal;
  onDelta: (delta: string) => void;
  onToolNote?: (note: string) => void;
  runTool: (name: string, argsJson: string) => Promise<string>;
  fetchImpl?: typeof fetch;
  /** Per-round HTTP request timeout in milliseconds. Default 45000 (45s). */
  requestTimeoutMs?: number;
  /** When false, skip tool definitions (offline / plan mode). Default true. */
  toolsEnabled?: boolean;
  /** Chat mode: 'ask' enables read-only BCC tools; 'agent' enables read + preparation tools. */
  mode?: JarvisChatMode;
  systemPrompt?: string;
  /** Optional BCC screen snapshot (data:image/jpeg;base64,...) attached to the current user turn. */
  imageDataUrl?: string;
  /** Optional user-attached images and text files for the current turn. */
  attachments?: JarvisTurnAttachment[];
};

export type StreamJarvisOutcome = {
  content: string;
  provider: 'openai_compatible';
  model: string;
  toolCalls: number;
};

function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

async function consumeSseLines(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  onData: (data: string) => void,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    let done = false;
    while (!done) {
      if (signal.aborted) {
        await reader.cancel();
        break;
      }
      const chunk = await reader.read();
      done = chunk.done;
      if (done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      let newlineIdx = buffer.indexOf('\n');
      while (newlineIdx !== -1) {
        const line = buffer.slice(0, newlineIdx).trim();
        buffer = buffer.slice(newlineIdx + 1);
        if (line.startsWith('data:')) {
          const payload = line.slice(5).trim();
          if (payload && payload !== '[DONE]') onData(payload);
        }
        newlineIdx = buffer.indexOf('\n');
      }
    }
  } finally {
    reader.releaseLock();
  }
}

async function streamOnce(params: {
  baseUrl: string;
  apiKey?: string;
  model: string;
  temperature: number;
  maxTokens: number;
  messages: JarvisChatMessage[];
  signal: AbortSignal;
  requestTimeoutMs: number;
  onDelta: (delta: string) => void;
  tools?: unknown;
  fetchImpl: typeof fetch;
}): Promise<{ content: string; toolCalls: JarvisToolCall[] }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.apiKey) headers.Authorization = `Bearer ${params.apiKey}`;

  const requestKey = chatRequestKey(params.baseUrl, params.model);
  let body: ChatRequestBody = applyRememberedPatches(
    requestKey,
    buildOpenAiChatBody({
      model: params.model,
      messages: params.messages,
      temperature: params.temperature,
      maxTokens: params.maxTokens,
    }),
  );
  if (params.tools) {
    body.tools = params.tools;
    body.tool_choice = 'auto';
    if ('reasoning_effort' in body && body.reasoning_effort !== 'none') {
      body.reasoning_effort = 'none';
    }
  }

  const roundController = new AbortController();
  let timedOut = false;
  const onCallerAbort = () => roundController.abort();
  if (params.signal.aborted) {
    roundController.abort();
  } else {
    params.signal.addEventListener('abort', onCallerAbort, { once: true });
  }
  const timeoutMs = Math.max(1, params.requestTimeoutMs);
  const timer = setTimeout(() => {
    timedOut = true;
    roundController.abort();
  }, timeoutMs);

  const timeoutError = () => {
    const secs = Math.max(1, Math.round(timeoutMs / 1000));
    return Object.assign(
      new Error(
        `AI request timed out after ${secs}s while contacting ${trimTrailingSlash(params.baseUrl)}. Check your AI connection in Settings → AI or try a narrower question.`,
      ),
      { code: 'ai.timeout' },
    );
  };

  try {
    let response: Response | null = null;
    let lastStatus = 0;
    let lastError = '';
    for (let attempt = 0; attempt < 6; attempt += 1) {
      try {
        response = await params.fetchImpl(`${trimTrailingSlash(params.baseUrl)}/chat/completions`, {
          method: 'POST',
          headers,
          signal: roundController.signal,
          body: JSON.stringify(body),
        });
      } catch (err) {
        if (timedOut) throw timeoutError();
        if (params.signal.aborted) throw err;
        throw Object.assign(new Error(formatJarvisNetworkError(err, params.baseUrl)), {
          code: 'ai.networkError',
        });
      }
      if (response.ok) break;
      lastStatus = response.status;
      lastError = await response.text().catch(() => '');
      const adapted =
        response.status === 400 || response.status === 422 ? adaptChatBody(body, lastError) : null;
      if (!adapted || JSON.stringify(adapted.body) === JSON.stringify(body)) break;
      rememberChatAdaptation(requestKey, adapted.patch);
      body = adapted.body;
      response = null;
    }

    if (!response || !response.ok) {
      throw Object.assign(
        new Error(
          `AI provider error (${lastStatus || response?.status || 0}): ${
            lastError.slice(0, 240) || response?.statusText || 'The chat request was rejected.'
          }`,
        ),
        { code: 'ai.httpError' },
      );
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (!response.body || contentType.includes('application/json')) {
      let json: {
        choices?: Array<{
          message?: {
            content?: string;
            tool_calls?: Array<{
              id?: string;
              function?: { name?: string; arguments?: string };
            }>;
          };
        }>;
      };
      try {
        json = (await response.json()) as typeof json;
      } catch (err) {
        if (timedOut) throw timeoutError();
        if (params.signal.aborted) throw err;
        throw Object.assign(new Error(formatJarvisNetworkError(err, params.baseUrl)), {
          code: 'ai.networkError',
        });
      }
      const message = json.choices?.[0]?.message;
      const text = message?.content ?? '';
      if (text) params.onDelta(text);
      const toolCalls = (message?.tool_calls ?? [])
        .filter((call) => call.id && call.function?.name)
        .map((call) => ({
          id: call.id!,
          name: call.function!.name!,
          arguments: call.function?.arguments ?? '{}',
        }));
      return { content: text, toolCalls };
    }

    let full = '';
    const toolAcc = new Map<number, JarvisToolCall>();
    try {
      await consumeSseLines(response.body, roundController.signal, (data) => {
        try {
          const parsed = JSON.parse(data) as {
            choices?: Array<{
              delta?: {
                content?: string;
                tool_calls?: Array<{
                  index?: number;
                  id?: string;
                  function?: { name?: string; arguments?: string };
                }>;
              };
            }>;
          };
          const delta = parsed.choices?.[0]?.delta;
          if (delta?.content) {
            full += delta.content;
            params.onDelta(delta.content);
          }
          for (const call of delta?.tool_calls ?? []) {
            const index = call.index ?? 0;
            const existing = toolAcc.get(index) ?? { id: '', name: '', arguments: '' };
            if (call.id) existing.id = call.id;
            if (call.function?.name) existing.name += call.function.name;
            if (call.function?.arguments) existing.arguments += call.function.arguments;
            toolAcc.set(index, existing);
          }
        } catch {
          // Ignore malformed SSE keepalive frames
        }
      });
    } catch (err) {
      if (timedOut) throw timeoutError();
      if (params.signal.aborted) throw err;
      throw Object.assign(new Error(formatJarvisNetworkError(err, params.baseUrl)), {
        code: 'ai.networkError',
      });
    }
    if (timedOut) throw timeoutError();

    return { content: full, toolCalls: [...toolAcc.values()].filter((call) => call.name) };
  } finally {
    clearTimeout(timer);
    params.signal.removeEventListener('abort', onCallerAbort);
  }
}

const ALLOWED_IMAGE_DATA_URL_RE = /^data:image\/(png|jpeg|webp|gif);base64,/i;
const DEFAULT_ATTACHMENT_PROMPT = 'Analyze the attached image(s)/file(s).';

function escapeAttachedFileName(name: string): string {
  return name.replace(/["\r\n<>]/g, '_').trim() || 'attachment';
}

function buildJarvisUserContent(
  userText: string,
  imageDataUrl?: string,
  attachments?: readonly JarvisTurnAttachment[],
): string | JarvisChatContentPart[] {
  const imageUrls: string[] = [];
  const textBlocks: string[] = [];

  if (Array.isArray(attachments)) {
    for (const att of attachments) {
      if (!att) continue;
      if (att.kind === 'image' && typeof att.dataUrl === 'string' && ALLOWED_IMAGE_DATA_URL_RE.test(att.dataUrl)) {
        if (!imageUrls.includes(att.dataUrl)) imageUrls.push(att.dataUrl);
      } else if (att.kind === 'text' && typeof att.textContent === 'string') {
        const safeName = escapeAttachedFileName(att.name || 'attachment');
        textBlocks.push(`<attached_file name="${safeName}">\n${att.textContent}\n</attached_file>`);
      }
    }
  }

  if (typeof imageDataUrl === 'string' && imageDataUrl.startsWith('data:image/') && !imageUrls.includes(imageDataUrl)) {
    imageUrls.push(imageDataUrl);
  }

  const trimmedText = userText.trim();
  const baseText =
    trimmedText ||
    (imageUrls.length > 0 || textBlocks.length > 0 ? DEFAULT_ATTACHMENT_PROMPT : userText);
  const combinedText =
    textBlocks.length > 0 ? `${baseText}\n\n${textBlocks.join('\n\n')}` : baseText;

  if (imageUrls.length > 0) {
    return [
      { type: 'text', text: combinedText },
      ...imageUrls.map((url) => ({
        type: 'image_url' as const,
        image_url: { url, detail: 'high' as const },
      })),
    ];
  }
  return combinedText;
}

export async function streamJarvisChat(params: StreamJarvisParams): Promise<StreamJarvisOutcome> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const toolsEnabled = params.toolsEnabled !== false;
  const requestTimeoutMs = params.requestTimeoutMs ?? DEFAULT_JARVIS_REQUEST_TIMEOUT_MS;
  const userContent = buildJarvisUserContent(
    params.userText,
    params.imageDataUrl,
    params.attachments,
  );
  const messages: JarvisChatMessage[] = [
    { role: 'system', content: params.systemPrompt ?? JARVIS_SYSTEM_PROMPT },
    ...params.history.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: userContent },
  ];

  const mode: JarvisChatMode = params.mode ?? 'ask';
  let content = '';
  let toolCalls = 0;
  const tools = toolsEnabled ? jarvisOpenAiToolsForMode(mode) : undefined;

  for (let round = 0; round < 6; round += 1) {
    if (params.signal.aborted) break;
    const result = await streamOnce({
      baseUrl: params.baseUrl,
      apiKey: params.apiKey,
      model: params.model,
      temperature: params.temperature ?? 0.3,
      maxTokens: params.maxTokens ?? 4096,
      messages,
      signal: params.signal,
      requestTimeoutMs,
      onDelta: params.onDelta,
      tools,
      fetchImpl,
    });
    content += result.content;
    if (result.toolCalls.length === 0 || !tools) {
      return { content, provider: 'openai_compatible', model: params.model, toolCalls };
    }

    messages.push({
      role: 'assistant',
      content: result.content || '',
      tool_calls: result.toolCalls.map((call) => ({
        id: call.id || `tool_${round}`,
        type: 'function',
        function: { name: call.name, arguments: call.arguments },
      })),
    });

    for (const call of result.toolCalls) {
      toolCalls += 1;
      const name = call.name;
      let detail: string;
      if (!isJarvisToolName(name)) {
        detail = `Tool "${name}" is not on the Jarvis allowlist.`;
        params.onToolNote?.(detail);
      } else if (!isJarvisToolAllowedForMode(name, mode)) {
        detail = `Tool "${name}" is only available in Agent mode. Switch Jarvis to Agent mode to prepare assignments or hand off requests to Chief of Staff.`;
        params.onToolNote?.(detail);
      } else {
        params.onToolNote?.(jarvisToolActivityLabel(name));
        try {
          detail = capToolDetail(await params.runTool(name, call.arguments || '{}'));
        } catch (err) {
          detail = err instanceof Error ? err.message : String(err);
        }
      }
      messages.push({
        role: 'tool',
        tool_call_id: call.id || `tool_${round}`,
        content: detail,
      });
    }
  }

  return { content, provider: 'openai_compatible', model: params.model, toolCalls };
}

/** Offline fallback when AI is disabled — no network. */
export function localJarvisReply(userText: string): string {
  const text = userText.trim();
  if (!text) return 'Ask me about Attention, tasks, the desk, or to draft an assignment.';
  if (/attention|inbox/i.test(text)) {
    return 'AI is offline. Open Workforce → Attention, or enable AI in Settings so I can summarise the inbox with tools.';
  }
  if (/task|calendar|schedule/i.test(text)) {
    return 'AI is offline. Open Tasks or Calendar, or enable AI in Settings so I can list and schedule work.';
  }
  if (/assign|cosner|engineer|delegat/i.test(text)) {
    return 'AI is offline. Enable AI in Settings, then ask me to draft a Cosner or engineer assignment — I will not publish anything.';
  }
  return 'AI is offline in Settings. Enable an AI connection to chat with Jarvis and use BCC tools.';
}
