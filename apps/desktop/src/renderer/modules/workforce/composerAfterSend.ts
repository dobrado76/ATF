/**
 * After a failed/timed-out send, decide what belongs in the composer.
 * Prefer the server draft: if say already persisted and clearDraft ran, stay empty
 * even when the client saw a transport error. Only restore when the server still
 * holds a prompt (true pre-clear failure).
 */
export function draftPromptAfterSendFailure(serverPrompt: unknown): string {
  return typeof serverPrompt === 'string' ? serverPrompt : '';
}

export function attachmentsAfterSendFailure(serverAttachments: unknown): unknown[] {
  return Array.isArray(serverAttachments) ? serverAttachments : [];
}

/**
 * Send bumps the draft epoch; ignore late getDraft hydration that started before Send
 * so prompt/chips cannot resurrect while the You bubble is already on screen.
 */
export function shouldApplyComposerHydration(capturedEpoch: number, currentEpoch: number): boolean {
  return capturedEpoch === currentEpoch;
}

/**
 * Guard against resurrecting a stale draft prompt that already exists as a sent
 * instruction in the current conversation (e.g. from an earlier crash, race, or
 * another device).
 */
export function shouldHydrateDraftPrompt(
  savedPrompt: unknown,
  sentInstructions: readonly string[],
): boolean {
  if (typeof savedPrompt !== 'string') return false;
  const trimmed = savedPrompt.trim();
  if (!trimmed) return false;
  return !sentInstructions.some((instruction) => instruction.trim() === trimmed);
}
