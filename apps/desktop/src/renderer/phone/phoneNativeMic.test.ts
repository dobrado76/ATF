import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  nativeMicBridgeAvailable,
  phoneMicUnavailableMessage,
  PHONE_LIVE_FALLBACK_STATUS,
  PHONE_MIC_BRIDGE_MISSING,
  PHONE_MIC_INSECURE_CONTEXT,
  startPhoneNativeMicCapture,
  webGetUserMediaAvailable,
  webMicCaptureAvailable,
  webRtcLiveAvailable,
} from './phoneNativeMic';

type ShellGlobals = typeof globalThis & {
  BccPhoneShell?: {
    requestMicrophone?: () => void;
    hasNativeMicCapture?: () => boolean;
    startNativeMicCapture?: (optionsJson: string) => void;
    stopNativeMicCapture?: (submit: boolean) => void;
  };
  __bccNativeMicDispatch?: (event: unknown) => void;
};

describe('phoneNativeMic', () => {
  beforeEach(() => {
    delete (globalThis as ShellGlobals).BccPhoneShell;
    delete (globalThis as ShellGlobals).__bccNativeMicDispatch;
  });

  afterEach(() => {
    delete (globalThis as ShellGlobals).BccPhoneShell;
    delete (globalThis as ShellGlobals).__bccNativeMicDispatch;
    vi.unstubAllGlobals();
  });

  it('detects Web mic APIs and never claims availability without getUserMedia', () => {
    expect(webGetUserMediaAvailable(undefined)).toBe(false);
    expect(webMicCaptureAvailable(undefined, undefined)).toBe(false);
    expect(webRtcLiveAvailable(undefined, undefined)).toBe(false);
    expect(
      webMicCaptureAvailable(
        { getUserMedia: vi.fn() },
        function MediaRecorder() {
          /* stub */
        },
      ),
    ).toBe(true);
  });

  it('honest Phone errors never use the vague window string', () => {
    const insecure = phoneMicUnavailableMessage({
      isSecureContext: false,
      hasGetUserMedia: false,
      hasNativeBridge: false,
    });
    expect(insecure).toBe(PHONE_MIC_BRIDGE_MISSING);
    expect(insecure).not.toMatch(/not available in this window/i);

    const withBridgeHint = phoneMicUnavailableMessage({
      isSecureContext: false,
      hasGetUserMedia: false,
      hasNativeBridge: true,
    });
    expect(withBridgeHint).toBe(PHONE_MIC_INSECURE_CONTEXT);
    expect(withBridgeHint).not.toMatch(/not available in this window/i);
    expect(PHONE_LIVE_FALLBACK_STATUS).toMatch(/Live unavailable — Hands-Free/i);
    expect(PHONE_LIVE_FALLBACK_STATUS).toMatch(/turn-by-turn Whisper/i);
  });

  it('uses native bridge when getUserMedia is missing and delivers chunked audio', () => {
    const startNativeMicCapture = vi.fn();
    const stopNativeMicCapture = vi.fn();
    const requestMicrophone = vi.fn();
    (globalThis as ShellGlobals).BccPhoneShell = {
      requestMicrophone,
      hasNativeMicCapture: () => true,
      startNativeMicCapture,
      stopNativeMicCapture,
    };

    expect(nativeMicBridgeAvailable()).toBe(true);

    const onAudioReady = vi.fn();
    const onError = vi.fn();
    const onLevel = vi.fn();
    const handle = startPhoneNativeMicCapture({ vadEnabled: true, silenceMs: 1200 }, {
      onAudioReady,
      onError,
      onLevel,
    });

    expect(requestMicrophone).toHaveBeenCalled();
    expect(startNativeMicCapture).toHaveBeenCalled();
    const opts = JSON.parse(String(startNativeMicCapture.mock.calls[0]?.[0] ?? '{}')) as {
      vadEnabled?: boolean;
      silenceMs?: number;
    };
    expect(opts.vadEnabled).toBe(true);
    expect(opts.silenceMs).toBe(1200);

    const dispatch = (globalThis as ShellGlobals).__bccNativeMicDispatch;
    expect(typeof dispatch).toBe('function');
    dispatch?.({ type: 'started', mimeType: 'audio/mp4' });
    dispatch?.({ type: 'level', level: 0.4 });
    dispatch?.({ type: 'audio-start', mimeType: 'audio/mp4' });
    dispatch?.({ type: 'audio-chunk', data: 'YWJj' });
    dispatch?.({ type: 'audio-chunk', data: 'ZGVm' });
    dispatch?.({ type: 'audio-end', mimeType: 'audio/mp4' });

    expect(onLevel).toHaveBeenCalledWith(0.4);
    expect(onAudioReady).toHaveBeenCalledWith({ audioBase64: 'YWJjZGVm', mimeType: 'audio/mp4' });
    expect(onError).not.toHaveBeenCalled();

    // Cancel path (before complete) must reach the shell stop API
    const cancelHandle = startPhoneNativeMicCapture({}, {
      onAudioReady: vi.fn(),
      onError: vi.fn(),
    });
    cancelHandle.stop(false);
    expect(stopNativeMicCapture).toHaveBeenCalledWith(false);
  });

  it('errors clearly when native bridge methods are missing', () => {
    (globalThis as ShellGlobals).BccPhoneShell = {
      requestMicrophone: vi.fn(),
    };
    expect(nativeMicBridgeAvailable()).toBe(false);
    const onError = vi.fn();
    startPhoneNativeMicCapture({}, {
      onAudioReady: vi.fn(),
      onError,
    });
    expect(onError).toHaveBeenCalledWith(PHONE_MIC_BRIDGE_MISSING);
  });
});
