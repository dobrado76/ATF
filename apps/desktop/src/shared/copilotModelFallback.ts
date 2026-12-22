/** GitHub Copilot CLI model advertised by the installed CLI model listing mechanism. */
export type CopilotModelOption = { id: string; label: string };

/**
 * Snapshot of the models advertised by Copilot CLI 1.0.128. Live discovery
 * replaces this list; it is display-only when the CLI cannot be queried.
 */
export const COPILOT_MODEL_FALLBACK: CopilotModelOption[] = [
  { id: 'auto', label: 'Auto (Copilot chooses)' },
  { id: 'claude-sonnet-5.5', label: 'Claude Sonnet 5.5' },
  { id: 'claude-opus-5.5', label: 'Claude Opus 5.5' },
  { id: 'claude-haiku-5.5', label: 'Claude Haiku 5.5' },
  { id: 'gpt-6.3-astra', label: 'GPT-6.3 Astra' },
  { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol' },
  { id: 'gpt-6.1-sol', label: 'GPT-6.1 Sol' },
  { id: 'gpt-6.1-terra', label: 'GPT-6.1 Terra' },
  { id: 'gpt-6-luna', label: 'GPT-6 Luna' },
  { id: 'gpt-6-astra', label: 'GPT-6 Astra' },
  { id: 'gpt-5.6-sol', label: 'GPT-5.6 Sol' },
  { id: 'gpt-5.3-codex', label: 'GPT-5.3 Codex' },
  { id: 'mai-code-2', label: 'MAI Code 2' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon' },
  { id: 'grok-4.7', label: 'Grok 4.7' },
];
