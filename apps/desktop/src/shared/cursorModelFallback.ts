/** Cursor CLI model option (agent --list-models / --model). */
export type CursorModelOption = { id: string; label: string };

/**
 * Short curated list used when the CLI is offline or `--list-models` fails.
 * Only real Cursor `--model` slugs — keep in sync with common `agent --list-models` output.
 * `gemini-4-neon` is the Cursor-listed Gemini 4 Neon id (not the Gemini API seat catalogue).
 */
export const CURSOR_MODEL_FALLBACK: CursorModelOption[] = [
  { id: 'auto', label: 'Auto (account default)' },
  { id: 'composer-2.5', label: 'Composer 2.5' },
  { id: 'composer-2.5-fast', label: 'Composer 2.5 Fast' },
  { id: 'gpt-5.2', label: 'GPT-5.2' },
  { id: 'claude-4.5-sonnet', label: 'Claude Sonnet 4.5' },
  { id: 'claude-4.5-opus-high', label: 'Claude Opus 4.5' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon' },
  { id: 'gemini-3-flash', label: 'Gemini 3 Flash' },
];
