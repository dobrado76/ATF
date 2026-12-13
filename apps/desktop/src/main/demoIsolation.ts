import {
  appendIsolationLog,
  demoRefusal,
  readDemoLocalSettings,
  readDemoMarker,
  type DemoMarker,
  type ExternalActionKind,
} from '@mmg/domain';
import { libraryService } from './libraryService.js';

let cached: { root: string; marker: DemoMarker | null } | null = null;

/** Demo marker of the open library, or null for an ordinary library. */
export function activeDemo(): DemoMarker | null {
  const root = libraryService.getRoot();
  if (!root) return null;
  if (cached?.root !== root) cached = { root, marker: readDemoMarker(root) };
  return cached.marker;
}

export function forgetDemoCache(): void {
  cached = null;
}

/** Live model calls in a demo need the per-library opt-in. Ordinary libraries are unaffected. */
export function demoLiveAiAllowed(): boolean {
  const root = libraryService.getRoot();
  if (!root || !activeDemo()) return true;
  return readDemoLocalSettings(root).liveAi;
}

/**
 * Returns a refusal message when the open library is a demo, and records the attempt so
 * scenario verification can show that nothing left MCC. Returns null for ordinary libraries.
 */
export function refuseInDemo(kind: ExternalActionKind, detail: string): string | null {
  const root = libraryService.getRoot();
  if (!root || !activeDemo()) return null;
  if (kind === 'live_ai' && readDemoLocalSettings(root).liveAi) return null;
  try {
    appendIsolationLog(root, { at: new Date().toISOString(), kind, outcome: 'blocked', detail });
  } catch {
    // Logging must not turn a refusal into an error.
  }
  return demoRefusal(kind);
}
