import type { AiConnection, AiConnectionProvider } from './contracts.js';

export type AiConnectionProviderMeta = {
  id: AiConnectionProvider;
  label: string;
  defaultBaseUrl: string;
};

/** Preset OpenAI-compatible endpoints — each connection keeps its own URL/key/model. */
export const AI_CONNECTION_PROVIDERS: readonly AiConnectionProviderMeta[] = [
  { id: 'openai', label: 'OpenAI', defaultBaseUrl: 'https://api.openai.com/v1' },
  {
    id: 'gemini',
    label: 'Google Gemini',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
  },
  { id: 'openrouter', label: 'OpenRouter', defaultBaseUrl: 'https://openrouter.ai/api/v1' },
  { id: 'lm_studio', label: 'LM Studio', defaultBaseUrl: 'http://127.0.0.1:1234/v1' },
  { id: 'custom', label: 'Custom (OpenAI-compatible)', defaultBaseUrl: 'http://127.0.0.1:1234/v1' },
] as const;

export function providerMeta(provider: AiConnectionProvider): AiConnectionProviderMeta {
  return AI_CONNECTION_PROVIDERS.find((p) => p.id === provider) ?? AI_CONNECTION_PROVIDERS[4]!;
}

export function newConnectionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `conn-${crypto.randomUUID()}`;
  }
  return `conn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createDefaultConnection(
  partial?: Partial<Omit<AiConnection, 'id'>> & { id?: string },
): AiConnection {
  const provider = partial?.provider ?? 'lm_studio';
  const meta = providerMeta(provider);
  return {
    id: partial?.id ?? newConnectionId(),
    name: partial?.name ?? meta.label,
    provider,
    baseUrl: partial?.baseUrl ?? meta.defaultBaseUrl,
    model: partial?.model ?? (provider === 'lm_studio' ? 'local-model' : ''),
    apiKey: partial?.apiKey ?? '',
  };
}

export function connectionLabel(c: AiConnection): string {
  const name = c.name.trim() || providerMeta(c.provider).label;
  return name;
}

/** Coerce older / partial settings payloads into a usable connection list. */
export function normalizeAiConnectionsSettings<
  T extends {
    aiConnections?: AiConnection[] | null;
    aiActiveConnectionId?: string | null;
    aiBaseUrl?: string;
    aiModel?: string;
    aiApiKey?: string;
  },
>(settings: T): T & { aiConnections: AiConnection[]; aiActiveConnectionId: string | null } {
  const existing = Array.isArray(settings.aiConnections) ? settings.aiConnections : [];
  if (existing.length > 0) {
    const activeId =
      (typeof settings.aiActiveConnectionId === 'string' &&
        existing.some((c) => c.id === settings.aiActiveConnectionId) &&
        settings.aiActiveConnectionId) ||
      existing[0]!.id;
    return { ...settings, aiConnections: existing, aiActiveConnectionId: activeId };
  }

  const migrated = createDefaultConnection({
    id: 'conn-legacy',
    name: 'Default',
    provider: 'lm_studio',
    baseUrl: settings.aiBaseUrl?.trim() || providerMeta('lm_studio').defaultBaseUrl,
    model: settings.aiModel?.trim() || 'local-model',
    apiKey: settings.aiApiKey ?? '',
  });
  return {
    ...settings,
    aiConnections: [migrated],
    aiActiveConnectionId: migrated.id,
  };
}

