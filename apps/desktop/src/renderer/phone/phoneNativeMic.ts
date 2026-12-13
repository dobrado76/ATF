/**
 * BCC Phone native microphone bridge.
 * Used when Tailscale cleartext HTTP is not a secure context (no getUserMedia / MediaRecorder).
 * The Android shell captures via MediaRecorder and delivers chunked base64 to the WebView.
 */

import { JARVIS_FIXED_VAD_THRESHOLD } from '@mmg/domain/jarvis/voice';
import { PHONE_DICTATION_MIC_DENIED } from './phoneDictation';

export type PhoneNativeMicEvent =
  | { type: 'started'; mimeType?: string }
  | { type: 'level'; level: number }
  | { type: 'audio-start'; mimeType?: string; byteLength?: number }
  | { type: 'audio-chunk'; data: string }
  | { type: 'audio-end'; mimeType?: string }
  | { type: 'complete'; mimeType?: string; audioBase64?: string; empty?: boolean }
  | { type: 'cancelled' }
  | { type: 'error'; message?: string };

export type PhoneNativeMicCaptureOptions = {
  vadEnabled?: boolean;
  silenceMs?: number;
  vadThreshold?: number;
};

export type PhoneNativeMicCaptureCallbacks = {
  onLevel?: (level: number) => void;
  onAudioReady: (result: { audioBase64: string; mimeType: string } | { transcript: string }) => void;
  onError: (message: string) => void;
};

export type PhoneNativeMicCaptureHandle = {
  stop: (submit?: boolean) => void;
};

type BccPhoneShellMic = {
  requestMicrophone?: () => void;
  openAppSettings?: () => void;
  hasNativeMicCapture?: () => boolean;
  startNativeMicCapture?: (optionsJson: string) => void;
  stopNativeMicCapture?: (submit: boolean) => void;
  isNativeMicCapturing?: () => boolean;
};

type NativeMicHost = {
  BccPhoneShell?: BccPhoneShellMic;
  __bccNativeMicDispatch?: (event: PhoneNativeMicEvent | string) => void;
};

function asNativeMicHost(value: unknown): NativeMicHost {
  return (value ?? {}) as NativeMicHost;
}

/** Clear reason when Web mic APIs are missing on Phone (never "not available in this window"). */
export const PHONE_MIC_INSECURE_CONTEXT =
  'This Phone page is on cleartext HTTP (Tailscale), so the browser mic APIs are unavailable. BCC Phone records through the native shell mic bridge instead — rebuild/sideload a current BCC Phone APK (loopback secure-context proxy) if voice still fails, or use an HTTPS home endpoint.';

export const PHONE_MIC_BRIDGE_MISSING =
  'Jarvis voice needs the BCC Phone shell mic bridge on this HTTP connection. Rebuild and sideload a current BCC Phone APK (apps/phone-shell), allow Microphone under App permissions, then try again. Chat Dictate may still work via on-device speech recognition.';

export const PHONE_LIVE_FALLBACK_STATUS =
  'Live unavailable — Hands-Free. Full-duplex WebRTC needs a secure context (current BCC Phone APK with loopback proxy, or HTTPS). This session is turn-by-turn Whisper, not Live.';

function shell(): BccPhoneShellMic | undefined {
  const fromWindow =
    typeof window !== 'undefined' ? asNativeMicHost(window).BccPhoneShell : undefined;
  if (fromWindow) return fromWindow;
  return asNativeMicHost(globalThis).BccPhoneShell;
}

/** Ask the Android shell to request RECORD_AUDIO (no-op when already granted / not in shell). */
export function requestPhoneShellMicrophone(): void {
  try {
    shell()?.requestMicrophone?.();
  } catch {
    /* bridge optional */
  }
}

export function isSecureMicContext(
  isSecure: boolean | undefined = typeof window !== 'undefined' ? window.isSecureContext : undefined,
): boolean {
  return isSecure !== false;
}

export function webMicCaptureAvailable(
  mediaDevices: { getUserMedia?: unknown } | undefined = typeof navigator !== 'undefined'
    ? navigator.mediaDevices
    : undefined,
  mediaRecorderCtor: unknown = typeof MediaRecorder !== 'undefined' ? MediaRecorder : undefined,
): boolean {
  return Boolean(mediaDevices?.getUserMedia) && typeof mediaRecorderCtor !== 'undefined';
}

export function webGetUserMediaAvailable(
  mediaDevices: { getUserMedia?: unknown } | undefined = typeof navigator !== 'undefined'
    ? navigator.mediaDevices
    : undefined,
): boolean {
  return Boolean(mediaDevices?.getUserMedia);
}

export function webRtcLiveAvailable(
  mediaDevices: { getUserMedia?: unknown } | undefined = typeof navigator !== 'undefined'
    ? navigator.mediaDevices
    : undefined,
  rtcPeer: unknown = typeof RTCPeerConnection !== 'undefined' ? RTCPeerConnection : undefined,
): boolean {
  return Boolean(mediaDevices?.getUserMedia) && typeof rtcPeer !== 'undefined';
}

export function nativeMicBridgeAvailable(
  host: BccPhoneShellMic | undefined = shell(),
): boolean {
  if (!host?.hasNativeMicCapture || !host.startNativeMicCapture || !host.stopNativeMicCapture) {
    return false;
  }
  try {
    return host.hasNativeMicCapture() === true;
  } catch {
    return false;
  }
}

/**
 * Honest error when neither Web mic nor native bridge can capture.
 * Never returns the vague "not available in this window" string.
 */
export function phoneMicUnavailableMessage(options?: {
  isSecureContext?: boolean;
  hasGetUserMedia?: boolean;
  hasNativeBridge?: boolean;
}): string {
  const secure = options?.isSecureContext ?? isSecureMicContext();
  const hasGum = options?.hasGetUserMedia ?? webGetUserMediaAvailable();
  const hasBridge = options?.hasNativeBridge ?? nativeMicBridgeAvailable();

  if (hasBridge) {
    return PHONE_MIC_INSECURE_CONTEXT;
  }
  if (!secure || !hasGum) {
    return PHONE_MIC_BRIDGE_MISSING;
  }
  return PHONE_DICTATION_MIC_DENIED;
}

function parseEvent(raw: PhoneNativeMicEvent | string): PhoneNativeMicEvent | null {
  if (raw && typeof raw === 'object' && 'type' in raw) return raw as PhoneNativeMicEvent;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as PhoneNativeMicEvent;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Start native shell mic capture. Requires `BccPhoneShell.hasNativeMicCapture()`.
 * Always calls `requestMicrophone()` first so permission is requested consistently with Dictate.
 */
export function startPhoneNativeMicCapture(
  options: PhoneNativeMicCaptureOptions,
  callbacks: PhoneNativeMicCaptureCallbacks,
): PhoneNativeMicCaptureHandle {
  const host = shell();
  if (!nativeMicBridgeAvailable(host) || !host?.startNativeMicCapture || !host.stopNativeMicCapture) {
    callbacks.onError(PHONE_MIC_BRIDGE_MISSING);
    return { stop: () => undefined };
  }

  requestPhoneShellMicrophone();

  let active = true;
  let mimeType = 'audio/mp4';
  let chunks: string[] = [];
  let collecting = false;

  const win = asNativeMicHost(typeof window !== 'undefined' ? window : globalThis);
  const previous = win.__bccNativeMicDispatch;

  const cleanup = () => {
    if (win.__bccNativeMicDispatch === onDispatch) {
      win.__bccNativeMicDispatch = previous;
    }
  };

  const finishEmpty = () => {
    if (!active) return;
    active = false;
    cleanup();
    callbacks.onAudioReady({ transcript: '' });
  };

  const finishAudio = (audioBase64: string, finalMime: string) => {
    if (!active) return;
    active = false;
    cleanup();
    if (!audioBase64) {
      callbacks.onAudioReady({ transcript: '' });
      return;
    }
    callbacks.onAudioReady({ audioBase64, mimeType: finalMime || mimeType });
  };

  const onDispatch = (raw: PhoneNativeMicEvent | string) => {
    if (!active) return;
    const event = parseEvent(raw);
    if (!event?.type) return;

    switch (event.type) {
      case 'started':
        if (event.mimeType) mimeType = event.mimeType;
        break;
      case 'level':
        callbacks.onLevel?.(Math.min(1, Math.max(0, Number(event.level) || 0)));
        break;
      case 'audio-start':
        collecting = true;
        chunks = [];
        if (event.mimeType) mimeType = event.mimeType;
        break;
      case 'audio-chunk':
        if (collecting && event.data) chunks.push(event.data);
        break;
      case 'audio-end':
        if (event.mimeType) mimeType = event.mimeType;
        finishAudio(chunks.join(''), mimeType);
        chunks = [];
        collecting = false;
        break;
      case 'complete':
        if (event.empty) {
          finishEmpty();
          break;
        }
        finishAudio(String(event.audioBase64 ?? ''), event.mimeType || mimeType);
        break;
      case 'cancelled':
        active = false;
        cleanup();
        break;
      case 'error':
        active = false;
        cleanup();
        callbacks.onError(
          (event.message && String(event.message).trim()) || PHONE_DICTATION_MIC_DENIED,
        );
        break;
      default:
        break;
    }
  };

  win.__bccNativeMicDispatch = onDispatch;

  try {
    host.startNativeMicCapture(
      JSON.stringify({
        vadEnabled: Boolean(options.vadEnabled),
        silenceMs: options.silenceMs ?? 800,
        vadThreshold: options.vadThreshold ?? JARVIS_FIXED_VAD_THRESHOLD,
      }),
    );
  } catch (err) {
    active = false;
    cleanup();
    callbacks.onError(err instanceof Error ? err.message : PHONE_MIC_BRIDGE_MISSING);
  }

  return {
    stop: (submit = true) => {
      if (!active) return;
      try {
        host.stopNativeMicCapture?.(Boolean(submit));
      } catch {
        /* ignore */
      }
      if (!submit) {
        active = false;
        cleanup();
      }
      // submit path waits for audio-end / complete / error from native
    },
  };
}
