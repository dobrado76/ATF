/**
 * Phone Chat presence strip contracts.
 *
 * Compact Idle / Working strip under the employee picker. While Working, one
 * ellipsised session line (latest Cursor activity when the desk provides it).
 * Phone has no desktop broadcast stream — poll faster while this person works.
 */

export type PhonePresenceRow = {
  presence: string;
  note?: string;
  /** Latest Cursor session activity line while this person is working. */
  sessionLine?: string;
};

export type PhonePresenceStrip = {
  presenceKey: string;
  /** True when the strip should use the working surface tint. */
  isWorking: boolean;
  /** One-line detail under the tag; null means show muted “Ready”. */
  sessionLine: string | null;
  displayLine: string;
};

/** How often PhoneConversation reloads the desk while this person is Working / sending. */
export const PHONE_PRESENCE_BUSY_POLL_MS = 2000;

/** Idle refresh — keeps presence from going stale without hammering home. */
export const PHONE_PRESENCE_IDLE_POLL_MS = 12_000;

export function phonePresencePollMs(busy: boolean): number {
  return busy ? PHONE_PRESENCE_BUSY_POLL_MS : PHONE_PRESENCE_IDLE_POLL_MS;
}

/** True when the phone should poll on the busy interval. */
export function phonePresenceBusy(
  sending: boolean,
  watchedPresence: string | undefined,
): boolean {
  return sending || watchedPresence === 'working';
}

/**
 * Strip state for the active Chat employee.
 * Optimistic Working while a say is in flight so the strip does not lag the bubble.
 */
export function phonePresenceStrip(
  presence: PhonePresenceRow | undefined,
  opts: { sending?: boolean; pending?: boolean } = {},
): PhonePresenceStrip {
  const optimistic = Boolean(opts.sending || opts.pending);
  const presenceKey = optimistic ? 'working' : (presence?.presence || 'unknown');
  const sessionLine = (() => {
    if (optimistic) return presence?.sessionLine || 'Waiting for a reply…';
    if (presenceKey === 'working') return presence?.sessionLine || presence?.note || 'Working…';
    if (presence?.note && presence.note !== 'No open assignment.') return presence.note;
    return null;
  })();
  return {
    presenceKey,
    isWorking: presenceKey === 'working',
    sessionLine,
    displayLine: sessionLine || 'Ready',
  };
}
