import type { JarvisVoiceSnapshot } from './jarvisVoiceController';

export type JarvisAnnounceController = {
  getSnapshot: () => JarvisVoiceSnapshot;
  subscribe: (listener: (snapshot: JarvisVoiceSnapshot) => void) => () => void;
  speakAnnouncement: (text: string) => Promise<boolean>;
  /** Live remote WebRTC output still playing — treat as busy for announce. */
  isLiveRemoteSpeaking?: () => boolean;
  /** Ms since raw-idle for announce settle, or null while busy. */
  getMsSinceAnnounceIdle?: () => number | null;
};

let announceController: JarvisAnnounceController | null = null;
const listeners = new Set<() => void>();

/**
 * Desktop JarvisGlobalProvider and Phone Jarvis register the live voice controller here
 * so Owner notification announces can attach even if the announcer mounted first.
 */
export function registerDesktopJarvisAnnounceController(controller: JarvisAnnounceController | null): void {
  announceController = controller;
  for (const listener of [...listeners]) listener();
}

export function getDesktopJarvisAnnounceController(): JarvisAnnounceController | null {
  return announceController;
}

/** Fires whenever registerDesktopJarvisAnnounceController runs (including clear). */
export function subscribeJarvisAnnounceController(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
