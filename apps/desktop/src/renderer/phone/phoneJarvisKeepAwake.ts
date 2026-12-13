/**
 * Phone Jarvis keep-awake signalling for the BCC Phone shell.
 * While Hands-Free / Live is active, ask the APK to hold FLAG_KEEP_SCREEN_ON (+ wake lock)
 * so Android display timeout (~30s) does not suspend the WebView mid-conversation.
 */

import type { JarvisVoicePhase } from '../modules/jarvis/jarvisVoiceController';

type BccPhoneShellKeepAwake = {
  hasJarvisVoiceKeepAwake?: () => boolean;
  setJarvisVoiceKeepAwake?: (active: boolean) => void;
  isJarvisVoiceKeepAwake?: () => boolean;
};

type KeepAwakeHost = {
  BccPhoneShell?: BccPhoneShellKeepAwake;
};

export type JarvisVoiceKeepAwakeSnapshot = {
  handsFreeActive: boolean;
  liveConnected: boolean;
  phase: JarvisVoicePhase;
};

function shell(): BccPhoneShellKeepAwake | undefined {
  const fromWindow =
    typeof window !== 'undefined' ? (window as KeepAwakeHost).BccPhoneShell : undefined;
  if (fromWindow) return fromWindow;
  return (globalThis as KeepAwakeHost).BccPhoneShell;
}

/** True when the installed BCC Phone APK exposes the keep-awake bridge. */
export function phoneJarvisKeepAwakeBridgeAvailable(
  host: BccPhoneShellKeepAwake | undefined = shell(),
): boolean {
  if (!host?.hasJarvisVoiceKeepAwake || !host.setJarvisVoiceKeepAwake) return false;
  try {
    return host.hasJarvisVoiceKeepAwake() === true;
  } catch {
    return false;
  }
}

/**
 * Whether an active Jarvis voice session should hold the phone screen/audio awake.
 * Includes connecting + mid-turn phases so the wake is not dropped between listen/speak.
 */
export function jarvisVoiceSessionWantsKeepAwake(
  snapshot: JarvisVoiceKeepAwakeSnapshot,
): boolean {
  if (snapshot.handsFreeActive || snapshot.liveConnected) return true;
  switch (snapshot.phase) {
    case 'connecting':
    case 'live':
    case 'listening':
    case 'transcribing':
    case 'thinking':
    case 'speaking':
      return true;
    default:
      return false;
  }
}

/**
 * Ask the Android shell to keep the screen on (and hold a partial wake lock) while voice runs.
 * No-op outside the BCC Phone APK or on older shells without the bridge.
 */
export function setPhoneJarvisVoiceKeepAwake(
  active: boolean,
  host: BccPhoneShellKeepAwake | undefined = shell(),
): boolean {
  if (!phoneJarvisKeepAwakeBridgeAvailable(host) || !host?.setJarvisVoiceKeepAwake) {
    return false;
  }
  try {
    host.setJarvisVoiceKeepAwake(Boolean(active));
    return true;
  } catch {
    return false;
  }
}

/** Apply keep-awake from a voice snapshot; returns whether the shell accepted the call. */
export function syncPhoneJarvisVoiceKeepAwake(
  snapshot: JarvisVoiceKeepAwakeSnapshot,
  host: BccPhoneShellKeepAwake | undefined = shell(),
): boolean {
  return setPhoneJarvisVoiceKeepAwake(jarvisVoiceSessionWantsKeepAwake(snapshot), host);
}
