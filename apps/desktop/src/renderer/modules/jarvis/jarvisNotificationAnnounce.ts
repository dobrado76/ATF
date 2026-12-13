/**
 * Pure Jarvis Owner-notification announce planner (no TTS / no paid inference).
 * Speak only when Live or Hands-Free is active, idle, and settled after a turn.
 */

import type { AppNotification } from '../../state/notifications';
import type { JarvisVoiceSnapshot } from './jarvisVoiceController';

const BUSY_PHASES = new Set([
  'connecting',
  'transcribing',
  'thinking',
  'speaking',
  'error',
]);

/** Short pause after a turn becomes idle before draining queued announce TTS. */
export const JARVIS_NOTIFICATION_ANNOUNCE_SETTLE_MS = 400;

export type NotificationAnnounceGateOptions = {
  /** True while an announce TTS call is already in flight. */
  announcing?: boolean;
  /** Live WebRTC remote output still playing (`output_audio_buffer`). */
  liveRemoteSpeaking?: boolean;
  /**
   * Milliseconds since the session last became raw-idle (free ignoring settle).
   * `null` / omit when not yet idle — settle gate fails when settleMs > 0.
   */
  msSinceBecameFree?: number | null;
  /** Override settle window (tests). `0` skips settle. Default {@link JARVIS_NOTIFICATION_ANNOUNCE_SETTLE_MS}. */
  settleMs?: number;
};

/**
 * Session is raw-idle for announce (ignores settle debounce).
 * Live: only `phase === 'live'` (not `listening` — that is speech_started / mic hot).
 * Hands-Free: `listening` with no interim.
 */
export function isJarvisRawIdleForNotificationAnnounce(
  snapshot: JarvisVoiceSnapshot,
  options?: Pick<NotificationAnnounceGateOptions, 'announcing' | 'liveRemoteSpeaking'>,
): boolean {
  const sessionOn = snapshot.liveConnected || snapshot.handsFreeActive;
  if (!sessionOn) return false;
  if (options?.announcing) return false;
  if (options?.liveRemoteSpeaking) return false;
  if (BUSY_PHASES.has(snapshot.phase)) return false;
  if (snapshot.capsLockPaused) return false;

  const interim = snapshot.interimTranscript?.trim() ?? '';
  if (interim) return false;

  if (snapshot.liveConnected) {
    // Live idle between turns uses phase `live`.
    // `listening` means speech_started — owner mic is hot; never free.
    return snapshot.phase === 'live';
  }

  // Hands-Free: free while listening with no interim (ready for next turn).
  return snapshot.phase === 'listening';
}

/**
 * True when a Live / Hands-Free session is running and Jarvis is free to announce
 * (not mid-owner utterance, not speaking, not connecting/thinking, settled after turn).
 */
export function isJarvisFreeForNotificationAnnounce(
  snapshot: JarvisVoiceSnapshot,
  options?: NotificationAnnounceGateOptions,
): boolean {
  if (!isJarvisRawIdleForNotificationAnnounce(snapshot, options)) return false;

  const settleMs = options?.settleMs ?? JARVIS_NOTIFICATION_ANNOUNCE_SETTLE_MS;
  if (settleMs <= 0) return true;

  const since = options?.msSinceBecameFree;
  if (since == null || since < settleMs) return false;
  return true;
}

/** Ms remaining before settle elapses; 0 when ready (or settle disabled). */
export function msUntilNotificationAnnounceSettle(
  msSinceBecameFree: number | null | undefined,
  settleMs: number = JARVIS_NOTIFICATION_ANNOUNCE_SETTLE_MS,
): number {
  if (settleMs <= 0) return 0;
  if (msSinceBecameFree == null) return settleMs;
  return Math.max(0, settleMs - msSinceBecameFree);
}

export type NotificationAnnouncePlan = {
  text: string;
  ids: string[];
};

/**
 * Build a short spoken summary for unread Owner notifications (newest first).
 * Batches briefly when multiple are unread.
 */
export function planNotificationAnnounce(
  items: readonly AppNotification[],
  options?: { maxBatch?: number },
): NotificationAnnouncePlan | null {
  const unread = items.filter((i) => !i.read);
  if (unread.length === 0) return null;

  const maxBatch = options?.maxBatch ?? 3;
  // items are newest-first in the store
  const batch = unread.slice(0, maxBatch);
  const ids = batch.map((i) => i.id);

  if (batch.length === 1) {
    const only = batch[0]!;
    return { text: stripQuotesForSpeech(only.message), ids };
  }

  const newest = batch[0]!;
  const extra = unread.length - 1;
  const head = stripQuotesForSpeech(newest.message);
  const more =
    extra === 1
      ? 'You also have 1 more notification.'
      : `You also have ${extra} more notifications.`;
  return { text: `${head} ${more}`, ids };
}

function stripQuotesForSpeech(message: string): string {
  return message.replace(/[“”]/g, '"').trim();
}

/**
 * Decide whether to announce now. Returns the plan when voice announce is enabled,
 * Jarvis is free (incl. settle), and unread items exist.
 */
export function selectNotificationAnnounce(input: {
  voiceAnnounceEnabled: boolean;
  snapshot: JarvisVoiceSnapshot;
  items: readonly AppNotification[];
  announcing?: boolean;
  liveRemoteSpeaking?: boolean;
  msSinceBecameFree?: number | null;
  settleMs?: number;
}): NotificationAnnouncePlan | null {
  if (!input.voiceAnnounceEnabled) return null;
  if (
    !isJarvisFreeForNotificationAnnounce(input.snapshot, {
      announcing: input.announcing,
      liveRemoteSpeaking: input.liveRemoteSpeaking,
      msSinceBecameFree: input.msSinceBecameFree,
      settleMs: input.settleMs,
    })
  ) {
    return null;
  }
  return planNotificationAnnounce(input.items);
}
