import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_JARVIS_VOICE,
  applyJarvisInteractionMode,
} from '@mmg/domain/jarvis/voice';
import { describeBccScreen } from '@mmg/domain/jarvis/navigation';
import {
  JarvisGlobalContext,
  isJarvisVoiceSessionActive,
  type JarvisGlobalContextValue,
} from './JarvisGlobalContext';
import { JarvisGlobalHud } from './JarvisGlobalHud';
import { JarvisPage } from './JarvisPage';
import {
  JarvisVoiceController,
  type JarvisVoiceSnapshot,
} from './jarvisVoiceController';

const HERE = path.dirname(fileURLToPath(import.meta.url));

function makeContextValue(
  overrides: Partial<JarvisGlobalContextValue> & { voiceSnap: JarvisVoiceSnapshot },
): JarvisGlobalContextValue {
  const { voiceSnap, voice: overrideVoice, ...rest } = overrides;
  const voice = overrideVoice ?? applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'handsfree');
  return {
    threads: [{ id: 't-1', principalId: 'principal_owner', title: 'Owner briefing', createdAt: '', updatedAt: '' }],
    threadId: 't-1',
    messages: [
      { id: 'm-1', role: 'assistant', content: 'Opening the Wiki for you now.', createdAt: '' },
    ],
    mode: 'ask',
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
    isVoiceActive: isJarvisVoiceSessionActive(voiceSnap, overrides.previewSpeaking ?? false),
    previewSpeaking: false,
    playbackError: null,
    setPlaybackError: vi.fn(),
    systemVoices: [],
    personas: [],
    activePersonaId: 'default-jarvis',
    activeScreen: describeBccScreen('/tasks'),
    latestReplySnippet: 'Opening the Wiki for you now.',
    refresh: vi.fn(async () => {}),
    createThread: vi.fn(async () => {}),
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
    pendingSnapshot: null,
    captureScreenSnapshot: vi.fn(async () => false),
    clearScreenSnapshot: vi.fn(),
    renameThread: vi.fn(async () => {}),
    deleteThread: vi.fn(async () => {}),
    browserOpen: false,
    browserUrl: '',
    openBrowserUrl: vi.fn(() => true),
    toggleBrowser: vi.fn(),
    closeBrowser: vi.fn(),
    ...rest,
  };
}

describe('Jarvis global persistence & floating HUD', () => {
  it('keeps JarvisVoiceController alive when navigating from /jarvis to /tasks (unmounting JarvisPage) and shows JarvisGlobalHud', () => {
    const handsFreeSettings = applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'handsfree');
    const captureStops: boolean[] = [];

    const controller = new JarvisVoiceController(handsFreeSettings, {
      echoResumeDelayMs: 0,
      startCapture: () => ({
        stop: (submit?: boolean) => {
          captureStops.push(Boolean(submit));
        },
      }),
      transcribe: async () => ({ ok: true, text: 'Open Tasks' }),
      sendTurn: async () => ({ ok: true, reply: 'Switching to Tasks now.' }),
      speak: async () => {},
      stopSpeaking: () => {},
    });
    const disposeSpy = vi.spyOn(controller, 'dispose');

    // 1. Activate Hands-Free voice on /jarvis
    controller.primaryClick();
    const activeSnap = controller.getSnapshot();
    expect(activeSnap.phase).toBe('listening');
    expect(activeSnap.handsFreeActive).toBe(true);

    // Render /jarvis with JarvisPage + JarvisGlobalHud: HUD must NOT appear on /jarvis
    const jarvisRouteHtml = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/jarvis'] },
        createElement(
          JarvisGlobalContext.Provider,
          {
            value: makeContextValue({
              voice: handsFreeSettings,
              voiceSnap: activeSnap,
              activeScreen: describeBccScreen('/jarvis'),
            }),
          },
          createElement(
            Routes,
            null,
            createElement(Route, { path: '/jarvis', element: createElement(JarvisPage) }),
            createElement(Route, { path: '/tasks', element: createElement('div', null, 'Tasks screen') }),
          ),
          createElement(JarvisGlobalHud),
        ),
      ),
    );
    expect(jarvisRouteHtml).toContain('data-testid="jarvis-page"');
    expect(jarvisRouteHtml).not.toContain('data-testid="jarvis-global-hud"');

    // 2. Navigate to /tasks (JarvisPage unmounts; root provider owns controller)
    const tasksRouteHtml = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/tasks'] },
        createElement(
          JarvisGlobalContext.Provider,
          {
            value: makeContextValue({
              voice: handsFreeSettings,
              voiceSnap: {
                ...controller.getSnapshot(),
                interimTranscript: 'what screen am I on',
                audioLevel: 0.45,
              },
              activeScreen: describeBccScreen('/tasks'),
            }),
          },
          createElement(
            Routes,
            null,
            createElement(Route, { path: '/jarvis', element: createElement(JarvisPage) }),
            createElement(Route, { path: '/tasks', element: createElement('div', null, 'Tasks screen') }),
          ),
          createElement(JarvisGlobalHud),
        ),
      ),
    );

    // Controller was NOT disposed and remains actively listening
    expect(disposeSpy).not.toHaveBeenCalled();
    expect(captureStops).toEqual([]);
    expect(controller.getSnapshot().phase).toBe('listening');
    expect(controller.getSnapshot().handsFreeActive).toBe(true);

    // JarvisPage is unmounted and JarvisGlobalHud is rendered on /tasks
    expect(tasksRouteHtml).toContain('Tasks screen');
    expect(tasksRouteHtml).not.toContain('data-testid="jarvis-page"');
    expect(tasksRouteHtml).toContain('data-testid="jarvis-global-hud"');
    expect(tasksRouteHtml).toContain('what screen am I on');
    expect(tasksRouteHtml).toContain('data-testid="jarvis-hud-stop"');
    expect(tasksRouteHtml).toContain('data-testid="jarvis-hud-open"');

    controller.dispose();
  });

  it('hides JarvisGlobalHud when voice is idle on non-Jarvis routes and shows live mute/interrupt controls when active', () => {
    const idleHtml = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/wiki'] },
        createElement(
          JarvisGlobalContext.Provider,
          {
            value: makeContextValue({
              voiceSnap: {
                phase: 'idle',
                mode: 'handsfree',
                handsFreeActive: false,
                liveConnected: false,
                liveMicMuted: false,
                capsLockPaused: false,
                audioLevel: 0,
                interimTranscript: '',
                statusText: '',
                error: null,
              },
            }),
          },
          createElement(JarvisGlobalHud),
        ),
      ),
    );
    expect(idleHtml).toBe('');

    const liveSpeakingHtml = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/wiki'] },
        createElement(
          JarvisGlobalContext.Provider,
          {
            value: makeContextValue({
              voiceSnap: {
                phase: 'speaking',
                mode: 'live',
                handsFreeActive: false,
                liveConnected: true,
                liveMicMuted: false,
                capsLockPaused: false,
                audioLevel: 0.7,
                interimTranscript: '',
                statusText: 'Speaking…',
                error: null,
              },
            }),
          },
          createElement(JarvisGlobalHud),
        ),
      ),
    );
    expect(liveSpeakingHtml).toContain('data-testid="jarvis-global-hud"');
    expect(liveSpeakingHtml).toContain('data-testid="jarvis-hud-mute"');
    expect(liveSpeakingHtml).toContain('data-testid="jarvis-hud-interrupt"');
    expect(liveSpeakingHtml).toContain('data-testid="jarvis-hud-stop"');
    expect(liveSpeakingHtml).toContain('data-testid="jarvis-hud-open"');
    expect(liveSpeakingHtml).toContain('Opening the Wiki for you now.');

    const capsPausedHtml = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/wiki'] },
        createElement(
          JarvisGlobalContext.Provider,
          {
            value: makeContextValue({
              voiceSnap: {
                phase: 'live',
                mode: 'live',
                handsFreeActive: false,
                liveConnected: true,
                liveMicMuted: true,
                capsLockPaused: true,
                audioLevel: 0,
                interimTranscript: '',
                statusText: 'Paused — Caps Lock / WhisperFlow',
                error: null,
              },
            }),
          },
          createElement(JarvisGlobalHud),
        ),
      ),
    );
    expect(capsPausedHtml).toContain('Paused — Caps Lock / WhisperFlow');
    expect(capsPausedHtml).toContain('jarvis-caps-lock-icon');
    expect(capsPausedHtml).toContain('data-voice-phase="paused"');

    const jarvisPageHtml = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/jarvis'] },
        createElement(
          JarvisGlobalContext.Provider,
          {
            value: makeContextValue({
              voiceSnap: {
                phase: 'idle',
                mode: 'live',
                handsFreeActive: false,
                liveConnected: false,
                liveMicMuted: false,
                capsLockPaused: false,
                audioLevel: 0,
                interimTranscript: '',
                statusText: '',
                error: null,
              },
            }),
          },
          createElement(JarvisPage),
        ),
      ),
    );
    expect(jarvisPageHtml).toContain('data-testid="jarvis-caps-lock-gate-mode"');
    expect(jarvisPageHtml).toContain('Hold or Lock (default)');
    expect(jarvisPageHtml).toContain('Hold only');
    expect(jarvisPageHtml).toContain('Lock only');
  });

  it('enforces root ownership: desktop App does not mount Jarvis (redirects /jarvis) and JarvisPage never constructs or disposes JarvisVoiceController', () => {
    const appSource = fs.readFileSync(path.resolve(HERE, '../../App.tsx'), 'utf8');
    const pageSource = fs.readFileSync(path.resolve(HERE, './JarvisPage.tsx'), 'utf8');
    const contextSource = fs.readFileSync(path.resolve(HERE, './JarvisGlobalContext.tsx'), 'utf8');

    // Jarvis is not a desktop screen: no provider/page at the root and /jarvis opens Workforce.
    expect(appSource).not.toContain('JarvisGlobalProvider');
    expect(appSource).not.toContain('<JarvisPage');
    expect(appSource).toMatch(/path="\/jarvis"\s+element=\{<Navigate to="\/workforce" replace \/>\}/);
    expect(pageSource).toContain('useJarvisGlobal');
    expect(pageSource).not.toContain('new JarvisVoiceController');
    expect(pageSource).not.toContain('.dispose()');
    expect(pageSource).not.toContain('stopSpeaking()');
    expect(contextSource).toContain('new JarvisVoiceController');
    expect(contextSource).toContain('screenContext: activeScreenRef.current');
    expect(contextSource).toContain('JarvisVoiceMeterContext');
    expect(contextSource).toContain('JarvisShellChromeContext');
  });
});
