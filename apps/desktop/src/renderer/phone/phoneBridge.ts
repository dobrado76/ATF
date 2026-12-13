import { IPC, type CapsLockStatePayload } from '../../shared/contracts';
import { clearPhoneCaches } from './phoneCache';
import { PHONE_REFUSAL, phoneInvokeAllowed } from './phoneBridgePolicy';
import {
  PHONE_DEFAULT_INVOKE_TIMEOUT_MS,
  phoneCommandTimeoutMs,
} from './phoneChatReplyPath';
import {
  looksLikeHomeRestartNeeded,
  looksLikeHomeUnreachable,
  signalPhoneHomeDown,
  signalPhoneHomeOk,
} from './phoneHomeLink';

export type PhonePairing = { baseUrl: string; token: string };

export type PhoneLibrary = { id: string; name: string };

const URL_KEY = 'mmg.phone.baseUrl';
const TOKEN_KEY = 'mmg.phone.token';
const LIB_KEY = 'mmg.phone.libraryId';

const LONG_ACTION_TIMEOUT_MS = 120_000;
const DEFAULT_TIMEOUT_MS = PHONE_DEFAULT_INVOKE_TIMEOUT_MS;

const MUTATING_CHANNELS = new Set<string>([
  IPC.entitiesCreate,
  IPC.entitiesSave,
  IPC.entitiesRemove,
  IPC.entitiesWriteMarkdown,
  IPC.tasksTransition,
  IPC.tasksBulkPatch,
  IPC.sprintsCreate,
  IPC.sprintsUpdate,
  IPC.sprintsActivate,
  IPC.sprintsComplete,
  IPC.sprintsSetTaskSprint,
  IPC.dailyChecksToggle,
  IPC.workforceCommand,
  IPC.workforceChatAttachmentsUpdatePrompt,
  IPC.workforceChatAttachmentsStageClipboard,
  IPC.workforceChatAttachmentsRemove,
  IPC.workforceChatAttachmentsReorder,
  IPC.workforceChatAttachmentsClear,
  IPC.supervisorRestart,
  IPC.screenshotUploadFromPhone,
  IPC.jarvisCreateThread,
  IPC.jarvisRenameThread,
  IPC.jarvisDeleteThread,
  IPC.jarvisSend,
  IPC.jarvisCancel,
  IPC.jarvisSetActivePersona,
  IPC.jarvisCreatePersona,
  IPC.jarvisDuplicatePersona,
  IPC.jarvisUpdatePersona,
  IPC.jarvisResetPersona,
  IPC.jarvisDeletePersona,
  IPC.hitlDecide,
  IPC.computerUseRequest,
  IPC.computerUseApprove,
  IPC.computerUseReject,
  IPC.computerUseAction,
  IPC.computerUseClose,
  IPC.computerUseEmergencyStop,
  IPC.executiveCommandPrepareBriefing,
  IPC.executiveCommandAck,
  IPC.executiveCommandSavePrefs,
  IPC.deliverablesAccept,
  IPC.deliverablesReject,
  IPC.deliverablesRevise,
  IPC.wikiCommand,
  IPC.memoryExplorerSaveView,
  IPC.memoryExplorerDeleteView,
  IPC.memoryExplorerRecordDecision,
  IPC.journalCreate,
  IPC.journalSave,
  IPC.newsFolioSaveTopic,
  IPC.newsFolioDeleteTopic,
  IPC.newsFolioReorderTopics,
  IPC.newsFolioSaveSource,
  IPC.newsFolioRemoveSource,
  IPC.newsFolioSetArticle,
  IPC.newsFolioMarkAllRead,
  IPC.newsFolioRecategorize,
  IPC.newsFolioSummarizeArticle,
  IPC.newsFolioRefresh,
  IPC.newsFolioSeedDefaults,
  IPC.newsFolioCreateTopicFromAi,
  IPC.newsFolioFetchFullArticle,
  IPC.mediaManagerCreateCollection,
  IPC.mediaManagerUpdateAsset,
  IPC.mediaManagerRunAction,
  IPC.mediaManagerRebuild,
]);

export function readPhonePairing(): PhonePairing | null {
  try {
    const baseUrl = localStorage.getItem(URL_KEY)?.trim() ?? '';
    const token = localStorage.getItem(TOKEN_KEY)?.trim() ?? '';
    if (!baseUrl || !token) return null;
    return { baseUrl, token };
  } catch {
    return null;
  }
}

export function writePhonePairing(pairing: PhonePairing): void {
  localStorage.setItem(URL_KEY, pairing.baseUrl.trim());
  localStorage.setItem(TOKEN_KEY, pairing.token.trim());
}

export function readPhoneLibraryId(): string | null {
  try {
    return localStorage.getItem(LIB_KEY)?.trim() || null;
  } catch {
    return null;
  }
}

export function writePhoneLibraryId(libraryId: string): void {
  try {
    localStorage.setItem(LIB_KEY, libraryId);
  } catch {
    /* ignore */
  }
}

export function clearPhonePairing(): void {
  localStorage.removeItem(URL_KEY);
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(LIB_KEY);
  clearPhoneCaches();
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

function effectiveFetchBaseUrl(baseUrl: string): string {
  const normalized = baseUrl.replace(/\/+$/, '');
  if (typeof window === 'undefined') return normalized;
  const shell = (window as {
    BccPhoneShell?: {
      hasSecureLoopbackProxy?: () => boolean;
      getHomeBaseUrl?: () => string;
    };
  }).BccPhoneShell;
  if (shell?.hasSecureLoopbackProxy?.()) {
    const shellHome = (shell.getHomeBaseUrl?.() ?? '').trim().replace(/\/+$/, '');
    if (shellHome && normalized.toLowerCase() === shellHome.toLowerCase()) {
      return window.location.origin.replace(/\/+$/, '');
    }
  }
  return normalized;
}

function join(baseUrl: string, path: string): string {
  return `${effectiveFetchBaseUrl(baseUrl)}${path}`;
}

/** Some Android browsers lack `crypto.randomUUID` (especially outside a secure context). */
export function phoneIdempotencyKey(): string {
  const c = typeof globalThis !== 'undefined' ? (globalThis as { crypto?: Crypto }).crypto : undefined;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  if (c && typeof c.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    c.getRandomValues(bytes);
    bytes[6] = (bytes[6]! & 0x0f) | 0x40;
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;
    const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `phone-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const READ_FAST_ATTEMPT_MS = 8_000;
const READ_RETRY_ATTEMPT_MS = 12_000;

/**
 * In-flight read-only fetch controllers. When a mobile device sleeps, Android freezes
 * TCP/Tailscale sockets; aborting stale pre-sleep reads on wake prevents 30-45s stalls.
 */
const activeReadControllers = new Set<{ controller: AbortController; startedAt: number }>();
let wakeAbortHookInstalled = false;

export function abortStalePhoneReads(minAgeMs = 1_500): void {
  const now = Date.now();
  for (const entry of activeReadControllers) {
    if (now - entry.startedAt >= minAgeMs) {
      try { entry.controller.abort(); } catch { /* ignore */ }
      activeReadControllers.delete(entry);
    }
  }
}

function ensureWakeAbortHook(): void {
  if (wakeAbortHookInstalled || typeof document === 'undefined' || typeof window === 'undefined') return;
  wakeAbortHookInstalled = true;
  const onWake = () => {
    if (document.visibilityState === 'hidden') return;
    abortStalePhoneReads(1_500);
  };
  document.addEventListener('visibilitychange', onWake);
  window.addEventListener('pageshow', onWake);
}

async function send(
  pairing: PhonePairing,
  path: string,
  init: RequestInit,
  timeoutMs: number,
  fetchImpl: FetchLike,
  trackAsRead = false,
): Promise<Response> {
  if (trackAsRead) ensureWakeAbortHook();
  const controller = new AbortController();
  const entry = trackAsRead ? { controller, startedAt: Date.now() } : null;
  if (entry) activeReadControllers.add(entry);
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(join(pairing.baseUrl, path), {
      ...init,
      headers: {
        authorization: `Bearer ${pairing.token}`,
        ...(init.headers ?? {}),
      },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
    if (entry) activeReadControllers.delete(entry);
  }
}

function isRetryableNetworkFailure(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  if (error instanceof DOMException && error.name === 'AbortError') return true;
  if (error instanceof Error && error.name === 'AbortError') return true;
  return false;
}

export async function probePhoneHome(pairing: PhonePairing, fetchImpl: FetchLike = fetch): Promise<
  | { ok: true; label: string; libraries: PhoneLibrary[] }
  | { ok: false; message: string }
> {
  const fetchWithFastRetry = async (path: string) => {
    try {
      return await send(pairing, path, { method: 'GET' }, 4_500, fetchImpl, true);
    } catch (firstErr) {
      if (!isRetryableNetworkFailure(firstErr)) throw firstErr;
      return await send(pairing, path, { method: 'GET' }, 6_000, fetchImpl, true);
    }
  };
  try {
    const healthResponse = await fetchWithFastRetry('/v1/health');
    const health = await healthResponse.json().catch(() => ({})) as { ok?: boolean; label?: string; error?: string };
    if (!healthResponse.ok) return { ok: false, message: health.error || 'The home computer refused this connection.' };
    const listedResponse = await fetchWithFastRetry('/v1/libraries');
    const listed = await listedResponse.json().catch(() => ({})) as { libraries?: PhoneLibrary[]; error?: string };
    if (!listedResponse.ok) return { ok: false, message: listed.error || 'The home computer did not list its libraries.' };
    return { ok: true, label: health.label || 'Home', libraries: listed.libraries ?? [] };
  } catch {
    return { ok: false, message: 'The home computer could not be reached. Leave Business Control Centre awake on that computer.' };
  }
}

function refused<T = never>(): Promise<T> {
  return Promise.reject(new Error(PHONE_REFUSAL));
}

function refuseNamespace(): Record<string, () => Promise<never>> {
  return new Proxy({}, { get: () => () => refused() });
}

function localRefusal(message = PHONE_REFUSAL): Promise<{ ok: false; message: string }> {
  return Promise.resolve({ ok: false, message });
}

export function createPhoneBridge(input: PhonePairing & { libraryId: string; libraryName?: string; fetchImpl?: FetchLike }) {
  const pairing = { baseUrl: input.baseUrl, token: input.token };
  const fetchImpl = input.fetchImpl ?? fetch;
  let bridgeReady = true;

  async function invoke(
    channel: string,
    args: unknown[],
    timeoutMs = DEFAULT_TIMEOUT_MS,
    options?: { idempotencyKey?: string },
  ): Promise<unknown> {
    if (!phoneInvokeAllowed(channel, args)) return refused();
    const mutating = MUTATING_CHANNELS.has(channel);
    const requestInit: RequestInit = {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(mutating ? { 'idempotency-key': options?.idempotencyKey || phoneIdempotencyKey() } : {}),
      },
      body: JSON.stringify({ libraryId: input.libraryId, channel, args }),
    };
    try {
      let response: Response;
      if (!mutating && timeoutMs === DEFAULT_TIMEOUT_MS) {
        // Read-only invokes: fail fast on stale/half-open mobile sockets (8s) and retry once
        // on a fresh TCP connection instead of hanging for the full 45s.
        try {
          response = await send(pairing, '/v1/invoke', requestInit, READ_FAST_ATTEMPT_MS, fetchImpl, true);
        } catch (firstErr) {
          if (!isRetryableNetworkFailure(firstErr)) throw firstErr;
          response = await send(pairing, '/v1/invoke', requestInit, READ_RETRY_ATTEMPT_MS, fetchImpl, true);
        }
      } else {
        response = await send(pairing, '/v1/invoke', requestInit, timeoutMs, fetchImpl, !mutating);
      }
      const body = await response.json().catch(() => ({})) as { ok?: boolean; result?: unknown; error?: string };
      if (!response.ok || body.ok === false) {
        const message = body.error || 'The home library could not complete that action.';
        if (looksLikeHomeRestartNeeded(message)) {
          signalPhoneHomeDown('restart-needed', message);
        }
        throw new Error(message);
      }
      // Live /v1/invoke proves home is up — clear false offline immediately (do not wait out grace).
      signalPhoneHomeOk('', { force: true });
      return body.result;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (looksLikeHomeRestartNeeded(message)) {
        signalPhoneHomeDown('restart-needed', message);
      } else if (looksLikeHomeUnreachable(message) || error instanceof TypeError || (error instanceof DOMException && error.name === 'AbortError')) {
        signalPhoneHomeDown('offline', message);
      }
      throw error;
    }
  }

  const api = {
    ready: () => bridgeReady,
    library: {
      getStatus: async () => ({
        open: true,
        libraryId: input.libraryId,
        name: input.libraryName || 'Home library',
        root: null,
        entityCount: 0,
        availability: 'ready' as const,
        location: 'remote' as const,
        placeLabel: 'Home computer',
        ownerLabel: 'Home',
      }),
    },
    uiState: {
      get: async () => ({ lastRoute: '/phone' }),
      set: async () => undefined,
    },
    entities: {
      query: (filter?: unknown) => invoke(IPC.entitiesQuery, filter !== undefined ? [filter] : []),
      get: (id: string) => invoke(IPC.entitiesGet, [id]),
      create: (payload: unknown, options?: { idempotencyKey?: string }) =>
        invoke(IPC.entitiesCreate, [payload], DEFAULT_TIMEOUT_MS, options?.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : undefined),
      save: (payload: unknown, options?: { idempotencyKey?: string }) =>
        invoke(IPC.entitiesSave, [payload], DEFAULT_TIMEOUT_MS, options?.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : undefined),
      remove: (id: string, mode?: string) => invoke(IPC.entitiesRemove, mode ? [id, mode] : [id]),
      readMarkdown: (filePath: string) => invoke(IPC.entitiesReadMarkdown, [filePath]),
      writeMarkdown: (filePath: string, contents: string) => invoke(IPC.entitiesWriteMarkdown, [filePath, contents]),
    },
    tasks: {
      list: () => invoke(IPC.tasksList, []),
      transition: (id: string, to: string, options?: { idempotencyKey?: string }) =>
        invoke(IPC.tasksTransition, [id, to], DEFAULT_TIMEOUT_MS, options?.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : undefined),
      bulkPatch: (ids: string[], patch: unknown) => invoke(IPC.tasksBulkPatch, [ids, patch]),
      analytics: () => invoke(IPC.tasksAnalytics, []),
    },
    sprints: {
      list: () => invoke(IPC.sprintsList, []),
      get: (id: string) => invoke(IPC.sprintsGet, [id]),
      create: (payload: unknown) => invoke(IPC.sprintsCreate, [payload]),
      update: (id: string, patch: unknown) => invoke(IPC.sprintsUpdate, [id, patch]),
      activate: (id: string) => invoke(IPC.sprintsActivate, [id]),
      complete: (id: string) => invoke(IPC.sprintsComplete, [id]),
      setTaskSprint: (taskId: string, sprintId: string | null) => invoke(IPC.sprintsSetTaskSprint, [taskId, sprintId]),
    },
    coverage: {
      list: () => invoke(IPC.coverageList, []),
    },
    findings: {
      list: () => invoke(IPC.findingsList, []),
    },
    dailyChecks: {
      snapshot: (opts?: unknown) => invoke(IPC.dailyChecksSnapshot, [opts ?? {}]),
      toggle: (input: unknown) => invoke(IPC.dailyChecksToggle, [input]),
    },
    jobs: {
      list: (entityType: string) => invoke(IPC.jobsList, [entityType]),
    },
    metrics: {
      analytics: () => invoke(IPC.metricsAnalytics, []),
    },
    reports: {
      listDailyChecks: () => invoke(IPC.reportsListDailyChecks, []),
      read: (path: string) => invoke(IPC.reportsRead, [path]),
    },
    search: {
      query: (query: unknown) => invoke(IPC.searchQuery, [query]),
    },
    onDataChanged: () => () => undefined,
    settings: refuseNamespace(),
    shell: refuseNamespace(),
    workforce: {
      snapshot: () => invoke(IPC.workforceSnapshot, []),
      channelsOverview: () => invoke(IPC.channelsOverview, []),
      command: (record: { action?: string; clientRequestId?: string; [key: string]: unknown }) => {
        const stable = typeof record.clientRequestId === 'string' ? record.clientRequestId.trim() : '';
        return invoke(
          IPC.workforceCommand,
          [record],
          phoneCommandTimeoutMs(record?.action),
          // Same logical send (live + outbox retry) must share one HTTP idempotency key.
          stable ? { idempotencyKey: stable } : undefined,
        );
      },
      hitlListPending: () => invoke(IPC.hitlListPending, []),
      hitlDecide: (record: unknown) => invoke(IPC.hitlDecide, [record]),
      computerUseList: () => invoke(IPC.computerUseList, []),
      computerUseGet: (sessionId: string) => invoke(IPC.computerUseGet, [sessionId]),
      computerUseRequest: (input: Record<string, unknown>) => invoke(IPC.computerUseRequest, [input]),
      computerUseApprove: (sessionId: string) => invoke(IPC.computerUseApprove, [sessionId]),
      computerUseReject: (input: { sessionId: string; reason?: string }) => invoke(IPC.computerUseReject, [input]),
      computerUseAction: (input: { sessionId: string; action: Record<string, unknown> }) => invoke(IPC.computerUseAction, [input]),
      computerUseClose: (input: { sessionId: string; reason?: string }) => invoke(IPC.computerUseClose, [input]),
      computerUseEmergencyStop: (sessionId?: string) => invoke(IPC.computerUseEmergencyStop, sessionId ? [sessionId] : []),
      chatAttachmentsGetDraft: (record: unknown) => invoke(IPC.workforceChatAttachmentsGetDraft, [record]),
      chatAttachmentsUpdatePrompt: (record: unknown) => invoke(IPC.workforceChatAttachmentsUpdatePrompt, [record]),
      // Same input shape as desktop; phone refuses home disk paths and never invokes.
      chatAttachmentsStagePaths: (_input?: {
        employeeId: string;
        conversationId: string;
        paths: string[];
      }) => localRefusal('Pick files with Attach on the phone — home disk paths are not used here.'),
      chatAttachmentsStageClipboard: (record: unknown) => invoke(
        IPC.workforceChatAttachmentsStageClipboard,
        [record],
        LONG_ACTION_TIMEOUT_MS,
      ),
      chatAttachmentsRemove: (record: unknown) => invoke(IPC.workforceChatAttachmentsRemove, [record]),
      chatAttachmentsReorder: (record: unknown) => invoke(IPC.workforceChatAttachmentsReorder, [record]),
      chatAttachmentsClear: (record: unknown) => invoke(IPC.workforceChatAttachmentsClear, [record]),
      chatAttachmentsOpenPreview: () => localRefusal('Open attachment previews on the home computer.'),
      chatAttachmentsReadPreview: (record: unknown) => invoke(IPC.workforceChatAttachmentsReadPreview, [record]),
      newsFolioOverview: () => invoke(IPC.newsFolioOverview, []),
      newsFolioSaveTopic: (record: unknown) => invoke(IPC.newsFolioSaveTopic, [record]),
      newsFolioDeleteTopic: (record: unknown) => invoke(IPC.newsFolioDeleteTopic, [record]),
      newsFolioReorderTopics: (record: unknown) => invoke(IPC.newsFolioReorderTopics, [record]),
      newsFolioSaveSource: (record: unknown) => invoke(IPC.newsFolioSaveSource, [record]),
      newsFolioRemoveSource: (record: unknown) => invoke(IPC.newsFolioRemoveSource, [record]),
      newsFolioTestSource: (record: unknown) => invoke(IPC.newsFolioTestSource, [record]),
      newsFolioSetArticle: (record: unknown) => invoke(IPC.newsFolioSetArticle, [record]),
      newsFolioMarkAllRead: (record?: unknown) => invoke(IPC.newsFolioMarkAllRead, [record ?? {}]),
      newsFolioGetMarkdown: (record: unknown) => invoke(IPC.newsFolioGetMarkdown, [record]),
      newsFolioRecategorize: () => invoke(IPC.newsFolioRecategorize, []),
      newsFolioSummarizeArticle: (record: unknown) => invoke(IPC.newsFolioSummarizeArticle, [record], LONG_ACTION_TIMEOUT_MS),
      newsFolioRefresh: () => invoke(IPC.newsFolioRefresh, [], LONG_ACTION_TIMEOUT_MS),
      newsFolioSeedDefaults: (record?: unknown) => invoke(IPC.newsFolioSeedDefaults, [record ?? {}], LONG_ACTION_TIMEOUT_MS),
      newsFolioImportVault: () => localRefusal('Importing a folder is only available on the home desktop.'),
      newsFolioGenerateTopic: (record: unknown) => invoke(IPC.newsFolioGenerateTopic, [record], LONG_ACTION_TIMEOUT_MS),
      newsFolioCreateTopicFromAi: (record: unknown) => invoke(IPC.newsFolioCreateTopicFromAi, [record], LONG_ACTION_TIMEOUT_MS),
      newsFolioFetchFullArticle: (record: unknown) => invoke(IPC.newsFolioFetchFullArticle, [record], LONG_ACTION_TIMEOUT_MS),
    },
    executiveCommand: {
      capabilities: () => invoke(IPC.executiveCommandCapabilities, []),
      home: () => invoke(IPC.executiveCommandHome, []),
      listBriefings: () => invoke(IPC.executiveCommandListBriefings, []),
      getBriefing: (id: string) => invoke(IPC.executiveCommandGetBriefing, [id]),
      prepareBriefing: (record?: unknown) => invoke(IPC.executiveCommandPrepareBriefing, [record ?? {}], LONG_ACTION_TIMEOUT_MS),
      ack: (record: unknown) => invoke(IPC.executiveCommandAck, [record]),
      savePrefs: (record: unknown) => invoke(IPC.executiveCommandSavePrefs, [record]),
      searchFocus: (query: string) => invoke(IPC.executiveCommandSearchFocus, [query]),
    },
    deliverables: {
      list: () => invoke(IPC.deliverablesList, []),
      get: (id: string) => invoke(IPC.deliverablesGet, [id]),
      accept: (record: unknown) => invoke(IPC.deliverablesAccept, [record]),
      reject: (record: unknown) => invoke(IPC.deliverablesReject, [record]),
      revise: (record: unknown) => invoke(IPC.deliverablesRevise, [record]),
      metrics: () => invoke(IPC.deliverablesMetrics, []),
      stories: () => invoke(IPC.deliverablesStories, []),
      journal: (id: string) => invoke(IPC.deliverablesJournal, [id]),
      sync: () => refused(),
      register: () => refused(),
    },
    wiki: {
      status: (record?: unknown) => invoke(IPC.wikiStatus, record !== undefined ? [record] : [{ mode: 'list' }]),
      stamp: () => invoke(IPC.wikiStamp, []),
      command: (record: Record<string, unknown>) => invoke(IPC.wikiCommand, [record], LONG_ACTION_TIMEOUT_MS),
      ask: () => localRefusal('Use Chat to ask the Knowledge Curator from your phone.'),
    },
    memoryExplorer: {
      capabilities: () => invoke(IPC.memoryExplorerCapabilities, []),
      query: (inputArg?: unknown) => invoke(IPC.memoryExplorerQuery, [inputArg ?? {}]),
      inspect: (nodeId: string) => invoke(IPC.memoryExplorerInspect, [nodeId]),
      expand: (nodeId: string, hops?: number) => invoke(IPC.memoryExplorerExpand, [nodeId, hops]),
      impact: (nodeId: string) => invoke(IPC.memoryExplorerImpact, [nodeId]),
      contradictions: () => invoke(IPC.memoryExplorerContradictions, []),
      archaeology: (decisionId: string) => invoke(IPC.memoryExplorerArchaeology, [decisionId]),
      listViews: () => invoke(IPC.memoryExplorerListViews, []),
      saveView: (view: unknown) => invoke(IPC.memoryExplorerSaveView, [view]),
      deleteView: (id: string) => invoke(IPC.memoryExplorerDeleteView, [id]),
      recordDecision: (record: unknown) => invoke(IPC.memoryExplorerRecordDecision, [record]),
    },
    journal: {
      listBlogs: () => invoke(IPC.journalListBlogs, []),
      list: (blogId?: string) => invoke(IPC.journalList, blogId ? [blogId] : []),
      open: (articleId: string, blogId?: string) => invoke(IPC.journalOpen, blogId ? [articleId, blogId] : [articleId]),
      create: (payload: unknown) => invoke(IPC.journalCreate, [payload]),
      save: (payload: unknown) => invoke(IPC.journalSave, [payload]),
    },
    knowledgeFoundations: refuseNamespace(),
    principalContext: refuseNamespace(),
    supervisor: {
      status: () => invoke(IPC.supervisorStatus, []),
      restart: () => invoke(IPC.supervisorRestart, [], LONG_ACTION_TIMEOUT_MS),
    },
    screenshots: {
      uploadFromPhone: (payload: {
        dataUrl: string;
        route?: string;
        title?: string;
        copyToClipboard?: boolean;
      }) => invoke(IPC.screenshotUploadFromPhone, [payload], LONG_ACTION_TIMEOUT_MS),
    },
    mediaManager: {
      list: (input?: Record<string, unknown>) => invoke(IPC.mediaManagerList, [input ?? {}]),
      get: (assetId: string) => invoke(IPC.mediaManagerGet, [assetId]),
      collection: (collectionId: string) => invoke(IPC.mediaManagerCollection, [collectionId]),
      createCollection: (input: Record<string, unknown>) => invoke(IPC.mediaManagerCreateCollection, [input]),
      updateAsset: (input: Record<string, unknown>) => invoke(IPC.mediaManagerUpdateAsset, [input]),
      readDataUrl: (assetId: string, thumb?: boolean) => invoke(IPC.mediaManagerReadDataUrl, [assetId, Boolean(thumb)]),
      importFiles: () => localRefusal('Importing files from disk is only available on the home desktop.'),
      runAction: (input: Record<string, unknown>) => invoke(IPC.mediaManagerRunAction, [input], LONG_ACTION_TIMEOUT_MS),
      rebuild: () => invoke(IPC.mediaManagerRebuild, [], LONG_ACTION_TIMEOUT_MS),
    },
    jarvis: {
      status: () => invoke(IPC.jarvisStatus, []),
      listModels: () => invoke(IPC.jarvisListModels, []),
      setModel: (input: unknown) => invoke(IPC.jarvisSetModel, [input ?? {}]),
      listThreads: (input?: unknown) => invoke(IPC.jarvisListThreads, [input ?? {}]),
      getThread: (threadId: string) => invoke(IPC.jarvisGetThread, [threadId]),
      ensureThread: (input?: unknown) => invoke(IPC.jarvisEnsureThread, [input ?? {}]),
      createThread: (input?: unknown) => invoke(IPC.jarvisCreateThread, [input ?? {}]),
      renameThread: (input: unknown) => invoke(IPC.jarvisRenameThread, [input]),
      deleteThread: (threadId: string) => invoke(IPC.jarvisDeleteThread, [threadId]),
      send: (input: unknown) => invoke(IPC.jarvisSend, [input], LONG_ACTION_TIMEOUT_MS),
      cancel: () => invoke(IPC.jarvisCancel, []),
      voiceConnect: (input: unknown) => invoke(IPC.jarvisVoiceConnect, [input]),
      voiceRunTool: (input: unknown) => invoke(IPC.jarvisVoiceRunTool, [input], LONG_ACTION_TIMEOUT_MS),
      captureScreen: (input?: unknown) => invoke(IPC.jarvisCaptureScreen, input ? [input] : []),
      voiceAppend: (input: unknown) => invoke(IPC.jarvisVoiceAppend, [input]),
      voicePreview: (input?: unknown) => invoke(IPC.jarvisVoicePreview, input ? [input] : []),
      voiceTranscribe: (input: unknown) => invoke(IPC.jarvisVoiceTranscribe, [input], LONG_ACTION_TIMEOUT_MS),
      voiceSynthesize: (input: unknown) => invoke(IPC.jarvisVoiceSynthesize, [input], LONG_ACTION_TIMEOUT_MS),
      capsLockWatch: async () => ({ ok: true as const, supported: false }),
      onCapsLockHeld: (_callback: (payload: CapsLockStatePayload) => void) => () => undefined,
      listPersonas: () => invoke(IPC.jarvisListPersonas, []),
      setActivePersona: (personaId: string) => invoke(IPC.jarvisSetActivePersona, [personaId]),
      createPersona: (input: unknown) => invoke(IPC.jarvisCreatePersona, [input]),
      duplicatePersona: (personaId: string) => invoke(IPC.jarvisDuplicatePersona, [personaId]),
      updatePersona: (input: unknown) => invoke(IPC.jarvisUpdatePersona, [input]),
      resetPersona: (personaId: string) => invoke(IPC.jarvisResetPersona, [personaId]),
      deletePersona: (personaId: string) => invoke(IPC.jarvisDeletePersona, [personaId]),
      onDelta: () => () => undefined,
    },
  };
  return api;
}

export type PhoneBridge = ReturnType<typeof createPhoneBridge>;

let installed = false;

export function phoneBridgeInstalled(): boolean {
  return installed;
}

export function installPhoneBridge(input: PhonePairing & { libraryId: string; libraryName?: string }): void {
  const bridge = createPhoneBridge(input);
  (window as unknown as { mmg: unknown }).mmg = bridge;
  installed = true;
}

/** Boot-safe stand-in until a home address and token are saved. It does not call the home computer. */
export function createUnpairedPhoneApi() {
  const pending = () => localRefusal('Connect to the home library first.');
  return {
    library: { getStatus: async () => null },
    uiState: { get: async () => ({ lastRoute: '/phone' }), set: async () => undefined },
    entities: { query: async () => [] },
    coverage: { list: async () => [] },
    findings: { list: async () => [] },
    search: {
      query: async () => ({
        query: {},
        hits: [],
        total: 0,
        facets: { entityTypes: [], statuses: [], priorities: [] },
      }),
    },
    onDataChanged: () => () => undefined,
    settings: refuseNamespace(),
    shell: refuseNamespace(),
    // Cache-first phone boot can paint Chat before installPhoneBridge — never throw on workforce.*.
    workforce: {
      snapshot: pending,
      command: pending,
      hitlListPending: async () => ({ ok: true, items: [] }),
      hitlDecide: pending,
      computerUseList: async () => ({ ok: true, sessions: [] }),
      computerUseGet: async () => ({ ok: true }),
      computerUseRequest: pending,
      computerUseApprove: pending,
      computerUseReject: pending,
      computerUseAction: pending,
      computerUseClose: pending,
      computerUseEmergencyStop: pending,
      chatAttachmentsGetDraft: pending,
      chatAttachmentsUpdatePrompt: pending,
      chatAttachmentsStagePaths: pending,
      chatAttachmentsStageClipboard: pending,
      chatAttachmentsRemove: pending,
      chatAttachmentsReorder: pending,
      chatAttachmentsClear: pending,
      chatAttachmentsOpenPreview: pending,
      chatAttachmentsReadPreview: pending,
      newsFolioOverview: pending,
    },
    executiveCommand: {
      capabilities: pending,
      home: pending,
      listBriefings: async () => [],
      getBriefing: pending,
      prepareBriefing: pending,
      ack: pending,
      savePrefs: pending,
      searchFocus: pending,
    },
    deliverables: {
      list: async () => [],
      get: pending,
      accept: pending,
      reject: pending,
      revise: pending,
      metrics: pending,
      stories: async () => [],
      journal: pending,
      sync: () => refused(),
    },
    supervisor: {
      status: pending,
      restart: pending,
    },
    screenshots: {
      uploadFromPhone: pending,
    },
    mediaManager: {
      list: async () => ({ ok: true, assets: [], collections: [] }),
      get: pending,
      collection: pending,
      createCollection: pending,
      updateAsset: pending,
      readDataUrl: pending,
      importFiles: pending,
      runAction: pending,
      rebuild: pending,
    },
    jarvis: {
      status: pending,
      listModels: pending,
      setModel: pending,
      listThreads: async () => ({ ok: true, threads: [] }),
      getThread: pending,
      ensureThread: pending,
      createThread: pending,
      renameThread: pending,
      deleteThread: pending,
      send: pending,
      cancel: pending,
      voiceConnect: pending,
      voiceRunTool: pending,
      captureScreen: pending,
      voiceAppend: pending,
      voicePreview: pending,
      voiceTranscribe: pending,
      voiceSynthesize: pending,
      capsLockWatch: async () => ({ ok: true as const, supported: false }),
      onCapsLockHeld: (_callback: (payload: CapsLockStatePayload) => void) => () => undefined,
      listPersonas: async () => ({ ok: true, activePersonaId: 'default-jarvis', personas: [] }),
      setActivePersona: pending,
      createPersona: pending,
      duplicatePersona: pending,
      updatePersona: pending,
      resetPersona: pending,
      deletePersona: pending,
      onDelta: () => () => undefined,
    },
  };
}
