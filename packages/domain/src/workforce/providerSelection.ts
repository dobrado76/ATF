export type AdapterSelection =
  | { ok: true; kind: 'copilot' }
  | { ok: true; kind: 'openai_compatible'; baseUrl: string; model: string; apiKey?: string }
  | { ok: true; kind: 'mock' }
  | { ok: false; message: string };

const NO_ADAPTER = new Set(['codex', 'claude_code', 'anthropic']);

const CLOUD_OPENAI_COMPATIBLE_LABELS: Record<string, string> = {
  openai: 'OpenAI',
  gemini: 'Google Gemini',
  grok: 'xAI Grok',
  openrouter: 'OpenRouter',
};

function isLoopback(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    return host === '127.0.0.1' || host === 'localhost' || host === '::1';
  } catch {
    return false;
  }
}

/**
 * Choose the completer for one employee. An unset provider makes no call.
 * LM Studio is only the loopback OpenAI-compatible endpoint, and only when that provider was selected.
 *
 * OpenAI BYOK: a non-empty Settings API key is standing disclosure acceptance for workforce
 * dispatch / tool-loop / Phone say. Callers need not pass a per-run Desktop disclosure tick.
 * Without a key the call is refused. Configuring OpenAI in Settings is the disclosure, not a commute ritual.
 */
export function selectCompletionAdapter(input: {
  providerId?: string;
  aiEnabled: boolean;
  aiKind: 'mock' | 'openai_compatible';
  baseUrl?: string;
  model?: string;
  apiKey?: string;
  /** Unused for OpenAI when BYOK `apiKey` is set; kept so existing callers keep compiling. */
  disclosureAccepted?: boolean;
}): AdapterSelection {
  if (!input.providerId) {
    return { ok: false, message: 'No provider is configured for this employee. No model was called.' };
  }
  if (input.providerId === 'copilot') return { ok: true, kind: 'copilot' };
  if (input.aiKind === 'mock') return { ok: true, kind: 'mock' };
  if (NO_ADAPTER.has(input.providerId)) {
    return { ok: false, message: `${input.providerId} has no live adapter in this build. No substitute endpoint was called.` };
  }
  if (!input.aiEnabled) {
    return { ok: false, message: 'The configured provider is not enabled. No model was called.' };
  }
  if (input.aiKind !== 'openai_compatible' || !input.baseUrl || !input.model) {
    return { ok: false, message: 'The configured provider has no completion endpoint. No model was called.' };
  }
  if (input.providerId === 'lm_studio') {
    if (!isLoopback(input.baseUrl)) {
      return { ok: false, message: 'LM Studio was selected, but the endpoint is not the local OpenAI-compatible server. Nothing was launched.' };
    }
    return { ok: true, kind: 'openai_compatible', baseUrl: input.baseUrl, model: input.model, apiKey: input.apiKey };
  }
  const cloudLabel = CLOUD_OPENAI_COMPATIBLE_LABELS[input.providerId];
  if (cloudLabel) {
    if (isLoopback(input.baseUrl)) {
      return { ok: false, message: `${cloudLabel} was selected, but the endpoint is local. LM Studio was not used as a substitute.` };
    }
    // Standing BYOK consent: a non-empty Settings API key is disclosure acceptance for
    // workforce/Phone. Per-call disclosureAccepted must not gate when BYOK is set.
    if (!input.apiKey?.trim()) {
      return {
        ok: false,
        message:
          `${cloudLabel} needs an API key in Settings before a call. Configuring the key is the disclosure acceptance. No model was called.`,
      };
    }
    return { ok: true, kind: 'openai_compatible', baseUrl: input.baseUrl, model: input.model, apiKey: input.apiKey };
  }
  if (input.providerId === 'openai_compatible' || input.providerId === 'custom') {
    if (!isLoopback(input.baseUrl) && !input.apiKey?.trim()) {
      return {
        ok: false,
        message:
          'This OpenAI-compatible endpoint needs an API key in Settings before a remote call. Configuring the key is the disclosure acceptance. No model was called.',
      };
    }
    return { ok: true, kind: 'openai_compatible', baseUrl: input.baseUrl, model: input.model, apiKey: input.apiKey };
  }
  return { ok: false, message: `${input.providerId} has no live adapter in this build. No model was called.` };
}
