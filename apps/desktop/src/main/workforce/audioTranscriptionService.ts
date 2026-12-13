import { loadSettings } from '../settingsStore.js';
import { demoLiveAiAllowed } from '../demoIsolation.js';

export type TranscribeAudioInput = {
  audioBase64: string;
  mimeType?: string;
  language?: string;
};

export type TranscribeAudioResult =
  | { ok: true; text: string }
  | { ok: false; message: string };

const MAX_AUDIO_BYTES = 20 * 1024 * 1024; // OpenAI Whisper limit is 25 MB; keep headroom.

function extensionForMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('mp4') || lower.includes('m4a')) return 'm4a';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  if (lower.includes('wav')) return 'wav';
  return 'webm';
}

export function resolveTranscriptionEndpoint():
  | { ok: true; baseUrl: string; apiKey?: string; model: string }
  | { ok: false; message: string } {
  if (
    (process.env.MMG_E2E_AI_MOCK === '1' && typeof process.env.MMG_E2E_LIBRARY_ROOT === 'string')
    || !demoLiveAiAllowed()
  ) {
    return { ok: false, message: 'Live audio transcription is disabled in this environment.' };
  }
  const s = loadSettings();
  const baseUrl = (s.aiBaseUrl || 'https://api.openai.com/v1').trim().replace(/\/+$/, '');
  const apiKey = (s.aiApiKey || process.env.OPENAI_API_KEY || '').trim() || undefined;
  if (!baseUrl) {
    return { ok: false, message: 'Configure an OpenAI-compatible AI URL in Settings → AI to use desktop dictation.' };
  }
  if (!apiKey && !/localhost|127\.0\.0\.1/i.test(baseUrl)) {
    return { ok: false, message: 'Add an OpenAI-compatible API key (or local Whisper URL) in Settings → AI to use desktop dictation.' };
  }
  return { ok: true, baseUrl, apiKey, model: 'whisper-1' };
}

export async function transcribeAudio(
  input: TranscribeAudioInput,
  fetchImpl: typeof fetch = fetch,
): Promise<TranscribeAudioResult> {
  const raw = typeof input.audioBase64 === 'string' ? input.audioBase64.trim() : '';
  if (!raw) return { ok: false, message: 'No audio was recorded.' };
  const cleaned = raw.replace(/^data:[^;]+;base64,/i, '');
  const buffer = Buffer.from(cleaned, 'base64');
  if (buffer.length < 256) return { ok: false, message: 'Recording was too short to transcribe.' };
  if (buffer.length > MAX_AUDIO_BYTES) return { ok: false, message: 'Recording is too large (max 20 MB).' };

  const cfg = resolveTranscriptionEndpoint();
  if (!cfg.ok) return cfg;

  const mimeType = (input.mimeType || 'audio/webm').split(';')[0]?.trim() || 'audio/webm';
  const ext = extensionForMime(mimeType);
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mimeType }), `dictation.${ext}`);
  form.append('model', cfg.model);
  if (input.language && /^[a-z]{2}(?:-[A-Z]{2})?$/i.test(input.language.trim())) {
    form.append('language', input.language.trim().slice(0, 2).toLowerCase());
  }

  try {
    const response = await fetchImpl(`${cfg.baseUrl}/audio/transcriptions`, {
      method: 'POST',
      headers: cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : undefined,
      body: form,
    });
    const textBody = await response.text();
    if (!response.ok) {
      let detail = textBody.slice(0, 200);
      try {
        const parsed = JSON.parse(textBody) as { error?: { message?: string } };
        if (parsed.error?.message) detail = parsed.error.message;
      } catch {
        // Use raw text snippet.
      }
      return { ok: false, message: `Transcription failed (HTTP ${response.status}): ${detail}` };
    }
    let transcript = '';
    try {
      const parsed = JSON.parse(textBody) as { text?: string };
      transcript = typeof parsed.text === 'string' ? parsed.text.trim() : '';
    } catch {
      transcript = textBody.trim();
    }
    if (!transcript) return { ok: false, message: 'No speech detected in the recording.' };
    return { ok: true, text: transcript };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? `Transcription request failed: ${error.message}` : 'Transcription request failed.',
    };
  }
}
