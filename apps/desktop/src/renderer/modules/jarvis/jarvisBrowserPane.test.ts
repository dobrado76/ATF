import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_JARVIS_VOICE, applyJarvisInteractionMode } from '@mmg/domain/jarvis/voice';
import { describeBccScreen, normaliseJarvisBrowserUrl } from '@mmg/domain/jarvis/navigation';
import {
  JarvisGlobalContext,
  isJarvisVoiceSessionActive,
  type JarvisGlobalContextValue,
} from './JarvisGlobalContext';
import { JarvisPage } from './JarvisPage';
import {
  DEFAULT_JARVIS_BROWSER_WIDTH,
  JarvisWebBrowserPane,
  MAX_JARVIS_BROWSER_WIDTH,
  MIN_JARVIS_BROWSER_WIDTH,
  clampJarvisBrowserWidth,
} from './JarvisWebBrowserPane';
import { createInitialJarvisVoiceSnapshot } from './jarvisVoiceController';
import { PhoneJarvis } from '../../phone/PhoneJarvis';

const HERE = path.dirname(fileURLToPath(import.meta.url));

function makeContextValue(overrides: Partial<JarvisGlobalContextValue> = {}): JarvisGlobalContextValue {
  const voice = applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'handsfree');
  const voiceSnap = createInitialJarvisVoiceSnapshot(voice);
  return {
    threads: [{ id: 't-1', principalId: 'principal_owner', title: 'Owner briefing', createdAt: '', updatedAt: '' }],
    threadId: 't-1',
    messages: [
      {
        id: 'm-1',
        role: 'assistant',
        content: 'See [Vitest Docs](https://vitest.dev/guide/) for details.',
        createdAt: '',
      },
    ],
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
    isVoiceActive: isJarvisVoiceSessionActive(voiceSnap, false),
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
    sendText: vi.fn(async () => ({ ok: true })),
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
    ...overrides,
  };
}

describe('Jarvis navigation web browser pane', () => {
  it('clamps browser pane width cleanly within min/max and container bounds', () => {
    expect(clampJarvisBrowserWidth(100)).toBe(MIN_JARVIS_BROWSER_WIDTH);
    expect(clampJarvisBrowserWidth(2000)).toBe(MAX_JARVIS_BROWSER_WIDTH);
    expect(clampJarvisBrowserWidth(Number.NaN)).toBe(DEFAULT_JARVIS_BROWSER_WIDTH);
    expect(clampJarvisBrowserWidth(800, 1000)).toBe(620);
    expect(clampJarvisBrowserWidth(480, 1200)).toBe(480);
  });

  it('renders JarvisWebBrowserPane empty state and sandboxed iframe for safe public URLs', () => {
    const emptyHtml = renderToStaticMarkup(
      createElement(JarvisWebBrowserPane, {
        url: '',
        onNavigateUrl: () => {},
        onClose: () => {},
      }),
    );
    expect(emptyHtml).toContain('data-testid="jarvis-web-browser-pane"');
    expect(emptyHtml).toContain('data-testid="jarvis-browser-empty"');
    expect(emptyHtml).toContain('data-testid="jarvis-browser-url-input"');
    expect(emptyHtml).toContain('data-testid="jarvis-browser-close"');

    const loadedHtml = renderToStaticMarkup(
      createElement(JarvisWebBrowserPane, {
        url: 'https://vitest.dev/guide/',
        onNavigateUrl: () => {},
        onClose: () => {},
      }),
    );
    expect(loadedHtml).toContain('<iframe');
    expect(loadedHtml).toContain('src="https://vitest.dev/guide/"');
    expect(loadedHtml).toContain('sandbox="allow-scripts allow-same-origin allow-forms allow-popups"');
  });

  it('refuses unsafe non-http(s) and local URLs in JarvisWebBrowserPane', () => {
    for (const unsafe of ['javascript:alert(1)', 'file:///etc/passwd', 'http://localhost:47321/']) {
      expect(normaliseJarvisBrowserUrl(unsafe).ok).toBe(false);
      const html = renderToStaticMarkup(
        createElement(JarvisWebBrowserPane, {
          url: unsafe,
          onNavigateUrl: () => {},
          onClose: () => {},
        }),
      );
      expect(html).toContain('data-testid="jarvis-browser-empty"');
      expect(html).not.toContain(unsafe);
    }
  });

  it('toggles Desktop JarvisPage between 2-pane and 3-pane resizable layout', () => {
    const closedHtml = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/jarvis'] },
        createElement(
          JarvisGlobalContext.Provider,
          { value: makeContextValue({ browserOpen: false }) },
          createElement(JarvisPage),
        ),
      ),
    );
    expect(closedHtml).toContain('data-testid="jarvis-browser-toggle"');
    expect(closedHtml).toContain('aria-pressed="false"');
    expect(closedHtml).not.toContain('data-testid="jarvis-web-browser-pane"');
    expect(closedHtml).not.toContain('data-testid="jarvis-browser-resizer"');

    const openHtml = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/jarvis'] },
        createElement(
          JarvisGlobalContext.Provider,
          {
            value: makeContextValue({
              browserOpen: true,
              browserUrl: 'https://vitest.dev/guide/',
            }),
          },
          createElement(JarvisPage),
        ),
      ),
    );
    expect(openHtml).toContain('jarvis-layout has-browser');
    expect(openHtml).toContain('aria-pressed="true"');
    expect(openHtml).toContain('data-testid="jarvis-browser-resizer"');
    expect(openHtml).toContain('data-testid="jarvis-web-browser-pane"');
    expect(openHtml).toContain('https://vitest.dev/guide/');
  });

  it('maintains Desktop + Phone parity with Globe toggle and shared JarvisWebBrowserPane on PhoneJarvis', () => {
    const phoneClosedHtml = renderToStaticMarkup(createElement(PhoneJarvis));
    expect(phoneClosedHtml).toContain('data-testid="phone-jarvis-browser-toggle"');
    expect(phoneClosedHtml).not.toContain('data-testid="phone-jarvis-browser-sheet"');

    const phoneOpenHtml = renderToStaticMarkup(
      createElement(
        JarvisGlobalContext.Provider,
        {
          value: makeContextValue({
            browserOpen: true,
            browserUrl: 'https://docs.github.com/en',
          }),
        },
        createElement(PhoneJarvis),
      ),
    );
    expect(phoneOpenHtml).toContain('data-testid="phone-jarvis-browser-toggle"');
    expect(phoneOpenHtml).toContain('data-testid="phone-jarvis-browser-sheet"');
    expect(phoneOpenHtml).toContain('data-testid="jarvis-web-browser-pane"');
    expect(phoneOpenHtml).toContain('https://docs.github.com/en');

    const globalCtxSource = fs.readFileSync(path.resolve(HERE, 'JarvisGlobalContext.tsx'), 'utf8');
    expect(globalCtxSource).toContain("payload.kind === 'browser'");
    expect(globalCtxSource).toContain('onOpenBrowser');
  });
});
