import type { AiProvider, AiProviderConfig, AiProviderKind } from './types.js';
import { MockAiProvider } from './mockProvider.js';
import { OpenAiCompatibleProvider } from './openaiCompatibleProvider.js';

/**
 * Resolve the active provider. Never silently escalates mock → external.
 */
export function createAiProvider(config: AiProviderConfig): AiProvider | null {
  if (!config.enabled) return null;
  if (config.kind === 'mock') return new MockAiProvider();
  if (config.kind === 'openai_compatible') {
    if (!config.baseUrl || !config.model) {
      throw new Error('openai_compatible provider requires baseUrl and model');
    }
    return new OpenAiCompatibleProvider({
      baseUrl: config.baseUrl,
      model: config.model,
      apiKey: config.apiKey,
    });
  }
  throw new Error(`Unknown provider kind: ${String((config as { kind: string }).kind)}`);
}

/**
 * Explicit provider selection only — refusing to fall back from a failed
 * external provider to another without caller intent.
 */
export function assertNoSilentEscalation(
  requested: AiProviderKind,
  actual: AiProviderKind,
): void {
  if (requested !== actual) {
    throw new Error(
      `Provider escalation blocked: requested ${requested}, got ${actual}. Choose a provider explicitly.`,
    );
  }
}
