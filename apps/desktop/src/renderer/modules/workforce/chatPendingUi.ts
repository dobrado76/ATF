/** Optimistic “You” + “Thinking…” while a say is still in flight. */

export function shouldShowOptimisticYouBubble(
  pendingMessage: string | undefined,
  messages: ReadonlyArray<{ category: string; title: string }>,
): boolean {
  if (!pendingMessage) return false;
  return !messages.some((event) => event.category === 'instruction' && event.title === pendingMessage);
}

export function shouldShowThinkingStatus(pendingMessage: string | undefined): boolean {
  return Boolean(pendingMessage);
}
