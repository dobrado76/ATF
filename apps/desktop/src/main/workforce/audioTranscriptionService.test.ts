import { describe, expect, it, vi } from 'vitest';

vi.mock('../settingsStore.js', () => ({
  loadSettings: () => ({
    aiEnabled: true,
    aiBaseUrl: 'https://api.openai.com/v1',
    aiApiKey: 'sk-test-key',
  }),
}));

vi.mock('../demoIsolation.js', () => ({
  demoLiveAiAllowed: () => true,
}));

import { transcribeAudio } from './audioTranscriptionService.js';

describe('audioTranscriptionService', () => {
  it('rejects empty or tiny audio payloads', async () => {
    const empty = await transcribeAudio({ audioBase64: '' });
    expect(empty.ok).toBe(false);
    const tiny = await transcribeAudio({ audioBase64: Buffer.from('hi').toString('base64') });
    expect(tiny.ok).toBe(false);
  });

  it('posts multipart audio to /audio/transcriptions and returns transcript text', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe('https://api.openai.com/v1/audio/transcriptions');
      expect(init?.method).toBe('POST');
      expect((init?.headers as Record<string, string>)?.Authorization).toBe('Bearer sk-test-key');
      expect(init?.body).toBeInstanceOf(FormData);
      return new Response(JSON.stringify({ text: 'Hello from desktop dictation.' }), { status: 200 });
    });

    const payload = Buffer.alloc(1024, 1).toString('base64');
    const result = await transcribeAudio({
      audioBase64: payload,
      mimeType: 'audio/webm;codecs=opus',
      language: 'en-AU',
    }, fetchMock as unknown as typeof fetch);

    expect(result).toEqual({ ok: true, text: 'Hello from desktop dictation.' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
