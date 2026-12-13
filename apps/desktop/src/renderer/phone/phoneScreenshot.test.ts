import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  captureAndUploadPhoneScreenshot,
  capturePhoneScreen,
  captureViaNativePhoneShell,
  copyDataUrlToBrowserClipboard,
  hasNativePhoneScreenshot,
} from './phoneScreenshot';
import { flashPhoneToast, usePhoneFlash } from '../state/phoneFlash';

const root = path.dirname(fileURLToPath(import.meta.url));
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

type ShellGlobals = typeof globalThis & {
  BccPhoneShell?: {
    hasNativeScreenshot?: () => boolean;
    captureScreenshot?: (requestId: string) => void;
  };
  __bccPhoneScreenshotResult?: (requestId: string, dataUrl: string | null, error?: string | null) => void;
};

describe('Phone one-tap screenshot', () => {
  beforeEach(() => {
    delete (globalThis as ShellGlobals).BccPhoneShell;
    delete (globalThis as ShellGlobals).__bccPhoneScreenshotResult;
    usePhoneFlash.getState().clear();
  });

  afterEach(() => {
    delete (globalThis as ShellGlobals).BccPhoneShell;
    delete (globalThis as ShellGlobals).__bccPhoneScreenshotResult;
    vi.restoreAllMocks();
  });

  it('PhoneFrame topbar renders compact Camera icon button with required tooltip & aria-label', () => {
    const frame = readFileSync(path.join(root, 'PhoneFrame.tsx'), 'utf8');
    expect(frame).toContain('phone-topbar-actions');
    expect(frame).toContain('data-testid="phone-screenshot-btn"');
    expect(frame).toContain('title="Screenshot to Desktop clipboard"');
    expect(frame).toContain('aria-label="Screenshot to Desktop clipboard"');
    expect(frame).toContain('<Camera size={16} />');
    expect(frame).toContain('captureAndUploadPhoneScreenshot');
  });

  it('detects native BccPhoneShell screenshot bridge and resolves via __bccPhoneScreenshotResult', async () => {
    expect(hasNativePhoneScreenshot()).toBe(false);

    const captureScreenshot = vi.fn((requestId: string) => {
      queueMicrotask(() => {
        (globalThis as ShellGlobals).__bccPhoneScreenshotResult?.(requestId, TINY_PNG, null);
      });
    });
    (globalThis as ShellGlobals).BccPhoneShell = {
      hasNativeScreenshot: () => true,
      captureScreenshot,
    };

    expect(hasNativePhoneScreenshot()).toBe(true);
    const result = await captureViaNativePhoneShell(2_000);
    expect(captureScreenshot).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ ok: true, dataUrl: TINY_PNG, method: 'native' });
  });

  it('uses native bridge when present and falls back cleanly when absent', async () => {
    // 1. Native present
    const captureNative = vi.fn(async () => ({ ok: true as const, dataUrl: TINY_PNG, method: 'native' as const }));
    const captureDom = vi.fn(async () => ({ ok: true as const, dataUrl: TINY_PNG, method: 'dom' as const }));
    const pickFallback = vi.fn(async () => ({ ok: true as const, dataUrl: TINY_PNG, method: 'picker' as const }));

    (globalThis as ShellGlobals).BccPhoneShell = {
      hasNativeScreenshot: () => true,
      captureScreenshot: vi.fn(),
    };

    const nativeShot = await capturePhoneScreen({ captureNative, captureDom, pickFallback });
    expect(nativeShot.ok).toBe(true);
    expect(captureNative).toHaveBeenCalledTimes(1);
    expect(captureDom).not.toHaveBeenCalled();

    // 2. Native absent → DOM fallback
    delete (globalThis as ShellGlobals).BccPhoneShell;
    const domShot = await capturePhoneScreen({ captureNative, captureDom, pickFallback });
    expect(domShot).toEqual({ ok: true, dataUrl: TINY_PNG, method: 'dom' });
    expect(captureDom).toHaveBeenCalledTimes(1);
    expect(pickFallback).not.toHaveBeenCalled();

    // 3. DOM blocked → picker fallback
    const blockedDom = vi.fn(async () => ({ ok: false as const, message: 'blocked' }));
    const pickerShot = await capturePhoneScreen({ captureNative, captureDom: blockedDom, pickFallback });
    expect(pickerShot).toEqual({ ok: true, dataUrl: TINY_PNG, method: 'picker' });
    expect(pickFallback).toHaveBeenCalledTimes(1);
  });

  it('clears flash banner before capture, toggles busy only after capture, uploads, and returns confirmation', async () => {
    const events: string[] = [];
    flashPhoneToast('Old banner', 'info', 0);
    expect(usePhoneFlash.getState().message).toBe('Old banner');

    const upload = vi.fn(async (input: { dataUrl: string; route?: string; copyToClipboard?: boolean }) => {
      events.push(`upload:${input.route}:${String(input.copyToClipboard)}`);
      return { ok: true, assetId: 'shot_123', copiedToClipboard: true };
    });

    const result = await captureAndUploadPhoneScreenshot({
      route: '/phone/boards',
      onBusyChange: (busy) => events.push(`busy:${busy}`),
      capture: async () => {
        // Banner must already be cleared before capture snaps the frame.
        expect(usePhoneFlash.getState().message).toBeNull();
        events.push('capture');
        return { ok: true, dataUrl: TINY_PNG, method: 'native' };
      },
      upload,
    });

    expect(result).toEqual({
      ok: true,
      assetId: 'shot_123',
      copiedToClipboard: true,
      message: 'Screenshot uploaded & copied to Desktop clipboard',
    });
    expect(events).toEqual(['capture', 'busy:true', 'upload:/phone/boards:true', 'busy:false']);
  });

  it('returns actionable error when home Desktop is offline or unreachable', async () => {
    const result = await captureAndUploadPhoneScreenshot({
      route: '/phone',
      capture: async () => ({ ok: true, dataUrl: TINY_PNG, method: 'native' }),
      upload: async () => {
        throw new TypeError('Failed to fetch');
      },
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toMatch(/offline|unreachable/i);
  });

  it('copyDataUrlToBrowserClipboard writes image blob when navigator.clipboard.write is supported and degrades cleanly otherwise', async () => {
    // Unsupported in Node by default
    expect(await copyDataUrlToBrowserClipboard(TINY_PNG)).toBe(false);

    const write = vi.fn(async () => undefined);
    class FakeClipboardItem {
      items: Record<string, Blob>;
      constructor(items: Record<string, Blob>) {
        this.items = items;
      }
    }
    vi.stubGlobal('ClipboardItem', FakeClipboardItem);
    vi.stubGlobal('navigator', { clipboard: { write } });
    try {
      expect(await copyDataUrlToBrowserClipboard(TINY_PNG)).toBe(true);
      expect(write).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('PhoneJarvis manual screenshot saves to Screenshots and copies to clipboard while keeping auto captures Jarvis-only', () => {
    const phoneJarvis = readFileSync(path.join(root, 'PhoneJarvis.tsx'), 'utf8');
    expect(phoneJarvis).toContain('copyDataUrlToBrowserClipboard');
    expect(phoneJarvis).toContain('uploadFromPhone');
    expect(phoneJarvis).toContain('copyToClipboard: false, saveToScreenshots: false');
    expect(phoneJarvis).toContain('copyToClipboard: true, saveToScreenshots: true');
  });
});
