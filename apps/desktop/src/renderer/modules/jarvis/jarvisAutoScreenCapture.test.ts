import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_JARVIS_VOICE,
  applyJarvisInteractionMode,
} from '@mmg/domain/jarvis/voice';
import { describeBccScreen } from '@mmg/domain/jarvis/navigation';
import {
  createLiveAutoScreenCaptureTrigger,
  resolveTurnAutoSnapshot,
  type JarvisTurnSnapshot,
} from './jarvisAutoScreenCapture';
import {
  JarvisGlobalContext,
  type JarvisGlobalContextValue,
} from './JarvisGlobalContext';
import { JarvisPage } from './JarvisPage';
import {
  JarvisVoiceController,
  createInitialJarvisVoiceSnapshot,
  type JarvisLiveSessionLike,
} from './jarvisVoiceController';
import type { LiveHandlers } from './jarvisVoiceSession';

const HERE = path.dirname(fileURLToPath(import.meta.url));

describe('Jarvis auto-screenshot on screen-reference speech/text', () => {
  it('Hands-Free/typed turn matching screen phrase auto-captures and attaches imageDataUrl on the same turn', async () => {
    let pending: JarvisTurnSnapshot | null = null;
    const captureForTurn = vi.fn(async () => {
      pending = {
        dataUrl: 'data:image/png;base64,AUTO_SHOT_1',
        screenLabel: 'Tasks',
        capturedAt: '2026-12-09T00:00:00.000Z',
      };
      return true;
    });

    const attached = await resolveTurnAutoSnapshot({
      text: "Hey Jarvis, look at what's on my screen right now",
      enabled: true,
      existingSnapshot: pending,
      captureForTurn,
      readCapturedSnapshot: () => pending,
    });

    expect(captureForTurn).toHaveBeenCalledTimes(1);
    expect(attached?.dataUrl).toBe('data:image/png;base64,AUTO_SHOT_1');
  });

  it('Toggle OFF suppresses auto-capture on turns and Live transcripts', async () => {
    const captureForTurn = vi.fn(async () => true);
    const attached = await resolveTurnAutoSnapshot({
      text: 'look at my screen',
      enabled: false,
      existingSnapshot: null,
      captureForTurn,
      readCapturedSnapshot: () => null,
    });
    expect(captureForTurn).not.toHaveBeenCalled();
    expect(attached).toBeNull();

    const captureForLive = vi.fn(async () => true);
    const liveTrigger = createLiveAutoScreenCaptureTrigger({
      isEnabled: () => false,
      isLiveConnected: () => true,
      captureForLive,
    });
    expect(liveTrigger.onTranscript('look at my screen')).toBe(false);
    expect(captureForLive).not.toHaveBeenCalled();
  });

  it('does not overwrite an already-attached manual snapshot', async () => {
    const manualSnapshot: JarvisTurnSnapshot = {
      dataUrl: 'data:image/png;base64,MANUAL_SHOT',
      screenLabel: 'Wiki',
      capturedAt: '2026-12-09T00:00:00.000Z',
    };
    const captureForTurn = vi.fn(async () => true);

    const attached = await resolveTurnAutoSnapshot({
      text: 'look at my screen and explain this',
      enabled: true,
      existingSnapshot: manualSnapshot,
      captureForTurn,
      readCapturedSnapshot: () => null,
    });

    expect(captureForTurn).not.toHaveBeenCalled();
    expect(attached).toBe(manualSnapshot);
  });

  it('Live interim + final transcript matching screen phrase invokes capture once within cooldown window', async () => {
    let now = 10_000;
    let liveHandlers: LiveHandlers | null = null;
    const sendImage = vi.fn(() => true);

    const fakeSession: JarvisLiveSessionLike = {
      connect: vi.fn(async (handlers: LiveHandlers) => {
        liveHandlers = handlers;
        handlers.onConnected?.();
      }),
      disconnect: vi.fn(),
      setMicMuted: vi.fn(),
      setSpeakerMuted: vi.fn(),
      interrupt: vi.fn(),
      sendImage,
    };

    const captureScreenSnapshot = vi.fn(async () => {
      controller.sendLiveImage('data:image/png;base64,LIVE_SHOT');
      return true;
    });

    const trigger = createLiveAutoScreenCaptureTrigger({
      isEnabled: () => true,
      isLiveConnected: () => controller.getSnapshot().liveConnected,
      captureForLive: captureScreenSnapshot,
      cooldownMs: 9_000,
      now: () => now,
    });

    const controller = new JarvisVoiceController(
      applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'live'),
      {
        transcribe: async () => ({ ok: true, text: '' }),
        sendTurn: async () => ({ ok: true, reply: '' }),
        createLiveSession: () => fakeSession,
        onLiveUserInterim: (text) => {
          trigger.onTranscript(text);
        },
        onLiveUser: (text) => {
          trigger.onTranscript(text);
        },
      },
    );

    controller.primaryClick();
    await Promise.resolve();
    expect(controller.getSnapshot().liveConnected).toBe(true);

    // Interim transcript matches -> triggers capture once
    liveHandlers!.onUserInterimTranscript?.('can you look at my screen');
    await Promise.resolve();
    expect(captureScreenSnapshot).toHaveBeenCalledTimes(1);
    expect(sendImage).toHaveBeenCalledTimes(1);

    // Final transcript of same utterance 1s later -> suppressed by cooldown
    now += 1_000;
    liveHandlers!.onUser('can you look at my screen and check this?');
    await Promise.resolve();
    expect(captureScreenSnapshot).toHaveBeenCalledTimes(1);

    // After cooldown window elapses -> next screen reference triggers capture again
    now += 9_000;
    liveHandlers!.onUser('what is on my screen now?');
    await Promise.resolve();
    expect(captureScreenSnapshot).toHaveBeenCalledTimes(2);
    expect(sendImage).toHaveBeenCalledTimes(2);

    controller.dispose();
  });

  it('renders the Auto-capture screen toggle on Desktop JarvisPage and keeps Desktop + Phone parity', () => {
    const voice = applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'live');
    const voiceSnap = createInitialJarvisVoiceSnapshot(voice);
    const ctxValue: JarvisGlobalContextValue = {
      threads: [{ id: 't-1', principalId: 'principal_owner', title: 'Owner', createdAt: '', updatedAt: '' }],
      threadId: 't-1',
      messages: [],
      mode: 'agent',
      setMode: vi.fn(),
      sending: false,
      streamText: '',
      toolActivity: '',
      statusLine: '',
      modelLabel: 'Model: gpt-4o-mini',
      jarvisConnectionId: null,
      jarvisModel: '',
      jarvisDefaultModel: 'gpt-4o-mini',
      jarvisModelOptions: ['gpt-4o-mini'],
      jarvisConnections: [],
      jarvisRealtimeModels: [],
      setJarvisModel: vi.fn(),
      selectJarvisChatModel: vi.fn(),
      voice,
      voiceSnap,
      isVoiceActive: false,
      previewSpeaking: false,
      playbackError: null,
      setPlaybackError: vi.fn(),
      systemVoices: [],
      personas: [],
      activePersonaId: 'default-jarvis',
      activeScreen: describeBccScreen('/jarvis'),
      pendingSnapshot: null,
      captureScreenSnapshot: vi.fn(async () => false),
      clearScreenSnapshot: vi.fn(),
      latestReplySnippet: '',
      refresh: vi.fn(async () => {}),
      createThread: vi.fn(async () => {}),
      renameThread: vi.fn(async () => {}),
      deleteThread: vi.fn(async () => {}),
      switchPersona: vi.fn(async () => {}),
      updatePersonaState: vi.fn(),
      sendText: vi.fn(async () => ({ ok: true, reply: 'Done.' })),
      cancelTurn: vi.fn(async () => {}),
      patchVoice: vi.fn(),
      selectInteractionMode: vi.fn(),
      previewVoice: vi.fn(),
      primaryClick: vi.fn(),
      pushStart: vi.fn(),
      pushEnd: vi.fn(),
      cancelCapture: vi.fn(),
      interrupt: vi.fn(),
      toggleLiveMicMute: vi.fn(),
      stopAll: vi.fn(),
      summonJarvis: vi.fn(),
      browserOpen: false,
      browserUrl: '',
      openBrowserUrl: vi.fn(() => true),
      toggleBrowser: vi.fn(),
      closeBrowser: vi.fn(),
    };

    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/jarvis'] },
        createElement(
          JarvisGlobalContext.Provider,
          { value: ctxValue },
          createElement(JarvisPage),
        ),
      ),
    );
    expect(html).toContain('data-testid="jarvis-auto-screen-capture-toggle"');
    expect(html).toContain('Auto-capture screen when referenced');
    expect(html).toContain('aria-pressed="true"');

    // Verify Desktop + Phone parity wiring
    const desktopCtxSrc = fs.readFileSync(path.resolve(HERE, './JarvisGlobalContext.tsx'), 'utf8');
    const phoneJarvisSrc = fs.readFileSync(path.resolve(HERE, '../../phone/PhoneJarvis.tsx'), 'utf8');
    for (const src of [desktopCtxSrc, phoneJarvisSrc]) {
      expect(src).toContain('resolveTurnAutoSnapshot');
      expect(src).toContain('createLiveAutoScreenCaptureTrigger');
      expect(src).toContain('onLiveUserInterim');
      expect(src).toContain('Auto-captured ${screenLabel} for Jarvis');
      expect(src).toContain('imageDataUrl: attachedSnapshot.dataUrl');
    }
    expect(phoneJarvisSrc).toContain('capturePhoneScreen');
    expect(phoneJarvisSrc).toContain('phone-jarvis-auto-screen-capture-toggle');
  });
});
