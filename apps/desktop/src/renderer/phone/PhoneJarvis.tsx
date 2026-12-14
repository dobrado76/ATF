import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useInRouterContext, useLocation, useNavigate } from 'react-router-dom';
import { AudioLines, Camera, ClipboardPaste, Compass, Eye, FileText, Globe, Mic, MicOff, Paperclip, Plus, RefreshCw, Send, SlidersHorizontal, Square, Volume2, VolumeX, X } from 'lucide-react';
import type { JarvisMessageAttachmentMeta } from '@mmg/domain/jarvis';
import {
  JARVIS_DEFAULT_ATTACHMENT_PROMPT,
  JARVIS_FILE_INPUT_ACCEPT,
  JARVIS_MAX_ATTACHMENTS,
  extractFilesFromClipboardData,
  formatAttachmentSize,
  hydrateJarvisMessageAttachmentPreviews,
  prepareJarvisAttachmentsFromFiles,
  readJarvisAttachmentFromClipboard,
  rememberJarvisAttachmentPreviews,
  toJarvisAttachmentPayloads,
  type JarvisPendingAttachment,
} from '../modules/jarvis/jarvisAttachments';
import { awaitPendingPromises, trackPendingPromise } from '../lib/pendingPromiseSet';
import { JarvisMessageAttachments } from '../modules/jarvis/JarvisMessageAttachments';
import {
  inferAutoNavigationRoute,
  mapDesktopRouteToPhone,
  normaliseJarvisBrowserUrl,
} from '@mmg/domain/jarvis/navigation';
import type { JarvisPersona } from '@mmg/domain/jarvis/personas';
import {
  JARVIS_VOICE_OPTIONS,
  applyJarvisInteractionMode,
  normaliseJarvisVoice,
  type JarvisRealtimeModel,
  type JarvisVoiceInteractionMode,
  type JarvisVoiceSettings,
} from '@mmg/domain/jarvis/voice';
import {
  createLiveAutoScreenCaptureTrigger,
  resolveTurnAutoSnapshot,
} from '../modules/jarvis/jarvisAutoScreenCapture';
import { flashStatus } from '../state/statusBar';
import {
  speakJarvis,
  speakJarvisOpenAi,
  stopSpeaking,
} from '../modules/jarvis/jarvisVoiceSession';
import {
  JarvisVoiceController,
  createInitialJarvisVoiceSnapshot,
  type JarvisVoiceSnapshot,
} from '../modules/jarvis/jarvisVoiceController';
import {
  isJarvisVoiceSessionActive,
  useOptionalJarvisGlobal,
} from '../modules/jarvis/JarvisGlobalContext';
import { JarvisWebBrowserPane } from '../modules/jarvis/JarvisWebBrowserPane';
import { registerDesktopJarvisAnnounceController } from '../modules/jarvis/jarvisAnnounceBridge';
import {
  isMissingJarvisThreadError,
  openResolvedJarvisThread,
} from '../modules/jarvis/jarvisThreadPersistence';
import { ChatMarkdown } from '../components/ChatMarkdown';
import { SkillSlashPicker } from '../modules/skills/SkillSlashPicker';
import {
  JarvisVoiceControls,
  JarvisVoiceModeToggles,
} from '../modules/jarvis/JarvisVoiceControls';
import {
  decodeJarvisChatModelValue,
  defaultRealtimeCatalog,
  encodeJarvisChatModelValue,
  formatJarvisChatModelOptionLabel,
  formatJarvisRealtimeOptionLabel,
  type JarvisConnectionCatalogEntry,
  type JarvisModelsCatalogResponse,
  type JarvisRealtimeCatalogEntry,
} from '../modules/jarvis/jarvisModelCatalog';
import { JarvisPersonaModal } from '../modules/jarvis/JarvisPersonaModal';
import {
  PHONE_CACHE_JARVIS,
  formatPhoneCacheAge,
  readPhoneCachePayload,
  readPhoneCacheSavedAt,
  writePhoneCache,
} from './phoneCache';
import {
  getPhoneHomeLinkState,
  looksLikeHomeUnreachable,
  signalPhoneHomeOk,
  subscribePhoneHomeLink,
} from './phoneHomeLink';
import { PHONE_HOME_RECOVERED_EVENT } from './phoneHomeRestartPopup';
import { PHONE_OUTBOX_CHANGED_EVENT } from './phoneChatOutbox';
import { PHONE_OUTBOX_DELIVERED_EVENT } from './phoneGlobalOutbox';
import {
  enqueuePhoneJarvisOutbox,
  flushPhoneJarvisOutbox,
  listPhoneJarvisOutbox,
  newPhoneJarvisOutboxId,
  removePhoneJarvisOutbox,
} from './phoneJarvisOutbox';
import {
  readPhoneJarvisVoice,
  writePhoneJarvisVoice,
} from './phoneJarvisVoicePrefs';
import { syncPhoneJarvisVoiceKeepAwake } from './phoneJarvisKeepAwake';
import { capturePhoneScreen, copyDataUrlToBrowserClipboard } from './phoneScreenshot';
import {
  JARVIS_COMPOSER_SCOPE,
  clearPhoneComposerDraftIfUnchanged,
  composerDraftWriteForEdit,
  jarvisDraftAfterDurableClear,
  readPhoneComposerDraft,
  writePhoneComposerDraft,
} from './phoneComposerDraft';

type JarvisMessage = {
  id: string;
  role: string;
  content: string;
  createdAt: string;
  attachments?: JarvisMessageAttachmentMeta[];
};

type JarvisThread = {
  id: string;
  principalId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
};

type JarvisCachePayload = {
  threads: JarvisThread[];
  threadId: string;
  messages: JarvisMessage[];
};

function readCached(): JarvisCachePayload | null {
  return readPhoneCachePayload<JarvisCachePayload>(PHONE_CACHE_JARVIS);
}

function writeCached(payload: JarvisCachePayload): void {
  writePhoneCache(PHONE_CACHE_JARVIS, payload);
}

/**
 * Phone Jarvis — same workforce/jarvis threads as desktop via library-access invoke.
 * Online-only: unreachable send restores the draft for Retry (no commute outbox UX).
 */
export function PhoneJarvis() {
  const inRouter = useInRouterContext();
  return inRouter ? (
    <PhoneJarvisRouted />
  ) : (
    <PhoneJarvisContent pathname="/phone/jarvis" navigate={() => undefined} />
  );
}

function PhoneJarvisRouted() {
  const location = useLocation();
  const navigate = useNavigate();
  return <PhoneJarvisContent pathname={location.pathname} navigate={(to) => navigate(to)} />;
}

function PhoneJarvisContent({
  pathname,
  navigate,
}: {
  pathname: string;
  navigate: (to: string) => void;
}) {
  const cachedBoot = readCached();
  const [threads, setThreads] = useState<JarvisThread[]>(() => cachedBoot?.threads ?? []);
  const [threadId, setThreadId] = useState(() => cachedBoot?.threadId ?? '');
  const [messages, setMessages] = useState<JarvisMessage[]>(() => cachedBoot?.messages ?? []);
  const [draft, setDraftState] = useState(() => readPhoneComposerDraft(JARVIS_COMPOSER_SCOPE));
  const jarvisDraftRef = useRef(draft);
  jarvisDraftRef.current = draft;
  const keepJarvisDraftRef = useRef(false);
  const setDraft = (value: string) => {
    const current = jarvisDraftRef.current;
    const decision = composerDraftWriteForEdit(current, value, keepJarvisDraftRef.current);
    keepJarvisDraftRef.current = decision.keepDurableEmpty;
    if (decision.persist) writePhoneComposerDraft(JARVIS_COMPOSER_SCOPE, value);
    if (current === value) return;
    jarvisDraftRef.current = value;
    setDraftState(value);
  };
  const mode: 'agent' = 'agent';
  const [sending, setSending] = useState(false);
  const [streamText, setStreamText] = useState('');
  const [offline, setOffline] = useState(() => getPhoneHomeLinkState().status !== 'ok');
  const [staleAge, setStaleAge] = useState(() => formatPhoneCacheAge(readPhoneCacheSavedAt(PHONE_CACHE_JARVIS)));
  const [outboxCount, setOutboxCount] = useState(() => listPhoneJarvisOutbox().length);
  const [voice, setVoice] = useState<JarvisVoiceSettings>(() => readPhoneJarvisVoice());
  const [jarvisConnectionId, setJarvisConnectionId] = useState<string | null>(null);
  const [jarvisModel, setJarvisModel] = useState('');
  const [jarvisConnections, setJarvisConnections] = useState<JarvisConnectionCatalogEntry[]>([]);
  const [jarvisRealtimeModels, setJarvisRealtimeModels] = useState<JarvisRealtimeCatalogEntry[]>(defaultRealtimeCatalog);
  const [personas, setPersonas] = useState<JarvisPersona[]>([]);
  const [activePersonaId, setActivePersonaId] = useState('default-jarvis');
  const [personaModalOpen, setPersonaModalOpen] = useState(false);
  const globalJarvis = useOptionalJarvisGlobal();
  const [localBrowserOpen, setLocalBrowserOpen] = useState(false);
  const [localBrowserUrl, setLocalBrowserUrl] = useState('');
  const browserOpen = globalJarvis ? globalJarvis.browserOpen : localBrowserOpen;
  const browserUrl = globalJarvis ? globalJarvis.browserUrl : localBrowserUrl;
  const openBrowserUrl = (rawUrl: string, options?: { navigateToJarvis?: boolean }): boolean => {
    if (globalJarvis) {
      return globalJarvis.openBrowserUrl(rawUrl, options);
    }
    const checked = normaliseJarvisBrowserUrl(rawUrl);
    if (!checked.ok) {
      flashStatus(checked.message, 'warning');
      return false;
    }
    setLocalBrowserUrl(checked.url);
    setLocalBrowserOpen(true);
    if (options?.navigateToJarvis && pathname !== '/phone/jarvis') {
      navigate('/phone/jarvis');
    }
    return true;
  };
  const openBrowserUrlRef = useRef(openBrowserUrl);
  openBrowserUrlRef.current = openBrowserUrl;
  const toggleBrowser = () => {
    if (globalJarvis) globalJarvis.toggleBrowser();
    else setLocalBrowserOpen((prev) => !prev);
  };
  const closeBrowser = () => {
    if (globalJarvis) globalJarvis.closeBrowser();
    else setLocalBrowserOpen(false);
  };
  const activePersonaVoiceRef = useRef<string | undefined>(undefined);
  activePersonaVoiceRef.current =
    personas.find((p) => p.id === activePersonaId)?.voice || undefined;
  const [previewSpeaking, setPreviewSpeaking] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [pendingSnapshot, setPendingSnapshot] = useState<{
    dataUrl: string;
    screenLabel: string;
    capturedAt: string;
  } | null>(null);
  const pendingSnapshotRef = useRef(pendingSnapshot);
  pendingSnapshotRef.current = pendingSnapshot;
  const [pendingAttachments, setPendingAttachments] = useState<JarvisPendingAttachment[]>([]);
  const pendingAttachmentsRef = useRef(pendingAttachments);
  pendingAttachmentsRef.current = pendingAttachments;
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const pendingAttachmentPrepPromisesRef = useRef<Set<Promise<unknown>>>(new Set());
  const [waitingToSend, setWaitingToSend] = useState(false);
  const waitingToSendRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const voiceRef = useRef(voice);
  voiceRef.current = voice;
  const threadIdRef = useRef(threadId);
  threadIdRef.current = threadId;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const threadRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<JarvisVoiceController | null>(null);
  const refreshRef = useRef<(preferredId?: string) => Promise<void>>(async () => undefined);

  const navigateFromDesktopRoute = (desktopRoute: string) => {
    const resolved = mapDesktopRouteToPhone(desktopRoute);
    if (resolved.supported) {
      flashStatus(`Opening ${resolved.label}…`, 'info');
      navigate(resolved.phoneRoute);
    } else {
      flashStatus(resolved.notice, 'info', 6_000);
    }
  };
  const navigateFromDesktopRouteRef = useRef(navigateFromDesktopRoute);
  navigateFromDesktopRouteRef.current = navigateFromDesktopRoute;

  const syncOutboxCount = () => setOutboxCount(listPhoneJarvisOutbox().length);

  const applyPayload = (payload: JarvisCachePayload) => {
    setThreads(payload.threads);
    setThreadId(payload.threadId);
    threadIdRef.current = payload.threadId;
    setMessages(hydrateJarvisMessageAttachmentPreviews(payload.threadId, payload.messages));
    writeCached(payload);
    setStaleAge(formatPhoneCacheAge(readPhoneCacheSavedAt(PHONE_CACHE_JARVIS)));
  };

  const refresh = async (preferredId?: string) => {
    try {
      // Never pass a cached/preferred id straight into ensureThread — resolve against
      // listThreads first (Desktop parity). Stale ids fall back to a living thread or {}.
      const opened = await openResolvedJarvisThread<JarvisThread>({
        listThreads: async () =>
          (await window.mmg?.jarvis?.listThreads?.()) as
            | { ok?: boolean; threads?: JarvisThread[] }
            | undefined,
        ensureThread: async (input) =>
          (await window.mmg?.jarvis?.ensureThread(input ?? {})) as
            | {
                ok?: boolean;
                message?: string;
                thread?: JarvisThread;
                messages?: JarvisMessage[];
              }
            | undefined,
        preferredThreadId: preferredId,
        activeThreadId: threadIdRef.current,
      });
      if (!opened.ok) {
        const message = opened.message;
        if (looksLikeHomeUnreachable(message) || /offline|reach|network|abort/i.test(message)) {
          setOffline(true);
          setStaleAge(formatPhoneCacheAge(readPhoneCacheSavedAt(PHONE_CACHE_JARVIS)));
          flashStatus(message, 'warning');
          return;
        }
        if (isMissingJarvisThreadError(message)) {
          // Defensive: clear dead preferred from phone cache so Refresh cannot re-flash it.
          const cached = readCached();
          if (cached && preferredId && cached.threadId === preferredId) {
            writeCached({ ...cached, threadId: '' });
            setThreadId('');
            threadIdRef.current = '';
          }
        }
        if (!readCached()) {
          flashStatus(message, 'warning');
        }
        return;
      }
      applyPayload({
        threads: opened.threads,
        threadId: opened.thread.id,
        messages: (opened.messages as JarvisMessage[]) ?? [],
      });
      setPlaybackError(null);
      controllerRef.current?.clearError();
      const personaRes = (await window.mmg?.jarvis?.listPersonas?.()) as {
        ok?: boolean;
        activePersonaId?: string;
        personas?: JarvisPersona[];
      } | undefined;
      if (personaRes?.ok && Array.isArray(personaRes.personas)) {
        setPersonas(personaRes.personas);
        if (personaRes.activePersonaId) setActivePersonaId(personaRes.activePersonaId);
      }
      const modelsRes = (await window.mmg?.jarvis?.listModels?.()) as JarvisModelsCatalogResponse | undefined;
      if (modelsRes?.ok) {
        if (modelsRes.activeConnectionId !== undefined) setJarvisConnectionId(modelsRes.activeConnectionId ?? null);
        if (typeof modelsRes.activeModel === 'string') setJarvisModel(modelsRes.activeModel.trim());
        if (Array.isArray(modelsRes.connections)) setJarvisConnections(modelsRes.connections);
        if (Array.isArray(modelsRes.realtimeModels) && modelsRes.realtimeModels.length > 0) {
          setJarvisRealtimeModels(modelsRes.realtimeModels);
        }
        if (modelsRes.activeRealtimeModel || modelsRes.activeVoice) {
          const synced = writePhoneJarvisVoice(
            normaliseJarvisVoice({
              ...voiceRef.current,
              ...(modelsRes.activeRealtimeModel ? { realtimeModel: modelsRes.activeRealtimeModel } : {}),
              ...(modelsRes.activeVoice ? { voice: modelsRes.activeVoice } : {}),
            }),
          );
          setVoice(synced);
        }
      }
      // Live refresh proved home reachable — clear sticky offline even if probes flapped.
      signalPhoneHomeOk('', { force: true });
      setOffline(false);
      void flushOutbox();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (looksLikeHomeUnreachable(message) || /offline|reach|network|abort/i.test(message)) {
        setOffline(true);
        setStaleAge(formatPhoneCacheAge(readPhoneCacheSavedAt(PHONE_CACHE_JARVIS)));
        flashStatus(message, 'warning');
        return;
      }
      flashStatus(message, 'warning');
    }
  };

  const flushOutbox = async () => {
    const result = await flushPhoneJarvisOutbox(async (item) => {
      try {
        const sent = (await window.mmg?.jarvis?.send?.({
          threadId: item.threadId,
          text: item.text,
          mode: item.mode === 'agent' ? 'agent' : 'ask',
          clientRequestId: item.id,
          ...(item.attachments && item.attachments.length > 0
            ? { attachments: item.attachments }
            : {}),
        })) as { ok?: boolean } | undefined;
        return Boolean(sent?.ok);
      } catch {
        return false;
      }
    });
    syncOutboxCount();
    if (result.sent > 0) {
      flashStatus(
        result.sent === 1 ? 'Sent queued Jarvis message.' : `Sent ${result.sent} queued Jarvis messages.`,
        'success',
      );
      await refresh(threadIdRef.current || undefined);
    }
  };

  const failUnreachable = (
    message: string,
    opts?: { persisted?: boolean; restoreText?: string; restoreAttachments?: JarvisPendingAttachment[] },
  ) => {
    setOffline(true);
    syncOutboxCount();
    setMessages((prev) => prev.filter((m) => !m.id.startsWith('local-user-')));
    if (opts?.persisted === false) {
      if (opts.restoreText) setDraft(opts.restoreText);
      if (opts.restoreAttachments && opts.restoreAttachments.length > 0) {
        setPendingAttachments(opts.restoreAttachments);
      }
      flashStatus(
        'Home unreachable and attachment was too large to queue offline — reconnect and tap Send to retry.',
        'warning',
      );
    } else {
      flashStatus('Saved locally — will deliver automatically when home responds.', 'info');
    }
    return { ok: false as const, message };
  };

  const clearScreenSnapshot = () => {
    setPendingSnapshot(null);
    pendingSnapshotRef.current = null;
  };

  const captureScreenSnapshot = async (options?: {
    auto?: boolean;
    forTurn?: boolean;
  }): Promise<boolean> => {
    const isAuto = options?.auto === true;
    let dataUrl = '';
    let screenLabel = 'Phone screen';
    let capturedAt = new Date().toISOString();
    let fromPhone = false;
    let copiedToClipboard = false;
    let savedToScreenshots = false;
    try {
      const phoneShot = await capturePhoneScreen(
        isAuto
          ? {
              pickFallback: async () => ({
                ok: false,
                message: 'Automatic phone screen capture unavailable.',
              }),
            }
          : undefined,
      );
      if (phoneShot.ok && phoneShot.dataUrl) {
        dataUrl = phoneShot.dataUrl;
        screenLabel = 'Phone screen';
        fromPhone = true;
      }
    } catch {
      // Fall through to home desktop captureScreen if available.
    }
    if (!dataUrl && window.mmg?.jarvis?.captureScreen) {
      try {
        const remote = (await window.mmg.jarvis.captureScreen(
          isAuto
            ? { copyToClipboard: false, saveToScreenshots: false }
            : { copyToClipboard: true, saveToScreenshots: true, screenLabel: 'Desktop screen' },
        )) as {
          ok?: boolean;
          dataUrl?: string;
          capturedAt?: string;
          copiedToClipboard?: boolean;
          screenshotAssetId?: string;
          message?: string;
        };
        if (remote?.ok && remote.dataUrl) {
          dataUrl = remote.dataUrl;
          screenLabel = 'Desktop screen';
          if (remote.capturedAt) capturedAt = remote.capturedAt;
          if (!isAuto) {
            copiedToClipboard = remote.copiedToClipboard === true;
            savedToScreenshots = Boolean(remote.screenshotAssetId);
          }
        }
      } catch {
        // Handled below when dataUrl remains empty.
      }
    }
    if (!dataUrl) {
      if (!isAuto) {
        flashStatus('Could not capture screen snapshot.', 'warning');
      }
      return false;
    }

    // Manual Phone captures also save to Screenshots (+ Media Manager) and copy to clipboard.
    // Auto captures stay Jarvis-only so they never overwrite clipboard or spam Screenshots.
    if (!isAuto && fromPhone) {
      const [browserCopied, uploaded] = await Promise.all([
        copyDataUrlToBrowserClipboard(dataUrl),
        (async () => {
          try {
            const uploadFn = window.mmg?.screenshots?.uploadFromPhone;
            if (!uploadFn) return null;
            return (await uploadFn({
              dataUrl,
              route:
                typeof window !== 'undefined'
                  ? window.location.hash || window.location.pathname
                  : '/phone/jarvis',
              copyToClipboard: true,
            })) as { ok?: boolean; assetId?: string; copiedToClipboard?: boolean } | null;
          } catch {
            return null;
          }
        })(),
      ]);
      if (uploaded?.ok) {
        savedToScreenshots = Boolean(uploaded.assetId);
        if (uploaded.copiedToClipboard) copiedToClipboard = true;
      }
      if (browserCopied) copiedToClipboard = true;
    } else if (!isAuto && !fromPhone) {
      const browserCopied = await copyDataUrlToBrowserClipboard(dataUrl);
      if (browserCopied) copiedToClipboard = true;
    }

    const extras: string[] = [];
    if (!isAuto && copiedToClipboard) extras.push('copied to clipboard');
    if (!isAuto && savedToScreenshots) extras.push('saved to Screenshots');
    const extraText = extras.length > 0 ? `${extras.join(', ')} & ` : '';

    if (!options?.forTurn) {
      const sentToLive = controllerRef.current?.sendLiveImage(
        dataUrl,
        `Here is a snapshot of the ${screenLabel} I am looking at right now.`,
      );
      if (sentToLive) {
        flashStatus(
          isAuto
            ? `Auto-captured ${screenLabel} for Jarvis`
            : `Captured ${screenLabel} — ${extraText}sent to Jarvis Live.`,
          'success',
        );
        return true;
      }
    }
    const next = { dataUrl, screenLabel, capturedAt };
    setPendingSnapshot(next);
    pendingSnapshotRef.current = next;
    flashStatus(
      isAuto
        ? `Auto-captured ${screenLabel} for Jarvis`
        : `Captured ${screenLabel} — ${extraText}attached to Jarvis.`,
      'success',
    );
    return true;
  };

  const captureScreenSnapshotRef = useRef(captureScreenSnapshot);
  captureScreenSnapshotRef.current = captureScreenSnapshot;

  const liveAutoCaptureTriggerRef = useRef(
    createLiveAutoScreenCaptureTrigger({
      isEnabled: () => voiceRef.current.autoScreenCapture !== false,
      isLiveConnected: () => controllerRef.current?.getSnapshot().liveConnected === true,
      captureForLive: () => captureScreenSnapshotRef.current({ auto: true }),
    }),
  );

  const addAttachmentFiles = (
    files: FileList | readonly File[] | null | undefined,
    source: 'picker' | 'paste',
  ) => trackPendingPromise(
    pendingAttachmentPrepPromisesRef.current,
    (async () => {
      const result = await prepareJarvisAttachmentsFromFiles(
        files,
        pendingAttachmentsRef.current.length,
      );
      if (result.attachments.length > 0) {
        setPendingAttachments((prev) => [...prev, ...result.attachments]);
        setAttachmentError(result.errors[0] ?? null);
        if (source === 'paste') {
          const label =
            result.attachments.length === 1
              ? result.attachments[0]!.name
              : `${result.attachments.length} files`;
          flashStatus(`Attached ${label} from clipboard.`, 'info');
        }
      } else if (result.errors.length > 0) {
        setAttachmentError(result.errors[0]!);
      }
    })(),
  );

  const pasteClipboardImage = () => trackPendingPromise(
    pendingAttachmentPrepPromisesRef.current,
    (async () => {
      const result = await readJarvisAttachmentFromClipboard(
        pendingAttachmentsRef.current.length,
      );
      if (result.attachments.length > 0) {
        setPendingAttachments((prev) => [...prev, ...result.attachments]);
        setAttachmentError(result.errors[0] ?? null);
        const label =
          result.attachments.length === 1
            ? result.attachments[0]!.name
            : `${result.attachments.length} files`;
        flashStatus(`Attached ${label} from clipboard.`, 'info');
      } else if (result.errors.length > 0) {
        setAttachmentError(result.errors[0]!);
      }
    })(),
  );

  const removeAttachment = (id: string) => {
    setPendingAttachments((prev) => prev.filter((item) => item.id !== id));
    setAttachmentError(null);
  };

  const sendText = async (
    rawText: string,
    options?: { skipAutoSpeak?: boolean; attachments?: JarvisPendingAttachment[] },
  ): Promise<{ ok: boolean; reply?: string; message?: string }> => {
    const text = rawText.trim();
    const pendingList = options?.attachments ?? [];
    const hasAttachment = pendingList.length > 0 || Boolean(pendingSnapshotRef.current);
    if ((!text && !hasAttachment) || sending) {
      return { ok: false, message: 'Busy or empty message.' };
    }
    const effectiveText = text || JARVIS_DEFAULT_ATTACHMENT_PROMPT;
    const attachmentPayloads =
      pendingList.length > 0 ? toJarvisAttachmentPayloads(pendingList) : undefined;
    // Persist synchronously to durable localStorage outbox BEFORE clearing composer or
    // starting the network call. Locking the phone / closing the app mid-flight never loses it.
    const queued = enqueuePhoneJarvisOutbox({
      id: newPhoneJarvisOutboxId(),
      threadId: threadIdRef.current || undefined,
      text: effectiveText,
      mode: modeRef.current,
      ...(attachmentPayloads ? { attachments: attachmentPayloads } : {}),
    });
    const clientRequestId = queued.id;
    syncOutboxCount();
    setSending(true);
    keepJarvisDraftRef.current = true;
    setDraft('');
    setPendingAttachments([]);
    setAttachmentError(null);
    const markJarvisDraftSent = () => {
      clearPhoneComposerDraftIfUnchanged(JARVIS_COMPOSER_SCOPE, text);
    };
    const optimisticId = `local-user-${Date.now().toString(36)}`;
    if (pendingList.length > 0) {
      rememberJarvisAttachmentPreviews(threadIdRef.current || undefined, pendingList);
    }
    const optimisticAttachments: JarvisMessageAttachmentMeta[] | undefined =
      pendingList.length > 0
        ? pendingList.map((a) => ({
            name: a.name,
            mimeType: a.mimeType,
            kind: a.kind,
            sizeBytes: a.sizeBytes,
            ...(a.kind === 'image' && a.dataUrl ? { previewDataUrl: a.dataUrl } : {}),
          }))
        : undefined;
    setMessages((prev) => [
      ...prev,
      {
        id: optimisticId,
        role: 'user',
        content: effectiveText,
        createdAt: new Date().toISOString(),
        ...(optimisticAttachments ? { attachments: optimisticAttachments } : {}),
      },
    ]);
    const attachedSnapshot = await resolveTurnAutoSnapshot({
      text: effectiveText,
      enabled: voiceRef.current.autoScreenCapture !== false,
      existingSnapshot: pendingSnapshotRef.current,
      captureForTurn: () => captureScreenSnapshotRef.current({ auto: true, forTurn: true }),
      readCapturedSnapshot: () => pendingSnapshotRef.current,
    });
    if (attachedSnapshot) {
      setPendingSnapshot(null);
      pendingSnapshotRef.current = null;
    }
    try {
      // Optimistic live retry: even when the banner shows offline, attempt one home
      // call so a false-offline (invoke works, probes flapped) can recover.
      const result = (await window.mmg?.jarvis?.send?.({
        threadId: threadIdRef.current || undefined,
        text,
        mode: modeRef.current,
        clientRequestId,
        autoNavigate: voiceRef.current.autoNavigate !== false,
        ...(attachedSnapshot ? { imageDataUrl: attachedSnapshot.dataUrl } : {}),
        ...(attachmentPayloads ? { attachments: attachmentPayloads } : {}),
      })) as {
        ok?: boolean;
        message?: string;
        threadId?: string;
        reply?: string;
        navigateTo?: string;
        browserUrl?: string;
      } | undefined;
      let finalResult = result;
      if (!finalResult?.ok) {
        const message = finalResult?.message ?? 'Jarvis could not reply.';
        if (looksLikeHomeUnreachable(message)) {
          return failUnreachable(message, {
            persisted: queued.persisted,
            restoreText: text,
            restoreAttachments: pendingList,
          });
        }
        if (isMissingJarvisThreadError(message)) {
          // Recover like Desktop: drop dead thread id, open a valid Desk thread, retry once.
          await refresh();
          const recoveredId = threadIdRef.current;
          if (recoveredId) {
            finalResult = (await window.mmg?.jarvis?.send?.({
              threadId: recoveredId,
              text,
              mode: modeRef.current,
              clientRequestId,
              autoNavigate: voiceRef.current.autoNavigate !== false,
              ...(attachedSnapshot ? { imageDataUrl: attachedSnapshot.dataUrl } : {}),
              ...(attachmentPayloads ? { attachments: attachmentPayloads } : {}),
            })) as {
              ok?: boolean;
              message?: string;
              threadId?: string;
              reply?: string;
              navigateTo?: string;
              browserUrl?: string;
            } | undefined;
          }
          if (!finalResult?.ok) {
            const retryMessage = finalResult?.message ?? message;
            if (looksLikeHomeUnreachable(retryMessage)) {
              return failUnreachable(retryMessage, {
                persisted: queued.persisted,
                restoreText: text,
                restoreAttachments: pendingList,
              });
            }
            removePhoneJarvisOutbox(clientRequestId);
            syncOutboxCount();
            flashStatus(retryMessage, 'error');
            return { ok: false, message: retryMessage };
          }
        } else {
          removePhoneJarvisOutbox(clientRequestId);
          syncOutboxCount();
          flashStatus(message, 'error');
          return { ok: false, message };
        }
      }
      removePhoneJarvisOutbox(clientRequestId);
      syncOutboxCount();
      signalPhoneHomeOk('', { force: true });
      setOffline(false);
      if (pendingList.length > 0 && finalResult.threadId) {
        rememberJarvisAttachmentPreviews(finalResult.threadId, pendingList);
      }
      await refresh(finalResult.threadId || threadIdRef.current || undefined);
      if (
        !options?.skipAutoSpeak &&
        voiceRef.current.autoSpeak &&
        !controllerRef.current?.getSnapshot().liveConnected &&
        finalResult.reply
      ) {
        setPlaybackError(null);
        if (voiceRef.current.ttsProvider === 'browser') {
          setPreviewSpeaking(true);
          void speakJarvis(
            finalResult.reply,
            voiceRef.current.browserVoiceName,
            voiceRef.current.speechRate,
          ).finally(() => setPreviewSpeaking(false));
        } else {
          void speakJarvisOpenAi(finalResult.reply, {
            voice: activePersonaVoiceRef.current || voiceRef.current.voice,
            speed: voiceRef.current.speechRate,
            onStart: () => setPreviewSpeaking(true),
            onEnd: () => setPreviewSpeaking(false),
            onError: (msg) => {
              setPreviewSpeaking(false);
              setPlaybackError(msg);
              flashStatus(msg, 'warning');
            },
          });
        }
      }
      markJarvisDraftSent();
      if (finalResult.navigateTo) {
        navigateFromDesktopRouteRef.current(finalResult.navigateTo);
      }
      if (finalResult.browserUrl) {
        openBrowserUrlRef.current(finalResult.browserUrl, { navigateToJarvis: true });
      }
      return { ok: true, reply: finalResult.reply };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (looksLikeHomeUnreachable(message) || /abort|timeout|network|fetch|offline|reach/i.test(message)) {
        return failUnreachable(message, {
          persisted: queued.persisted,
          restoreText: text,
          restoreAttachments: pendingList,
        });
      } else if (isMissingJarvisThreadError(message)) {
        try {
          await refresh();
          const recoveredId = threadIdRef.current;
          if (recoveredId) {
            const retry = (await window.mmg?.jarvis?.send?.({
              threadId: recoveredId,
              text,
              mode: modeRef.current,
              clientRequestId,
              autoNavigate: voiceRef.current.autoNavigate !== false,
              ...(attachedSnapshot ? { imageDataUrl: attachedSnapshot.dataUrl } : {}),
              ...(attachmentPayloads ? { attachments: attachmentPayloads } : {}),
            })) as {
              ok?: boolean;
              message?: string;
              threadId?: string;
              reply?: string;
              navigateTo?: string;
              browserUrl?: string;
            } | undefined;
            if (retry?.ok) {
              removePhoneJarvisOutbox(clientRequestId);
              syncOutboxCount();
              signalPhoneHomeOk('', { force: true });
              setOffline(false);
              await refresh(retry.threadId || recoveredId);
              markJarvisDraftSent();
              if (retry.navigateTo) {
                navigateFromDesktopRouteRef.current(retry.navigateTo);
              }
              if (retry.browserUrl) {
                openBrowserUrlRef.current(retry.browserUrl, { navigateToJarvis: true });
              }
              return { ok: true, reply: retry.reply };
            }
            flashStatus(retry?.message ?? message, 'error');
            return { ok: false, message: retry?.message ?? message };
          }
        } catch {
          // fall through
        }
        flashStatus(message, 'error');
      } else {
        flashStatus(message, 'error');
      }
      return { ok: false, message };
    } finally {
      setSending(false);
    }
  };

  const sendTextRef = useRef(sendText);
  sendTextRef.current = sendText;
  refreshRef.current = refresh;

  const appendVoiceTurn = async (role: 'user' | 'assistant', text: string) => {
    const appendOnce = async (threadId: string) =>
      (await window.mmg?.jarvis?.voiceAppend?.({
        threadId,
        role,
        text,
      })) as { ok?: boolean; message?: string } | undefined;

    let threadId = threadIdRef.current;
    if (!threadId) return;
    try {
      const first = await appendOnce(threadId);
      if (first?.ok === false && isMissingJarvisThreadError(first.message)) {
        await refreshRef.current();
        threadId = threadIdRef.current;
        if (threadId) await appendOnce(threadId);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!isMissingJarvisThreadError(message)) return;
      await refreshRef.current();
      threadId = threadIdRef.current;
      if (threadId) {
        try {
          await appendOnce(threadId);
        } catch {
          // Live transcript is already in UI; persistence can catch up on next refresh.
        }
      }
    }
  };

  const createVoiceController = () =>
    new JarvisVoiceController(voiceRef.current, {
      transcribe: (input) =>
        (window.mmg?.jarvis?.voiceTranscribe?.(input) ??
          Promise.resolve({ ok: false, message: 'Voice transcription unavailable.' })) as Promise<{
          ok?: boolean;
          text?: string;
          message?: string;
        }>,
      sendTurn: (text) => sendTextRef.current(text, { skipAutoSpeak: true }),
      // Phone bridge has no delta stream yet — controller still uses StreamingSpeechQueue
      // and feeds the full reply when no deltas arrive (same path as Desktop fallback).
      sendTurnStreaming: async (text, _onDelta) =>
        sendTextRef.current(text, { skipAutoSpeak: true }),
      onNavigate: (route) => navigateFromDesktopRouteRef.current(route),
      onOpenBrowser: (url) => {
        if (openBrowserUrlRef.current(url, { navigateToJarvis: true })) {
          flashStatus('Opening web page in Jarvis browser…', 'info');
        }
      },
      onLiveUserInterim: (text) => {
        liveAutoCaptureTriggerRef.current.onTranscript(text);
      },
      onLiveUser: (text) => {
        liveAutoCaptureTriggerRef.current.onTranscript(text);
        if (voiceRef.current.autoNavigate !== false) {
          const inferred = inferAutoNavigationRoute(text);
          if (inferred) {
            navigateFromDesktopRouteRef.current(inferred.route);
          }
        }
        setMessages((prev) => [
          ...prev,
          {
            id: `voice-user-${Date.now()}`,
            role: 'user',
            content: text,
            createdAt: new Date().toISOString(),
          },
        ]);
        void appendVoiceTurn('user', text);
      },
      onLiveAssistantDelta: (delta) => setStreamText((prev) => prev + delta),
      onLiveAssistant: (text) => {
        setStreamText('');
        setMessages((prev) => [
          ...prev,
          {
            id: `voice-jarvis-${Date.now()}`,
            role: 'assistant',
            content: text,
            createdAt: new Date().toISOString(),
          },
        ]);
        void appendVoiceTurn('assistant', text);
      },
      onError: (message) => flashStatus(message, 'warning'),
    });

  const [voiceSnap, setVoiceSnap] = useState<JarvisVoiceSnapshot>(() =>
    createInitialJarvisVoiceSnapshot(voice),
  );

  useEffect(() => {
    const controller = createVoiceController();
    controllerRef.current = controller;
    registerDesktopJarvisAnnounceController(controller);
    const unsub = controller.subscribe(setVoiceSnap);
    controller.setSettings(voiceRef.current);
    setVoiceSnap(controller.getSnapshot());
    return () => {
      unsub();
      registerDesktopJarvisAnnounceController(null);
      controller.dispose();
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    controllerRef.current?.setSettings(voice);
  }, [voice]);

  // Keep the BCC Phone shell screen/CPU awake while Hands-Free / Live is active so
  // Android display timeout (~30s) does not suspend the WebView mid-conversation.
  useEffect(() => {
    syncPhoneJarvisVoiceKeepAwake(voiceSnap);
  }, [voiceSnap.handsFreeActive, voiceSnap.liveConnected, voiceSnap.phase]);

  useEffect(() => {
    const onVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      controllerRef.current?.resumeAfterVisibility();
      const snap = controllerRef.current?.getSnapshot();
      if (snap) syncPhoneJarvisVoiceKeepAwake(snap);
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onVisible);
      syncPhoneJarvisVoiceKeepAwake({
        handsFreeActive: false,
        liveConnected: false,
        phase: 'idle',
      });
    };
  }, []);

  useEffect(() => {
    void refresh(threadId || undefined);
    return () => {
      stopSpeaking();
    };
  }, []);

  useEffect(() => {
    const unsub = subscribePhoneHomeLink((next) => {
      const down = next.status !== 'ok';
      setOffline(down);
      if (!down) void flushOutbox().then(() => refresh(threadId || undefined));
    });
    const onRecovered = () => {
      void flushOutbox().then(() => refresh(threadId || undefined));
    };
    const onOutboxChanged = () => syncOutboxCount();
    const onOutboxDelivered = () => {
      syncOutboxCount();
      setDraftState((current) => {
        const next = jarvisDraftAfterDurableClear(current);
        jarvisDraftRef.current = next;
        return next;
      });
      void refresh(threadId || undefined);
    };
    window.addEventListener(PHONE_HOME_RECOVERED_EVENT, onRecovered);
    window.addEventListener(PHONE_OUTBOX_CHANGED_EVENT, onOutboxChanged);
    window.addEventListener(PHONE_OUTBOX_DELIVERED_EVENT, onOutboxDelivered);
    return () => {
      unsub();
      window.removeEventListener(PHONE_HOME_RECOVERED_EVENT, onRecovered);
      window.removeEventListener(PHONE_OUTBOX_CHANGED_EVENT, onOutboxChanged);
      window.removeEventListener(PHONE_OUTBOX_DELIVERED_EVENT, onOutboxDelivered);
    };
  }, [threadId]);

  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, streamText, sending]);

  const selectInteractionMode = (nextMode: JarvisVoiceInteractionMode) => {
    const next = writePhoneJarvisVoice(applyJarvisInteractionMode(voiceRef.current, nextMode));
    setVoice(next);
  };

  const canSend = Boolean(draft.trim() || pendingAttachments.length > 0 || pendingSnapshot);

  const send = async () => {
    if (sending || waitingToSendRef.current) return;
    if (pendingAttachmentPrepPromisesRef.current.size > 0) {
      waitingToSendRef.current = true;
      setWaitingToSend(true);
      try {
        await awaitPendingPromises(pendingAttachmentPrepPromisesRef.current);
      } finally {
        waitingToSendRef.current = false;
        setWaitingToSend(false);
      }
    }
    const attachments = pendingAttachmentsRef.current;
    await sendText(draft, attachments.length > 0 ? { attachments } : undefined);
  };

  const previewVoice = () => {
    setPlaybackError(null);
    if (voice.duplex === 'half' && voice.ttsProvider === 'browser') {
      stopSpeaking();
      setPreviewSpeaking(true);
      void speakJarvis(
        'Systems online. Jarvis voice is ready.',
        voice.browserVoiceName,
        voice.speechRate,
      ).finally(() => setPreviewSpeaking(false));
      return;
    }
    void speakJarvisOpenAi('Systems online. Jarvis voice is ready.', {
      voice: voice.voice,
      speed: voice.speechRate,
      onStart: () => setPreviewSpeaking(true),
      onEnd: () => setPreviewSpeaking(false),
      onError: (message) => {
        setPreviewSpeaking(false);
        setPlaybackError(message);
        flashStatus(message, 'warning');
      },
    });
  };

  const pendingForThread = listPhoneJarvisOutbox(threadId || undefined);
  const speaking = previewSpeaking || voiceSnap.phase === 'speaking';
  const voiceActive = voiceSnap.phase !== 'idle' && voiceSnap.phase !== 'error';

  return (
    <div className="phone-screen phone-jarvis" data-testid="phone-jarvis">
      <div className="phone-card-head">
        <div className="kf-meta-strip">
          <JarvisVoiceModeToggles
            snapshot={voiceSnap}
            disabled={!threadId}
            onSelectMode={(nextMode) => {
              setPlaybackError(null);
              selectInteractionMode(nextMode);
            }}
          />
        </div>
        <div className="phone-card-head-actions">
          <select
            className="jarvis-persona-select jarvis-persona-select-compact"
            aria-label="Active Jarvis persona"
            title="Switch active Jarvis persona"
            value={activePersonaId}
            disabled={offline || personas.length === 0}
            onChange={(event) => {
              const nextId = event.target.value;
              setActivePersonaId(nextId);
              void window.mmg?.jarvis?.setActivePersona?.(nextId).then((res) => {
                const parsed = res as {
                  ok?: boolean;
                  message?: string;
                  activePersonaId?: string;
                  personas?: JarvisPersona[];
                } | undefined;
                if (!parsed?.ok) {
                  flashStatus(parsed?.message ?? 'Could not switch Jarvis persona.', 'warning');
                  return;
                }
                if (Array.isArray(parsed.personas)) setPersonas(parsed.personas);
                if (parsed.activePersonaId) setActivePersonaId(parsed.activePersonaId);
                const picked = parsed.personas?.find((p) => p.id === nextId);
                if (controllerRef.current?.getSnapshot().liveConnected) {
                  flashStatus(`Reconnecting Live with ${picked?.name ?? nextId}…`, 'info');
                  controllerRef.current.stopAll();
                  window.setTimeout(() => controllerRef.current?.primaryClick(), 150);
                } else {
                  flashStatus(`Jarvis persona: ${picked?.name ?? nextId}`, 'info');
                }
              });
            }}
          >
            {personas.length === 0 ? (
              <option value={activePersonaId}>Default Jarvis</option>
            ) : (
              personas.map((persona) => (
                <option key={persona.id} value={persona.id}>
                  {persona.name}
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            className={`kf-icon-btn${browserOpen ? ' is-accent' : ''}`}
            title={browserOpen ? 'Hide web browser' : 'Open web browser'}
            aria-label="Toggle Jarvis web browser"
            aria-pressed={browserOpen}
            data-testid="phone-jarvis-browser-toggle"
            onClick={toggleBrowser}
          >
            <Globe size={16} />
          </button>
          <button
            type="button"
            className="kf-icon-btn"
            title="Manage Jarvis personas & system prompt"
            aria-label="Manage Jarvis personas & system prompt"
            disabled={offline}
            onClick={() => setPersonaModalOpen(true)}
          >
            <SlidersHorizontal size={16} />
          </button>
          <button
            type="button"
            className="kf-icon-btn"
            title="New conversation"
            aria-label="New conversation"
            disabled={offline}
            onClick={() => {
              void window.mmg?.jarvis?.createThread?.({ title: 'Conversation' }).then(() => refresh());
            }}
          >
            <Plus size={16} />
          </button>
          <button
            type="button"
            className="kf-icon-btn"
            title="Refresh"
            aria-label="Refresh Jarvis"
            onClick={() => void refresh(threadId || undefined)}
          >
            <RefreshCw size={16} />
          </button>
        </div>
      </div>

      {(offline || outboxCount > 0) ? (
        <p className="phone-muted phone-jarvis-link-hint" data-testid="phone-jarvis-offline-hint">
          {offline ? 'Home unreachable — reconnect and Retry. ' : ''}
          {offline && staleAge ? `${staleAge}. ` : ''}
          {outboxCount > 0 ? `${outboxCount} queued to send.` : ''}
        </p>
      ) : null}

      {threads.length > 1 ? (
        <div className="phone-pill-wrap" style={{ marginBottom: 8 }} aria-label="Jarvis conversations">
          {threads.map((thread) => (
            <button
              key={thread.id}
              type="button"
              className={`phone-filter-pill${thread.id === threadId ? ' is-active' : ''}`}
              onClick={() => void refresh(thread.id)}
            >
              {thread.title}
            </button>
          ))}
        </div>
      ) : null}

      <div className="phone-jarvis-voice-strip">
        <JarvisVoiceControls
          snapshot={voiceSnap}
          disabled={!threadId}
          disabledReason={
            !threadId
              ? (offline
                ? 'Home is offline — tap Refresh or send a message to reconnect, then use Jarvis voice.'
                : 'Loading Jarvis thread…')
              : null
          }
          externalError={playbackError}
          compact
          hideModeSelector
          onSelectMode={(nextMode) => {
            setPlaybackError(null);
            selectInteractionMode(nextMode);
          }}
          onPrimaryClick={() => {
            setPlaybackError(null);
            controllerRef.current?.primaryClick();
          }}
          onCancel={() => {
            setPlaybackError(null);
            controllerRef.current?.cancelCapture();
          }}
          onInterrupt={() => {
            setPlaybackError(null);
            controllerRef.current?.interrupt();
          }}
          onToggleLiveMicMute={() => controllerRef.current?.toggleLiveMicMute()}
        />
      </div>

      <div className="agent-thread phone-jarvis-thread" ref={threadRef}>
        <div className="workforce-log">
          {messages.length === 0 && pendingForThread.length === 0 ? (
            <p className="muted">
              Direct owner aide with read-only BCC lookup tools in Ask mode (Tasks, Board, Calendar, Documents, Mission Control, and other surfaces). Switch to Agent to create/update calendar events, prepare tasks, or hand off to Chief of Staff (Cosner).
            </p>
          ) : null}
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`workforce-bubble ${msg.role === 'user' ? 'is-you' : 'is-them'}`}
            >
              <strong>{msg.role === 'user' ? 'You' : 'Jarvis'}</strong>
              {msg.role === 'assistant' ? (
                <ChatMarkdown text={msg.content} onOpenLink={(url) => void openBrowserUrl(url)} />
              ) : (
                <>
                  <p>{msg.content}</p>
                  {msg.attachments && msg.attachments.length > 0 ? (
                    <JarvisMessageAttachments messageId={msg.id} attachments={msg.attachments} />
                  ) : null}
                </>
              )}
            </div>
          ))}
          {!sending && pendingForThread.map((item) => (
            <div key={item.id} className="workforce-bubble is-you">
              <strong>You · Queued</strong>
              <p>{item.text}</p>
              {item.attachments && item.attachments.length > 0 ? (
                <JarvisMessageAttachments messageId={item.id} attachments={item.attachments} />
              ) : null}
            </div>
          ))}
          {(sending || voiceActive) && streamText ? (
            <div className="workforce-bubble is-them is-streaming">
              <strong>Jarvis</strong>
              <ChatMarkdown text={streamText} onOpenLink={(url) => void openBrowserUrl(url)} />
            </div>
          ) : sending ? (
            <div className="workforce-bubble is-them is-streaming">
              <strong>Jarvis</strong>
              <p>Thinking…</p>
            </div>
          ) : null}
        </div>
      </div>

      <div className="workforce-composer jarvis-composer phone-jarvis-composer">
        {pendingSnapshot ? (
          <div className="jarvis-snapshot-chip" data-testid="phone-jarvis-snapshot-chip">
            <img
              src={pendingSnapshot.dataUrl}
              alt={`Snapshot of ${pendingSnapshot.screenLabel}`}
              className="jarvis-snapshot-thumb"
            />
            <span className="jarvis-snapshot-label">
              Screen snapshot attached ({pendingSnapshot.screenLabel})
            </span>
            <button
              type="button"
              className="kf-icon-btn"
              title="Remove attached snapshot"
              aria-label="Remove attached snapshot"
              onClick={clearScreenSnapshot}
            >
              <X size={12} />
            </button>
          </div>
        ) : null}
        {pendingAttachments.length > 0 ? (
          <div className="jarvis-attachment-strip" data-testid="phone-jarvis-attachment-strip">
            {pendingAttachments.map((att) => (
              <div key={att.id} className="jarvis-attachment-chip">
                {att.kind === 'image' && att.dataUrl ? (
                  <img
                    src={att.dataUrl}
                    alt={att.name}
                    className="jarvis-attachment-thumb"
                  />
                ) : (
                  <span className="jarvis-attachment-file-icon" aria-hidden>
                    <FileText size={14} />
                  </span>
                )}
                <span className="jarvis-attachment-meta">
                  <span className="jarvis-attachment-name" title={att.name}>
                    {att.name}
                  </span>
                  <span className="jarvis-attachment-size">
                    {formatAttachmentSize(att.sizeBytes)}
                  </span>
                </span>
                <button
                  type="button"
                  className="kf-icon-btn"
                  title={`Remove ${att.name}`}
                  aria-label={`Remove ${att.name}`}
                  onClick={() => removeAttachment(att.id)}
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        ) : null}
        {attachmentError ? (
          <div className="jarvis-attachment-error" role="alert" data-testid="phone-jarvis-attachment-error">
            <span>{attachmentError}</span>
            <button
              type="button"
              className="kf-icon-btn"
              title="Dismiss attachment error"
              aria-label="Dismiss attachment error"
              onClick={() => setAttachmentError(null)}
            >
              <X size={12} />
            </button>
          </div>
        ) : null}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={JARVIS_FILE_INPUT_ACCEPT}
          style={{ display: 'none' }}
          aria-hidden="true"
          tabIndex={-1}
          onChange={(event) => {
            const files = event.target.files;
            if (files && files.length > 0) {
              void addAttachmentFiles(files, 'picker');
            }
            event.target.value = '';
          }}
        />
        <div className="workforce-composer-head">
          <div className="workforce-composer-head-actions">
            {voice.interactionMode === 'live' ? (
              <select
                aria-label="Jarvis Live model"
                title="Jarvis Live realtime model"
                value={voice.realtimeModel}
                disabled={offline}
                onChange={(event) => {
                  const nextModel = event.target.value as JarvisRealtimeModel;
                  const next = writePhoneJarvisVoice(
                    normaliseJarvisVoice({
                      ...voiceRef.current,
                      realtimeModel: nextModel,
                    }),
                  );
                  setVoice(next);
                  const liveActive = controllerRef.current?.getSnapshot().liveConnected === true;
                  void window.mmg?.jarvis
                    ?.setModel?.({ realtimeModel: nextModel })
                    .then(() => {
                      if (liveActive && controllerRef.current) {
                        flashStatus(`Reconnecting Live (${nextModel})…`, 'info');
                        controllerRef.current.stopAll();
                        window.setTimeout(() => controllerRef.current?.primaryClick(), 150);
                      }
                    })
                    .catch(() => flashStatus('Could not save Live model on Home BCC.', 'warning'));
                }}
              >
                {jarvisRealtimeModels.map((item) => (
                  <option key={item.id} value={item.id} title={item.hint}>
                    {formatJarvisRealtimeOptionLabel(item, { available: item.available })}
                  </option>
                ))}
              </select>
            ) : null}
            {voice.interactionMode !== 'live' ? (
              <>
                {jarvisConnections.length > 0 ? (
                  <select
                    aria-label="Jarvis chat model"
                    title="Jarvis chat & Hands-Free model"
                    value={encodeJarvisChatModelValue(jarvisConnectionId, jarvisModel)}
                    disabled={offline}
                    onChange={(event) => {
                      const { connectionId, model } = decodeJarvisChatModelValue(event.target.value);
                      setJarvisConnectionId(connectionId);
                      setJarvisModel(model);
                      void window.mmg?.jarvis
                        ?.setModel?.({ connectionId, model })
                        .then(() => flashStatus(`Jarvis model set to ${model}`, 'info'))
                        .catch(() => flashStatus('Could not save Jarvis model on Home BCC.', 'warning'));
                    }}
                  >
                    {jarvisConnections.map((conn) => (
                      <optgroup
                        key={conn.id}
                        label={`${conn.name} (${conn.isLocal ? 'Local · Free' : conn.providerLabel}${conn.hasKey ? '' : ' · no key'})`}
                      >
                        {conn.models.map((id) => (
                          <option
                            key={`${conn.id}::${id}`}
                            value={encodeJarvisChatModelValue(conn.id, id)}
                          >
                            {formatJarvisChatModelOptionLabel(id, {
                              isLocal: conn.isLocal,
                              isDefault: id === conn.defaultModel,
                            })}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                ) : null}
                <select
                  aria-label="Jarvis voice"
                  value={voice.voice}
                  disabled={offline}
                  onChange={(event) => {
                    const nextVoice = event.target.value as JarvisVoiceSettings['voice'];
                    const next = writePhoneJarvisVoice(
                      normaliseJarvisVoice({
                        ...voiceRef.current,
                        voice: nextVoice,
                      }),
                    );
                    setVoice(next);
                    void window.mmg?.jarvis?.setModel?.({ voice: nextVoice }).catch(() => undefined);
                  }}
                >
                  {JARVIS_VOICE_OPTIONS.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </>
            ) : null}
            <button
              type="button"
              className={`kf-icon-btn${voice.autoScreenCapture !== false ? ' is-accent' : ''}`}
              title={
                voice.autoScreenCapture !== false
                  ? 'Auto-capture screen when referenced — on'
                  : 'Auto-capture screen when referenced — off'
              }
              aria-label="Auto-capture screen when referenced"
              aria-pressed={voice.autoScreenCapture !== false}
              data-testid="phone-jarvis-auto-screen-capture-toggle"
              onClick={() => {
                const next = writePhoneJarvisVoice(
                  normaliseJarvisVoice({
                    ...voiceRef.current,
                    autoScreenCapture: voiceRef.current.autoScreenCapture === false,
                  }),
                );
                setVoice(next);
              }}
            >
              <Eye size={16} />
            </button>
            <button
              type="button"
              className={`kf-icon-btn${voice.autoNavigate !== false ? ' is-accent' : ''}`}
              title={
                voice.autoNavigate !== false
                  ? 'Auto-switch BCC views for Jarvis — on'
                  : 'Auto-switch BCC views for Jarvis — off'
              }
              aria-label="Auto-switch BCC views for Jarvis"
              aria-pressed={voice.autoNavigate !== false}
              data-testid="phone-jarvis-auto-navigate-toggle"
              onClick={() => {
                const next = writePhoneJarvisVoice(
                  normaliseJarvisVoice({
                    ...voiceRef.current,
                    autoNavigate: voiceRef.current.autoNavigate === false,
                  }),
                );
                setVoice(next);
              }}
            >
              <Compass size={16} />
            </button>
            <button
              type="button"
              className={`kf-icon-btn${pendingAttachments.length > 0 ? ' is-accent' : ''}`}
              title={
                pendingAttachments.length >= JARVIS_MAX_ATTACHMENTS
                  ? `Attachment limit reached (${JARVIS_MAX_ATTACHMENTS})`
                  : 'Attach image or file'
              }
              aria-label="Attach image or file"
              data-testid="phone-jarvis-attach-btn"
              disabled={sending || pendingAttachments.length >= JARVIS_MAX_ATTACHMENTS}
              onClick={() => fileInputRef.current?.click()}
            >
              <Paperclip size={16} />
            </button>
            <button
              type="button"
              className="kf-icon-btn"
              title="Paste image from clipboard"
              aria-label="Paste image from clipboard"
              data-testid="phone-jarvis-paste-btn"
              disabled={sending || pendingAttachments.length >= JARVIS_MAX_ATTACHMENTS}
              onClick={() => void pasteClipboardImage()}
            >
              <ClipboardPaste size={16} />
            </button>
            <button
              type="button"
              className={`kf-icon-btn${pendingSnapshot ? ' is-accent' : ''}`}
              title={
                pendingSnapshot
                  ? `Screenshot attached (${pendingSnapshot.screenLabel}) — tap to retake (copies to clipboard, saves to Screenshots, and attaches to Jarvis)`
                  : 'Capture screenshot (copies to clipboard, saves to Screenshots, and attaches to Jarvis)'
              }
              aria-label="Capture screenshot (copies to clipboard, saves to Screenshots, and attaches to Jarvis)"
              disabled={sending}
              onClick={() => void captureScreenSnapshot()}
            >
              <Camera size={16} />
            </button>
            <button
              type="button"
              className="kf-icon-btn"
              title="Preview voice"
              aria-label="Preview voice"
              disabled={offline}
              onClick={previewVoice}
            >
              <Volume2 size={16} />
            </button>
            {speaking ? (
              <button
                type="button"
                className="kf-icon-btn is-danger"
                title="Stop speaking"
                aria-label="Stop speaking"
                onClick={() => {
                  stopSpeaking();
                  setPreviewSpeaking(false);
                  if (voiceSnap.phase === 'speaking') {
                    controllerRef.current?.stopAll();
                  }
                }}
              >
                <VolumeX size={16} />
              </button>
            ) : null}
            {sending && !offline ? (
              <button
                type="button"
                className="kf-icon-btn"
                title="Cancel"
                aria-label="Cancel"
                onClick={() => void window.mmg?.jarvis?.cancel?.()}
              >
                <Square size={16} />
              </button>
            ) : (
              <button
                type="button"
                className="kf-icon-btn is-accent"
                title={waitingToSend ? 'Attaching…' : 'Send'}
                aria-label={waitingToSend ? 'Attaching' : 'Send'}
                disabled={!canSend || sending || waitingToSend}
                onClick={() => void send()}
              >
                <Send size={16} />
              </button>
            )}
          </div>
        </div>
        <div className="workforce-composer-input">
          <SkillSlashPicker draft={draft} onDraft={setDraft} markAssignments={false} />
          <textarea
            rows={3}
            value={draft}
            placeholder="Message Jarvis — attach/paste images or files, or type / for skills…"
            aria-label="Message Jarvis"
            disabled={sending}
            onChange={(e) => setDraft(e.target.value)}
            onPaste={(e) => {
              const files = extractFilesFromClipboardData(e.clipboardData);
              if (files.length === 0) return;
              e.preventDefault();
              void addAttachmentFiles(files, 'paste');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
          />
        </div>
      </div>
      <JarvisPersonaModal
        open={personaModalOpen}
        personas={personas}
        activePersonaId={activePersonaId}
        onClose={() => setPersonaModalOpen(false)}
        onUpdated={(next) => {
          setPersonas(next.personas);
          setActivePersonaId(next.activePersonaId);
        }}
      />
      {typeof document !== 'undefined' &&
      !pathname.startsWith('/phone/jarvis') &&
      isJarvisVoiceSessionActive(voiceSnap, previewSpeaking)
        ? createPortal(
            <aside
              className="jarvis-global-hud"
              role="region"
              aria-label="Jarvis active voice HUD"
              data-testid="phone-jarvis-floating-hud"
              style={{ bottom: 68, right: 12 }}
            >
              <div className="jarvis-global-hud-top">
                <div className="jarvis-voice-indicator is-listening" role="status" aria-live="polite">
                  <span className="jarvis-voice-dot" aria-hidden />
                  <span className="jarvis-voice-phase">
                    Jarvis · {voiceSnap.liveConnected ? (voiceSnap.liveMicMuted ? 'Muted' : 'Live') : 'Active'}
                  </span>
                </div>
                <div className="jarvis-global-hud-actions">
                  {voiceSnap.liveConnected ? (
                    <button
                      type="button"
                      className={`kf-icon-btn${voiceSnap.liveMicMuted ? ' is-danger' : ''}`}
                      title={voiceSnap.liveMicMuted ? 'Unmute microphone' : 'Mute microphone'}
                      aria-label={voiceSnap.liveMicMuted ? 'Unmute microphone' : 'Mute microphone'}
                      onClick={() => controllerRef.current?.toggleLiveMicMute()}
                    >
                      {voiceSnap.liveMicMuted ? <MicOff size={14} /> : <Mic size={14} />}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="kf-icon-btn is-danger"
                    title="Stop voice"
                    aria-label="Stop voice"
                    onClick={() => {
                      stopSpeaking();
                      setPreviewSpeaking(false);
                      controllerRef.current?.stopAll();
                    }}
                  >
                    <Square size={13} />
                  </button>
                  <button
                    type="button"
                    className="kf-icon-btn is-accent"
                    title="Return to Jarvis"
                    aria-label="Return to Jarvis"
                    onClick={() => navigate('/phone/jarvis')}
                  >
                    <AudioLines size={14} />
                  </button>
                </div>
              </div>
            </aside>,
            document.body,
          )
        : null}
      {browserOpen ? (
        <div
          className="phone-jarvis-browser-sheet"
          role="region"
          aria-label="Jarvis web browser"
          data-testid="phone-jarvis-browser-sheet"
        >
          <JarvisWebBrowserPane
            url={browserUrl}
            onNavigateUrl={(nextUrl) => void openBrowserUrl(nextUrl)}
            onClose={closeBrowser}
            isPhone
          />
        </div>
      ) : null}
    </div>
  );
}
