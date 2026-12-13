import type { CursorModelOption } from './cursorModelFallback.js';

/**
 * Curated API / seat model catalogues for non-Cursor preferred providers.
 * Softeng coding dispatch stays on Cursor CLI — Gemini Neon for Softeng must come from
 * the Cursor list (`gemini-4-neon`); this Gemini block is for Gemini API seats (Marq/Glyph/etc.).
 */
export function curatedProviderModels(providerId: string): CursorModelOption[] {
  const id = String(providerId ?? '').trim().toLowerCase();
  const curated: Record<string, CursorModelOption[]> = {
    openai: [
      { id: 'gpt-5.6-terra', label: 'GPT-5.6 Terra' },
      { id: 'gpt-5.6-sol', label: 'GPT-5.6 Sol' },
      { id: 'gpt-5.4', label: 'GPT-5.4' },
      { id: 'gpt-5.4-mini', label: 'GPT-5.4 Mini' },
      { id: 'gpt-5.2', label: 'GPT-5.2' },
      { id: 'gpt-4o', label: 'GPT-4o' },
      { id: 'gpt-4o-mini', label: 'GPT-4o Mini' },
      { id: 'o3', label: 'o3' },
      { id: 'o4-mini', label: 'o4-mini' },
    ],
    anthropic: [
      { id: 'claude-opus-5-5', label: 'Claude Opus 5.5' },
      { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5' },
      { id: 'claude-opus-4-7', label: 'Claude Opus 4.7' },
      { id: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6' },
      { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5' },
    ],
    claude_code: [
      { id: 'claude-opus-5-5', label: 'Claude Opus 5.5' },
      { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5' },
      { id: 'claude-opus-4-7', label: 'Claude Opus 4.7' },
      { id: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6' },
      { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5' },
    ],
    gemini: [
      { id: 'gemini-4-neon', label: 'Gemini 4 Neon' },
      { id: 'gemini-3.1-pro', label: 'Gemini 3.1 Pro' },
      { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash' },
      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
    ],
    grok: [
      { id: 'grok-4.7', label: 'Grok 4.7' },
      { id: 'grok-4.6', label: 'Grok 4.6' },
      { id: 'grok-4.5', label: 'Grok 4.5' },
      { id: 'grok-3', label: 'Grok 3' },
      { id: 'grok-3-mini', label: 'Grok 3 Mini' },
    ],
    codex: [
      { id: 'gpt-5.3-codex', label: 'Codex 5.3' },
      { id: 'gpt-5.3-codex-high', label: 'Codex 5.3 High' },
      { id: 'gpt-5.3-codex-fast', label: 'Codex 5.3 Fast' },
      { id: 'gpt-5.2', label: 'GPT-5.2' },
    ],
  };
  return curated[id] ?? [];
}
