/** Minimal intent shape needed for the Workforce chat Queue list. */
export type QueueIntent = {
  id: string;
  employeeId: string;
  kind: string;
  state: string;
  sortOrder: number;
  text: string;
  mode?: string;
  note?: string;
  providerReceivedAt?: string;
};

/**
 * Queue lists only actionable pending intents.
 * Delivered / withdrawn / superseded history belongs in chat / Work Log — never under Queue.
 */
export function pendingIntentsForQueue<T extends QueueIntent>(
  intents: readonly T[],
  employeeId: string,
): T[] {
  return intents
    .filter((intent) => intent.employeeId === employeeId && intent.state === 'pending')
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder);
}
