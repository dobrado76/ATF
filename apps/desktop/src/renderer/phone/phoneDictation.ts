export type PhoneDictationResult = {
  interim: string;
  finals: string[];
};

export type PhoneDictationPhase = 'arming' | 'countdown' | 'listening';

type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onaudiostart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
};

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
    BccPhoneShell?: {
      requestMicrophone?: () => void;
      openAppSettings?: () => void;
      shellCacheReady?: () => void;
      hasNativeMicCapture?: () => boolean;
      startNativeMicCapture?: (optionsJson: string) => void;
      stopNativeMicCapture?: (submit: boolean) => void;
      isNativeMicCapturing?: () => boolean;
    };
  }
}

/** Shown when Android denies mic or the installed shell APK never declared RECORD_AUDIO. */
export const PHONE_DICTATION_MIC_DENIED =
  'Microphone is blocked. On the phone: Settings → Apps → BCC Phone → Permissions → Microphone → Allow. If Microphone is missing from that list, rebuild/sideload a newer BCC Phone shell APK, then try Dictate again.';

export const PHONE_DICTATION_STARTING_HINT =
  'Starting microphone… do not speak yet.';

/** After the engine claims start, wait this long before UI says Listening (Android needs warm-up). */
export const DICTATION_SETTLE_MS = 2000;

/** How long to hold a live getUserMedia track so the HAL is actually hot. */
export const DICTATION_MIC_WARM_MS = 500;

export function phoneDictationStartingHint(phase: PhoneDictationPhase, secondsLeft?: number): string {
  if (phase === 'listening') return 'Listening… tap mic to stop';
  if (phase === 'countdown' && typeof secondsLeft === 'number' && secondsLeft > 0) {
    return `Almost ready — speak in ${secondsLeft}…`;
  }
  if (phase === 'countdown') return 'Almost ready — wait…';
  return PHONE_DICTATION_STARTING_HINT;
}

export function phoneDictationSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export type MicPermissionState = 'granted' | 'denied' | 'prompt' | 'unknown';

/** Best-effort Permissions API read — Android WebView often returns unknown. */
export async function readMicrophonePermissionState(
  permissions: Pick<Permissions, 'query'> | undefined = typeof navigator !== 'undefined' ? navigator.permissions : undefined,
): Promise<MicPermissionState> {
  if (!permissions?.query) return 'unknown';
  try {
    const status = await permissions.query({ name: 'microphone' as PermissionName });
    if (status.state === 'granted' || status.state === 'denied' || status.state === 'prompt') return status.state;
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Open the mic, wait until the track is live + a fixed warm window, then release.
 * Speeds up the subsequent SpeechRecognition capture path on Android WebView.
 */
export async function warmPhoneMicrophone(
  mediaDevices: Pick<MediaDevices, 'getUserMedia'> | undefined = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined,
  warmMs = DICTATION_MIC_WARM_MS,
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (typeof window !== 'undefined') {
    try {
      window.BccPhoneShell?.requestMicrophone?.();
    } catch {
      /* bridge optional */
    }
  }
  if (!mediaDevices?.getUserMedia) return { ok: true };
  try {
    const stream = await mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    try {
      const track = stream.getAudioTracks()[0];
      if (track && track.readyState !== 'live') {
        await Promise.race([
          new Promise<void>((resolve) => {
            const done = () => resolve();
            track.addEventListener('unmute', done, { once: true });
            track.addEventListener('started' as 'unmute', done, { once: true });
          }),
          sleep(800),
        ]);
      }
      await sleep(warmMs);
    } finally {
      stream.getTracks().forEach((track) => track.stop());
      // Brief gap so WebView releases the device before SpeechRecognition grabs it.
      await sleep(80);
    }
    return { ok: true };
  } catch (error) {
    const name = error && typeof error === 'object' && 'name' in error
      ? String((error as { name?: string }).name)
      : '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
      return { ok: false, message: PHONE_DICTATION_MIC_DENIED };
    }
    if (name === 'NotFoundError') {
      return { ok: false, message: 'No microphone found on this device. Keep typing.' };
    }
    return { ok: false, message: PHONE_DICTATION_MIC_DENIED };
  }
}

/**
 * Ask for mic access before SpeechRecognition.
 * Always warms a live track — skipping that left recognition "started" but deaf for the first words.
 */
export async function ensurePhoneMicrophoneAccess(): Promise<{ ok: true } | { ok: false; message: string }> {
  const state = await readMicrophonePermissionState();
  if (state === 'denied') return { ok: false, message: PHONE_DICTATION_MIC_DENIED };
  return warmPhoneMicrophone();
}

export function openPhoneAppSettings(): void {
  try {
    window.BccPhoneShell?.openAppSettings?.();
  } catch {
    /* ignore */
  }
}

export function createPhoneDictation(handlers: {
  onUpdate: (result: PhoneDictationResult) => void;
  onError: (message: string) => void;
  onEnd: () => void;
  /** Fires only after mic warm + engine start + settle countdown. */
  onReady?: () => void;
  /** Progress for UI: arming → countdown (with seconds) → listening. */
  onPhase?: (phase: PhoneDictationPhase, secondsLeft?: number) => void;
}): { start: () => Promise<void>; stop: () => void } | null {
  if (!phoneDictationSupported()) return null;
  const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Ctor) return null;
  const recognition = new Ctor();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = typeof navigator !== 'undefined' && navigator.language
    ? navigator.language
    : 'en-AU';

  let readyAnnounced = false;
  let settleStarted = false;
  let stopped = false;
  let settleTimer: ReturnType<typeof setTimeout> | undefined;
  let countdownTimer: ReturnType<typeof setInterval> | undefined;
  let pendingFinals: string[] = [];
  let pendingInterim = '';

  const clearSettle = () => {
    if (settleTimer) clearTimeout(settleTimer);
    settleTimer = undefined;
    if (countdownTimer) clearInterval(countdownTimer);
    countdownTimer = undefined;
  };

  const flushPending = () => {
    if (!pendingFinals.length && !pendingInterim) return;
    handlers.onUpdate({
      interim: pendingInterim,
      finals: pendingFinals,
    });
    pendingFinals = [];
    pendingInterim = '';
  };

  const announceReady = () => {
    if (readyAnnounced || stopped) return;
    readyAnnounced = true;
    clearSettle();
    handlers.onPhase?.('listening');
    flushPending();
    handlers.onReady?.();
  };

  const beginSettleCountdown = () => {
    if (settleStarted || readyAnnounced || stopped) return;
    settleStarted = true;
    const startedAt = Date.now();
    const tick = () => {
      if (stopped || readyAnnounced) return;
      const leftMs = Math.max(0, DICTATION_SETTLE_MS - (Date.now() - startedAt));
      const secondsLeft = Math.max(1, Math.ceil(leftMs / 1000));
      handlers.onPhase?.('countdown', secondsLeft);
    };
    tick();
    countdownTimer = setInterval(tick, 250);
    settleTimer = setTimeout(() => announceReady(), DICTATION_SETTLE_MS);
  };

  recognition.onstart = () => {
    // Engine session started — still not safe to speak on Android until settle ends.
    beginSettleCountdown();
  };
  recognition.onaudiostart = () => {
    beginSettleCountdown();
  };
  recognition.onresult = (event) => {
    const finals: string[] = [];
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const row = event.results[i];
      if (!row?.[0]?.transcript) continue;
      if (row.isFinal) finals.push(row[0].transcript.trim());
      else interim += row[0].transcript;
    }
    const cleanFinals = finals.filter(Boolean);
    const cleanInterim = interim.trim();
    if (!readyAnnounced) {
      // Keep early audio if the engine was already hot during countdown.
      if (cleanFinals.length) pendingFinals.push(...cleanFinals);
      pendingInterim = cleanInterim || pendingInterim;
      return;
    }
    handlers.onUpdate({ interim: cleanInterim, finals: cleanFinals });
  };
  recognition.onerror = (event) => {
    const code = event.error || 'failed';
    if (code === 'aborted' || code === 'no-speech') return;
    if (code === 'not-allowed' || code === 'service-not-allowed') {
      handlers.onError(PHONE_DICTATION_MIC_DENIED);
      return;
    }
    handlers.onError(`Dictation stopped (${code}). You can keep typing.`);
  };
  recognition.onend = () => {
    clearSettle();
    handlers.onEnd();
  };

  const beginRecognition = () => {
    try {
      recognition.start();
    } catch (error) {
      handlers.onError(error instanceof Error ? error.message : 'Could not start dictation.');
      handlers.onEnd();
    }
  };

  return {
    start: async () => {
      stopped = false;
      readyAnnounced = false;
      settleStarted = false;
      pendingFinals = [];
      pendingInterim = '';
      clearSettle();
      handlers.onPhase?.('arming');

      const mic = await ensurePhoneMicrophoneAccess();
      if (!mic.ok) {
        handlers.onError(mic.message);
        handlers.onEnd();
        return;
      }
      if (stopped) return;
      beginRecognition();
    },
    stop: () => {
      stopped = true;
      clearSettle();
      try {
        recognition.stop();
      } catch {
        try { recognition.abort(); } catch { /* ignore */ }
      }
    },
  };
}

/** Append final transcripts into an existing draft with sensible spacing. */
export function appendDictationFinals(draft: string, finals: string[]): string {
  if (!finals.length) return draft;
  const chunk = finals.join(' ').trim();
  if (!chunk) return draft;
  if (!draft.trim()) return chunk;
  const needsSpace = !/\s$/.test(draft);
  return `${draft}${needsSpace ? ' ' : ''}${chunk}`;
}
