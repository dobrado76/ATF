import { redactTelegramSecret } from './policy.js';

export type TelegramCallResult =
  | { ok: true; result: unknown }
  | { ok: false; error: string; retryAfter?: number; conflict?: boolean };

export async function telegramApi(
  token: string,
  method: string,
  body: Record<string, unknown> | undefined,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
): Promise<TelegramCallResult> {
  let response: Response;
  try {
    response = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body ?? {}),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) return { ok: false, error: 'Telegram polling stopped.' };
    return { ok: false, error: redactTelegramSecret(error instanceof Error ? error.message : 'The Telegram connection failed.', token) };
  }
  const raw = await response.text();
  let parsed: { ok?: boolean; result?: unknown; description?: string; error_code?: number; parameters?: { retry_after?: number } };
  try {
    parsed = JSON.parse(raw) as typeof parsed;
  } catch {
    return { ok: false, error: redactTelegramSecret(`Telegram returned an unreadable response (${response.status}).`, token) };
  }
  if (!parsed.ok) {
    return {
      ok: false,
      error: redactTelegramSecret(parsed.description || `Telegram refused the request (${response.status}).`, token),
      retryAfter: parsed.parameters?.retry_after,
      conflict: parsed.error_code === 409 || response.status === 409,
    };
  }
  return { ok: true, result: parsed.result };
}
