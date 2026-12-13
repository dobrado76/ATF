import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { JarvisPersona } from '@mmg/domain/jarvis/personas';
import {
  DEFAULT_JARVIS_VOICE,
  applyJarvisInteractionMode,
  normaliseJarvisVoice,
  type JarvisVoiceInteractionMode,
  type JarvisVoiceSettings,
} from '@mmg/domain/jarvis/voice';
import { stripMarkdownForSpeech } from '@mmg/domain/jarvis';
import {
  createLiveAutoScreenCaptureTrigger,
  resolveTurnAutoSnapshot,
} from './jarvisAutoScreenCapture';
import {
  describeBccScreen,
  inferAutoNavigationRoute,
  normaliseJarvisBrowserUrl,
  type JarvisScreenContext,
} from '@mmg/domain/jarvis/navigation';
import { flashStatus } from '../../state/statusBar';
import { useAppStore } from '../../state/appStore';
import { registerDesktopJarvisAnnounceController } from './jarvisAnnounceBridge';
import {
  loadPersistedJarvisThreadId,
  openResolvedJarvisThread,
  savePersistedJarvisThreadId,
} from './jarvisThreadPersistence';
import {
  listSystemVoices,
  speakJarvis,
  speakJarvisOpenAi,
  stopSpeaking,
} from './jarvisVoiceSession';
import {
  defaultRealtimeCatalog,
  type JarvisConnectionCatalogEntry,
  type JarvisModelsCatalogResponse,
  type JarvisRealtimeCatalogEntry,
} from './jarvisModelCatalog';
import {
  JARVIS_CAPS_LOCK_PAUSE_STATUS,
  JarvisVoiceController,
  createInitialJarvisVoiceSnapshot,
  isCapsLockHoldKeyEvent,
  type JarvisVoiceControllerDeps,
  type JarvisVoiceSnapshot,
} from './jarvisVoiceController';

import {
  JARVIS_DEFAULT_ATTACHMENT_PROMPT,
  hydrateJarvisMessageAttachmentPreviews,
  rememberJarvisAttachmentPreviews,
  toJarvisAttachmentPayloads,
  type JarvisPendingAttachment,
} from './jarvisAttachments';
import type { JarvisMessageAttachmentMeta } from '@mmg/domain/jarvis';

export type JarvisMessage = {
  id: string;
  role: string;
  content: string;
  createdAt: string;
  provider?: string;
  model?: string;
  attachments?: JarvisMessageAttachmentMeta[];
};

export type JarvisThread = {
  id: string;
  principalId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
};

export function isJarvisVoiceSessionActive(
  snapshot: JarvisVoiceSnapshot,
  previewSpeaking = false,
): boolean {
  return (
    previewSpeaking ||
    snapshot.handsFreeActive ||
    snapshot.liveConnected ||
    snapshot.phase === 'listening' ||
    snapshot.phase === 'connecting' ||
    snapshot.phase === 'transcribing' ||
    snapshot.phase === 'thinking' ||
    snapshot.phase === 'speaking' ||
    snapshot.phase === 'live'
  );
}

/** True when shell-relevant voice fields changed (ignores audioLevel / interim transcript). */
export function jarvisVoiceCoarseChanged(
  prev: JarvisVoiceSnapshot,
  next: JarvisVoiceSnapshot,
): boolean {
  return (
    prev.phase !== next.phase ||
    prev.mode !== next.mode ||
    prev.handsFreeActive !== next.handsFreeActive ||
    prev.liveConnected !== next.liveConnected ||
    prev.liveMicMuted !== next.liveMicMuted ||
    prev.capsLockPaused !== next.capsLockPaused ||
    prev.statusText !== next.statusText ||
    prev.error !== next.error
  );
}

export type JarvisPendingSnapshot = {
  dataUrl: string;
  screenLabel: string;
  capturedAt: string;
};

function isChatCapableModelId(modelId: string): boolean {
  const id = modelId.trim();
  if (!id) return false;
  if (/^(?:text-embedding|whisper|tts-|dall-e|omni-moderation|text-moderation|babbage|davinci|sora|gpt-image|gpt-4o-mini-tts|gpt-4o-transcribe|gpt-4o-mini-transcribe|gpt-realtime|gpt-audio|gpt-live)/i.test(id)) {
    return false;
  }
  return true;
}

export type JarvisGlobalContextValue = {
  threads: JarvisThread[];
  threadId: string;
  messages: JarvisMessage[];
  mode: 'ask' | 'agent';
  setMode: (mode: 'ask' | 'agent') => void;
  sending: boolean;
  streamText: string;
  toolActivity: string;
  statusLine: string;
  modelLabel: string;
  /** Active AI connection id for Jarvis chat / Hands-Free. */
  jarvisConnectionId: string | null;
  /** Explicit Jarvis chat/Hands-Free model override (empty = use active connection default). */
  jarvisModel: string;
  /** Default model from the active Jarvis AI connection. */
  jarvisDefaultModel: string;
  /** Available chat-capable models discovered from Settings / active AI connection. */
  jarvisModelOptions: string[];
  /** Multi-vendor configured AI connections & their chat models (Desktop + Remote Laptop + Mobile). */
  jarvisConnections: JarvisConnectionCatalogEntry[];
  /** Multi-vendor Live realtime models with availability & cost metadata. */
  jarvisRealtimeModels: JarvisRealtimeCatalogEntry[];
  setJarvisModel: (model: string) => void;
  selectJarvisChatModel: (connectionId: string | null, model: string) => void;
  voice: JarvisVoiceSettings;
  /**
   * Coarse voice snapshot for API/tests. Live Provider keeps this stable across
   * audioLevel / interimTranscript ticks; HUD/controls that need meters use
   * `useJarvisVoiceMeter()` / merged `useJarvisGlobal()`.
   */
  voiceSnap: JarvisVoiceSnapshot;
  isVoiceActive: boolean;
  previewSpeaking: boolean;
  playbackError: string | null;
  setPlaybackError: (error: string | null) => void;
  systemVoices: SpeechSynthesisVoice[];
  personas: JarvisPersona[];
  activePersonaId: string;
  activeScreen: JarvisScreenContext;
  pendingSnapshot: JarvisPendingSnapshot | null;
  captureScreenSnapshot: (options?: { auto?: boolean; forTurn?: boolean }) => Promise<boolean>;
  clearScreenSnapshot: () => void;
  latestReplySnippet: string;
  refresh: (preferredId?: string) => Promise<void>;
  createThread: () => Promise<void>;
  renameThread: (id: string, title: string) => Promise<void>;
  deleteThread: (id: string) => Promise<void>;
  switchPersona: (personaId: string) => Promise<void>;
  updatePersonaState: (next: { personas: JarvisPersona[]; activePersonaId: string }) => void;
  sendText: (
    text: string,
    options?: { skipAutoSpeak?: boolean; attachments?: JarvisPendingAttachment[] },
  ) => Promise<{ ok: boolean; reply?: string; message?: string }>;
  cancelTurn: () => Promise<void>;
  patchVoice: (patch: Partial<JarvisVoiceSettings>) => void;
  selectInteractionMode: (nextMode: JarvisVoiceInteractionMode) => void;
  previewVoice: () => void;
  primaryClick: () => void;
  pushStart: () => void;
  pushEnd: () => void;
  cancelCapture: () => void;
  interrupt: () => void;
  toggleLiveMicMute: () => void;
  stopAll: () => void;
  summonJarvis: () => void;
  /** Whether the Jarvis side-by-side web browser pane is currently open (persists across route switches). */
  browserOpen: boolean;
  /** Active public http(s) URL loaded in the Jarvis web browser pane. */
  browserUrl: string;
  /** Validate and open a public http(s) URL in the Jarvis web browser pane. */
  openBrowserUrl: (url: string, options?: { navigateToJarvis?: boolean }) => boolean;
  /** Toggle visibility of the Jarvis web browser pane without losing the current URL. */
  toggleBrowser: () => void;
  /** Close the Jarvis web browser pane. */
  closeBrowser: () => void;
};

/** Shell chrome: only coarse voice fields — safe for AppShell (no meter thrash). */
export type JarvisShellChrome = {
  isVoiceActive: boolean;
  voicePhase: JarvisVoiceSnapshot['phase'];
  pendingSnapshot: JarvisPendingSnapshot | null;
  summonJarvis: () => void;
  captureScreenSnapshot: () => Promise<boolean>;
};

export const JarvisGlobalContext = createContext<JarvisGlobalContextValue | null>(null);

/**
 * High-frequency voice metering (audioLevel, interim transcript, live phase ticks).
 * Nested under JarvisGlobalProvider so AppShell can subscribe to the outer context only.
 */
export const JarvisVoiceMeterContext = createContext<JarvisVoiceSnapshot | null>(null);

/**
 * Narrow chrome for AppShell topbar — updates only on isVoiceActive / phase / pendingSnapshot.
 * Keeps sidebar navigation free of Jarvis stream/tool/meter re-renders.
 */
export const JarvisShellChromeContext = createContext<JarvisShellChrome | null>(null);

export type JarvisGlobalProviderProps = {
  children: ReactNode;
  /** Optional factory override for deterministic unit tests. */
  controllerFactory?: (
    initialSettings: JarvisVoiceSettings,
    deps: JarvisVoiceControllerDeps,
  ) => JarvisVoiceController;
  initialVoice?: JarvisVoiceSettings;
};

export function buildReplySnippet(streamText: string, messages: readonly JarvisMessage[]): string {
  const streaming = stripMarkdownForSpeech(streamText).trim();
  if (streaming) return streaming.replace(/\s+/g, ' ').slice(0, 140);
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const msg = messages[i];
    if (msg && msg.role === 'assistant' && msg.content.trim()) {
      return stripMarkdownForSpeech(msg.content).trim().replace(/\s+/g, ' ').slice(0, 140);
    }
  }
  return '';
}

/**
 * Root-level owner of the single JarvisVoiceController, active voice settings,
 * active thread, live transcript/status snapshot, and voice turn lifecycle.
 * Mounted inside App.tsx so navigating away from /jarvis never disposes voice.
 */
export function JarvisGlobalProvider({
  children,
  controllerFactory,
  initialVoice,
}: JarvisGlobalProviderProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const libraryRoot = useAppStore((s) => s.status?.root ?? null);
  const libraryRootRef = useRef(libraryRoot);
  libraryRootRef.current = libraryRoot;

  const activeScreen = useMemo(
    () => describeBccScreen(location.pathname, location.search),
    [location.pathname, location.search],
  );
  const activeScreenRef = useRef(activeScreen);
  activeScreenRef.current = activeScreen;

  const [threads, setThreads] = useState<JarvisThread[]>([]);
  const [threadId, setThreadId] = useState('');
  const [messages, setMessages] = useState<JarvisMessage[]>([]);
  const [mode, setMode] = useState<'ask' | 'agent'>('agent');
  const [sending, setSending] = useState(false);
  const [streamText, setStreamText] = useState('');
  const [toolActivity, setToolActivity] = useState('');
  const [statusLine, setStatusLine] = useState('');
  const [modelLabel, setModelLabel] = useState('');
  const [jarvisConnectionId, setJarvisConnectionId] = useState<string | null>(null);
  const [jarvisModel, setJarvisModelState] = useState('');
  const [jarvisDefaultModel, setJarvisDefaultModel] = useState('');
  const [jarvisModelOptions, setJarvisModelOptions] = useState<string[]>([]);
  const [jarvisConnections, setJarvisConnections] = useState<JarvisConnectionCatalogEntry[]>([]);
  const [jarvisRealtimeModels, setJarvisRealtimeModels] = useState<JarvisRealtimeCatalogEntry[]>(defaultRealtimeCatalog);
  const [voice, setVoice] = useState<JarvisVoiceSettings>(initialVoice ?? DEFAULT_JARVIS_VOICE);
  const [personas, setPersonas] = useState<JarvisPersona[]>([]);
  const [activePersonaId, setActivePersonaId] = useState('default-jarvis');
  const [pendingSnapshot, setPendingSnapshot] = useState<{
    dataUrl: string;
    screenLabel: string;
    capturedAt: string;
  } | null>(null);
  const pendingSnapshotRef = useRef(pendingSnapshot);
  pendingSnapshotRef.current = pendingSnapshot;
  const [systemVoices, setSystemVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [previewSpeaking, setPreviewSpeaking] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [browserOpen, setBrowserOpen] = useState(false);
  const [browserUrl, setBrowserUrl] = useState('');

  const turnIdRef = useRef('');
  const navigatedTurnIdRef = useRef('');
  const browserTurnIdRef = useRef('');
  const sendingRef = useRef(sending);
  sendingRef.current = sending;
  const voiceRef = useRef(voice);
  voiceRef.current = voice;
  const threadIdRef = useRef(threadId);
  threadIdRef.current = threadId;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const activePersonaVoiceRef = useRef<string | undefined>(undefined);
  activePersonaVoiceRef.current =
    personas.find((p) => p.id === activePersonaId)?.voice || undefined;

  const refresh = useCallback(async (preferredId?: string) => {
    const jarvisApi = typeof window !== 'undefined' ? window.mmg?.jarvis : undefined;
    if (!jarvisApi) return;

    const opened = await openResolvedJarvisThread<JarvisThread>({
      listThreads: async () =>
        (await jarvisApi.listThreads()) as { ok?: boolean; threads?: JarvisThread[] },
      ensureThread: async (input) =>
        (await jarvisApi.ensureThread(input ?? {})) as {
          ok?: boolean;
          message?: string;
          thread?: JarvisThread;
          messages?: JarvisMessage[];
        },
      preferredThreadId: preferredId,
      activeThreadId: threadIdRef.current,
      persistedThreadId: loadPersistedJarvisThreadId(libraryRootRef.current),
    });
    if (!opened.ok) {
      setStatusLine(opened.message || 'Open a library to use Jarvis voice.');
      return;
    }
    setThreads(opened.threads);
    setThreadId(opened.thread.id);
    threadIdRef.current = opened.thread.id;
    savePersistedJarvisThreadId(libraryRootRef.current, opened.thread.id);
    setMessages(
      hydrateJarvisMessageAttachmentPreviews(
        opened.thread.id,
        (opened.messages as JarvisMessage[]) ?? [],
      ),
    );
    const personaRes = (await jarvisApi.listPersonas?.()) as
      | {
          ok?: boolean;
          activePersonaId?: string;
          personas?: JarvisPersona[];
        }
      | undefined;
    if (personaRes?.ok && Array.isArray(personaRes.personas)) {
      setPersonas(personaRes.personas);
      if (personaRes.activePersonaId) setActivePersonaId(personaRes.activePersonaId);
    }
  }, []);

  const createThread = useCallback(async () => {
    const jarvisApi = typeof window !== 'undefined' ? window.mmg?.jarvis : undefined;
    if (!jarvisApi) return;
    const res = (await jarvisApi.createThread({ title: 'Conversation' })) as {
      ok?: boolean;
      thread?: JarvisThread;
    };
    await refresh(res.thread?.id);
  }, [refresh]);

  const renameThread = useCallback(
    async (id: string, title: string) => {
      const jarvisApi = typeof window !== 'undefined' ? window.mmg?.jarvis : undefined;
      const trimmed = title.trim();
      if (!jarvisApi || !id || !trimmed) return;
      const res = (await jarvisApi.renameThread({ threadId: id, title: trimmed })) as {
        ok?: boolean;
        message?: string;
      };
      if (res && res.ok === false) {
        flashStatus(res.message ?? 'Could not rename conversation.', 'warning');
        return;
      }
      await refresh(id);
    },
    [refresh],
  );

  const deleteThread = useCallback(
    async (id: string) => {
      const jarvisApi = typeof window !== 'undefined' ? window.mmg?.jarvis : undefined;
      if (!jarvisApi || !id) return;
      const res = (await jarvisApi.deleteThread(id)) as {
        ok?: boolean;
        message?: string;
      };
      if (res && res.ok === false) {
        flashStatus(res.message ?? 'Could not delete conversation.', 'warning');
        return;
      }
      await refresh(id === threadIdRef.current ? undefined : threadIdRef.current);
    },
    [refresh],
  );

  const switchPersona = useCallback(async (personaId: string) => {
    const jarvisApi = typeof window !== 'undefined' ? window.mmg?.jarvis : undefined;
    if (!jarvisApi) return;
    setActivePersonaId(personaId);
    const res = (await jarvisApi.setActivePersona(personaId)) as {
      ok?: boolean;
      message?: string;
      activePersonaId?: string;
      personas?: JarvisPersona[];
    };
    if (!res.ok) {
      flashStatus(res.message ?? 'Could not switch Jarvis persona.', 'warning');
      return;
    }
    if (Array.isArray(res.personas)) setPersonas(res.personas);
    if (res.activePersonaId) setActivePersonaId(res.activePersonaId);
    const picked = res.personas?.find((p) => p.id === personaId);
    const wasLive = controllerRef.current?.getSnapshot().liveConnected === true;
    if (wasLive && controllerRef.current) {
      flashStatus(`Reconnecting Live with ${picked?.name ?? personaId}…`, 'info');
      controllerRef.current.stopAll();
      window.setTimeout(() => {
        controllerRef.current?.primaryClick();
      }, 150);
    } else {
      flashStatus(`Jarvis persona: ${picked?.name ?? personaId}`, 'info');
    }
  }, []);

  const updatePersonaState = useCallback(
    (next: { personas: JarvisPersona[]; activePersonaId: string }) => {
      setPersonas(next.personas);
      setActivePersonaId(next.activePersonaId);
    },
    [],
  );

  const controllerRef = useRef<JarvisVoiceController | null>(null);
  const streamDeltaSinkRef = useRef<((delta: string) => void) | null>(null);
  const streamDoneSinkRef = useRef<(() => void) | null>(null);

  const clearScreenSnapshot = useCallback(() => {
    setPendingSnapshot(null);
    pendingSnapshotRef.current = null;
  }, []);

  const captureScreenSnapshot = useCallback(
    async (options?: { auto?: boolean; forTurn?: boolean }): Promise<boolean> => {
      const jarvisApi = typeof window !== 'undefined' ? window.mmg?.jarvis : undefined;
      if (!jarvisApi?.captureScreen) {
        if (!options?.auto) {
          flashStatus('Screen snapshot is only available in the desktop app.', 'warning');
        }
        return false;
      }
      const isAuto = options?.auto === true;
      const screenLabel = activeScreenRef.current.label || activeScreenRef.current.pathname || 'BCC screen';
      try {
        const res = (await jarvisApi.captureScreen(
          isAuto
            ? { copyToClipboard: false, saveToScreenshots: false }
            : { copyToClipboard: true, saveToScreenshots: true, screenLabel },
        )) as {
          ok?: boolean;
          dataUrl?: string;
          capturedAt?: string;
          copiedToClipboard?: boolean;
          screenshotAssetId?: string;
          message?: string;
        };
        if (!res?.ok || !res.dataUrl) {
          if (!isAuto) {
            flashStatus(res?.message || 'Could not capture BCC screen.', 'warning');
          }
          return false;
        }
        const extras: string[] = [];
        if (!isAuto && res.copiedToClipboard) extras.push('copied to clipboard');
        if (!isAuto && res.screenshotAssetId) extras.push('saved to Screenshots');
        const extraText = extras.length > 0 ? `${extras.join(', ')} & ` : '';
        if (!options?.forTurn) {
          const sentToLive = controllerRef.current?.sendLiveImage(
            res.dataUrl,
            `Here is a snapshot of the Business Control Centre screen (${screenLabel}) I am looking at right now.`,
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
        const next = {
          dataUrl: res.dataUrl,
          screenLabel,
          capturedAt: res.capturedAt || new Date().toISOString(),
        };
        setPendingSnapshot(next);
        pendingSnapshotRef.current = next;
        flashStatus(
          isAuto
            ? `Auto-captured ${screenLabel} for Jarvis`
            : `Captured ${screenLabel} — ${extraText}attached to Jarvis.`,
          'success',
        );
        return true;
      } catch (err) {
        if (!isAuto) {
          flashStatus(err instanceof Error ? err.message : 'Could not capture BCC screen.', 'warning');
        }
        return false;
      }
    },
    [],
  );

  const captureScreenSnapshotRef = useRef(captureScreenSnapshot);
  captureScreenSnapshotRef.current = captureScreenSnapshot;

  const liveAutoCaptureTriggerRef = useRef(
    createLiveAutoScreenCaptureTrigger({
      isEnabled: () => voiceRef.current.autoScreenCapture !== false,
      isLiveConnected: () => controllerRef.current?.getSnapshot().liveConnected === true,
      captureForLive: () => captureScreenSnapshotRef.current({ auto: true }),
    }),
  );

  const sendText = useCallback(
    async (
      text: string,
      options?: { skipAutoSpeak?: boolean; attachments?: JarvisPendingAttachment[] },
    ): Promise<{ ok: boolean; reply?: string; message?: string }> => {
      const jarvisApi = typeof window !== 'undefined' ? window.mmg?.jarvis : undefined;
      if (!jarvisApi) return { ok: false, message: 'Jarvis bridge unavailable.' };
      const spoken = text.trim();
      const pendingList = options?.attachments ?? [];
      const hasAttachment = pendingList.length > 0 || Boolean(pendingSnapshotRef.current);
      if ((!spoken && !hasAttachment) || sendingRef.current) {
        return { ok: false, message: 'Busy or empty message.' };
      }
      const effectiveText = spoken || JARVIS_DEFAULT_ATTACHMENT_PROMPT;
      setSending(true);
      sendingRef.current = true;
      setStreamText('');
      setToolActivity('');
      const localId = `ui-${Date.now().toString(36)}`;
      turnIdRef.current = '';
      navigatedTurnIdRef.current = '';
      if (pendingList.length > 0) {
        rememberJarvisAttachmentPreviews(threadIdRef.current, pendingList);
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
          id: `local-user-${localId}`,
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
        const result = (await jarvisApi.send({
          threadId: threadIdRef.current,
          text: spoken,
          mode: modeRef.current,
          screenContext: activeScreenRef.current,
          autoNavigate: voiceRef.current.autoNavigate !== false,
          ...(attachedSnapshot ? { imageDataUrl: attachedSnapshot.dataUrl } : {}),
          ...(pendingList.length > 0
            ? { attachments: toJarvisAttachmentPayloads(pendingList) }
            : {}),
        })) as {
          ok?: boolean;
          message?: string;
          threadId?: string;
          turnId?: string;
          reply?: string;
          navigateTo?: string;
          browserUrl?: string;
        };
        if (result.turnId) turnIdRef.current = result.turnId;
        if (!result.ok) {
          const msg = result.message ?? 'Jarvis could not reply.';
          flashStatus(msg, 'error');
          setStreamText('');
          return { ok: false, message: msg };
        }
        if (result.threadId) {
          if (pendingList.length > 0) {
            rememberJarvisAttachmentPreviews(result.threadId, pendingList);
          }
          await refresh(result.threadId);
          setStreamText('');
          if (
            !options?.skipAutoSpeak &&
            voiceRef.current.autoSpeak &&
            !controllerRef.current?.getSnapshot().liveConnected &&
            result.reply
          ) {
            setPlaybackError(null);
            if (voiceRef.current.ttsProvider === 'browser') {
              setPreviewSpeaking(true);
              void speakJarvis(
                result.reply,
                voiceRef.current.browserVoiceName,
                voiceRef.current.speechRate,
              ).finally(() => setPreviewSpeaking(false));
            } else {
              void speakJarvisOpenAi(result.reply, {
                voice: activePersonaVoiceRef.current || voiceRef.current.voice,
                speed: voiceRef.current.speechRate,
                onStart: () => setPreviewSpeaking(true),
                onEnd: () => setPreviewSpeaking(false),
                onError: (message) => {
                  setPreviewSpeaking(false);
                  setPlaybackError(message);
                  flashStatus(message, 'warning');
                },
              });
            }
          }
          if (
            result.navigateTo &&
            (!result.turnId || navigatedTurnIdRef.current !== result.turnId)
          ) {
            if (result.turnId) navigatedTurnIdRef.current = result.turnId;
            navigate(result.navigateTo);
          }
          if (
            result.browserUrl &&
            (!result.turnId || browserTurnIdRef.current !== result.turnId)
          ) {
            if (result.turnId) browserTurnIdRef.current = result.turnId;
            openBrowserUrlRef.current(result.browserUrl, { navigateToJarvis: true });
          }
        }
        return { ok: true, reply: result.reply };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        flashStatus(msg, 'error');
        return { ok: false, message: msg };
      } finally {
        setSending(false);
        sendingRef.current = false;
        turnIdRef.current = '';
      }
    },
    [navigate, refresh],
  );

  const sendTextRef = useRef(sendText);
  sendTextRef.current = sendText;

  const openBrowserUrl = useCallback(
    (rawUrl: string, options?: { navigateToJarvis?: boolean }): boolean => {
      const checked = normaliseJarvisBrowserUrl(rawUrl);
      if (!checked.ok) {
        flashStatus(checked.message, 'warning');
        return false;
      }
      setBrowserUrl(checked.url);
      setBrowserOpen(true);
      if (options?.navigateToJarvis && activeScreenRef.current.pathname !== '/jarvis') {
        navigate('/jarvis');
      }
      return true;
    },
    [navigate],
  );
  const openBrowserUrlRef = useRef(openBrowserUrl);
  openBrowserUrlRef.current = openBrowserUrl;

  const toggleBrowser = useCallback(() => {
    setBrowserOpen((prev) => !prev);
  }, []);

  const closeBrowser = useCallback(() => {
    setBrowserOpen(false);
  }, []);

  const cancelTurn = useCallback(async () => {
    const jarvisApi = typeof window !== 'undefined' ? window.mmg?.jarvis : undefined;
    if (!jarvisApi) return;
    await jarvisApi.cancel();
  }, []);

  const initialVoiceSnap = createInitialJarvisVoiceSnapshot(initialVoice ?? DEFAULT_JARVIS_VOICE);
  /** Coarse snapshot — updates only on phase/flags/status (not audioLevel/interim). */
  const [coarseVoiceSnap, setCoarseVoiceSnap] = useState<JarvisVoiceSnapshot>(() => initialVoiceSnap);
  /** Full metered snapshot for HUD / JarvisPage / voice controls. */
  const [meterVoiceSnap, setMeterVoiceSnap] = useState<JarvisVoiceSnapshot>(() => initialVoiceSnap);

  const controllerFactoryRef = useRef(controllerFactory);
  controllerFactoryRef.current = controllerFactory;

  useEffect(() => {
    const deps: JarvisVoiceControllerDeps = {
      transcribe: (input) =>
        (window.mmg?.jarvis?.voiceTranscribe(input) ??
          Promise.resolve({ ok: false, message: 'Jarvis bridge unavailable.' })) as Promise<{
          ok?: boolean;
          text?: string;
          message?: string;
        }>,
      sendTurn: (text) => sendTextRef.current(text, { skipAutoSpeak: true }),
      sendTurnStreaming: async (text, onDelta, onStreamDone) => {
        streamDeltaSinkRef.current = onDelta;
        streamDoneSinkRef.current = onStreamDone ?? null;
        try {
          return await sendTextRef.current(text, { skipAutoSpeak: true });
        } finally {
          if (streamDeltaSinkRef.current === onDelta) {
            streamDeltaSinkRef.current = null;
          }
          if (streamDoneSinkRef.current === (onStreamDone ?? null)) {
            streamDoneSinkRef.current = null;
          }
        }
      },
      cancelTurn: async () => {
        await window.mmg?.jarvis?.cancel();
      },
      getLiveConnectContext: () => ({
        threadId: threadIdRef.current || undefined,
        mode: modeRef.current,
      }),
      getActiveVoiceOverride: () => activePersonaVoiceRef.current || undefined,
      onNavigate: (route) => {
        const [pathname, search = ''] = route.split('?');
        const screen = describeBccScreen(pathname || '/', search ? `?${search}` : '');
        flashStatus(`Opening ${screen.label}…`, 'info');
        navigate(route);
      },
      onOpenBrowser: (url) => {
        if (openBrowserUrlRef.current(url, { navigateToJarvis: true })) {
          flashStatus('Opening web page in Jarvis browser…', 'info');
        }
      },
      speak: (text, settings) => {
        if (settings.ttsProvider === 'browser') {
          return speakJarvis(text, settings.browserVoiceName, settings.speechRate);
        }
        return new Promise<void>((resolve, reject) => {
          let ttsError: string | null = null;
          void speakJarvisOpenAi(text, {
            voice: activePersonaVoiceRef.current || settings.voice,
            speed: settings.speechRate,
            onError: (message) => {
              ttsError = message;
            },
          }).then(
            () => {
              if (ttsError) reject(new Error(ttsError));
              else resolve();
            },
            reject,
          );
        });
      },
      onLiveUserInterim: (text) => {
        liveAutoCaptureTriggerRef.current.onTranscript(text);
      },
      onLiveUser: (text) => {
        liveAutoCaptureTriggerRef.current.onTranscript(text);
        if (voiceRef.current.autoNavigate !== false) {
          const inferred = inferAutoNavigationRoute(text);
          const currentRoute = `${activeScreenRef.current.pathname}${activeScreenRef.current.search ?? ''}`;
          if (inferred && inferred.route !== currentRoute) {
            flashStatus(`Opening ${inferred.label}…`, 'info');
            navigate(inferred.route);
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
        if (threadIdRef.current) {
          void window.mmg?.jarvis?.voiceAppend({
            threadId: threadIdRef.current,
            role: 'user',
            text,
          });
        }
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
        if (threadIdRef.current) {
          void window.mmg?.jarvis?.voiceAppend({
            threadId: threadIdRef.current,
            role: 'assistant',
            text,
          });
        }
      },
      onError: (message) => flashStatus(message, 'warning'),
    };

    const controller = controllerFactoryRef.current
      ? controllerFactoryRef.current(voiceRef.current, deps)
      : new JarvisVoiceController(voiceRef.current, deps);
    controllerRef.current = controller;
    registerDesktopJarvisAnnounceController(controller);
    const unsub = controller.subscribe((snap) => {
      setMeterVoiceSnap(snap);
      setCoarseVoiceSnap((prev) => (jarvisVoiceCoarseChanged(prev, snap) ? snap : prev));
    });
    controller.setSettings(voiceRef.current);
    const boot = controller.getSnapshot();
    setMeterVoiceSnap(boot);
    setCoarseVoiceSnap(boot);
    return () => {
      unsub();
      registerDesktopJarvisAnnounceController(null);
      controller.dispose();
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
      stopSpeaking();
    };
  }, []);

  useEffect(() => {
    controllerRef.current?.setSettings(voice);
  }, [voice]);

  // Caps Lock hold + toggle/lock (WhisperFlow): focused key events + optional Windows background watch.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const toggled =
        typeof event.getModifierState === 'function'
          ? event.getModifierState('CapsLock')
          : undefined;
      if (isCapsLockHoldKeyEvent(event)) {
        controllerRef.current?.setCapsLockState({
          held: event.type === 'keydown',
          ...(toggled !== undefined ? { toggled } : {}),
        });
      } else if (toggled !== undefined) {
        controllerRef.current?.setCapsLockState({ toggled });
      }
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
    };
  }, []);

  const capsWatchWanted =
    voice.pauseWhileCapsLock !== false &&
    isJarvisVoiceSessionActive(coarseVoiceSnap, previewSpeaking);
  const capsGateMode = voice.capsLockGateMode ?? 'hold_or_toggle';

  useEffect(() => {
    const jarvisApi = typeof window !== 'undefined' ? window.mmg?.jarvis : undefined;
    if (!jarvisApi?.capsLockWatch) return;
    let cancelled = false;
    void jarvisApi
      .capsLockWatch({ enabled: capsWatchWanted, gateMode: capsGateMode })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      void jarvisApi.capsLockWatch?.({ enabled: false }).catch(() => undefined);
      void cancelled;
    };
  }, [capsWatchWanted, capsGateMode]);

  useEffect(() => {
    const jarvisApi = typeof window !== 'undefined' ? window.mmg?.jarvis : undefined;
    if (!jarvisApi?.onCapsLockHeld) return;
    return jarvisApi.onCapsLockHeld((payload) => {
      controllerRef.current?.setCapsLockState({
        held: Boolean(payload?.held),
        ...(typeof payload?.toggled === 'boolean' ? { toggled: payload.toggled } : {}),
        ...(typeof payload?.dictationAppActive === 'boolean'
          ? { dictationAppActive: payload.dictationAppActive }
          : {}),
      });
    });
  }, []);

  useEffect(() => {
    if (!coarseVoiceSnap.capsLockPaused) return;
    if (coarseVoiceSnap.statusText !== JARVIS_CAPS_LOCK_PAUSE_STATUS) return;
    flashStatus(JARVIS_CAPS_LOCK_PAUSE_STATUS, 'info');
  }, [coarseVoiceSnap.capsLockPaused, coarseVoiceSnap.statusText]);

  // Hydrate Jarvis status & active thread on boot and whenever the open library changes.
  useEffect(() => {
    const jarvisApi = typeof window !== 'undefined' ? window.mmg?.jarvis : undefined;
    if (!jarvisApi) return;
    let cancelled = false;
    void (async () => {
      const status = (await jarvisApi.status()) as {
        ok?: boolean;
        model?: string;
        aiEnabled?: boolean;
        message?: string;
      };
      if (cancelled) return;
      if (!status.ok) {
        setStatusLine(status.message ?? 'Open a library first.');
        setModelLabel('');
        setThreadId('');
        threadIdRef.current = '';
        setThreads([]);
        setMessages([]);
        return;
      }
      setStatusLine('');
      setModelLabel(
        status.aiEnabled
          ? status.model
            ? `Model: ${status.model}`
            : 'AI on — configure model in Settings'
          : 'AI offline — enable in Settings → AI',
      );
      await refresh();
    })();
    return () => {
      cancelled = true;
    };
  }, [libraryRoot, refresh]);

  // Global delta & navigation listener — works regardless of which BCC tab is open.
  useEffect(() => {
    const jarvisApi = typeof window !== 'undefined' ? window.mmg?.jarvis : undefined;
    if (!jarvisApi?.onDelta) return;
    const unsub = jarvisApi.onDelta((payload) => {
      if (payload.threadId && threadIdRef.current && payload.threadId !== threadIdRef.current) return;
      if (turnIdRef.current && payload.turnId && payload.turnId !== turnIdRef.current) return;
      if (payload.kind === 'delta') {
        setToolActivity('');
        const chunk = payload.content ?? '';
        setStreamText((prev) => prev + chunk);
        if (chunk) streamDeltaSinkRef.current?.(chunk);
      } else if (payload.kind === 'tool') {
        const note = (payload.content ?? '').trim();
        if (note && !note.startsWith('[')) {
          setToolActivity(note);
        } else if (note) {
          setToolActivity('Thinking…');
        }
      } else if (payload.kind === 'navigate' && payload.navigateTo) {
        if (payload.turnId) navigatedTurnIdRef.current = payload.turnId;
        const targetLabel = (payload.content ?? '').trim();
        flashStatus(targetLabel ? `Opening ${targetLabel}…` : 'Navigating…', 'info');
        navigate(payload.navigateTo);
      } else if (payload.kind === 'browser' && payload.browserUrl) {
        if (payload.turnId) browserTurnIdRef.current = payload.turnId;
        if (openBrowserUrlRef.current(payload.browserUrl, { navigateToJarvis: true })) {
          flashStatus('Opening web page in Jarvis browser…', 'info');
        }
      } else if (payload.kind === 'done' || payload.kind === 'error') {
        setToolActivity('');
        if (payload.kind === 'done') {
          streamDoneSinkRef.current?.();
        }
      }
      if (
        payload.kind === 'done' &&
        payload.navigateTo &&
        (!payload.turnId || navigatedTurnIdRef.current !== payload.turnId)
      ) {
        if (payload.turnId) navigatedTurnIdRef.current = payload.turnId;
        flashStatus('Opening requested view…', 'info');
        navigate(payload.navigateTo);
      }
      if (
        payload.kind === 'done' &&
        payload.browserUrl &&
        (!payload.turnId || browserTurnIdRef.current !== payload.turnId)
      ) {
        if (payload.turnId) browserTurnIdRef.current = payload.turnId;
        openBrowserUrlRef.current(payload.browserUrl, { navigateToJarvis: true });
      }
    });
    return unsub;
  }, [navigate]);

  // Hydrate persisted voice settings, Jarvis model options, and OS voice list once at root.
  useEffect(() => {
    let cancelled = false;
    if (typeof window !== 'undefined' && window.mmg?.settings?.get) {
      void window.mmg.settings
        .get()
        .then((settings) => {
          if (cancelled) return;
          setVoice(normaliseJarvisVoice(settings.jarvisVoice));
          const explicit = String(settings.jarvisModel ?? '').trim();
          const conns = Array.isArray(settings.aiConnections) ? settings.aiConnections : [];
          const targetConn =
            (settings.jarvisConnectionId
              ? conns.find((c) => c.id === settings.jarvisConnectionId)
              : undefined) ??
            conns.find((c) => c.id === settings.aiActiveConnectionId) ??
            conns[0];
          const defaultModel = String(targetConn?.model || settings.aiModel || '').trim();
          setJarvisModelState(explicit);
          setJarvisDefaultModel(defaultModel);
          const seed = new Set<string>();
          if (defaultModel) seed.add(defaultModel);
          if (explicit) seed.add(explicit);
          for (const c of conns) {
            if (c.model?.trim()) seed.add(c.model.trim());
          }
          setJarvisModelOptions([...seed]);

          if (targetConn?.baseUrl && window.mmg?.ai?.listModels) {
            void window.mmg.ai
              .listModels({ baseUrl: targetConn.baseUrl, apiKey: targetConn.apiKey })
              .then((res) => {
                if (cancelled || !res.ok || !Array.isArray(res.models)) return;
                const merged = new Set<string>(seed);
                for (const id of res.models) {
                  if (isChatCapableModelId(id)) merged.add(id.trim());
                }
                setJarvisModelOptions([...merged]);
              })
              .catch(() => undefined);
          }
        })
        .catch(() => undefined);
    }
    if (typeof window !== 'undefined' && window.mmg?.jarvis?.listModels) {
      void window.mmg.jarvis
        .listModels()
        .then((raw) => {
          if (cancelled) return;
          const res = raw as JarvisModelsCatalogResponse;
          if (!res?.ok) return;
          if (res.activeConnectionId !== undefined) setJarvisConnectionId(res.activeConnectionId ?? null);
          if (typeof res.activeModel === 'string' && res.activeModel.trim()) {
            setJarvisModelState(res.activeModel.trim());
            setModelLabel(`Model: ${res.activeModel.trim()}`);
          }
          if (Array.isArray(res.connections)) {
            setJarvisConnections(res.connections);
            const activeConn = res.connections.find((c) => c.id === res.activeConnectionId) ?? res.connections[0];
            if (activeConn?.defaultModel) setJarvisDefaultModel(activeConn.defaultModel);
            const flat = new Set<string>();
            for (const c of res.connections) {
              for (const m of c.models) flat.add(m);
            }
            if (flat.size > 0) setJarvisModelOptions([...flat]);
          }
          if (Array.isArray(res.realtimeModels) && res.realtimeModels.length > 0) {
            setJarvisRealtimeModels(res.realtimeModels);
          }
          if (res.activeRealtimeModel || res.activeVoice) {
            setVoice((prev) =>
              normaliseJarvisVoice({
                ...prev,
                ...(res.activeRealtimeModel ? { realtimeModel: res.activeRealtimeModel } : {}),
                ...(res.activeVoice ? { voice: res.activeVoice } : {}),
              }),
            );
          }
        })
        .catch(() => undefined);
    }
    const refreshVoices = () => setSystemVoices(listSystemVoices());
    refreshVoices();
    if (typeof window !== 'undefined') {
      window.speechSynthesis?.addEventListener('voiceschanged', refreshVoices);
    }
    return () => {
      cancelled = true;
      if (typeof window !== 'undefined') {
        window.speechSynthesis?.removeEventListener('voiceschanged', refreshVoices);
      }
    };
  }, []);

  const setJarvisModel = useCallback((nextModel: string) => {
    const cleaned = nextModel.trim();
    setJarvisModelState(cleaned);
    setModelLabel(cleaned ? `Model: ${cleaned}` : jarvisDefaultModel ? `Model: ${jarvisDefaultModel}` : '');
    const persist = window.mmg?.jarvis?.setModel
      ? window.mmg.jarvis.setModel({ model: cleaned })
      : window.mmg?.settings?.set({ jarvisModel: cleaned });
    void Promise.resolve(persist).catch((err: unknown) => {
      flashStatus(err instanceof Error ? err.message : 'Could not save Jarvis model.', 'warning');
    });
  }, [jarvisDefaultModel]);

  const selectJarvisChatModel = useCallback((connectionId: string | null, nextModel: string) => {
    const cleaned = nextModel.trim();
    setJarvisConnectionId(connectionId);
    setJarvisModelState(cleaned);
    setModelLabel(cleaned ? `Model: ${cleaned}` : jarvisDefaultModel ? `Model: ${jarvisDefaultModel}` : '');
    const persist = window.mmg?.jarvis?.setModel
      ? window.mmg.jarvis.setModel({ connectionId, model: cleaned })
      : window.mmg?.settings?.set({ jarvisConnectionId: connectionId, jarvisModel: cleaned });
    void Promise.resolve(persist).catch((err: unknown) => {
      flashStatus(err instanceof Error ? err.message : 'Could not save Jarvis model.', 'warning');
    });
  }, [jarvisDefaultModel]);

  const patchVoice = useCallback((patch: Partial<JarvisVoiceSettings>) => {
    const prev = voiceRef.current;
    const next = normaliseJarvisVoice({ ...prev, ...patch });
    setVoice(next);
    voiceRef.current = next;
    const liveNeedsReconnect =
      controllerRef.current?.getSnapshot().liveConnected === true &&
      (next.realtimeModel !== prev.realtimeModel || next.voice !== prev.voice);
    const persist =
      window.mmg?.jarvis && (patch.realtimeModel !== undefined || patch.voice !== undefined)
        ? Promise.all([
            window.mmg.jarvis.setModel({
              ...(patch.realtimeModel !== undefined ? { realtimeModel: next.realtimeModel } : {}),
              ...(patch.voice !== undefined ? { voice: next.voice } : {}),
            }),
            window.mmg?.settings?.set ? window.mmg.settings.set({ jarvisVoice: next }) : Promise.resolve(),
          ])
        : window.mmg?.settings?.set({ jarvisVoice: next });
    void Promise.resolve(persist)
      .then(() => {
        if (liveNeedsReconnect && controllerRef.current) {
          flashStatus(`Reconnecting Live (${next.realtimeModel})…`, 'info');
          controllerRef.current.stopAll();
          window.setTimeout(() => {
            controllerRef.current?.primaryClick();
          }, 150);
        }
      })
      .catch((err: unknown) => {
        flashStatus(err instanceof Error ? err.message : 'Could not save voice settings.', 'warning');
      });
  }, []);

  const selectInteractionMode = useCallback((nextMode: JarvisVoiceInteractionMode) => {
    const next = applyJarvisInteractionMode(voiceRef.current, nextMode);
    setVoice(next);
    voiceRef.current = next;
    void window.mmg?.settings?.set({ jarvisVoice: next }).catch((err: unknown) => {
      flashStatus(err instanceof Error ? err.message : 'Could not save voice mode.', 'warning');
    });
  }, []);

  const previewVoice = useCallback(() => {
    setPlaybackError(null);
    const currentVoice = voiceRef.current;
    if (currentVoice.duplex === 'half' && currentVoice.ttsProvider === 'browser') {
      stopSpeaking();
      setPreviewSpeaking(true);
      void speakJarvis(
        'Systems online. Jarvis voice is ready.',
        currentVoice.browserVoiceName,
        currentVoice.speechRate,
      ).finally(() => setPreviewSpeaking(false));
      return;
    }
    void speakJarvisOpenAi('Systems online. Jarvis voice is ready.', {
      voice: activePersonaVoiceRef.current || currentVoice.voice,
      speed: currentVoice.speechRate,
      onStart: () => setPreviewSpeaking(true),
      onEnd: () => setPreviewSpeaking(false),
      onError: (message) => {
        setPreviewSpeaking(false);
        setPlaybackError(message);
        flashStatus(message, 'warning');
      },
    });
  }, []);

  const primaryClick = useCallback(() => {
    setPlaybackError(null);
    controllerRef.current?.primaryClick();
  }, []);

  const pushStart = useCallback(() => {
    setPlaybackError(null);
    controllerRef.current?.pushStart();
  }, []);

  const pushEnd = useCallback(() => {
    controllerRef.current?.pushEnd();
  }, []);

  const cancelCapture = useCallback(() => {
    setPlaybackError(null);
    controllerRef.current?.cancelCapture();
  }, []);

  const interrupt = useCallback(() => {
    setPlaybackError(null);
    if (previewSpeaking) {
      stopSpeaking();
      setPreviewSpeaking(false);
    }
    controllerRef.current?.interrupt();
  }, [previewSpeaking]);

  const toggleLiveMicMute = useCallback(() => {
    controllerRef.current?.toggleLiveMicMute();
  }, []);

  const stopAll = useCallback(() => {
    setPlaybackError(null);
    stopSpeaking();
    setPreviewSpeaking(false);
    controllerRef.current?.stopAll();
  }, []);

  const isVoiceActive = isJarvisVoiceSessionActive(coarseVoiceSnap, previewSpeaking);

  const summonJarvis = useCallback(() => {
    setPlaybackError(null);
    const snap = controllerRef.current?.getSnapshot();
    if (snap && isJarvisVoiceSessionActive(snap, previewSpeaking)) {
      stopAll();
      return;
    }
    if (!threadIdRef.current) {
      void refresh().then(() => {
        if (!threadIdRef.current) {
          navigate('/jarvis');
          return;
        }
        controllerRef.current?.primaryClick();
      });
      return;
    }
    controllerRef.current?.primaryClick();
  }, [navigate, previewSpeaking, refresh, stopAll]);

  const latestReplySnippet = useMemo(
    () => buildReplySnippet(streamText, messages),
    [streamText, messages],
  );

  const value = useMemo<JarvisGlobalContextValue>(
    () => ({
      threads,
      threadId,
      messages,
      mode,
      setMode,
      sending,
      streamText,
      toolActivity,
      statusLine,
      modelLabel,
      jarvisConnectionId,
      jarvisModel,
      jarvisDefaultModel,
      jarvisModelOptions,
      jarvisConnections,
      jarvisRealtimeModels,
      setJarvisModel,
      selectJarvisChatModel,
      voice,
      voiceSnap: coarseVoiceSnap,
      isVoiceActive,
      previewSpeaking,
      playbackError,
      setPlaybackError,
      systemVoices,
      personas,
      activePersonaId,
      activeScreen,
      pendingSnapshot,
      captureScreenSnapshot,
      clearScreenSnapshot,
      latestReplySnippet,
      refresh,
      createThread,
      renameThread,
      deleteThread,
      switchPersona,
      updatePersonaState,
      sendText,
      cancelTurn,
      patchVoice,
      selectInteractionMode,
      previewVoice,
      primaryClick,
      pushStart,
      pushEnd,
      cancelCapture,
      interrupt,
      toggleLiveMicMute,
      stopAll,
      summonJarvis,
      browserOpen,
      browserUrl,
      openBrowserUrl,
      toggleBrowser,
      closeBrowser,
    }),
    [
      threads,
      threadId,
      messages,
      mode,
      sending,
      streamText,
      toolActivity,
      statusLine,
      modelLabel,
      jarvisConnectionId,
      jarvisModel,
      jarvisDefaultModel,
      jarvisModelOptions,
      jarvisConnections,
      jarvisRealtimeModels,
      setJarvisModel,
      selectJarvisChatModel,
      voice,
      coarseVoiceSnap,
      isVoiceActive,
      previewSpeaking,
      playbackError,
      systemVoices,
      personas,
      activePersonaId,
      activeScreen,
      pendingSnapshot,
      captureScreenSnapshot,
      clearScreenSnapshot,
      latestReplySnippet,
      refresh,
      createThread,
      renameThread,
      deleteThread,
      switchPersona,
      updatePersonaState,
      sendText,
      cancelTurn,
      patchVoice,
      selectInteractionMode,
      previewVoice,
      primaryClick,
      pushStart,
      pushEnd,
      cancelCapture,
      interrupt,
      toggleLiveMicMute,
      stopAll,
      summonJarvis,
      browserOpen,
      browserUrl,
      openBrowserUrl,
      toggleBrowser,
      closeBrowser,
    ],
  );

  const shellChrome = useMemo<JarvisShellChrome>(
    () => ({
      isVoiceActive,
      voicePhase: coarseVoiceSnap.phase,
      pendingSnapshot,
      summonJarvis,
      captureScreenSnapshot,
    }),
    [
      isVoiceActive,
      coarseVoiceSnap.phase,
      pendingSnapshot,
      summonJarvis,
      captureScreenSnapshot,
    ],
  );

  return (
    <JarvisShellChromeContext.Provider value={shellChrome}>
      <JarvisGlobalContext.Provider value={value}>
        <JarvisVoiceMeterContext.Provider value={meterVoiceSnap}>
          {children}
        </JarvisVoiceMeterContext.Provider>
      </JarvisGlobalContext.Provider>
    </JarvisShellChromeContext.Provider>
  );
}

function mergeJarvisGlobalWithMeter(
  ctx: JarvisGlobalContextValue,
  meter: JarvisVoiceSnapshot | null,
): JarvisGlobalContextValue {
  if (!meter || meter === ctx.voiceSnap) return ctx;
  return { ...ctx, voiceSnap: meter };
}

export function useJarvisGlobal(): JarvisGlobalContextValue {
  const ctx = useContext(JarvisGlobalContext);
  const meter = useContext(JarvisVoiceMeterContext);
  if (!ctx) {
    throw new Error('useJarvisGlobal must be used inside <JarvisGlobalProvider>.');
  }
  return useMemo(() => mergeJarvisGlobalWithMeter(ctx, meter), [ctx, meter]);
}

export function useOptionalJarvisGlobal(): JarvisGlobalContextValue | null {
  const ctx = useContext(JarvisGlobalContext);
  const meter = useContext(JarvisVoiceMeterContext);
  return useMemo(
    () => (ctx ? mergeJarvisGlobalWithMeter(ctx, meter) : null),
    [ctx, meter],
  );
}

/** Full voice snapshot including audioLevel — for HUD / page meters only. */
export function useJarvisVoiceMeter(): JarvisVoiceSnapshot {
  const meter = useContext(JarvisVoiceMeterContext);
  const ctx = useContext(JarvisGlobalContext);
  const snap = meter ?? ctx?.voiceSnap ?? null;
  if (!snap) {
    throw new Error('useJarvisVoiceMeter must be used inside <JarvisGlobalProvider>.');
  }
  return snap;
}

/**
 * Coarse Jarvis chrome for AppShell / topbar. Subscribes only to
 * JarvisShellChromeContext — not global chat state or voice meter ticks.
 */
export function useOptionalJarvisShellChrome(): JarvisShellChrome | null {
  return useContext(JarvisShellChromeContext);
}
