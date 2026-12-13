/**
 * Fallback negotiation when an OpenAI-compatible TTS endpoint rejects a voice
 * for a classic model (e.g. tts-1 rejecting gpt-4o-mini-tts voices like Marin/Cedar).
 * Browser-safe: no Node imports.
 */

export type SpeechRequest = {
  model: string;
  voice: string;
};

const NON_VOICE_TOKENS = new Set([
  'ctx',
  'expected',
  'type',
  'enum',
  'loc',
  'body',
  'voice',
  'msg',
  'input',
  'error',
  'string',
]);

const CLASSIC_TTS_MODELS = new Set(['tts-1', 'tts-1-hd']);

/** Voices named in an OpenAI "Input should be ..." rejection. */
export function voicesAllowedByError(errorText: string): string[] {
  const normalized = errorText.replace(/\\'/g, "'").replace(/\\"/g, '"');
  const clause = /input should be ([^\n]*)/i.exec(normalized)?.[1] ?? '';
  const found: string[] = [];
  for (const match of clause.matchAll(/['"]([a-z][a-z0-9_-]{1,30})['"]/gi)) {
    const name = match[1]?.toLowerCase();
    if (!name || NON_VOICE_TOKENS.has(name) || found.includes(name)) continue;
    found.push(name);
  }
  return found;
}

/**
 * Pick the next speech request after a voice rejection.
 * A classic TTS model that refuses the voice is retried on gpt-4o-mini-tts
 * so natural voices such as Cedar or Marin can still be spoken. If that voice
 * is refused again, use a voice the error says is allowed.
 */
export function nextSpeechAttempt(params: {
  model: string;
  voice: string;
  fallbackVoice: string;
  errorText: string;
}): SpeechRequest | null {
  const voice = params.voice.trim().toLowerCase();
  const model = params.model.trim() || 'gpt-4o-mini-tts';
  const allowed = voicesAllowedByError(params.errorText);
  const voiceRejected = allowed.length > 0 && !allowed.includes(voice);
  if (!voiceRejected) return null;

  if (CLASSIC_TTS_MODELS.has(model)) {
    return { model: 'gpt-4o-mini-tts', voice };
  }

  const fallback = params.fallbackVoice.trim().toLowerCase();
  if (fallback && fallback !== voice && (allowed.length === 0 || allowed.includes(fallback))) {
    return { model, voice: fallback };
  }
  const substitute = allowed.includes('alloy') ? 'alloy' : allowed[0];
  if (!substitute || substitute === voice) return null;
  return { model, voice: substitute };
}
