/**
 * Pure, deterministic screen-reference intent detection for Jarvis.
 * Browser-safe: no Node or Electron imports.
 */

/** Cooldown between automatic screen captures during a Live session (ms). */
export const JARVIS_AUTO_SCREEN_CAPTURE_COOLDOWN_MS = 9_000;

const SCREEN_REFERENCE_PATTERNS: readonly RegExp[] = [
  // "look at my/the/this screen", "see my/the/this screen", "check my/the/this screen", "view my/the/this screen"
  /\b(?:look\s+at|see|check|view|inspect|read)\s+(?:my|the|this)\s+screen\b/,
  // "what's on my/the/this screen", "what is on screen", "look (at) what's on my screen"
  /\b(?:what(?:'s|\s+is)|whats)\s+on\s+(?:(?:my|the|this)\s+)?screen\b/,
  /\blook\s+(?:at\s+)?(?:what(?:'s|\s+is)|whats)\s+on\s+(?:(?:my|the|this)\s+)?screen\b/,
  // "take a screenshot", "grab a screenshot", "snap a screenshot", "capture a screenshot"
  /\b(?:take|grab|snap|capture)\s+a\s+screenshot\b/,
  // "screenshot my/the/this screen", "capture my/the/this screen"
  /\b(?:screenshot|capture)\s+(?:my|the|this)\s+screen\b/,
  // "can you see my screen", "can you see this", "can you see this on screen", "can you see what I'm looking at"
  /\b(?:can|could|do)\s+you\s+see\s+(?:(?:my|the|this)\s+screen|this\s+on\s+(?:(?:my|the|this)\s+)?screen|this|what\s+i(?:'m|\s+am)\s+looking\s+at)\b/,
  // "on my/the/this screen right now"
  /\bon\s+(?:my|the|this)\s+screen\s+right\s+now\b/,
  // "show(ing) you my/the/this screen"
  /\bshow(?:ing)?\s+you\s+(?:my|the|this)\s+screen\b/,
];

function normaliseScreenReferenceText(text: string): string {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Returns true when an owner utterance or typed message asks Jarvis to look at,
 * see, check, view, or capture the current screen.
 * Designed to avoid false positives on casual words like "screenplay", "screening",
 * or "full screen mode".
 */
export function detectScreenReferenceIntent(text: string): boolean {
  const cleaned = normaliseScreenReferenceText(text);
  if (!cleaned) return false;
  return SCREEN_REFERENCE_PATTERNS.some((pattern) => pattern.test(cleaned));
}

export type AutoScreenCaptureCheckInput = {
  text: string;
  enabled: boolean;
  hasPendingSnapshot?: boolean;
  lastCapturedAtMs?: number | null;
  nowMs?: number;
  cooldownMs?: number;
};

/**
 * Shared Desktop + Phone gate deciding whether an utterance/turn should
 * automatically trigger a screen snapshot.
 */
export function shouldTriggerAutoScreenCapture(input: AutoScreenCaptureCheckInput): boolean {
  if (!input.enabled) return false;
  if (input.hasPendingSnapshot) return false;
  if (!detectScreenReferenceIntent(input.text)) return false;
  const cooldown = input.cooldownMs ?? 0;
  if (cooldown > 0 && typeof input.lastCapturedAtMs === 'number' && input.lastCapturedAtMs > 0) {
    const now = input.nowMs ?? Date.now();
    if (now - input.lastCapturedAtMs < cooldown) return false;
  }
  return true;
}
