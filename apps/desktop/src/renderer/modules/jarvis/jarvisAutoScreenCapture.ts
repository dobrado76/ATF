import {
  JARVIS_AUTO_SCREEN_CAPTURE_COOLDOWN_MS,
  shouldTriggerAutoScreenCapture,
} from '@mmg/domain/jarvis';

export type JarvisTurnSnapshot = {
  dataUrl: string;
  screenLabel: string;
  capturedAt: string;
};

/**
 * Resolves the screen snapshot to attach to an outgoing Hands-Free or typed turn.
 * - Keeps any already-attached manual snapshot without overwriting it.
 * - When `enabled` is true and `text` matches a screen-reference phrase, invokes
 *   `captureForTurn()` (the existing `captureScreenSnapshot` path) and returns
 *   the newly captured snapshot for immediate attachment on the same turn.
 */
export async function resolveTurnAutoSnapshot(params: {
  text: string;
  enabled: boolean;
  existingSnapshot: JarvisTurnSnapshot | null;
  captureForTurn: () => Promise<boolean>;
  readCapturedSnapshot: () => JarvisTurnSnapshot | null;
}): Promise<JarvisTurnSnapshot | null> {
  if (params.existingSnapshot) {
    return params.existingSnapshot;
  }
  if (
    !shouldTriggerAutoScreenCapture({
      text: params.text,
      enabled: params.enabled,
      hasPendingSnapshot: false,
    })
  ) {
    return null;
  }
  const captured = await params.captureForTurn();
  return captured ? params.readCapturedSnapshot() : null;
}

export type LiveAutoScreenCaptureTrigger = {
  onTranscript: (text: string) => boolean;
  reset: () => void;
};

/**
 * Cooldown-gated Live transcript watcher shared by Desktop Jarvis and Phone Jarvis.
 * Fires `captureForLive()` at most once per cooldown window when an interim or final
 * user transcript matches a screen-reference phrase.
 */
export function createLiveAutoScreenCaptureTrigger(deps: {
  isEnabled: () => boolean;
  isLiveConnected: () => boolean;
  captureForLive: () => Promise<boolean>;
  cooldownMs?: number;
  now?: () => number;
}): LiveAutoScreenCaptureTrigger {
  const cooldownMs = deps.cooldownMs ?? JARVIS_AUTO_SCREEN_CAPTURE_COOLDOWN_MS;
  const nowFn = deps.now ?? (() => Date.now());
  let lastCapturedAtMs = 0;
  let inFlight = false;

  return {
    onTranscript(text: string): boolean {
      if (inFlight) return false;
      if (!deps.isLiveConnected()) return false;
      const nowMs = nowFn();
      if (
        !shouldTriggerAutoScreenCapture({
          text,
          enabled: deps.isEnabled(),
          lastCapturedAtMs,
          nowMs,
          cooldownMs,
        })
      ) {
        return false;
      }
      lastCapturedAtMs = nowMs;
      inFlight = true;
      void Promise.resolve(deps.captureForLive()).finally(() => {
        inFlight = false;
      });
      return true;
    },
    reset(): void {
      lastCapturedAtMs = 0;
      inFlight = false;
    },
  };
}
