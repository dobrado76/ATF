import { create } from 'zustand';
import type { StatusTone } from './statusBar';

interface PhoneFlashState {
  message: string | null;
  tone: StatusTone;
  updatedAt: number;
  set: (message: string, tone?: StatusTone) => void;
  clear: () => void;
}

let clearTimer: ReturnType<typeof setTimeout> | null = null;

export const usePhoneFlash = create<PhoneFlashState>((set) => ({
  message: null,
  tone: 'info',
  updatedAt: 0,
  set: (message, tone = 'info') => set({ message, tone, updatedAt: Date.now() }),
  clear: () => set({ message: null, tone: 'info', updatedAt: Date.now() }),
}));

/**
 * Yellow phone toast (composer-adjacent style) — never the floating black StatusBar pill.
 * Auto-clears after `ttlMs` (default 5s). Pass ttlMs 0 to keep until the next flash/clear.
 */
export function flashPhoneToast(message: string, tone: StatusTone = 'info', ttlMs = 5000): void {
  const text = message?.trim();
  if (!text) return;
  if (clearTimer) {
    clearTimeout(clearTimer);
    clearTimer = null;
  }
  usePhoneFlash.getState().set(text, tone);
  if (ttlMs > 0) {
    clearTimer = setTimeout(() => {
      usePhoneFlash.getState().clear();
      clearTimer = null;
    }, ttlMs);
  }
}

export function clearPhoneFlash(): void {
  if (clearTimer) {
    clearTimeout(clearTimer);
    clearTimer = null;
  }
  usePhoneFlash.getState().clear();
}
