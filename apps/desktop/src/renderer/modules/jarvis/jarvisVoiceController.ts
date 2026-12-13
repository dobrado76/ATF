/**
 * Deterministic voice interaction controller shared by Desktop Jarvis and Phone Jarvis.
 * Manages the two product interaction modes:
 * - handsfree: VAD silence-threshold turn loop -> transcribe -> send -> TTS reply -> auto-resume
 *   (mic capture stops during transcribing/thinking/speaking to prevent self-transcription echo;
 *    barge-in interrupts TTS and immediately resumes listening)
 * - live: full-duplex OpenAI Realtime WebRTC session with one-click start/stop, mute, and interrupt
 *   (when WebRTC is unavailable on Phone HTTP, honestly falls back to Hands-Free Whisper)
 */

import {
  JARVIS_CAPS_LOCK_PAUSE_STATUS,
  JARVIS_CAPS_LOCK_RELEASE_GRACE_MS,
  JARVIS_ECHO_RESUME_DELAY_MS,
  isCapsLockGateActive,
  isUsableJarvisTranscript,
  type JarvisVoiceInteractionMode,
  type JarvisVoiceSettings,
} from '@mmg/domain/jarvis/voice';
import { isBccPhoneShellHost } from '../../phone/phoneLocation';
import { nativeMicBridgeAvailable } from '../../phone/phoneNativeMic';
import {
  JarvisLiveSession,
  PHONE_LIVE_FALLBACK_STATUS,
  speakJarvis,
  speakJarvisOpenAi,
  startVoiceCapture,
  stopSpeaking,
  StreamingSpeechQueue,
  webRtcLiveAvailable,
  type LiveHandlers,
  type VoiceCaptureCallbacks,
  type VoiceCaptureHandle,
  type VoiceCaptureResult,
} from './jarvisVoiceSession';
import {
  JARVIS_NOTIFICATION_ANNOUNCE_SETTLE_MS,
  isJarvisFreeForNotificationAnnounce,
  isJarvisRawIdleForNotificationAnnounce,
} from './jarvisNotificationAnnounce';

export { JARVIS_CAPS_LOCK_PAUSE_STATUS };

function shouldFallbackLiveToHandsFree(): boolean {
  // Secure context (Desktop, or Phone shell loopback proxy) → real WebRTC Live.
  if (webRtcLiveAvailable()) return false;
  // Cleartext Phone HTTP / old shell: Hands-Free via native bridge. Desktop tests keep the Live mock path.
  return isBccPhoneShellHost() || nativeMicBridgeAvailable();
}

export type JarvisVoicePhase =
  | 'idle'
  | 'connecting'
  | 'live'
  | 'listening'
  | 'transcribing'
  | 'thinking'
  | 'speaking'
  | 'error';

export type JarvisVoiceSnapshot = {
  phase: JarvisVoicePhase;
  mode: JarvisVoiceInteractionMode;
  handsFreeActive: boolean;
  liveConnected: boolean;
  liveMicMuted: boolean;
  /** True while Caps Lock hold is pausing capture / Live mic (WhisperFlow coexistence). */
  capsLockPaused: boolean;
  audioLevel: number;
  interimTranscript: string;
  statusText: string;
  error: string | null;
};

export type JarvisLiveSessionLike = {
  connect: (
    handlers: LiveHandlers,
    options?: {
      autoSpeak?: boolean;
      threadId?: string;
      mode?: 'ask' | 'agent';
      minTranscriptChars?: number;
      autoNavigate?: boolean;
      initialMicMuted?: boolean;
    },
  ) => Promise<void>;
  disconnect: (notify?: boolean, reason?: string) => void;
  setMicMuted: (muted: boolean, options?: { cancelActiveResponse?: boolean }) => void;
  setSpeakerMuted: (muted: boolean) => void;
  setAutoNavigate?: (enabled: boolean) => void;
  interrupt: () => void;
  /** Live remote WebRTC output still playing — announce must refuse while true. */
  isRemoteSpeaking?: () => boolean;
  sendImage?: (dataUrl: string, note?: string) => boolean;
};

export type JarvisVoiceControllerDeps = {
  startCapture?: (settings: JarvisVoiceSettings, callbacks: VoiceCaptureCallbacks) => VoiceCaptureHandle;
  transcribe: (input: { audioBase64: string; mimeType: string }) => Promise<{ ok?: boolean; text?: string; message?: string }>;
  sendTurn: (text: string) => Promise<{ ok: boolean; reply?: string; message?: string }>;
  sendTurnStreaming?: (
    text: string,
    onDelta: (delta: string) => void,
    onStreamDone?: () => void,
  ) => Promise<{ ok: boolean; reply?: string; message?: string }>;
  cancelTurn?: () => Promise<void> | void;
  getLiveConnectContext?: () => { threadId?: string; mode?: 'ask' | 'agent' };
  getActiveVoiceOverride?: () => string | undefined;
  onNavigate?: (route: string) => void;
  onOpenBrowser?: (url: string) => void;
  speak?: (text: string, settings: JarvisVoiceSettings) => Promise<void>;
  stopSpeaking?: () => void;
  createLiveSession?: () => JarvisLiveSessionLike;
  onLiveUserInterim?: (text: string) => void;
  onLiveUser?: (text: string) => void;
  onLiveAssistantDelta?: (delta: string) => void;
  onLiveAssistant?: (text: string) => void;
  onError?: (message: string) => void;
  /** Cooldown after TTS ends before Hands-Free re-opens the mic (prevents acoustic echo tail). */
  echoResumeDelayMs?: number;
  /** Tail grace after Caps Lock disengages before re-opening the mic (prevents WhisperFlow tail leak). */
  capsLockReleaseGraceMs?: number;
};

function defaultSpeak(text: string, settings: JarvisVoiceSettings): Promise<void> {
  if (settings.ttsProvider === 'browser') {
    return speakJarvis(text, settings.browserVoiceName, settings.speechRate);
  }
  return new Promise<void>((resolve, reject) => {
    let ttsError: string | null = null;
    void speakJarvisOpenAi(text, {
      voice: settings.voice,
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
}

export function createInitialJarvisVoiceSnapshot(
  settings: JarvisVoiceSettings,
): JarvisVoiceSnapshot {
  return {
    phase: 'idle',
    mode: settings.interactionMode,
    handsFreeActive: false,
    liveConnected: false,
    liveMicMuted: false,
    capsLockPaused: false,
    audioLevel: 0,
    interimTranscript: '',
    statusText: '',
    error: null,
  };
}

/** True when a CapsLock key event should drive WhisperFlow pause (ignores key-repeat). */
export function isCapsLockHoldKeyEvent(
  event: Pick<KeyboardEvent, 'code' | 'key' | 'type' | 'repeat'>,
): boolean {
  const isCaps = event.code === 'CapsLock' || event.key === 'CapsLock';
  if (!isCaps) return false;
  if (event.type === 'keydown' && event.repeat) return false;
  return event.type === 'keydown' || event.type === 'keyup';
}

function isAudioLevelOnlyPatch(patch: Partial<JarvisVoiceSnapshot>): boolean {
  const keys = Object.keys(patch);
  return keys.length === 1 && keys[0] === 'audioLevel';
}

export class JarvisVoiceController {
  private settings: JarvisVoiceSettings;
  private readonly deps: JarvisVoiceControllerDeps;
  private readonly listeners = new Set<(snapshot: JarvisVoiceSnapshot) => void>();
  private snapshot: JarvisVoiceSnapshot;
  private captureHandle: VoiceCaptureHandle | null = null;
  private liveSession: JarvisLiveSessionLike | null = null;
  private echoTimer: ReturnType<typeof setTimeout> | null = null;
  /** Active Hands-Free streaming TTS queue (cancelled on barge-in / stop). */
  private speechQueue: StreamingSpeechQueue | null = null;
  private turnToken = 0;
  private disposed = false;
  /** Physical Caps Lock key currently held (independent of pause setting / session). */
  private capsLockHeld = false;
  /** Caps Lock toggle/lock state currently ON (independent of pause setting / session). */
  private capsLockToggled = false;
  /** External dictation app (e.g. Wispr Flow) actively capturing the Windows microphone. */
  private dictationAppActive = false;
  /** Tail grace timer after Caps Lock disengages before re-opening the mic. */
  private capsLockReleaseTimer: ReturnType<typeof setTimeout> | null = null;
  /** Live mic was muted by Caps Lock pause (restore unmute on release unless user muted). */
  private liveMicMutedByCapsLock = false;
  /** Status text to restore after Caps Lock pause when not restarting capture. */
  private statusBeforeCapsPause = '';
  /** Resume Hands-Free capture after Caps Lock release (or after mid-turn completes). */
  private pendingCapsResumeCapture = false;
  /** Batches VAD/Live meter ticks to one notification per animation frame. */
  private pendingAudioLevel: number | null = null;
  private audioLevelRaf: number | null = null;
  /** True while a proactive Owner-notification announcement is playing. */
  private announcing = false;
  /** Wall-clock when session last became raw-idle for announce; null while busy. */
  private announceIdleSinceMs: number | null = null;
  /** Fires once after settle so announcers drain without waiting on a poll. */
  private announceSettleTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(initialSettings: JarvisVoiceSettings, deps: JarvisVoiceControllerDeps) {
    this.settings = initialSettings;
    this.deps = deps;
    this.snapshot = createInitialJarvisVoiceSnapshot(initialSettings);
  }

  getSnapshot(): JarvisVoiceSnapshot {
    return this.snapshot;
  }

  /** Live remote WebRTC output still playing — announce must not duplex-collide. */
  isLiveRemoteSpeaking(): boolean {
    return this.liveSession?.isRemoteSpeaking?.() ?? false;
  }

  /** Ms since raw-idle for announce, or null while busy / not yet idle. */
  getMsSinceAnnounceIdle(): number | null {
    if (this.announceIdleSinceMs == null) return null;
    return Math.max(0, Date.now() - this.announceIdleSinceMs);
  }

  subscribe(listener: (snapshot: JarvisVoiceSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyListeners(): void {
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  private cancelAudioLevelRaf(): void {
    if (this.audioLevelRaf != null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.audioLevelRaf);
    }
    this.audioLevelRaf = null;
  }

  private flushPendingAudioLevel(): void {
    this.cancelAudioLevelRaf();
    if (this.pendingAudioLevel == null) return;
    const level = this.pendingAudioLevel;
    this.pendingAudioLevel = null;
    if (this.snapshot.audioLevel === level) return;
    this.snapshot = { ...this.snapshot, audioLevel: level };
    this.notifyListeners();
  }

  private emit(patch: Partial<JarvisVoiceSnapshot>): void {
    if (this.disposed) return;

    // High-frequency meter ticks: coalesce to rAF so subscribers are not flooded.
    if (isAudioLevelOnlyPatch(patch)) {
      const level = patch.audioLevel ?? 0;
      this.pendingAudioLevel = level;
      if (typeof requestAnimationFrame !== 'function') {
        this.flushPendingAudioLevel();
        return;
      }
      if (this.audioLevelRaf != null) return;
      this.audioLevelRaf = requestAnimationFrame(() => {
        this.audioLevelRaf = null;
        if (this.disposed) {
          this.pendingAudioLevel = null;
          return;
        }
        this.flushPendingAudioLevel();
      });
      return;
    }

    this.cancelAudioLevelRaf();
    const withLevel =
      this.pendingAudioLevel != null && patch.audioLevel === undefined
        ? { ...patch, audioLevel: this.pendingAudioLevel }
        : patch;
    this.pendingAudioLevel = null;
    this.snapshot = { ...this.snapshot, ...withLevel };
    this.refreshAnnounceIdleClock();
    this.notifyListeners();
  }

  private clearEchoTimer(): void {
    if (this.echoTimer !== null) {
      clearTimeout(this.echoTimer);
      this.echoTimer = null;
    }
  }

  private clearCapsLockReleaseTimer(): void {
    if (this.capsLockReleaseTimer !== null) {
      clearTimeout(this.capsLockReleaseTimer);
      this.capsLockReleaseTimer = null;
    }
  }

  private clearAnnounceSettleTimer(): void {
    if (this.announceSettleTimer !== null) {
      clearTimeout(this.announceSettleTimer);
      this.announceSettleTimer = null;
    }
  }

  /**
   * Track raw-idle periods for notification announce settle debounce.
   * When idle begins, schedule one re-notify after settle so the announcer drains promptly.
   */
  private refreshAnnounceIdleClock(): void {
    const rawIdle = isJarvisRawIdleForNotificationAnnounce(this.snapshot, {
      announcing: this.announcing,
      liveRemoteSpeaking: this.isLiveRemoteSpeaking(),
    });
    if (!rawIdle) {
      this.announceIdleSinceMs = null;
      this.clearAnnounceSettleTimer();
      return;
    }
    if (this.announceIdleSinceMs != null) return;

    this.announceIdleSinceMs = Date.now();
    const settleMs = JARVIS_NOTIFICATION_ANNOUNCE_SETTLE_MS;
    if (settleMs <= 0 || this.announceSettleTimer !== null) return;
    this.announceSettleTimer = setTimeout(() => {
      this.announceSettleTimer = null;
      if (this.disposed) return;
      const since = this.getMsSinceAnnounceIdle();
      if (since != null && since >= JARVIS_NOTIFICATION_ANNOUNCE_SETTLE_MS) {
        this.notifyListeners();
      }
    }, settleMs);
  }

  setSettings(next: JarvisVoiceSettings): void {
    if (this.disposed) return;
    const prevMode = this.settings.interactionMode;
    this.settings = next;

    if (this.liveSession && this.snapshot.liveConnected) {
      this.liveSession.setSpeakerMuted(!next.autoSpeak);
      this.liveSession.setAutoNavigate?.(next.autoNavigate !== false);
    }

    if (prevMode !== next.interactionMode) {
      // Cleanly tear down any active session belonging to the previous mode
      this.stopAll();
    }
    this.emit({ mode: next.interactionMode });
    this.applyCapsLockPauseState();
  }

  /**
   * WhisperFlow / Caps Lock gate: pause Hands-Free capture and hard-mute Live mic
   * while Caps Lock hold/toggle or an external dictation app (Wispr Flow) is active.
   * Idempotent; respects `pauseWhileCapsLock`. Does not synthesize Caps Lock key events.
   */
  setCapsLockState(state: {
    held?: boolean;
    toggled?: boolean;
    dictationAppActive?: boolean;
  }): void {
    if (this.disposed) return;
    if (state.held !== undefined) this.capsLockHeld = Boolean(state.held);
    if (state.toggled !== undefined) this.capsLockToggled = Boolean(state.toggled);
    if (state.dictationAppActive !== undefined) {
      this.dictationAppActive = Boolean(state.dictationAppActive);
    }
    this.applyCapsLockPauseState();
  }

  /**
   * WhisperFlow-style Caps Lock hold: pause Hands-Free capture / Live mic while held.
   * Idempotent; respects `pauseWhileCapsLock`. Does not synthesize Caps Lock key events.
   */
  setCapsLockHeld(held: boolean): void {
    this.setCapsLockState({ held });
  }

  /** Current Caps Lock physical hold (for Desktop watch wiring / tests). */
  isCapsLockHeld(): boolean {
    return this.capsLockHeld;
  }

  /** Current Caps Lock toggle/lock state (for Desktop watch wiring / tests). */
  isCapsLockToggled(): boolean {
    return this.capsLockToggled;
  }

  /** Current external dictation mic-capture state (for Desktop watch wiring / tests). */
  isDictationAppActive(): boolean {
    return this.dictationAppActive;
  }

  /** Primary button click handler (Hands-Free and Live). */
  primaryClick(): void {
    if (this.disposed) return;
    const mode = this.settings.interactionMode;

    if (mode === 'live') {
      if (
        this.snapshot.liveConnected ||
        this.snapshot.phase === 'connecting' ||
        this.snapshot.handsFreeActive ||
        this.snapshot.phase !== 'idle'
      ) {
        this.stopAll();
      } else {
        this.startLive();
      }
      return;
    }

    // Hands-Free
    if (this.snapshot.handsFreeActive || this.snapshot.phase !== 'idle') {
      this.stopAll();
    } else {
      this.emit({ handsFreeActive: true, error: null });
      this.startCapture();
    }
  }

  /**
   * Legacy Push-to-Talk press — no-op after Click/Push removal.
   * Kept so older callers compile until props are cleaned up.
   */
  pushStart(): void {
    /* removed: Click / Push modes */
  }

  /**
   * Legacy Push-to-Talk release — no-op after Click/Push removal.
   */
  pushEnd(): void {
    /* removed: Click / Push modes */
  }

  /** Interrupt active TTS/response. In Hands-Free this acts as barge-in and resumes listening. */
  interrupt(): void {
    if (this.disposed) return;
    if (this.settings.interactionMode === 'live' && this.liveSession && this.snapshot.liveConnected) {
      this.liveSession.interrupt();
      this.emit({ phase: 'live', statusText: 'Live — speak anytime.' });
      return;
    }
    if (this.shouldAutoResumeHandsFree()) {
      this.turnToken += 1;
      this.clearEchoTimer();
      this.callStopSpeaking();
      this.startCapture();
      return;
    }
    this.stopAll();
  }

  /** Cancel an in-progress capture without submitting. */
  cancelCapture(): void {
    if (this.disposed) return;
    this.stopAll();
  }

  /**
   * Drop a sticky error banner (e.g. after Phone recovers from a dead cached thread)
   * without tearing down an active listening/live session.
   */
  clearError(): void {
    if (this.disposed) return;
    if (!this.snapshot.error && this.snapshot.phase !== 'error') return;
    this.emit({
      phase: this.snapshot.phase === 'error' ? 'idle' : this.snapshot.phase,
      error: null,
      statusText: this.snapshot.phase === 'error' ? '' : this.snapshot.statusText,
    });
  }

  /** Inject a BCC screen snapshot directly into an active OpenAI Live session if connected. */
  sendLiveImage(dataUrl: string, note?: string): boolean {
    if (this.disposed || !this.liveSession || !this.snapshot.liveConnected) return false;
    return this.liveSession.sendImage?.(dataUrl, note) ?? false;
  }

  toggleLiveMicMute(): void {
    if (this.disposed || !this.snapshot.liveConnected || !this.liveSession) return;
    // Manual mute/unmute owns the mic; Caps Lock should not auto-unmute afterward.
    this.liveMicMutedByCapsLock = false;
    const nextMuted = !this.snapshot.liveMicMuted;
    this.liveSession.setMicMuted(nextMuted);
    this.emit({
      liveMicMuted: nextMuted,
      statusText: this.snapshot.capsLockPaused
        ? JARVIS_CAPS_LOCK_PAUSE_STATUS
        : nextMuted
          ? 'Microphone muted'
          : 'Live — speak anytime.',
    });
  }

  /**
   * Speak a short Owner status line when Live / Hands-Free is free and settled.
   * Never barges into owner speech, mid-reply, or Live remote audio. Returns false when busy.
   */
  async speakAnnouncement(text: string): Promise<boolean> {
    if (this.disposed || this.announcing) return false;
    const liveRemoteSpeaking = this.isLiveRemoteSpeaking();
    // Settle debounce is enforced by the announcer before drain; here refuse barge only.
    if (
      !isJarvisFreeForNotificationAnnounce(this.snapshot, {
        announcing: false,
        liveRemoteSpeaking,
        settleMs: 0,
      })
    ) {
      return false;
    }
    const clean = text.trim();
    if (!clean) return false;

    const resumeLive = Boolean(this.snapshot.liveConnected && this.liveSession);
    const resumeHF = Boolean(this.snapshot.handsFreeActive && !resumeLive);
    if (!resumeLive && !resumeHF) return false;

    const prevMuted = this.snapshot.liveMicMuted;
    this.announcing = true;
    this.announceIdleSinceMs = null;
    this.clearAnnounceSettleTimer();

    try {
      if (resumeLive && this.liveSession) {
        // Mute mic + Live speaker so OpenAI/browser TTS cannot duplex-collide with remote audio.
        this.liveSession.setMicMuted(true);
        this.liveSession.setSpeakerMuted(true);
        this.emit({
          liveMicMuted: true,
          phase: 'speaking',
          statusText: 'Status update…',
          interimTranscript: '',
          audioLevel: 0,
        });
      } else if (resumeHF) {
        if (this.captureHandle) {
          const handle = this.captureHandle;
          this.captureHandle = null;
          handle.stop(false);
        }
        this.emit({
          phase: 'speaking',
          statusText: 'Status update…',
          interimTranscript: '',
          audioLevel: 0,
        });
      }

      const speakFn = this.deps.speak ?? defaultSpeak;
      await speakFn(clean, this.settings);
      return true;
    } catch {
      return false;
    } finally {
      this.announcing = false;
      if (!this.disposed) {
        if (resumeLive && this.liveSession && this.snapshot.liveConnected) {
          const keepMuted = prevMuted || this.liveMicMutedByCapsLock;
          if (!keepMuted) this.liveSession.setMicMuted(false);
          this.liveSession.setSpeakerMuted(!this.settings.autoSpeak);
          this.emit({
            liveMicMuted: keepMuted,
            phase: 'live',
            statusText: keepMuted
              ? this.snapshot.capsLockPaused
                ? JARVIS_CAPS_LOCK_PAUSE_STATUS
                : 'Microphone muted'
              : 'Live — speak anytime.',
          });
        } else if (resumeHF && this.snapshot.handsFreeActive) {
          this.startCapture();
        }
      }
    }
  }

  /** Stop all active capture, playback, hands-free loops, and live sessions. */
  stopAll(): void {
    this.turnToken += 1;
    this.clearEchoTimer();
    this.clearCapsLockReleaseTimer();
    this.clearAnnounceSettleTimer();
    this.announceIdleSinceMs = null;
    this.announcing = false;
    this.liveMicMutedByCapsLock = false;
    this.statusBeforeCapsPause = '';
    this.pendingCapsResumeCapture = false;

    if (this.captureHandle) {
      const handle = this.captureHandle;
      this.captureHandle = null;
      handle.stop(false);
    }
    if (this.liveSession) {
      const session = this.liveSession;
      this.liveSession = null;
      session.disconnect(false);
    }
    this.callStopSpeaking();

    this.emit({
      phase: 'idle',
      handsFreeActive: false,
      liveConnected: false,
      liveMicMuted: false,
      capsLockPaused: false,
      audioLevel: 0,
      interimTranscript: '',
      statusText: '',
      error: null,
    });
  }

  /** Clean teardown on component unmount. Late async callbacks are ignored. */
  dispose(): void {
    this.stopAll();
    this.disposed = true;
    this.cancelAudioLevelRaf();
    this.pendingAudioLevel = null;
    this.listeners.clear();
  }

  /**
   * After Phone screen/WebView returns from a brief suspend, restart Hands-Free capture
   * while the session is still active. Stale MediaRecorder / native-mic handles are often
   * dead after suspend even if still referenced. Live sessions that stayed connected need
   * no restart; a fully dropped Live still requires Start voice.
   */
  resumeAfterVisibility(): void {
    if (this.disposed) return;
    if (this.snapshot.capsLockPaused) return;
    if (this.snapshot.liveConnected) return;
    if (!this.snapshot.handsFreeActive) return;
    const phase = this.snapshot.phase;
    if (phase !== 'listening' && phase !== 'live') return;
    this.startCapture();
  }

  private cancelSpeechQueue(): void {
    if (!this.speechQueue) return;
    this.speechQueue.cancel();
    this.speechQueue = null;
  }

  private callStopSpeaking(): void {
    this.cancelSpeechQueue();
    if (this.deps.stopSpeaking) {
      this.deps.stopSpeaking();
    } else {
      stopSpeaking();
    }
  }

  private shouldPauseForCapsLock(): boolean {
    if (this.settings.pauseWhileCapsLock === false) return false;
    const gateActive = isCapsLockGateActive(
      {
        held: this.capsLockHeld,
        toggled: this.capsLockToggled,
        dictationAppActive: this.dictationAppActive,
      },
      this.settings.capsLockGateMode,
    );
    if (!gateActive) return false;
    return (
      this.snapshot.handsFreeActive ||
      this.snapshot.liveConnected ||
      this.snapshot.phase === 'connecting'
    );
  }

  private applyCapsLockPauseState(): void {
    if (this.disposed) return;
    const shouldPause = this.shouldPauseForCapsLock();
    if (shouldPause) {
      this.clearCapsLockReleaseTimer();
    }
    if (shouldPause && !this.snapshot.capsLockPaused) {
      this.enterCapsLockPause();
    } else if (!shouldPause && this.snapshot.capsLockPaused) {
      // Setting explicitly turned off → unpause immediately; otherwise honour tail grace.
      const graceMs =
        this.settings.pauseWhileCapsLock === false
          ? 0
          : (this.deps.capsLockReleaseGraceMs ?? JARVIS_CAPS_LOCK_RELEASE_GRACE_MS);
      if (graceMs <= 0) {
        this.clearCapsLockReleaseTimer();
        this.exitCapsLockPause();
      } else if (this.capsLockReleaseTimer === null) {
        this.capsLockReleaseTimer = setTimeout(() => {
          this.capsLockReleaseTimer = null;
          if (this.disposed) return;
          if (!this.shouldPauseForCapsLock() && this.snapshot.capsLockPaused) {
            this.exitCapsLockPause();
          }
        }, graceMs);
      }
    } else if (shouldPause && this.snapshot.capsLockPaused) {
      // Connected Live after Caps Lock was already engaged — hard-mute mic now.
      if (
        this.liveSession &&
        this.snapshot.liveConnected &&
        !this.snapshot.liveMicMuted
      ) {
        this.liveSession.setMicMuted(true, { cancelActiveResponse: true });
        this.liveMicMutedByCapsLock = true;
        this.emit({
          liveMicMuted: true,
          statusText: JARVIS_CAPS_LOCK_PAUSE_STATUS,
          audioLevel: 0,
        });
        return;
      }
      // Keep status sticky while still paused (other emits may overwrite statusText).
      if (this.snapshot.statusText !== JARVIS_CAPS_LOCK_PAUSE_STATUS) {
        this.emit({ statusText: JARVIS_CAPS_LOCK_PAUSE_STATUS, audioLevel: 0 });
      }
    }
  }

  private enterCapsLockPause(): void {
    this.clearCapsLockReleaseTimer();
    if (!this.snapshot.capsLockPaused) {
      this.statusBeforeCapsPause = this.snapshot.statusText;
    }
    this.clearEchoTimer();

    if (this.captureHandle) {
      const handle = this.captureHandle;
      this.captureHandle = null;
      // Discard in-flight utterance so WhisperFlow speech is not transcribed.
      handle.stop(false);
      this.turnToken += 1;
      this.pendingCapsResumeCapture = true;
    }

    if (this.liveSession && this.snapshot.liveConnected) {
      this.liveSession.setMicMuted(true, { cancelActiveResponse: true });
      const livePhase =
        this.snapshot.phase === 'speaking' ||
        this.snapshot.phase === 'thinking' ||
        this.snapshot.phase === 'listening'
          ? 'live'
          : this.snapshot.phase;
      if (!this.snapshot.liveMicMuted) {
        this.liveMicMutedByCapsLock = true;
        this.emit({
          capsLockPaused: true,
          liveMicMuted: true,
          phase: livePhase,
          audioLevel: 0,
          interimTranscript: '',
          statusText: JARVIS_CAPS_LOCK_PAUSE_STATUS,
        });
        return;
      }
      this.emit({
        capsLockPaused: true,
        phase: livePhase,
        audioLevel: 0,
        interimTranscript: '',
        statusText: JARVIS_CAPS_LOCK_PAUSE_STATUS,
      });
      return;
    }

    this.emit({
      capsLockPaused: true,
      audioLevel: 0,
      interimTranscript: '',
      statusText: JARVIS_CAPS_LOCK_PAUSE_STATUS,
    });
  }

  private exitCapsLockPause(): void {
    const wasHandsFree = this.snapshot.handsFreeActive;
    const liveConnected = this.snapshot.liveConnected;
    const phase = this.snapshot.phase;
    const midTurn =
      phase === 'transcribing' || phase === 'thinking' || phase === 'speaking';

    if (this.liveMicMutedByCapsLock && this.liveSession && liveConnected) {
      this.liveSession.setMicMuted(false);
      this.liveMicMutedByCapsLock = false;
      this.emit({
        capsLockPaused: false,
        liveMicMuted: false,
        phase: phase === 'listening' ? 'live' : phase,
        statusText: 'Live — speak anytime.',
        audioLevel: 0,
      });
      this.statusBeforeCapsPause = '';
      return;
    }

    this.liveMicMutedByCapsLock = false;
    this.emit({
      capsLockPaused: false,
      statusText:
        this.statusBeforeCapsPause ||
        (liveConnected
          ? 'Live — speak anytime.'
          : wasHandsFree && !midTurn
            ? 'Hands-Free listening — pause to send'
            : this.snapshot.statusText),
    });
    this.statusBeforeCapsPause = '';

    // Resume Hands-Free capture when listen was interrupted; if mid-turn, the
    // normal scheduleHandsFreeResume path restarts after the turn completes.
    if (wasHandsFree && !liveConnected && this.pendingCapsResumeCapture && !midTurn) {
      this.pendingCapsResumeCapture = false;
      this.startCapture();
    }
  }

  private startCapture(): void {
    if (this.disposed) return;
    if (this.shouldPauseForCapsLock()) {
      this.pendingCapsResumeCapture = true;
      this.enterCapsLockPause();
      return;
    }
    this.pendingCapsResumeCapture = false;
    this.turnToken += 1;
    const myToken = this.turnToken;
    this.clearEchoTimer();
    this.callStopSpeaking();

    if (this.captureHandle) {
      const prev = this.captureHandle;
      this.captureHandle = null;
      prev.stop(false);
    }

    const mode = this.settings.interactionMode;
    const handsFreeLoop =
      this.snapshot.handsFreeActive && (mode === 'handsfree' || mode === 'live');
    const statusText = handsFreeLoop
      ? mode === 'handsfree'
        ? 'Hands-Free listening — pause to send'
        : PHONE_LIVE_FALLBACK_STATUS
      : 'Listening…';

    this.emit({
      phase: 'listening',
      capsLockPaused: false,
      audioLevel: 0,
      interimTranscript: '',
      statusText,
      error: null,
    });

    // Live HTTP fallback keeps UI mode as live but capture must use Hands-Free
    // settings so VAD auto-ends turns (silence → stop(true) → Whisper).
    const captureSettings: JarvisVoiceSettings = handsFreeLoop
      ? { ...this.settings, interactionMode: 'handsfree' }
      : this.settings;

    const startFn = this.deps.startCapture ?? startVoiceCapture;
    try {
      this.captureHandle = startFn(captureSettings, {
        onLevel: (level) => {
          if (this.disposed || myToken !== this.turnToken) return;
          if (this.snapshot.capsLockPaused || this.shouldPauseForCapsLock()) return;
          this.emit({ audioLevel: level });
        },
        onInterimTranscript: (text) => {
          if (this.disposed || myToken !== this.turnToken) return;
          if (this.snapshot.capsLockPaused || this.shouldPauseForCapsLock()) return;
          this.emit({ interimTranscript: text });
        },
        onFinalAudioReady: (result) => {
          if (this.disposed || myToken !== this.turnToken) return;
          this.captureHandle = null;
          if (this.snapshot.capsLockPaused || this.shouldPauseForCapsLock()) return;
          void this.handleCapturedAudio(result, myToken);
        },
        onError: (message) => {
          if (this.disposed || myToken !== this.turnToken) return;
          this.captureHandle = null;
          this.failTurn(message || 'Microphone capture failed.');
        },
      });
    } catch (err) {
      if (this.disposed || myToken !== this.turnToken) return;
      this.captureHandle = null;
      this.failTurn(err instanceof Error ? err.message : 'Could not start voice capture.');
    }
  }

  private async handleCapturedAudio(result: VoiceCaptureResult, myToken: number): Promise<void> {
    if (this.disposed || myToken !== this.turnToken) return;
    // Caps Lock pause discarded the turn via stop(false); ignore any late submit.
    if (this.snapshot.capsLockPaused || this.shouldPauseForCapsLock()) return;

    let transcript = (result.transcript ?? '').trim();

    if (!transcript && result.audioBase64) {
      this.emit({
        phase: 'transcribing',
        audioLevel: 0,
        statusText: 'Transcribing speech…',
      });
      try {
        const res = await this.deps.transcribe({
          audioBase64: result.audioBase64,
          mimeType: result.mimeType || 'audio/webm',
        });
        if (this.disposed || myToken !== this.turnToken) return;
        if (!res.ok) {
          const message = res.message ?? 'Whisper transcription failed.';
          this.failTurn(message);
          return;
        }
        transcript = (res.text ?? '').trim();
      } catch (err) {
        if (this.disposed || myToken !== this.turnToken) return;
        this.failTurn(err instanceof Error ? err.message : 'Whisper transcription failed.');
        return;
      }
    }

    if (this.disposed || myToken !== this.turnToken) return;

    // Skip empty, punctuation-only, Whisper noise hallucinations, and below-min-length results.
    if (!isUsableJarvisTranscript(transcript, this.settings.minTranscriptChars)) {
      if (this.shouldAutoResumeHandsFree()) {
        this.scheduleHandsFreeResume(myToken);
      } else {
        this.emit({
          phase: 'idle',
          audioLevel: 0,
          interimTranscript: '',
          statusText: '',
        });
      }
      return;
    }

    this.emit({
      phase: 'thinking',
      audioLevel: 0,
      interimTranscript: '',
      statusText: 'Jarvis is thinking…',
    });

    const speakingStatus = this.shouldAutoResumeHandsFree()
      ? 'Speaking — click Interrupt to barge in'
      : 'Speaking…';

    let turnResult: { ok: boolean; reply?: string; message?: string };

    // Prefer streaming reply → sentence-chunk TTS so first audio does not wait for the full reply.
    if (this.deps.sendTurnStreaming && this.settings.autoSpeak) {
      this.cancelSpeechQueue();
      const queue = new StreamingSpeechQueue({
        settings: this.settings,
        voiceOverride: this.deps.getActiveVoiceOverride?.(),
        onSpeakingStart: () => {
          if (this.disposed || myToken !== this.turnToken) return;
          this.emit({
            phase: 'speaking',
            audioLevel: 0,
            statusText: speakingStatus,
          });
        },
        onError: (message) => {
          this.deps.onError?.(message);
        },
      });
      this.speechQueue = queue;

      let gotDelta = false;
      try {
        turnResult = await this.deps.sendTurnStreaming(transcript, (delta) => {
          if (this.disposed || myToken !== this.turnToken) return;
          if (delta) gotDelta = true;
          queue.pushDelta(delta);
        });
      } catch (err) {
        this.cancelSpeechQueue();
        if (this.disposed || myToken !== this.turnToken) return;
        this.failTurn(err instanceof Error ? err.message : 'Jarvis could not reply.');
        return;
      }

      if (this.disposed || myToken !== this.turnToken) {
        this.cancelSpeechQueue();
        return;
      }

      if (!turnResult.ok) {
        this.cancelSpeechQueue();
        this.failTurn(turnResult.message ?? 'Jarvis could not reply.');
        return;
      }

      const reply = (turnResult.reply ?? '').trim();
      // Phone / non-streaming bridges: no deltas — feed the full reply into the same queue.
      if (!gotDelta && reply) {
        queue.pushDelta(reply);
      }

      try {
        await queue.finish();
      } catch (err) {
        if (this.disposed || myToken !== this.turnToken) return;
        this.failTurn(err instanceof Error ? err.message : 'Speech playback failed.');
        return;
      } finally {
        if (this.speechQueue === queue) this.speechQueue = null;
      }

      if (this.disposed || myToken !== this.turnToken) return;

      if (this.shouldAutoResumeHandsFree()) {
        this.scheduleHandsFreeResume(myToken);
      } else {
        this.emit({
          phase: 'idle',
          audioLevel: 0,
          interimTranscript: '',
          statusText: '',
        });
      }
      return;
    }

    try {
      turnResult = await this.deps.sendTurn(transcript);
    } catch (err) {
      if (this.disposed || myToken !== this.turnToken) return;
      this.failTurn(err instanceof Error ? err.message : 'Jarvis could not reply.');
      return;
    }

    if (this.disposed || myToken !== this.turnToken) return;

    if (!turnResult.ok) {
      this.failTurn(turnResult.message ?? 'Jarvis could not reply.');
      return;
    }

    const reply = (turnResult.reply ?? '').trim();
    if (reply && this.settings.autoSpeak) {
      this.emit({
        phase: 'speaking',
        audioLevel: 0,
        statusText: speakingStatus,
      });
      try {
        const speakFn = this.deps.speak ?? defaultSpeak;
        await speakFn(reply, this.settings);
      } catch (err) {
        if (this.disposed || myToken !== this.turnToken) return;
        const msg = err instanceof Error ? err.message : 'Speech playback failed.';
        this.failTurn(msg);
        return;
      }
    }

    if (this.disposed || myToken !== this.turnToken) return;

    if (this.shouldAutoResumeHandsFree()) {
      this.scheduleHandsFreeResume(myToken);
    } else {
      this.emit({
        phase: 'idle',
        audioLevel: 0,
        interimTranscript: '',
        statusText: '',
      });
    }
  }

  /** True for Hands-Free mode, or Live after HTTP mic fallback. */
  private shouldAutoResumeHandsFree(): boolean {
    if (!this.snapshot.handsFreeActive) return false;
    const mode = this.settings.interactionMode;
    return mode === 'handsfree' || mode === 'live';
  }

  private scheduleHandsFreeResume(myToken: number): void {
    this.clearEchoTimer();
    if (this.shouldPauseForCapsLock()) {
      this.pendingCapsResumeCapture = true;
      this.emit({
        phase: 'listening',
        audioLevel: 0,
        statusText: JARVIS_CAPS_LOCK_PAUSE_STATUS,
      });
      this.enterCapsLockPause();
      return;
    }
    this.pendingCapsResumeCapture = false;
    const delay = this.deps.echoResumeDelayMs ?? JARVIS_ECHO_RESUME_DELAY_MS;
    if (delay <= 0) {
      if (!this.disposed && myToken === this.turnToken && this.snapshot.handsFreeActive) {
        this.startCapture();
      }
      return;
    }
    this.emit({
      phase: 'listening',
      audioLevel: 0,
      statusText: 'Resuming Hands-Free listening…',
    });
    this.echoTimer = setTimeout(() => {
      this.echoTimer = null;
      if (this.disposed || myToken !== this.turnToken || !this.snapshot.handsFreeActive) return;
      if (this.shouldPauseForCapsLock()) {
        this.pendingCapsResumeCapture = true;
        this.enterCapsLockPause();
        return;
      }
      this.startCapture();
    }, delay);
  }

  private failTurn(message: string): void {
    const clean = message.trim() || 'Voice input failed.';
    this.liveMicMutedByCapsLock = false;
    this.pendingCapsResumeCapture = false;
    this.emit({
      phase: 'error',
      handsFreeActive: false,
      liveConnected: false,
      liveMicMuted: false,
      capsLockPaused: false,
      audioLevel: 0,
      interimTranscript: '',
      statusText: '',
      error: clean,
    });
    this.deps.onError?.(clean);
  }

  /**
   * When WebRTC/getUserMedia is unavailable (cleartext Phone HTTP / old APK),
   * run Hands-Free via native bridge. UI must keep Live chrome honest (`liveConnected` stays false).
   */
  private startLiveHandsFreeFallback(notice: string): void {
    this.emit({
      handsFreeActive: true,
      liveConnected: false,
      liveMicMuted: false,
      error: null,
      statusText: notice,
    });
    if (this.shouldPauseForCapsLock()) {
      this.enterCapsLockPause();
      return;
    }
    this.startCapture();
  }

  private startLive(): void {
    if (this.disposed) return;
    this.turnToken += 1;
    const myToken = this.turnToken;
    this.clearEchoTimer();
    this.callStopSpeaking();

    if (shouldFallbackLiveToHandsFree()) {
      this.startLiveHandsFreeFallback(PHONE_LIVE_FALLBACK_STATUS);
      return;
    }

    let session: JarvisLiveSessionLike;
    try {
      session = this.deps.createLiveSession
        ? this.deps.createLiveSession()
        : new JarvisLiveSession();
    } catch (err) {
      this.failTurn(err instanceof Error ? err.message : 'Could not start live voice session.');
      return;
    }
    this.liveSession = session;

    this.emit({
      phase: 'connecting',
      handsFreeActive: false,
      liveConnected: false,
      liveMicMuted: false,
      audioLevel: 0,
      interimTranscript: '',
      statusText: 'Connecting full-duplex…',
      error: null,
    });
    this.applyCapsLockPauseState();

    void Promise.resolve(
      session.connect(
        {
          onConnected: () => {
            if (this.disposed || myToken !== this.turnToken) return;
            this.emit({
              phase: 'live',
              liveConnected: true,
              statusText: 'Live — speak anytime. You can interrupt Jarvis.',
            });
            this.applyCapsLockPauseState();
          },
          onLevel: (level) => {
            if (this.disposed || myToken !== this.turnToken) return;
            this.emit({ audioLevel: level });
          },
          onUserSpeechStarted: () => {
            if (this.disposed || myToken !== this.turnToken) return;
            if (this.snapshot.capsLockPaused || this.shouldPauseForCapsLock()) return;
            this.emit({ phase: 'listening', statusText: 'Listening…' });
          },
          onUserSpeechStopped: () => {
            if (this.disposed || myToken !== this.turnToken) return;
            if (this.snapshot.capsLockPaused || this.shouldPauseForCapsLock()) return;
            if (this.snapshot.phase === 'listening') {
              this.emit({ phase: 'live', statusText: 'Live — speak anytime.' });
            }
          },
          onUserInterimTranscript: (text) => {
            if (this.disposed || myToken !== this.turnToken) return;
            if (this.snapshot.capsLockPaused || this.shouldPauseForCapsLock()) return;
            this.emit({ interimTranscript: text });
            if (text) this.deps.onLiveUserInterim?.(text);
          },
          onUser: (text) => {
            if (this.disposed || myToken !== this.turnToken) return;
            if (this.snapshot.capsLockPaused || this.shouldPauseForCapsLock()) return;
            this.emit({ interimTranscript: '' });
            this.deps.onLiveUser?.(text);
          },
          onAssistantThinking: () => {
            if (this.disposed || myToken !== this.turnToken) return;
            if (this.snapshot.capsLockPaused || this.shouldPauseForCapsLock()) return;
            this.emit({ phase: 'thinking', statusText: 'Jarvis is thinking…' });
          },
          onAssistantSpeakingStarted: () => {
            if (this.disposed || myToken !== this.turnToken) return;
            if (this.snapshot.capsLockPaused || this.shouldPauseForCapsLock()) return;
            this.emit({ phase: 'speaking', statusText: 'Speaking — talk over Jarvis to interrupt' });
          },
          onAssistantSpeakingStopped: () => {
            if (this.disposed || myToken !== this.turnToken) return;
            if (this.snapshot.capsLockPaused || this.shouldPauseForCapsLock()) return;
            if (this.snapshot.liveConnected) {
              this.emit({ phase: 'live', statusText: 'Live — speak anytime.' });
            }
          },
          onAssistantDelta: (delta) => {
            if (this.disposed || myToken !== this.turnToken) return;
            if (this.snapshot.capsLockPaused || this.shouldPauseForCapsLock()) return;
            this.deps.onLiveAssistantDelta?.(delta);
          },
          onAssistant: (text) => {
            if (this.disposed || myToken !== this.turnToken) return;
            if (this.snapshot.capsLockPaused || this.shouldPauseForCapsLock()) return;
            this.deps.onLiveAssistant?.(text);
          },
          onStatus: (text) => {
            if (this.disposed || myToken !== this.turnToken) return;
            if (this.snapshot.capsLockPaused || this.shouldPauseForCapsLock()) return;
            this.emit({ statusText: text });
          },
          onNavigate: (route) => {
            if (this.disposed || myToken !== this.turnToken) return;
            this.deps.onNavigate?.(route);
          },
          onOpenBrowser: (url) => {
            if (this.disposed || myToken !== this.turnToken) return;
            this.deps.onOpenBrowser?.(url);
          },
          onDisconnected: (reason) => {
            if (this.disposed || myToken !== this.turnToken) return;
            this.liveSession = null;
            this.emit({
              phase: 'idle',
              liveConnected: false,
              liveMicMuted: false,
              audioLevel: 0,
              interimTranscript: '',
              statusText: reason ?? '',
            });
          },
          onError: (message) => {
            if (this.disposed || myToken !== this.turnToken) return;
            this.liveSession = null;
            this.failTurn(message || 'Live voice session error.');
          },
        },
        {
          autoSpeak: this.settings.autoSpeak,
          minTranscriptChars: this.settings.minTranscriptChars,
          autoNavigate: this.settings.autoNavigate !== false,
          initialMicMuted: this.shouldPauseForCapsLock(),
          ...(this.deps.getLiveConnectContext?.() ?? {}),
        },
      ),
    ).catch((err: unknown) => {
      if (this.disposed || myToken !== this.turnToken) return;
      this.liveSession = null;
      this.failTurn(err instanceof Error ? err.message : 'Could not connect live voice session.');
    });
  }
}
