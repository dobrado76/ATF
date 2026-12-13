import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_JARVIS_VOICE } from '@mmg/domain/jarvis/voice';

const mockLoadSettings = vi.fn();

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
}));

vi.mock('./jarvisToolRunner.js', () => ({
  runJarvisTool: vi.fn(),
}));

vi.mock('../settingsStore.js', () => ({
  loadSettings: () => mockLoadSettings(),
}));

import { jarvisService } from './jarvisService.js';

describe('jarvisService OpenAI Full Voice (Whisper STT + OpenAI TTS)', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    mockLoadSettings.mockReset();
    mockLoadSettings.mockReturnValue({
      aiEnabled: true,
      aiBaseUrl: 'https://api.openai.com/v1',
      aiModel: 'gpt-4o-mini',
      aiApiKey: 'sk-test-key',
      aiConnections: [],
      aiActiveConnectionId: null,
      jarvisConnectionId: null,
      jarvisModel: '',
      jarvisVoice: { ...DEFAULT_JARVIS_VOICE, voice: 'marin', speechRate: 1 },
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('transcribes audio via Whisper POST /audio/transcriptions with Bearer auth', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ text: '  Draft an attention brief.  ' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await jarvisService.voiceTranscribe({
      audioBase64: Buffer.from('fake-webm-audio').toString('base64'),
      mimeType: 'audio/webm',
      language: 'en',
    });

    expect(result).toEqual({
      ok: true,
      text: 'Draft an attention brief.',
      provider: 'openai',
      model: 'whisper-1',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.openai.com/v1/audio/transcriptions');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer sk-test-key');
    expect(init.body).toBeInstanceOf(FormData);
    const form = init.body as FormData;
    expect(form.get('model')).toBe('whisper-1');
    expect(form.get('language')).toBe('en');
  });

  it('synthesizes speech via OpenAI TTS POST /audio/speech with gpt-4o-mini-tts and natural voice', async () => {
    const mp3Bytes = Buffer.from('ID3-mock-mp3');
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(mp3Bytes, {
        status: 200,
        headers: { 'content-type': 'audio/mpeg' },
      }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await jarvisService.voiceSynthesize({
      text: 'Systems online. Jarvis is ready.',
    });

    expect(result).toEqual({
      ok: true,
      audioBase64: mp3Bytes.toString('base64'),
      mimeType: 'audio/mpeg',
      provider: 'openai',
      model: 'gpt-4o-mini-tts',
      voice: 'marin',
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.openai.com/v1/audio/speech');
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body).toEqual({
      model: 'gpt-4o-mini-tts',
      voice: 'marin',
      speed: 1,
      input: 'Systems online. Jarvis is ready.',
      response_format: 'mp3',
      instructions:
        'Speak with natural, crisp conversational pacing and smooth transitions between sentences without long pauses.',
    });
  });

  it('retries with gpt-4o-mini-tts when a classic TTS model rejects a natural voice', async () => {
    mockLoadSettings.mockReturnValue({
      aiEnabled: true,
      aiBaseUrl: 'https://api.openai.com/v1',
      aiModel: 'gpt-4o-mini',
      aiApiKey: 'sk-test-key',
      aiConnections: [],
      aiActiveConnectionId: null,
      jarvisConnectionId: null,
      jarvisModel: '',
      jarvisVoice: { ...DEFAULT_JARVIS_VOICE, ttsModel: 'tts-1', voice: 'cedar' },
    });

    const mp3Bytes = Buffer.from('retry-ok');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response("Input should be 'alloy', 'echo', 'onyx'", { status: 400 }),
      )
      .mockResolvedValueOnce(
        new Response(mp3Bytes, { status: 200, headers: { 'content-type': 'audio/mpeg' } }),
      );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await jarvisService.voiceSynthesize({ text: 'Hello.' });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.model).toBe('gpt-4o-mini-tts');
      expect(result.voice).toBe('cedar');
    }
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('returns graceful voice.missingKey error without calling fetch when API key is missing', async () => {
    mockLoadSettings.mockReturnValue({
      aiEnabled: true,
      aiBaseUrl: 'https://api.openai.com/v1',
      aiModel: 'gpt-4o-mini',
      aiApiKey: '',
      aiConnections: [],
      aiActiveConnectionId: null,
      jarvisConnectionId: null,
      jarvisModel: '',
      jarvisVoice: DEFAULT_JARVIS_VOICE,
    });

    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const stt = await jarvisService.voiceTranscribe({ audioBase64: 'YWJj' });
    expect(stt.ok).toBe(false);
    if (!stt.ok) {
      expect(stt.code).toBe('voice.missingKey');
      expect(stt.message).toMatch(/OpenAI API key/i);
    }

    const tts = await jarvisService.voiceSynthesize({ text: 'Hello' });
    expect(tts.ok).toBe(false);
    if (!tts.ok) {
      expect(tts.code).toBe('voice.missingKey');
      expect(tts.message).toMatch(/OpenAI API key/i);
    }

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('applies active persona system prompt and HITL guardrails to Live WebRTC voiceConnect', async () => {
    const { jarvisStorage } = await import('./jarvisStorage.js');
    const activeSpy = vi.spyOn(jarvisStorage, 'getActivePersona').mockReturnValue({
      id: 'custom-exec',
      name: 'Board Coach',
      description: 'Executive board prep',
      systemPrompt: 'Answer like a ruthless board advisor in two sentences.',
      voice: 'ash',
      temperature: 0.7,
      isBuiltIn: false,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });

    const fetchMock = vi.fn().mockResolvedValue(
      new Response('v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\n', { status: 200 }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await jarvisService.voiceConnect({
      offerSdp: 'v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\n',
    });

    expect(result.ok).toBe(true);
    expect(activeSpy).toHaveBeenCalled();
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const form = init.body as FormData;
    const session = JSON.parse(String(form.get('session'))) as {
      instructions: string;
      audio: { output: { voice: string } };
    };
    expect(session.instructions).toContain('Answer like a ruthless board advisor in two sentences.');
    expect(session.instructions).toMatch(/Never publish, send, approve, delete, or deploy/i);
    expect(session.instructions).toMatch(/listNewsFeeds|searchNews|getNewsFolioSummary/);
    expect(session.instructions).toMatch(/refreshNewsFolio/);
    expect(session.instructions).toMatch(/no news access/i);
    expect(session.instructions).toMatch(/News Folio/i);
    expect(session.audio.output.voice).toBe('ash');
  });

  it('normalizes Live WebRTC offerSdp and answerSdp to strict CRLF with trailing CRLF', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('v=0\no=- 2 2 IN IP4 127.0.0.1\ns=-', { status: 200 }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await jarvisService.voiceConnect({
      offerSdp: '  \n v=0\no=- 1 1 IN IP4 127.0.0.1\ns=-\rt=0 0\n  ',
    });

    expect(result.ok).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.openai.com/v1/realtime/calls');
    const form = init.body as FormData;
    const sentSdp = String(form.get('sdp'));
    expect(sentSdp).toBe('v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n');
    expect(sentSdp.endsWith('\r\n')).toBe(true);
    expect(sentSdp.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);

    if (result.ok) {
      expect(result.answerSdp).toBe('v=0\r\no=- 2 2 IN IP4 127.0.0.1\r\ns=-\r\n');
      expect(result.answerSdp?.endsWith('\r\n')).toBe(true);
    }
  });

  it('applies active persona system prompt, temperature, and HITL guardrails to chat send', async () => {
    const { jarvisStorage } = await import('./jarvisStorage.js');
    vi.spyOn(jarvisStorage, 'ensureRoot').mockReturnValue('/tmp/fake-jarvis');
    vi.spyOn(jarvisStorage, 'ensureThread').mockReturnValue({
      id: 'jarvis-t1',
      principalId: 'principal_owner',
      title: 'Desk',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });
    vi.spyOn(jarvisStorage, 'appendMessages').mockReturnValue([]);
    vi.spyOn(jarvisStorage, 'getThread').mockReturnValue({
      thread: {
        id: 'jarvis-t1',
        principalId: 'principal_owner',
        title: 'Desk',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      messages: [],
    });
    vi.spyOn(jarvisStorage, 'getActivePersona').mockReturnValue({
      id: 'custom-spar',
      name: 'Technical Sparring',
      description: 'Architecture review',
      systemPrompt: 'Focus on invariants and failure modes.',
      temperature: 0.55,
      isBuiltIn: true,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: 'Check your idempotency keys.' } }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const res = await jarvisService.send({ text: 'Review our webhook handler' });
    expect(res.ok).toBe(true);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as {
      temperature?: number;
      messages: Array<{ role: string; content: string }>;
    };
    expect(body.temperature).toBe(0.55);
    expect(body.messages[0]?.role).toBe('system');
    expect(body.messages[0]?.content).toContain('Focus on invariants and failure modes.');
    expect(body.messages[0]?.content).toMatch(/Never publish, send, approve, delete, or deploy/i);
  });

  it('rejects empty TTS audio payloads and extracts clean JSON error messages', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(Buffer.alloc(0), {
          status: 200,
          headers: { 'content-type': 'audio/mpeg' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: { message: 'Incorrect API key provided.' } }),
          {
            status: 401,
            headers: { 'content-type': 'application/json' },
          },
        ),
      );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const emptyRes = await jarvisService.voiceSynthesize({ text: 'Hello.' });
    expect(emptyRes.ok).toBe(false);
    if (!emptyRes.ok) {
      expect(emptyRes.code).toBe('voice.ttsEmpty');
      expect(emptyRes.message).toMatch(/empty audio/i);
    }

    const authRes = await jarvisService.voiceSynthesize({ text: 'Hello.' });
    expect(authRes.ok).toBe(false);
    if (!authRes.ok) {
      expect(authRes.code).toBe('voice.ttsFailed');
      expect(authRes.message).toBe('Speech synthesis failed (401): Incorrect API key provided.');
    }
  });

  it('preserves searchWeb and fetchWebPage declarations cleanly in Gemini Live voiceConnect', async () => {
    mockLoadSettings.mockReturnValue({
      aiEnabled: true,
      aiBaseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
      aiModel: 'gemini-2.5-flash',
      aiApiKey: '',
      aiConnections: [
        {
          id: 'conn-gemini',
          name: 'Google Gemini',
          provider: 'gemini',
          baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
          model: 'gemini-2.5-flash',
          apiKey: 'AIza-test-gemini-key',
        },
      ],
      aiActiveConnectionId: 'conn-gemini',
      jarvisConnectionId: 'conn-gemini',
      jarvisModel: 'gemini-2.5-flash',
      jarvisVoice: { ...DEFAULT_JARVIS_VOICE, realtimeModel: 'gemini-4-live' },
    });

    const result = await jarvisService.voiceConnect({
      realtimeModel: 'gemini-4-live',
      mode: 'ask',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.transport).toBe('gemini-live');
    expect(result.systemPrompt).toMatch(/searchWeb/);
    expect(result.systemPrompt).toMatch(/fetchWebPage/);

    const searchWebTool = result.tools?.find((t) => t.name === 'searchWeb');
    expect(searchWebTool).toBeDefined();
    expect(searchWebTool?.parameters).toMatchObject({
      type: 'OBJECT',
      required: ['query'],
      properties: {
        query: { type: 'STRING' },
        maxResults: { type: 'NUMBER' },
        freshness: { type: 'STRING', enum: ['day', 'week', 'month', 'year'] },
      },
    });

    const fetchWebPageTool = result.tools?.find((t) => t.name === 'fetchWebPage');
    expect(fetchWebPageTool).toBeDefined();
    expect(fetchWebPageTool?.parameters).toMatchObject({
      type: 'OBJECT',
      required: ['url'],
      properties: {
        url: { type: 'STRING' },
        maxChars: { type: 'NUMBER' },
      },
    });
  });

  it('exposes searchWeb and fetchWebPage in OpenAI Realtime voiceConnect and allows voiceRunTool in ask and agent modes', async () => {
    const { runJarvisTool } = await import('./jarvisToolRunner.js');
    vi.mocked(runJarvisTool).mockResolvedValueOnce(
      JSON.stringify({ ok: true, provider: 'duckduckgo', query: 'latest', results: [] }),
    );

    const fetchMock = vi.fn().mockResolvedValue(
      new Response('v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\n', { status: 200 }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const connectRes = await jarvisService.voiceConnect({
      offerSdp: 'v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\n',
      mode: 'ask',
    });
    expect(connectRes.ok).toBe(true);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const form = init.body as FormData;
    const session = JSON.parse(String(form.get('session'))) as {
      instructions: string;
      tools: Array<{ name: string; parameters: { required?: string[] } }>;
    };
    expect(session.instructions).toMatch(/searchWeb/);
    expect(session.instructions).toMatch(/fetchWebPage/);
    expect(session.tools.find((t) => t.name === 'searchWeb')?.parameters.required).toEqual(['query']);
    expect(session.tools.find((t) => t.name === 'fetchWebPage')?.parameters.required).toEqual(['url']);

    const runRes = await jarvisService.voiceRunTool({
      name: 'searchWeb',
      arguments: JSON.stringify({ query: 'latest' }),
      mode: 'ask',
    });
    expect(runRes.ok).toBe(true);
    expect(runJarvisTool).toHaveBeenCalledWith('searchWeb', JSON.stringify({ query: 'latest' }), 'principal_owner');
  });
});
