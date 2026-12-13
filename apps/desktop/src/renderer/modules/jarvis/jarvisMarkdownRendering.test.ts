import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_JARVIS_VOICE,
  applyJarvisInteractionMode,
} from '@mmg/domain/jarvis/voice';
import { describeBccScreen } from '@mmg/domain/jarvis/navigation';
import { ChatMarkdown } from '../../components/ChatMarkdown';
import {
  JarvisGlobalContext,
  buildReplySnippet,
  isJarvisVoiceSessionActive,
  type JarvisGlobalContextValue,
} from './JarvisGlobalContext';
import { JarvisGlobalHud } from './JarvisGlobalHud';
import { JarvisPage } from './JarvisPage';
import { createInitialJarvisVoiceSnapshot } from './jarvisVoiceController';
import { PhoneJarvis } from '../../phone/PhoneJarvis';
import { PHONE_CACHE_JARVIS, writePhoneCache } from '../../phone/phoneCache';

const SAMPLE_MARKDOWN = [
  '## Weekly Status',
  '',
  'Here is the **summary** with `inline_code` and a [BCC Docs](https://example.com/docs) link.',
  '',
  '- First bullet item',
  '- Second bullet item',
  '',
  '1. Step one',
  '2. Step two',
  '',
  '> Important callout note',
  '',
  '```ts',
  'const answer = 42;',
  '```',
  '',
  '| Metric | Value |',
  '| --- | --- |',
  '| Open tasks | 7 |',
].join('\n');

function makeContextValue(
  overrides: Partial<JarvisGlobalContextValue> = {},
): JarvisGlobalContextValue {
  const voice = overrides.voice ?? applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'handsfree');
  const voiceSnap = overrides.voiceSnap ?? createInitialJarvisVoiceSnapshot(voice);
  return {
    threads: [
      { id: 't-1', principalId: 'principal_owner', title: 'Owner briefing', createdAt: '', updatedAt: '' },
    ],
    threadId: 't-1',
    messages: [
      { id: 'm-user', role: 'user', content: 'Give me the **raw** status', createdAt: '' },
      { id: 'm-asst', role: 'assistant', content: SAMPLE_MARKDOWN, createdAt: '' },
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
    activeScreen: describeBccScreen('/jarvis'),
    latestReplySnippet: buildReplySnippet('', [
      { id: 'm-asst', role: 'assistant', content: SAMPLE_MARKDOWN, createdAt: '' },
    ]),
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
    ...overrides,
  };
}

function assertFormattedMarkdownHtml(html: string): void {
  expect(html).toContain('<h2>Weekly Status</h2>');
  expect(html).toContain('<strong>summary</strong>');
  expect(html).toContain('<code>inline_code</code>');
  expect(html).toContain('<a href="https://example.com/docs" target="_blank" rel="noopener noreferrer">BCC Docs</a>');
  expect(html).toContain('<ul>');
  expect(html).toContain('<li>First bullet item</li>');
  expect(html).toContain('<ol>');
  expect(html).toContain('<li>Step one</li>');
  expect(html).toContain('<blockquote>');
  expect(html).toContain('<pre');
  expect(html).toContain('<table>');
  expect(html).toContain('<th>Metric</th>');
  expect(html).toContain('<td>Open tasks</td>');
  expect(html).not.toContain('## Weekly Status');
  expect(html).not.toContain('**summary**');
  expect(html).not.toContain('`inline_code`');
}

describe('Jarvis Markdown rendering (Desktop + Phone)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('ChatMarkdown renders GFM elements and neutralizes unsafe links', () => {
    const html = renderToStaticMarkup(
      createElement(ChatMarkdown, {
        text: `${SAMPLE_MARKDOWN}\n\n[Click me](javascript:alert(1))`,
      }),
    );
    assertFormattedMarkdownHtml(html);
    expect(html).toContain('<span>Click me</span>');
    expect(html).not.toContain('javascript:alert');
  });

  it('Desktop JarvisPage renders completed assistant messages and live streamText as Markdown', () => {
    const ctx = makeContextValue({
      sending: true,
      streamText: '### Live Stream\n\n- **Streaming** `delta` item',
    });

    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/jarvis'] },
        createElement(
          JarvisGlobalContext.Provider,
          { value: ctx },
          createElement(JarvisPage),
        ),
      ),
    );

    assertFormattedMarkdownHtml(html);
    expect(html).toContain('<h3>Live Stream</h3>');
    expect(html).toContain('<strong>Streaming</strong>');
    expect(html).toContain('<code>delta</code>');
    expect(html).not.toContain('### Live Stream');
    expect(html).not.toContain('**Streaming**');
  });

  it('Desktop JarvisGlobalHud renders a concise stripped preview without raw Markdown syntax', () => {
    const voice = applyJarvisInteractionMode(DEFAULT_JARVIS_VOICE, 'handsfree');
    const voiceSnap = {
      ...createInitialJarvisVoiceSnapshot(voice),
      phase: 'speaking' as const,
      handsFreeActive: true,
    };
    const ctx = makeContextValue({
      voiceSnap,
      isVoiceActive: true,
      latestReplySnippet: '## Heading\n\n**Bold** and `code` with [Link](https://example.com)',
    });

    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/tasks'] },
        createElement(
          JarvisGlobalContext.Provider,
          { value: ctx },
          createElement(
            Routes,
            null,
            createElement(Route, { path: '*', element: createElement(JarvisGlobalHud) }),
          ),
        ),
      ),
    );

    expect(html).toContain('Heading');
    expect(html).toContain('Bold');
    expect(html).toContain('code');
    expect(html).toContain('Link');
    expect(html).not.toContain('##');
    expect(html).not.toContain('**');
    expect(html).not.toContain('`');
    expect(html).not.toContain('https://example.com');
  });

  it('Phone PhoneJarvis renders assistant messages as formatted Markdown', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    };
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('window', { localStorage: storage });

    writePhoneCache(PHONE_CACHE_JARVIS, {
      threads: [
        { id: 't-phone', principalId: 'principal_owner', title: 'Phone brief', createdAt: '', updatedAt: '' },
      ],
      threadId: 't-phone',
      messages: [
        { id: 'pm-1', role: 'assistant', content: SAMPLE_MARKDOWN, createdAt: '' },
      ],
    });

    const html = renderToStaticMarkup(createElement(PhoneJarvis));
    assertFormattedMarkdownHtml(html);
  });
});
