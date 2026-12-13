/**
 * Creates an OpenAI Realtime ephemeral client secret (BYOK).
 * The renderer opens the WebSocket with that secret; main never streams mic audio itself.
 * Tool calls (consult_pasd / highlight_targets) stay on the existing PASD File Search bridge.
 */

const DEFAULT_REALTIME_MODEL = 'gpt-4o-realtime-preview';

export type PasdRealtimeSessionOffer = {
  ok: true;
  model: string;
  clientSecret: string;
  expiresAt?: string;
  instructions: string;
  tools: Array<Record<string, unknown>>;
};

export type PasdRealtimeSessionFail = { ok: false; message: string };

const PASD_REALTIME_INSTRUCTIONS = `You are the MCC Support Assistant Live Help voice.
Authority is the version-matched PASD documentation retrieved through the consult_pasd tool (OpenAI File Search over AI-SUPPORT.md).
Rules:
- Always call consult_pasd before giving product how-to steps. Do not invent undocumented procedures from a screenshot or memory.
- Prefer PASD evidence over visual guessing. Say what is visible vs what documentation establishes.
- Use highlight_targets only for real MCC control ids (data-pasd-target catalogue). Never claim you clicked or typed.
- Absence of retrieval is not proof a feature is unsupported.
- No local GPU model. BYOK OpenAI Realtime only.
- Keep answers concise for speech.`;

const PASD_REALTIME_TOOLS: Array<Record<string, unknown>> = [
  {
    type: 'function',
    name: 'consult_pasd',
    description:
      'Consult the PASD File Search index (AI-SUPPORT.md) for grounded product help. Required before how-to answers.',
    parameters: {
      type: 'object',
      properties: {
        question: { type: 'string', description: 'User question or paraphrased help request' },
      },
      required: ['question'],
    },
  },
  {
    type: 'function',
    name: 'highlight_targets',
    description:
      'Highlight known MCC UI targets (catalogue ids like settings.ai.providers). Highlight only — never click.',
    parameters: {
      type: 'object',
      properties: {
        targetIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'PASD UI target ids to highlight',
        },
      },
      required: ['targetIds'],
    },
  },
];

export async function createPasdRealtimeEphemeralSession(input: {
  apiKey: string;
  baseUrl?: string;
  model?: string;
}): Promise<PasdRealtimeSessionOffer | PasdRealtimeSessionFail> {
  const apiKey = input.apiKey.trim();
  if (!apiKey) {
    return { ok: false, message: 'Configure an OpenAI API key (BYOK) in Settings before Live Realtime.' };
  }
  const model = (input.model ?? '').trim() || DEFAULT_REALTIME_MODEL;
  const base = (input.baseUrl ?? 'https://api.openai.com/v1').replace(/\/+$/, '');
  // Realtime sessions are OpenAI-hosted; refuse non-OpenAI bases for this path.
  if (!/api\.openai\.com/i.test(base) && !base.includes('openai.com')) {
    return {
      ok: false,
      message: 'OpenAI Realtime requires an OpenAI API base URL (not LM Studio). Switch the active AI connection to OpenAI.',
    };
  }
  try {
    const response = await fetch(`${base}/realtime/sessions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${apiKey}`,
        'content-type': 'application/json',
        'openai-beta': 'realtime=v1',
      },
      body: JSON.stringify({
        model,
        voice: 'alloy',
        modalities: ['text', 'audio'],
        instructions: PASD_REALTIME_INSTRUCTIONS,
        tools: PASD_REALTIME_TOOLS,
        tool_choice: 'auto',
        input_audio_transcription: { model: 'whisper-1' },
      }),
      signal: AbortSignal.timeout(45_000),
    });
    const body = (await response.json().catch(() => ({}))) as {
      client_secret?: { value?: string; expires_at?: number };
      error?: { message?: string };
      model?: string;
    };
    if (!response.ok) {
      return {
        ok: false,
        message: body.error?.message || `Realtime session failed (${response.status}).`,
      };
    }
    const clientSecret = body.client_secret?.value?.trim();
    if (!clientSecret) {
      return { ok: false, message: 'OpenAI did not return a Realtime client secret.' };
    }
    const expiresAt =
      typeof body.client_secret?.expires_at === 'number'
        ? new Date(body.client_secret.expires_at * 1000).toISOString()
        : undefined;
    return {
      ok: true,
      model: body.model || model,
      clientSecret,
      expiresAt,
      instructions: PASD_REALTIME_INSTRUCTIONS,
      tools: PASD_REALTIME_TOOLS,
    };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Could not create a Realtime session.',
    };
  }
}
