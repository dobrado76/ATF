import { create } from 'zustand';
import { isPhoneLocation, isPhoneSurfaceDocument } from '../phone/phoneLocation';
import { clearPhoneFlash, flashPhoneToast } from './phoneFlash';

export type StatusTone = 'info' | 'success' | 'warning' | 'error';

interface StatusBarState {
  message: string | null;
  tone: StatusTone;
  updatedAt: number;
  set: (message: string, tone?: StatusTone) => void;
  clear: () => void;
}

let clearTimer: ReturnType<typeof setTimeout> | null = null;

export const useStatusBar = create<StatusBarState>((set) => ({
  message: null,
  tone: 'info',
  updatedAt: 0,
  set: (message, tone = 'info') => set({ message, tone, updatedAt: Date.now() }),
  clear: () => set({ message: null, tone: 'info', updatedAt: Date.now() }),
}));

/** Phone UI uses the yellow flash banner — never the floating black StatusBar pill. */
export function isPhoneStatusSurface(): boolean {
  return isPhoneLocation() || isPhoneSurfaceDocument();
}

/**
 * Show a transient status in the fixed bottom bar (does not shift page layout).
 * On phone / `#/phone`, redirects to the yellow phone flash banner instead.
 * Auto-clears after `ttlMs` (default 5s). Pass ttlMs 0 to keep until the next flash/clear.
 */
export function flashStatus(message: string, tone: StatusTone = 'info', ttlMs = 5000): void {
  const text = message?.trim();
  if (!text) return;
  if (isPhoneStatusSurface()) {
    flashPhoneToast(text, tone, ttlMs);
    return;
  }
  if (clearTimer) {
    clearTimeout(clearTimer);
    clearTimer = null;
  }
  useStatusBar.getState().set(text, tone);
  if (ttlMs > 0) {
    clearTimer = setTimeout(() => {
      useStatusBar.getState().clear();
      clearTimer = null;
    }, ttlMs);
  }
}

export function clearStatus(): void {
  if (isPhoneStatusSurface()) {
    clearPhoneFlash();
    return;
  }
  if (clearTimer) {
    clearTimeout(clearTimer);
    clearTimer = null;
  }
  useStatusBar.getState().clear();
}
