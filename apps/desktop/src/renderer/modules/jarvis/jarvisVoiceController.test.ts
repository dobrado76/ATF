import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DEFAULT_JARVIS_VOICE,
  applyJarvisInteractionMode,
  type JarvisVoiceInteractionMode,
  type JarvisVoiceSettings,
} from '@mmg/domain/jarvis/voice';
import {
  JarvisVoiceController,
  createInitialJarvisVoiceSnapshot,
  type JarvisLiveSessionLike,
  type JarvisVoicePhase,
  type JarvisVoiceSnapshot,
} from './jarvisVoiceController';
import {
  JarvisVoiceControls,
  activeVoiceModeBadgeLabel,
  isLiveHandsFreeFallback,
  phaseLabel,
  primaryButtonLabel,
  voiceModeButtonLabel,
} from './JarvisVoiceControls';
import type { LiveHandlers, VoiceCaptureCallbacks } from './jarvisVoiceSession';
import { stopSpeaking } from './jarvisVoiceSession';

function createDeferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeHarness(
  initial: JarvisVoiceSettings = DEFAULT_JARVIS_VOICE,
  options?: { capsLockReleaseGraceMs?: number },
) {
  const phases: JarvisVoicePhase[] = [];
  const captureStops: boolean[] = [];
  let latestCaptureCallbacks: VoiceCaptureCallbacks | null = null;
  let latestCaptureSettings: JarvisVoiceSettings | null = null;
  let captureStartCount = 0;

  let latestLiveHandlers: LiveHandlers | null = null;
  let liveDisconnectCount = 0;
  let liveMicMuted: boolean | null = null;
  let liveSpeakerMuted: boolean | null = null;
  let liveRemoteSpeaking = false;
  let liveInterruptCount = 0;

  const transcribe = vi.fn(async (_input: { audioBase64: string; mimeType: string }) => ({
    ok: true,
    text: 'Check my attention queue',
  }));
  const sendTurn = vi.fn(async (_text: string) => ({
    ok: true,
    reply: 'You have two items waiting.',
  }));
  const speak = vi.fn(async (_text: string, _settings: JarvisVoiceSettings): Promise<void> => {});
  const stopSpeaking = vi.fn();
  const onLiveUser = vi.fn();
  const onLiveAssistant = vi.fn();
  const onLiveAssistantDelta = vi.fn();
  const onError = vi.fn();

  const controller = new JarvisVoiceController(initial, {
    echoResumeDelayMs: 0,
    capsLockReleaseGraceMs: options?.capsLockReleaseGraceMs ?? 0,
    startCapture: (settings, callbacks) => {
      captureStartCount += 1;
      latestCaptureSettings = settings;
      latestCaptureCallbacks = callbacks;
      return {
        stop: (submit = true) => {
          captureStops.push(submit);
          if (submit) {
            callbacks.onFinalAudioReady({
              audioBase64: 'ZmFrZS1hdWRpbw==',
              mimeType: 'audio/webm',
            });
          }
        },
      };
    },
    transcribe,
    sendTurn,
    speak,
    stopSpeaking,
    createLiveSession: (): JarvisLiveSessionLike => ({
      connect: async (handlers) => {
        latestLiveHandlers = handlers;
      },
      disconnect: () => {
        liveDisconnectCount += 1;
        liveRemoteSpeaking = false;
      },
      setMicMuted: (muted) => {
        liveMicMuted = muted;
      },
      setSpeakerMuted: (muted) => {
        liveSpeakerMuted = muted;
      },
      isRemoteSpeaking: () => liveRemoteSpeaking,
      interrupt: () => {
        liveInterruptCount += 1;
        liveRemoteSpeaking = false;
      },
    }),
    onLiveUser,
    onLiveAssistant,
    onLiveAssistantDelta,
    onError,
  });

  controller.subscribe((snap) => {
    if (phases[phases.length - 1] !== snap.phase) {
      phases.push(snap.phase);
    }
  });

  return {
    controller,
    phases,
    captureStops,
    getCaptureCallbacks: () => latestCaptureCallbacks,
    getLatestCaptureSettings: () => latestCaptureSettings,
    getCaptureStartCount: () => captureStartCount,
    getLiveHandlers: () => latestLiveHandlers,
    getLiveDisconnectCount: () => liveDisconnectCount,
    getLiveMicMuted: () => liveMicMuted,
    getLiveSpeakerMuted: () => liveSpeakerMuted,
    setLiveRemoteSpeaking: (speaking: boolean) => {
      liveRemoteSpeaking = speaking;
    },
    getLiveInterruptCount: () => liveInterruptCount,
    transcribe,
    sendTurn,
    speak,
    stopSpeaking,
    onLiveUser,
    onLiveAssistant,
    onLiveAssistantDelta,
    onError,
  };
}

describe('JarvisVoiceController — Hands-Free, Live', () => {
  it('Hands-Free mode: VAD turn pauses mic during TTS (no echo) and auto-resumes listening; supports barge-in and clean stop', async () => {
    const h = makeHarness(applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'handsfree'));
    const speakDeferred = createDeferred<void>();
    h.speak.mockImplementationOnce(() => speakDeferred.promise);

    // Start Hands-Free loop
    h.controller.primaryClick();
    expect(h.controller.getSnapshot().handsFreeActive).toBe(true);
    expect(h.controller.getSnapshot().phase).toBe('listening');
    expect(h.getCaptureStartCount()).toBe(1);

    // Simulate VAD detecting end of speech turn
    h.getCaptureCallbacks()!.onFinalAudioReady({
      audioBase64: 'ZmFrZS12YWQtYXVkaW8=',
      mimeType: 'audio/webm',
    });

    // Wait until Jarvis is speaking; mic must NOT have restarted yet (prevents self-transcription)
    await vi.waitFor(() => {
      expect(h.controller.getSnapshot().phase).toBe('speaking');
    });
    expect(h.getCaptureStartCount()).toBe(1);

    // Finish TTS playback -> Hands-Free automatically resumes listening
    speakDeferred.resolve();
    await vi.waitFor(() => {
      expect(h.controller.getSnapshot().phase).toBe('listening');
      expect(h.getCaptureStartCount()).toBe(2);
    });

    // Second turn: test barge-in during speaking
    const secondSpeak = createDeferred<void>();
    h.speak.mockImplementationOnce(() => secondSpeak.promise);
    h.getCaptureCallbacks()!.onFinalAudioReady({ transcript: 'Second turn' });
    await vi.waitFor(() => {
      expect(h.controller.getSnapshot().phase).toBe('speaking');
    });

    // Barge-in interrupts TTS and immediately resumes listening while staying in hands-free
    h.controller.interrupt();
    expect(h.stopSpeaking).toHaveBeenCalled();
    expect(h.controller.getSnapshot().handsFreeActive).toBe(true);
    expect(h.controller.getSnapshot().phase).toBe('listening');
    expect(h.getCaptureStartCount()).toBe(3);

    // Clicking Stop voice input exits hands-free cleanly
    h.controller.primaryClick();
    expect(h.controller.getSnapshot().handsFreeActive).toBe(false);
    expect(h.controller.getSnapshot().phase).toBe('idle');
    expect(h.captureStops).toEqual([false]);
  });

  it('Hands-Free: empty, punctuation-only, and noise-hallucination transcripts do not sendTurn', async () => {
    const h = makeHarness(applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'handsfree'));
    h.controller.primaryClick();
    expect(h.controller.getSnapshot().phase).toBe('listening');

    h.getCaptureCallbacks()!.onFinalAudioReady({ transcript: '' });
    await vi.waitFor(() => {
      expect(h.controller.getSnapshot().phase).toBe('listening');
    });
    expect(h.sendTurn).not.toHaveBeenCalled();

    h.getCaptureCallbacks()!.onFinalAudioReady({ transcript: '...' });
    await Promise.resolve();
    await Promise.resolve();
    expect(h.sendTurn).not.toHaveBeenCalled();

    h.transcribe.mockResolvedValueOnce({ ok: true, text: 'Thank you.' });
    h.getCaptureCallbacks()!.onFinalAudioReady({
      audioBase64: 'ZmFrZQ==',
      mimeType: 'audio/webm',
    });
    await vi.waitFor(() => {
      expect(h.transcribe).toHaveBeenCalled();
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(h.sendTurn).not.toHaveBeenCalled();

    // Real speech still sends
    h.getCaptureCallbacks()!.onFinalAudioReady({ transcript: 'What is on my agenda?' });
    await vi.waitFor(() => {
      expect(h.sendTurn).toHaveBeenCalledWith('What is on my agenda?');
    });
  });

  it('cancelCapture / clearError abort without leaving sticky banners', () => {
    const h = makeHarness(applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'handsfree'));
    h.controller.primaryClick();
    expect(h.controller.getSnapshot().phase).toBe('listening');

    h.controller.cancelCapture();
    expect(h.controller.getSnapshot().phase).toBe('idle');
    expect(h.captureStops).toEqual([false]);
    expect(h.transcribe).not.toHaveBeenCalled();
    expect(h.sendTurn).not.toHaveBeenCalled();

    h.controller.primaryClick();
    h.getCaptureCallbacks()?.onError?.('That Jarvis thread is not in this library.');
    expect(h.controller.getSnapshot()).toMatchObject({
      phase: 'error',
      error: 'That Jarvis thread is not in this library.',
    });

    h.controller.clearError();
    expect(h.controller.getSnapshot()).toMatchObject({
      phase: 'idle',
      error: null,
    });
  });

  it('legacy pushStart / pushEnd are no-ops after Click/Push removal', () => {
    const h = makeHarness(applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'handsfree'));
    h.controller.pushStart();
    h.controller.pushEnd();
    expect(h.controller.getSnapshot().phase).toBe('idle');
    expect(h.getCaptureStartCount()).toBe(0);
  });

  it('Live mode: one-click WebRTC connect, live phase updates, mute toggle, and disconnect', () => {
    const h = makeHarness(applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'live'));

    h.controller.primaryClick();
    expect(h.controller.getSnapshot().phase).toBe('connecting');

    const live = h.getLiveHandlers()!;
    expect(live).toBeTruthy();

    live.onConnected?.();
    expect(h.controller.getSnapshot().liveConnected).toBe(true);
    expect(h.controller.getSnapshot().phase).toBe('live');

    live.onUserSpeechStarted?.();
    expect(h.controller.getSnapshot().phase).toBe('listening');
    live.onUser('What is on my agenda?');
    expect(h.onLiveUser).toHaveBeenCalledWith('What is on my agenda?');

    live.onAssistantThinking?.();
    expect(h.controller.getSnapshot().phase).toBe('thinking');
    live.onAssistantSpeakingStarted?.();
    expect(h.controller.getSnapshot().phase).toBe('speaking');
    live.onAssistantDelta('You have ');
    live.onAssistant('You have one meeting.');
    expect(h.onLiveAssistantDelta).toHaveBeenCalledWith('You have ');
    expect(h.onLiveAssistant).toHaveBeenCalledWith('You have one meeting.');

    // Mute toggle forwards to session
    h.controller.toggleLiveMicMute();
    expect(h.controller.getSnapshot().liveMicMuted).toBe(true);
    expect(h.getLiveMicMuted()).toBe(true);

    // Interrupt forwards to live session
    h.controller.interrupt();
    expect(h.getLiveInterruptCount()).toBe(1);
    expect(h.controller.getSnapshot().phase).toBe('live');

    // One-click stop disconnects cleanly
    h.controller.primaryClick();
    expect(h.getLiveDisconnectCount()).toBe(1);
    expect(h.controller.getSnapshot().liveConnected).toBe(false);
    expect(h.controller.getSnapshot().phase).toBe('idle');
  });

  it('tears down active sessions cleanly when switching modes or disposing on unmount', async () => {
    const h = makeHarness(applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'live'));
    h.controller.primaryClick();
    h.getLiveHandlers()!.onConnected?.();
    expect(h.controller.getSnapshot().liveConnected).toBe(true);

    // Switching from Live -> Hands-Free disconnects WebRTC
    h.controller.setSettings(applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'handsfree'));
    expect(h.getLiveDisconnectCount()).toBe(1);
    expect(h.controller.getSnapshot().liveConnected).toBe(false);
    expect(h.controller.getSnapshot().mode).toBe('handsfree');

    // Start Hands-Free and dispose mid-flight (unmount)
    const transcribeDeferred = createDeferred<{ ok: boolean; text: string }>();
    h.transcribe.mockImplementationOnce(() => transcribeDeferred.promise);
    h.controller.primaryClick();
    h.getCaptureCallbacks()!.onFinalAudioReady({
      audioBase64: 'ZmFrZQ==',
      mimeType: 'audio/webm',
    });
    expect(h.controller.getSnapshot().phase).toBe('transcribing');

    h.controller.dispose();
    expect(h.stopSpeaking).toHaveBeenCalled();

    // Late async transcription resolution after unmount must be ignored
    transcribeDeferred.resolve({ ok: true, text: 'Late ghost message' });
    await Promise.resolve();
    await Promise.resolve();
    expect(h.sendTurn).not.toHaveBeenCalled();
  });

  it('quick Start/Stop while getUserMedia is pending cleanly returns to idle instead of sticking in listening', async () => {
    const mediaDeferred = createDeferred<MediaStream>();
    const originalNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        mediaDevices: {
          getUserMedia: vi.fn(() => mediaDeferred.promise),
        },
      },
    });

    try {
      const { startVoiceCapture } = await import('./jarvisVoiceSession');
      const controller = new JarvisVoiceController(
        applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'handsfree'),
        {
          startCapture: startVoiceCapture,
          transcribe: vi.fn(async () => ({ ok: true, text: '' })),
          sendTurn: vi.fn(async () => ({ ok: true, reply: '' })),
          stopSpeaking: vi.fn(),
        },
      );

      controller.primaryClick();
      expect(controller.getSnapshot().phase).toBe('listening');

      // Stop before getUserMedia has resolved
      controller.primaryClick();
      await vi.waitFor(() => {
        expect(controller.getSnapshot().phase).toBe('idle');
      });

      // Late getUserMedia resolution must stop its tracks cleanly
      const stopTrack = vi.fn();
      mediaDeferred.resolve({
        getTracks: () => [{ stop: stopTrack }],
      } as unknown as MediaStream);
      await Promise.resolve();
      await Promise.resolve();
      expect(stopTrack).toHaveBeenCalledTimes(1);
      expect(controller.getSnapshot().phase).toBe('idle');
    } finally {
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: originalNavigator,
      });
    }
  });

  it('StrictMode mount -> cleanup -> remount keeps mode highlight and voice actions active', () => {
    let voice: JarvisVoiceSettings = DEFAULT_JARVIS_VOICE;
    let voiceSnap: JarvisVoiceSnapshot = createInitialJarvisVoiceSnapshot(voice);
    const controllerRef: { current: JarvisVoiceController | null } = { current: null };
    let captureStartCount = 0;

    const createVoiceController = () =>
      new JarvisVoiceController(voice, {
        echoResumeDelayMs: 0,
        startCapture: (_settings, callbacks) => {
          captureStartCount += 1;
          return {
            stop: (submit = true) => {
              if (submit) {
                callbacks.onFinalAudioReady({
                  audioBase64: 'ZmFrZS1hdWRpbw==',
                  mimeType: 'audio/webm',
                });
              }
            },
          };
        },
        transcribe: vi.fn(async () => ({ ok: true, text: 'hello' })),
        sendTurn: vi.fn(async () => ({ ok: true, reply: 'hi' })),
        speak: vi.fn(async () => {}),
        stopSpeaking: vi.fn(),
        createLiveSession: (): JarvisLiveSessionLike => ({
          connect: async () => {},
          disconnect: () => {},
          setMicMuted: () => {},
          setSpeakerMuted: () => {},
          interrupt: () => {},
        }),
      });

    const mountEffect = () => {
      const controller = createVoiceController();
      controllerRef.current = controller;
      const unsub = controller.subscribe((snap) => {
        voiceSnap = snap;
      });
      controller.setSettings(voice);
      voiceSnap = controller.getSnapshot();
      return () => {
        unsub();
        controller.dispose();
        if (controllerRef.current === controller) {
          controllerRef.current = null;
        }
      };
    };

    // React 18 StrictMode double-invoke: mount -> cleanup -> remount
    const cleanupFirstMount = mountEffect();
    cleanupFirstMount();
    expect(controllerRef.current).toBeNull();

    const cleanupSecondMount = mountEffect();
    expect(controllerRef.current).not.toBeNull();

    const selectMode = (mode: JarvisVoiceInteractionMode) => {
      voice = applyJarvisInteractionMode(voice, mode);
      controllerRef.current?.setSettings(voice);
    };

    const renderModeButtonsHtml = () =>
      renderToStaticMarkup(
        createElement(JarvisVoiceControls, {
          snapshot: voiceSnap,
          onSelectMode: selectMode,
          onPrimaryClick: () => controllerRef.current?.primaryClick(),
          onCancel: () => controllerRef.current?.cancelCapture(),
          onInterrupt: () => controllerRef.current?.interrupt(),
          onToggleLiveMicMute: () => controllerRef.current?.toggleLiveMicMute(),
        }),
      );

    for (const mode of ['handsfree', 'live'] as const) {
      selectMode(mode);
      expect(voiceSnap.mode).toBe(mode);
      const html = renderModeButtonsHtml();
      // Icon-only Live / Hands-Free toggles (no text badge or overflow menu)
      expect(html).toContain(`data-testid="jarvis-voice-mode-${mode}"`);
      expect(html).toContain(`data-voice-mode="${mode}"`);
      expect(html).toContain('data-testid="jarvis-voice-mode-selector"');
      expect(html).not.toContain('jarvis-voice-mode-overflow');
      expect(html).not.toContain('jarvis-voice-mode-badge');
      expect(html).toContain(`aria-label="${activeVoiceModeBadgeLabel(voiceSnap)}"`);
      expect(html).not.toMatch(/data-voice-mode="click"/);
      expect(html).not.toMatch(/data-voice-mode="ptt"/);
      expect(html).not.toMatch(/data-voice-mode="live-jarvis"/);
    }

    selectMode('handsfree');
    controllerRef.current?.primaryClick();
    expect(voiceSnap.phase).toBe('listening');
    expect(captureStartCount).toBe(1);
    controllerRef.current?.cancelCapture();
    expect(voiceSnap.phase).toBe('idle');

    cleanupSecondMount();
  });

  it('JarvisVoiceControls: disabled + disabledReason shows Not ready and reason text (never Ready)', () => {
    const idleSnap = createInitialJarvisVoiceSnapshot(DEFAULT_JARVIS_VOICE);
    const noop = () => undefined;

    for (const compact of [false, true]) {
      const html = renderToStaticMarkup(
        createElement(JarvisVoiceControls, {
          snapshot: idleSnap,
          disabled: true,
          disabledReason: 'Open a library to use Jarvis voice',
          compact,
          onSelectMode: noop,
          onPrimaryClick: noop,
          onCancel: noop,
          onInterrupt: noop,
          onToggleLiveMicMute: noop,
        }),
      );

      expect(html).toContain('Not ready');
      expect(html).not.toContain('>Ready<');
      expect(html).toContain('is-not-ready');
      expect(html).toContain('data-testid="jarvis-voice-disabled-reason"');
      expect(html).toContain('Open a library to use Jarvis voice');
      expect(html).toContain('title="Open a library to use Jarvis voice"');
      expect(html).toContain('data-testid="jarvis-voice-mode-selector"');
      expect(html).toContain('data-testid="jarvis-voice-mode-live"');
      expect(html).toContain('data-voice-mode="live"');
      expect(html).toContain('aria-label="Live"');
      expect(html).not.toContain('jarvis-voice-mode-overflow');
      expect(html).not.toContain('OpenAI Live');
      expect(html).not.toContain('Jarvis Live');
      expect(html).not.toContain('>Click<');
      expect(html).not.toContain('>Push<');
    }
  });

  it('JarvisVoiceControls: Live / Hands-Free are icon-only toggles (no text badge or overflow)', () => {
    const liveSnap = createInitialJarvisVoiceSnapshot(
      applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'live'),
    );
    const handsfreeSnap = createInitialJarvisVoiceSnapshot(
      applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'handsfree'),
    );
    expect(activeVoiceModeBadgeLabel(liveSnap)).toBe('Live');
    expect(activeVoiceModeBadgeLabel(handsfreeSnap)).toBe('Hands-Free');
    expect(DEFAULT_JARVIS_VOICE.interactionMode).toBe('live');

    const liveHtml = renderToStaticMarkup(
      createElement(JarvisVoiceControls, {
        snapshot: liveSnap,
        onSelectMode: () => undefined,
        onPrimaryClick: () => undefined,
        onCancel: () => undefined,
        onInterrupt: () => undefined,
        onToggleLiveMicMute: () => undefined,
      }),
    );
    expect(liveHtml).toContain('data-testid="jarvis-voice-mode-selector"');
    expect(liveHtml).toContain('data-testid="jarvis-voice-mode-live"');
    expect(liveHtml).toContain('data-voice-mode="live"');
    expect(liveHtml).toContain('aria-label="Live"');
    expect(liveHtml).toContain('aria-pressed="true"');
    expect(liveHtml).not.toContain('jarvis-voice-mode-overflow');
    expect(liveHtml).not.toContain('jarvis-voice-mode-badge');
    expect(liveHtml).not.toMatch(/>Live</);

    const hfHtml = renderToStaticMarkup(
      createElement(JarvisVoiceControls, {
        snapshot: handsfreeSnap,
        onSelectMode: () => undefined,
        onPrimaryClick: () => undefined,
        onCancel: () => undefined,
        onInterrupt: () => undefined,
        onToggleLiveMicMute: () => undefined,
      }),
    );
    expect(hfHtml).toContain('data-testid="jarvis-voice-mode-handsfree"');
    expect(hfHtml).toContain('data-voice-mode="handsfree"');
    expect(hfHtml).toContain('aria-label="Hands-Free"');
    expect(hfHtml).not.toContain('jarvis-voice-mode-overflow');
    expect(hfHtml).not.toMatch(/>Hands-Free</);

    const hiddenHtml = renderToStaticMarkup(
      createElement(JarvisVoiceControls, {
        snapshot: liveSnap,
        compact: true,
        hideModeSelector: true,
        onSelectMode: () => undefined,
        onPrimaryClick: () => undefined,
        onCancel: () => undefined,
        onInterrupt: () => undefined,
        onToggleLiveMicMute: () => undefined,
      }),
    );
    expect(hiddenHtml).not.toContain('jarvis-voice-mode-selector');
    expect(hiddenHtml).toContain('data-testid="jarvis-voice-primary-btn"');
    expect(hiddenHtml).toContain('>Ready<');
  });

  it('JarvisVoiceControls: renders snapshot.error visibly in both desktop and compact/phone modes', () => {
    const errorSnap: JarvisVoiceSnapshot = {
      ...createInitialJarvisVoiceSnapshot(DEFAULT_JARVIS_VOICE),
      phase: 'error',
      statusText: '',
      error: 'Microphone permission was blocked.',
    };
    const noop = () => undefined;

    for (const compact of [false, true]) {
      const html = renderToStaticMarkup(
        createElement(JarvisVoiceControls, {
          snapshot: errorSnap,
          compact,
          onSelectMode: noop,
          onPrimaryClick: noop,
          onCancel: noop,
          onInterrupt: noop,
          onToggleLiveMicMute: noop,
        }),
      );

      expect(html).toContain('Attention');
      expect(html).toContain('data-testid="jarvis-voice-error"');
      expect(html).toContain('role="alert"');
      expect(html).toContain('Microphone permission was blocked.');
    }
  });

  it('JarvisVoiceController: surfaces startCapture throws, live connect rejections, and TTS failures as error phase', async () => {
    const onError = vi.fn();
    const throwingCapture = new JarvisVoiceController(
      applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'handsfree'),
      {
        startCapture: () => {
          throw new Error(
            'Jarvis voice needs the BCC Phone shell mic bridge on this HTTP connection. Rebuild and sideload a current BCC Phone APK.',
          );
        },
        transcribe: vi.fn(async () => ({ ok: true, text: '' })),
        sendTurn: vi.fn(async () => ({ ok: true, reply: '' })),
        stopSpeaking: vi.fn(),
        onError,
      },
    );

    throwingCapture.primaryClick();
    expect(throwingCapture.getSnapshot().phase).toBe('error');
    expect(throwingCapture.getSnapshot().error).toMatch(/shell mic bridge/i);
    expect(throwingCapture.getSnapshot().error).not.toMatch(/not available in this window/i);
    expect(onError).toHaveBeenCalledWith(expect.stringMatching(/shell mic bridge/i));

    const rejectingLive = new JarvisVoiceController(
      applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'live'),
      {
        transcribe: vi.fn(async () => ({ ok: true, text: '' })),
        sendTurn: vi.fn(async () => ({ ok: true, reply: '' })),
        stopSpeaking: vi.fn(),
        createLiveSession: (): JarvisLiveSessionLike => ({
          connect: async () => {
            throw new Error('OpenAI API key is not configured.');
          },
          disconnect: () => undefined,
          setMicMuted: () => undefined,
          setSpeakerMuted: () => undefined,
          interrupt: () => undefined,
        }),
        onError,
      },
    );

    rejectingLive.primaryClick();
    await vi.waitFor(() => {
      expect(rejectingLive.getSnapshot().phase).toBe('error');
    });
    expect(rejectingLive.getSnapshot().error).toBe('OpenAI API key is not configured.');

    const h = makeHarness(applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'handsfree'));
    h.speak.mockRejectedValueOnce(new Error('OpenAI TTS synthesis failed.'));
    h.controller.primaryClick();
    h.getCaptureCallbacks()!.onFinalAudioReady({
      audioBase64: 'ZmFrZS1hdWRpbw==',
      mimeType: 'audio/webm',
    });
    await vi.waitFor(() => {
      expect(h.controller.getSnapshot().phase).toBe('error');
    });
    expect(h.controller.getSnapshot().error).toBe('OpenAI TTS synthesis failed.');
  });

  it('JarvisVoiceControls: renders externalError visibly when snapshot.error is null (preview / typed-turn TTS errors)', () => {
    const idleSnap = createInitialJarvisVoiceSnapshot(DEFAULT_JARVIS_VOICE);
    const noop = () => undefined;

    for (const compact of [false, true]) {
      const html = renderToStaticMarkup(
        createElement(JarvisVoiceControls, {
          snapshot: idleSnap,
          externalError: 'OpenAI API key is required for OpenAI TTS.',
          compact,
          onSelectMode: noop,
          onPrimaryClick: noop,
          onCancel: noop,
          onInterrupt: noop,
          onToggleLiveMicMute: noop,
        }),
      );

      expect(html).toContain('Attention');
      expect(html).toContain('data-voice-phase="error"');
      expect(html).toContain('data-testid="jarvis-voice-error"');
      expect(html).toContain('role="alert"');
      expect(html).toContain('OpenAI API key is required for OpenAI TTS.');
    }
  });

  it('defaultSpeak: completes voice turn when autoSpeak is true using voiceSynthesize + Blob Audio playback, and surfaces playback errors', async () => {
    const sampleBase64 = Buffer.from('ID3-controller-mp3').toString('base64');
    const playedUrls: string[] = [];
    let shouldFailPlay = false;

    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:controller-test/1') as unknown as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn() as unknown as typeof URL.revokeObjectURL;

    class FakeAudio {
      src: string;
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      error: { code: number; message?: string } | null = null;
      pause = vi.fn();
      play = vi.fn(() => {
        playedUrls.push(this.src);
        if (shouldFailPlay) {
          return Promise.reject(new Error('Speaker output failed'));
        }
        queueMicrotask(() => this.onended?.());
        return Promise.resolve();
      });
      constructor(src = '') {
        this.src = src;
      }
    }

    const voiceSynthesize = vi.fn(async () => ({
      ok: true,
      audioBase64: sampleBase64,
      mimeType: 'audio/mpeg',
    }));

    vi.stubGlobal('Audio', FakeAudio);
    vi.stubGlobal('window', {
      mmg: { jarvis: { voiceSynthesize } },
    });

    try {
      const onError = vi.fn();
      let captureCb: VoiceCaptureCallbacks | null = null;
      const controller = new JarvisVoiceController(
        {
          ...applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'handsfree'),
          autoSpeak: true,
          ttsProvider: 'openai',
          voice: 'cedar',
          speechRate: 1,
        },
        {
          echoResumeDelayMs: 0,
          startCapture: (_settings, callbacks) => {
            captureCb = callbacks;
            return {
              stop: (submit = true) => {
                if (submit) {
                  callbacks.onFinalAudioReady({
                    audioBase64: 'ZmFrZS1hdWRpbw==',
                    mimeType: 'audio/webm',
                  });
                }
              },
            };
          },
          transcribe: vi.fn(async () => ({ ok: true, text: 'Status check' })),
          sendTurn: vi.fn(async () => ({ ok: true, reply: 'All systems nominal.' })),
          onError,
        },
      );

      // Turn 1: succeeds and speaks via defaultSpeak -> voiceSynthesize -> Blob URL
      controller.primaryClick();
      captureCb!.onFinalAudioReady({
        audioBase64: 'ZmFrZS1hdWRpbw==',
        mimeType: 'audio/webm',
      });
      await vi.waitFor(() => {
        expect(controller.getSnapshot().phase).toBe('listening');
      });
      expect(captureCb).not.toBeNull();
      expect(voiceSynthesize).toHaveBeenCalledWith({
        text: 'All systems nominal.',
        voice: 'cedar',
        speed: 1,
      });
      expect(playedUrls).toEqual(['blob:controller-test/1']);
      expect(onError).not.toHaveBeenCalled();

      // Turn 2: audio.play() rejects -> controller surfaces exact error
      shouldFailPlay = true;
      captureCb!.onFinalAudioReady({
        audioBase64: 'ZmFrZS1hdWRpbw==',
        mimeType: 'audio/webm',
      });
      await vi.waitFor(() => {
        expect(controller.getSnapshot().phase).toBe('error');
      });
      expect(controller.getSnapshot().error).toBe('Audio playback failed: Speaker output failed');
      expect(onError).toHaveBeenCalledWith('Audio playback failed: Speaker output failed');
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
      vi.unstubAllGlobals();
    }
  });

  it('Live on Phone shell without WebRTC falls back to Hands-Free with VAD capture and completable turns', async () => {
    const originalNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { mediaDevices: undefined },
    });
    (globalThis as { BccPhoneShell?: { hasNativeMicCapture?: () => boolean; startNativeMicCapture?: () => void; stopNativeMicCapture?: () => void } }).BccPhoneShell = {
      hasNativeMicCapture: () => true,
      startNativeMicCapture: vi.fn(),
      stopNativeMicCapture: vi.fn(),
    };

    try {
      const h = makeHarness(applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'live'));
      h.controller.primaryClick();
      const snap = h.controller.getSnapshot();
      expect(snap.mode).toBe('live');
      expect(snap.handsFreeActive).toBe(true);
      expect(snap.liveConnected).toBe(false);
      expect(snap.phase).toBe('listening');
      expect(snap.statusText).toMatch(/Live unavailable — Hands-Free/i);
      expect(snap.error).toBeNull();
      expect(snap.statusText).not.toMatch(/not available in this window/i);
      expect(isLiveHandsFreeFallback(snap)).toBe(true);
      expect(phaseLabel(snap, false)).toBe('Hands-Free');
      expect(voiceModeButtonLabel('live', 'Live', snap)).toBe('Live unavailable — Hands-Free');
      expect(voiceModeButtonLabel('live', 'Live', snap)).not.toBe('Live');

      // Capture must use temporary handsfree settings so native/web VAD auto-ends turns
      expect(h.getLatestCaptureSettings()?.interactionMode).toBe('handsfree');
      expect(h.getCaptureStartCount()).toBe(1);

      // Button label matches Stop (not stuck on Start while title says Stop)
      expect(primaryButtonLabel(h.controller.getSnapshot())).toBe('Stop voice input');

      // Silence / VAD stop(true) completes a turn (does not discard)
      h.getCaptureCallbacks()!.onFinalAudioReady({
        audioBase64: 'ZmFrZS1hdWRpbw==',
        mimeType: 'audio/mp4',
      });
      await vi.waitFor(() => {
        expect(h.transcribe).toHaveBeenCalled();
      });
      await vi.waitFor(() => {
        expect(h.sendTurn).toHaveBeenCalledWith('Check my attention queue');
      });
      await vi.waitFor(() => {
        expect(h.getCaptureStartCount()).toBe(2);
      });
      expect(h.controller.getSnapshot().handsFreeActive).toBe(true);
      expect(h.getLatestCaptureSettings()?.interactionMode).toBe('handsfree');
    } finally {
      delete (globalThis as { BccPhoneShell?: unknown }).BccPhoneShell;
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: originalNavigator,
      });
    }
  });

  it('resumeAfterVisibility restarts Hands-Free listening after a brief suspend', () => {
    const h = makeHarness(applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'handsfree'));
    h.controller.primaryClick();
    expect(h.controller.getSnapshot().phase).toBe('listening');
    expect(h.getCaptureStartCount()).toBe(1);

    h.controller.resumeAfterVisibility();
    expect(h.getCaptureStartCount()).toBe(2);
    expect(h.controller.getSnapshot().handsFreeActive).toBe(true);
    expect(h.controller.getSnapshot().phase).toBe('listening');

    h.controller.setCapsLockHeld(true);
    const startsWhilePaused = h.getCaptureStartCount();
    h.controller.resumeAfterVisibility();
    expect(h.getCaptureStartCount()).toBe(startsWhilePaused);

    h.controller.stopAll();
    h.controller.resumeAfterVisibility();
    expect(h.getCaptureStartCount()).toBe(startsWhilePaused);
  });

  it('Caps Lock hold pauses Hands-Free capture and resumes on release', () => {
    const h = makeHarness(applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'handsfree'));
    h.controller.primaryClick();
    expect(h.controller.getSnapshot().phase).toBe('listening');
    expect(h.getCaptureStartCount()).toBe(1);

    h.controller.setCapsLockHeld(true);
    expect(h.controller.getSnapshot().capsLockPaused).toBe(true);
    expect(h.controller.getSnapshot().handsFreeActive).toBe(true);
    expect(h.controller.getSnapshot().statusText).toMatch(/Caps Lock|WhisperFlow/i);
    expect(h.captureStops.length).toBeGreaterThanOrEqual(1);
    expect(h.captureStops[h.captureStops.length - 1]).toBe(false);
    expect(h.transcribe).not.toHaveBeenCalled();
    expect(h.sendTurn).not.toHaveBeenCalled();

    const startsAfterPause = h.getCaptureStartCount();
    h.controller.setCapsLockHeld(false);
    expect(h.controller.getSnapshot().capsLockPaused).toBe(false);
    expect(h.controller.getSnapshot().handsFreeActive).toBe(true);
    expect(h.getCaptureStartCount()).toBe(startsAfterPause + 1);
    expect(h.controller.getSnapshot().phase).toBe('listening');
  });

  it('Caps Lock hold mutes Live mic and unmutes on release; setting off is a no-op', () => {
    const h = makeHarness(applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'live'));
    h.controller.primaryClick();
    h.getLiveHandlers()!.onConnected?.();
    expect(h.controller.getSnapshot().liveConnected).toBe(true);
    expect(h.getLiveMicMuted()).toBeNull();

    h.controller.setCapsLockHeld(true);
    expect(h.controller.getSnapshot().capsLockPaused).toBe(true);
    expect(h.controller.getSnapshot().liveMicMuted).toBe(true);
    expect(h.getLiveMicMuted()).toBe(true);
    expect(h.controller.getSnapshot().statusText).toMatch(/Caps Lock|WhisperFlow/i);

    h.controller.setCapsLockHeld(false);
    expect(h.controller.getSnapshot().capsLockPaused).toBe(false);
    expect(h.controller.getSnapshot().liveMicMuted).toBe(false);
    expect(h.getLiveMicMuted()).toBe(false);

    h.controller.setSettings({
      ...applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'live'),
      pauseWhileCapsLock: false,
    });
    h.controller.setCapsLockHeld(true);
    expect(h.controller.getSnapshot().capsLockPaused).toBe(false);
    expect(h.controller.getSnapshot().liveMicMuted).toBe(false);
  });

  it('Caps Lock already held before Live connects mutes mic onConnected', () => {
    const h = makeHarness(applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'live'));
    h.controller.setCapsLockHeld(true);
    h.controller.primaryClick();
    expect(h.controller.getSnapshot().phase).toBe('connecting');
    expect(h.controller.getSnapshot().capsLockPaused).toBe(true);

    h.getLiveHandlers()!.onConnected?.();
    expect(h.controller.getSnapshot().liveConnected).toBe(true);
    expect(h.controller.getSnapshot().capsLockPaused).toBe(true);
    expect(h.controller.getSnapshot().liveMicMuted).toBe(true);
    expect(h.getLiveMicMuted()).toBe(true);
  });

  it('Caps Lock gate modes: hold_or_toggle (default), hold_only, and toggle_only', () => {
    // 1. Default hold_or_toggle blocks on BOTH physical hold AND toggle/lock ON
    const h = makeHarness(applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'live'));
    h.controller.primaryClick();
    h.getLiveHandlers()!.onConnected?.();
    expect(h.controller.getSnapshot().capsLockPaused).toBe(false);

    // Toggle/lock ON without physical hold
    h.controller.setCapsLockState({ held: false, toggled: true });
    expect(h.controller.getSnapshot().capsLockPaused).toBe(true);
    expect(h.controller.getSnapshot().liveMicMuted).toBe(true);
    expect(h.getLiveMicMuted()).toBe(true);

    // Unlock → resumes
    h.controller.setCapsLockState({ held: false, toggled: false });
    expect(h.controller.getSnapshot().capsLockPaused).toBe(false);
    expect(h.controller.getSnapshot().liveMicMuted).toBe(false);

    // 2. hold_only ignores toggle/lock ON, blocks on physical hold
    h.controller.setSettings({
      ...applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'live'),
      capsLockGateMode: 'hold_only',
    });
    h.controller.setCapsLockState({ held: false, toggled: true });
    expect(h.controller.getSnapshot().capsLockPaused).toBe(false);
    expect(h.controller.getSnapshot().liveMicMuted).toBe(false);

    h.controller.setCapsLockState({ held: true, toggled: false });
    expect(h.controller.getSnapshot().capsLockPaused).toBe(true);
    expect(h.controller.getSnapshot().liveMicMuted).toBe(true);

    // 3. toggle_only ignores physical hold, blocks on toggle/lock ON
    h.controller.setSettings({
      ...applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'live'),
      capsLockGateMode: 'toggle_only',
    });
    expect(h.controller.getSnapshot().capsLockPaused).toBe(false);
    expect(h.controller.getSnapshot().liveMicMuted).toBe(false);

    h.controller.setCapsLockState({ held: false, toggled: true });
    expect(h.controller.getSnapshot().capsLockPaused).toBe(true);
    expect(h.controller.getSnapshot().liveMicMuted).toBe(true);
  });

  it('Caps Lock release grace (~350ms) keeps mic hard-muted after release and blocks transcript leak', () => {
    vi.useFakeTimers();
    try {
      const h = makeHarness(applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'live'), {
        capsLockReleaseGraceMs: 350,
      });
      h.controller.primaryClick();
      h.getLiveHandlers()!.onConnected?.();

      // Engage toggle/lock
      h.controller.setCapsLockState({ held: false, toggled: true });
      expect(h.controller.getSnapshot().capsLockPaused).toBe(true);
      expect(h.controller.getSnapshot().liveMicMuted).toBe(true);

      // Any late Live user speech/transcript while gated must be dropped (zero leak)
      h.getLiveHandlers()!.onUserSpeechStarted?.();
      h.getLiveHandlers()!.onUserInterimTranscript?.('whisperflow dictation');
      h.getLiveHandlers()!.onUser('whisperflow dictation');
      expect(h.onLiveUser).not.toHaveBeenCalled();

      // Disengage Caps Lock → stays paused during 350ms tail grace
      h.controller.setCapsLockState({ held: false, toggled: false });
      vi.advanceTimersByTime(200);
      expect(h.controller.getSnapshot().capsLockPaused).toBe(true);
      expect(h.controller.getSnapshot().liveMicMuted).toBe(true);

      // Tail speech arriving during grace is still dropped
      h.getLiveHandlers()!.onUser('tail leak word');
      expect(h.onLiveUser).not.toHaveBeenCalled();

      // Re-engaging before grace expires cancels unmute
      h.controller.setCapsLockState({ held: true, toggled: false });
      vi.advanceTimersByTime(500);
      expect(h.controller.getSnapshot().capsLockPaused).toBe(true);
      expect(h.controller.getSnapshot().liveMicMuted).toBe(true);

      // Release and let full 350ms grace elapse → mic reopens cleanly
      h.controller.setCapsLockState({ held: false, toggled: false });
      vi.advanceTimersByTime(350);
      expect(h.controller.getSnapshot().capsLockPaused).toBe(false);
      expect(h.controller.getSnapshot().liveMicMuted).toBe(false);
      expect(h.getLiveMicMuted()).toBe(false);

      // Real speech after grace now passes through
      h.getLiveHandlers()!.onUser('What is on my calendar?');
      expect(h.onLiveUser).toHaveBeenCalledWith('What is on my calendar?');
    } finally {
      vi.useRealTimers();
    }
  });

  it('Hands-Free: discards buffered capture and zero transcripts leak while Caps Lock gated or in grace', async () => {
    vi.useFakeTimers();
    try {
      const h = makeHarness(applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'handsfree'), {
        capsLockReleaseGraceMs: 350,
      });
      h.controller.primaryClick();
      expect(h.controller.getSnapshot().phase).toBe('listening');
      const capturedCb = h.getCaptureCallbacks()!;

      // Engage Caps Lock toggle ON → stops capture with submit=false
      h.controller.setCapsLockState({ held: false, toggled: true });
      expect(h.controller.getSnapshot().capsLockPaused).toBe(true);
      expect(h.captureStops[h.captureStops.length - 1]).toBe(false);

      // Simulate late audio callback arriving while gated
      capturedCb.onFinalAudioReady({
        audioBase64: 'ZmFrZS13aGlzcGVyZmxvdw==',
        mimeType: 'audio/webm',
      });
      await Promise.resolve();
      expect(h.transcribe).not.toHaveBeenCalled();
      expect(h.sendTurn).not.toHaveBeenCalled();

      // Release → still paused during 350ms tail grace
      const startsBeforeRelease = h.getCaptureStartCount();
      h.controller.setCapsLockState({ held: false, toggled: false });
      vi.advanceTimersByTime(250);
      expect(h.controller.getSnapshot().capsLockPaused).toBe(true);
      expect(h.getCaptureStartCount()).toBe(startsBeforeRelease);

      // After 350ms grace → resumes Hands-Free capture
      vi.advanceTimersByTime(100);
      expect(h.controller.getSnapshot().capsLockPaused).toBe(false);
      expect(h.getCaptureStartCount()).toBe(startsBeforeRelease + 1);
      expect(h.controller.getSnapshot().phase).toBe('listening');
    } finally {
      vi.useRealTimers();
    }
  });

  it('dictationAppActive pauses Live, cancels active response, guards assistant callbacks while gated, and honours release grace', () => {
    vi.useFakeTimers();
    try {
      const setMicMutedCalls: Array<{ muted: boolean; options?: { cancelActiveResponse?: boolean } }> = [];
      let liveHandlers: LiveHandlers | null = null;
      const onLiveAssistantDelta = vi.fn();
      const onLiveAssistant = vi.fn();

      const controller = new JarvisVoiceController(
        applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'live'),
        {
          transcribe: vi.fn().mockResolvedValue({ ok: true, text: '' }),
          sendTurn: vi.fn().mockResolvedValue({ ok: true, reply: '' }),
          createLiveSession: () => ({
            connect: async (handlers) => {
              liveHandlers = handlers;
            },
            disconnect: () => undefined,
            setMicMuted: (muted, options) => {
              setMicMutedCalls.push({ muted, options });
            },
            setSpeakerMuted: () => undefined,
            interrupt: () => undefined,
          }),
          onLiveAssistantDelta,
          onLiveAssistant,
          capsLockReleaseGraceMs: 350,
        },
      );

      controller.primaryClick();
      liveHandlers!.onConnected?.();
      expect(controller.getSnapshot().capsLockPaused).toBe(false);

      // Wispr Flow hands-free dictation activates mic capture (Caps Lock held=false, toggled=false)
      controller.setCapsLockState({ held: false, toggled: false, dictationAppActive: true });
      expect(controller.getSnapshot().capsLockPaused).toBe(true);
      expect(controller.getSnapshot().liveMicMuted).toBe(true);
      expect(controller.getSnapshot().statusText).toBe('Paused — Caps Lock / WhisperFlow');
      expect(setMicMutedCalls[setMicMutedCalls.length - 1]).toEqual({
        muted: true,
        options: { cancelActiveResponse: true },
      });

      // Late assistant callbacks arriving while gated must NOT overwrite paused status or emit replies
      liveHandlers!.onAssistantThinking?.();
      liveHandlers!.onAssistantSpeakingStarted?.();
      liveHandlers!.onAssistantDelta('Stray reply chunk');
      liveHandlers!.onAssistant('Stray full reply');
      liveHandlers!.onStatus('Live (Gemini) — speak anytime.');
      expect(controller.getSnapshot().capsLockPaused).toBe(true);
      expect(controller.getSnapshot().phase).toBe('live');
      expect(controller.getSnapshot().statusText).toBe('Paused — Caps Lock / WhisperFlow');
      expect(onLiveAssistantDelta).not.toHaveBeenCalled();
      expect(onLiveAssistant).not.toHaveBeenCalled();

      // Wispr Flow stops mic capture → stays paused during 350ms tail grace
      controller.setCapsLockState({ held: false, toggled: false, dictationAppActive: false });
      vi.advanceTimersByTime(200);
      expect(controller.getSnapshot().capsLockPaused).toBe(true);
      liveHandlers!.onAssistant('Tail reply during grace');
      expect(onLiveAssistant).not.toHaveBeenCalled();

      // After full 350ms grace → unmutes and resumes cleanly
      vi.advanceTimersByTime(150);
      expect(controller.getSnapshot().capsLockPaused).toBe(false);
      expect(controller.getSnapshot().liveMicMuted).toBe(false);
      expect(setMicMutedCalls[setMicMutedCalls.length - 1]).toEqual({
        muted: false,
        options: undefined,
      });

      // Normal assistant callbacks work again after grace
      liveHandlers!.onAssistant('Welcome back.');
      expect(onLiveAssistant).toHaveBeenCalledWith('Welcome back.');
      controller.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('JarvisVoiceControls shows "Paused — Caps Lock / WhisperFlow" with lock icon when gated', () => {
    const pausedSnap: JarvisVoiceSnapshot = {
      ...createInitialJarvisVoiceSnapshot(DEFAULT_JARVIS_VOICE),
      phase: 'live',
      liveConnected: true,
      liveMicMuted: true,
      capsLockPaused: true,
      statusText: 'Paused — Caps Lock / WhisperFlow',
    };
    const noop = () => undefined;
    const html = renderToStaticMarkup(
      createElement(JarvisVoiceControls, {
        snapshot: pausedSnap,
        onSelectMode: noop,
        onPrimaryClick: noop,
        onCancel: noop,
        onInterrupt: noop,
        onToggleLiveMicMute: noop,
      }),
    );
    expect(html).toContain('Paused — Caps Lock / WhisperFlow');
    expect(html).toContain('jarvis-caps-lock-icon');
    expect(html).toContain('data-voice-phase="paused"');
  });

  it('isCapsLockHoldKeyEvent treats CapsLock keydown/keyup as hold and ignores key-repeat', async () => {
    const { isCapsLockHoldKeyEvent } = await import('./jarvisVoiceController');
    expect(
      isCapsLockHoldKeyEvent({ code: 'CapsLock', key: 'CapsLock', type: 'keydown', repeat: false }),
    ).toBe(true);
    expect(
      isCapsLockHoldKeyEvent({ code: 'CapsLock', key: 'CapsLock', type: 'keydown', repeat: true }),
    ).toBe(false);
    expect(
      isCapsLockHoldKeyEvent({ code: 'CapsLock', key: 'CapsLock', type: 'keyup', repeat: false }),
    ).toBe(true);
    expect(
      isCapsLockHoldKeyEvent({ code: 'KeyA', key: 'a', type: 'keydown', repeat: false }),
    ).toBe(false);
  });

  it('Live on Phone shell WITH WebRTC uses JarvisLiveSession (no silent Hands-Free fallback)', () => {
    const originalNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { mediaDevices: { getUserMedia: vi.fn() } },
    });
    vi.stubGlobal(
      'RTCPeerConnection',
      class RTCPeerConnection {
        /* secure-context stub */
      },
    );
    (globalThis as { BccPhoneShell?: { hasNativeMicCapture?: () => boolean; startNativeMicCapture?: () => void; stopNativeMicCapture?: () => void } }).BccPhoneShell = {
      hasNativeMicCapture: () => true,
      startNativeMicCapture: vi.fn(),
      stopNativeMicCapture: vi.fn(),
    };

    try {
      const h = makeHarness(applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'live'));
      h.controller.primaryClick();
      expect(h.getLiveHandlers()).toBeTruthy();
      expect(h.getCaptureStartCount()).toBe(0);
      expect(h.controller.getSnapshot().handsFreeActive).toBe(false);
      expect(h.controller.getSnapshot().liveConnected).toBe(false);
      expect(h.controller.getSnapshot().phase).toBe('connecting');
      expect(isLiveHandsFreeFallback(h.controller.getSnapshot())).toBe(false);

      h.getLiveHandlers()!.onConnected?.();
      expect(h.controller.getSnapshot().liveConnected).toBe(true);
      expect(h.controller.getSnapshot().phase).toBe('live');
      expect(phaseLabel(h.controller.getSnapshot(), false)).toBe('Live');
      expect(voiceModeButtonLabel('live', 'Live', h.controller.getSnapshot())).toBe('Live');
    } finally {
      delete (globalThis as { BccPhoneShell?: unknown }).BccPhoneShell;
      vi.unstubAllGlobals();
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: originalNavigator,
      });
    }
  });

  it('Hands-Free streaming: TTS speaking phase starts before sendTurnStreaming resolves', async () => {
    const SAMPLE_MP3_BASE64 = Buffer.from('ID3-mock-mp3-audio-bytes').toString('base64');
    class FakeAudio {
      src: string;
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      error: { code: number; message?: string } | null = null;
      paused = false;
      pause = vi.fn(() => {
        this.paused = true;
      });
      play = vi.fn(() => {
        queueMicrotask(() => this.onended?.());
        return Promise.resolve();
      });
      constructor(src = '') {
        this.src = src;
      }
    }
    vi.stubGlobal('Audio', FakeAudio);
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:jarvis-stream-test/1') as unknown as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn() as unknown as typeof URL.revokeObjectURL;

    const voiceSynthesize = vi.fn(async () => ({
      ok: true,
      audioBase64: SAMPLE_MP3_BASE64,
      mimeType: 'audio/mpeg',
    }));
    vi.stubGlobal('window', {
      mmg: { jarvis: { voiceSynthesize } },
    });

    let releaseTurn!: (value: { ok: boolean; reply: string }) => void;
    const turnGate = new Promise<{ ok: boolean; reply: string }>((resolve) => {
      releaseTurn = resolve;
    });
    const sendTurn = vi.fn(async () => ({ ok: true, reply: 'should not be used' }));
    const speak = vi.fn(async () => undefined);
    const sendTurnStreaming = vi.fn(async (_text: string, onDelta: (delta: string) => void) => {
      onDelta('Hello world. ');
      await Promise.resolve();
      await Promise.resolve();
      const result = await turnGate;
      onDelta('More detail follows.');
      return result;
    });

    const phases: JarvisVoicePhase[] = [];
    let captureCallbacks: VoiceCaptureCallbacks | null = null;
    const controller = new JarvisVoiceController(
      applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'handsfree'),
      {
        echoResumeDelayMs: 0,
        startCapture: (_settings, callbacks) => {
          captureCallbacks = callbacks;
          return {
            stop: (submit = true) => {
              if (submit) {
                callbacks.onFinalAudioReady({
                  audioBase64: 'ZmFrZS1hdWRpbw==',
                  mimeType: 'audio/webm',
                });
              }
            },
          };
        },
        transcribe: vi.fn(async () => ({ ok: true, text: 'Say hello' })),
        sendTurn,
        sendTurnStreaming,
        speak,
        stopSpeaking: () => stopSpeaking(),
      },
    );
    controller.subscribe((snap) => {
      if (phases[phases.length - 1] !== snap.phase) phases.push(snap.phase);
    });

    try {
      controller.primaryClick();
      captureCallbacks!.onFinalAudioReady({
        audioBase64: 'ZmFrZS1hdWRpbw==',
        mimeType: 'audio/webm',
      });

      await vi.waitFor(() => {
        expect(sendTurnStreaming).toHaveBeenCalled();
      });
      await vi.waitFor(() => {
        expect(controller.getSnapshot().phase).toBe('speaking');
      });
      expect(phases).toContain('speaking');
      expect(sendTurn).not.toHaveBeenCalled();
      expect(speak).not.toHaveBeenCalled();
      expect(voiceSynthesize).toHaveBeenCalled();

      releaseTurn({ ok: true, reply: 'Hello world. More detail follows.' });
      await vi.waitFor(() => {
        expect(controller.getSnapshot().phase).toBe('listening');
      });
    } finally {
      controller.dispose();
      stopSpeaking();
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
      vi.unstubAllGlobals();
    }
  });

  it('speakAnnouncement: speaks when Live is free, refuses while speaking / interim / remote audio', async () => {
    const h = makeHarness(applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'live'));
    const {
      controller,
      speak,
      getLiveHandlers,
      getLiveMicMuted,
      getLiveSpeakerMuted,
      setLiveRemoteSpeaking,
    } = h;
    try {
      controller.primaryClick();
      const handlers = getLiveHandlers();
      expect(handlers?.onConnected).toBeTypeOf('function');
      expect(handlers?.onAssistantSpeakingStarted).toBeTypeOf('function');
      handlers!.onConnected!();
      expect(controller.getSnapshot().phase).toBe('live');

      const ok = await controller.speakAnnouncement('Waiting for you: Ship toast is ready to Verify.');
      expect(ok).toBe(true);
      expect(speak).toHaveBeenCalled();
      expect(getLiveMicMuted()).toBe(false);
      expect(getLiveSpeakerMuted()).toBe(false);
      expect(controller.getSnapshot().phase).toBe('live');

      handlers!.onUserSpeechStarted!();
      expect(controller.getSnapshot().phase).toBe('listening');
      expect(await controller.speakAnnouncement('Should not barge owner speech.')).toBe(false);
      handlers!.onUserSpeechStopped!();
      expect(controller.getSnapshot().phase).toBe('live');

      handlers!.onUserInterimTranscript?.('partial');
      expect(await controller.speakAnnouncement('Should not barge interim.')).toBe(false);
      handlers!.onUserInterimTranscript?.('');

      setLiveRemoteSpeaking(true);
      expect(controller.isLiveRemoteSpeaking()).toBe(true);
      expect(await controller.speakAnnouncement('Should not barge Live remote.')).toBe(false);
      setLiveRemoteSpeaking(false);

      handlers!.onAssistantSpeakingStarted!();
      expect(controller.getSnapshot().phase).toBe('speaking');
      expect(await controller.speakAnnouncement('Should not barge.')).toBe(false);
    } finally {
      controller.dispose();
    }
  });
});
