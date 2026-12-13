import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { absoluteScreenshotPath, readScreenshotStore } from '@mmg/domain/screenshots';
import { IPC } from '../../shared/contracts.js';

const TINY_PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const TINY_PNG_DATA_URL = `data:image/png;base64,${TINY_PNG_B64}`;
const TINY_PNG_BUF = Buffer.from(TINY_PNG_B64, 'base64');

const {
  mockWriteImage,
  mockWindowSend,
  mockBrowserWindowCtor,
  mockGetAllWindows,
  mockCreateFromBuffer,
  mockGetRoot,
  mockLibraryStatus,
  mockRegisterMedia,
} = vi.hoisted(() => {
  const mockWriteImage = vi.fn();
  const mockWindowSend = vi.fn();
  const mockBrowserWindowCtor = vi.fn();
  const fakeWin = {
    isDestroyed: () => false,
    webContents: { send: mockWindowSend },
  };
  const mockGetAllWindows = vi.fn(() => [fakeWin]);
  const mockCreateFromBuffer = vi.fn((buf: Buffer) => {
    const valid = buf.byteLength >= 8;
    const img = {
      isEmpty: () => !valid,
      getSize: () => (valid ? { width: 390, height: 844 } : { width: 0, height: 0 }),
      toPNG: () => (valid ? buf : Buffer.alloc(0)),
      resize: () => ({ toPNG: () => buf }),
    };
    return img;
  });
  const mockGetRoot = vi.fn<() => string | null>(() => null);
  const mockLibraryStatus = vi.fn(() => ({ libraryId: 'lib-test' }));
  const mockRegisterMedia = vi.fn();
  return {
    mockWriteImage,
    mockWindowSend,
    mockBrowserWindowCtor,
    mockGetAllWindows,
    mockCreateFromBuffer,
    mockGetRoot,
    mockLibraryStatus,
    mockRegisterMedia,
  };
});

vi.mock('electron', () => {
  class BrowserWindow {
    static getAllWindows = mockGetAllWindows;
    constructor(...args: unknown[]) {
      mockBrowserWindowCtor(...args);
    }
  }
  return {
    BrowserWindow,
    clipboard: { writeImage: mockWriteImage },
    desktopCapturer: { getSources: vi.fn(async () => []) },
    globalShortcut: { register: vi.fn(() => true), unregister: vi.fn() },
    nativeImage: { createFromBuffer: mockCreateFromBuffer },
    screen: {
      getAllDisplays: vi.fn(() => []),
      getPrimaryDisplay: vi.fn(() => ({ id: 1, size: { width: 1920, height: 1080 }, scaleFactor: 1, workArea: { x: 0, y: 0, width: 1920, height: 1080 } })),
      getCursorScreenPoint: vi.fn(() => ({ x: 0, y: 0 })),
      getDisplayNearestPoint: vi.fn(() => ({ id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 })),
    },
  };
});

vi.mock('../libraryService.js', () => ({
  libraryService: {
    getRoot: mockGetRoot,
    status: mockLibraryStatus,
  },
}));

vi.mock('../media/mediaManagerService.js', () => ({
  registerScreenshotInMediaManager: mockRegisterMedia,
}));

vi.mock('../settingsStore.js', () => ({
  loadSettings: vi.fn(() => ({})),
  saveSettings: vi.fn(),
}));

vi.mock('../workforce/workforceService.js', () => ({
  workforceService: {
    snapshot: vi.fn(() => ({ ok: false })),
    converse: vi.fn(),
  },
}));

import { screenshotService } from './screenshotService.js';

const tempRoots: string[] = [];

function makeTempLibrary(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-phone-shot-'));
  tempRoots.push(root);
  return root;
}

describe('screenshotService.uploadFromPhone', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const root = makeTempLibrary();
    mockGetRoot.mockReturnValue(root);
    mockLibraryStatus.mockReturnValue({ libraryId: 'lib-test' });
  });

  afterEach(() => {
    for (const root of tempRoots.splice(0)) {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('persists to canonical screenshot store + thumbnail, writes OS clipboard, broadcasts notice, and never opens composer', async () => {
    const root = mockGetRoot()!;
    const result = await screenshotService.uploadFromPhone({
      dataUrl: TINY_PNG_DATA_URL,
      route: '/phone/tasks',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.assetId).toMatch(/^shot_/);
    expect(result.copiedToClipboard).toBe(true);
    expect(result.title).toContain('Phone · Tasks · ');
    expect(result.width).toBe(390);
    expect(result.height).toBe(844);

    // Persisted in canonical store + both image and thumbnail written to disk
    const store = readScreenshotStore(root, 'lib-test');
    expect(store.assets).toHaveLength(1);
    const saved = store.assets[0]!;
    expect(saved.id).toBe(result.assetId);
    expect(saved.tags).toContain('phone');
    expect(saved.monitorLabel).toBe('Phone');
    expect(fs.existsSync(absoluteScreenshotPath(root, saved.relativePath))).toBe(true);
    expect(saved.thumbnailRelativePath).toBeTruthy();
    expect(fs.existsSync(absoluteScreenshotPath(root, saved.thumbnailRelativePath!))).toBe(true);

    // Wrote nativeImage to OS clipboard
    expect(mockWriteImage).toHaveBeenCalledTimes(1);

    // Did NOT open or construct Desktop Screenshot Composer window
    expect(mockBrowserWindowCtor).not.toHaveBeenCalled();

    // Broadcasted live refresh + toast notice to Desktop windows
    expect(mockWindowSend).toHaveBeenCalledWith(IPC.screenshotDraftChanged);
    expect(mockWindowSend).toHaveBeenCalledWith(IPC.eventsChanged, { reason: 'screenshots' });
    expect(mockWindowSend).toHaveBeenCalledWith(
      IPC.screenshotNotice,
      expect.objectContaining({
        message: 'Phone screenshot saved & copied to clipboard — press Ctrl+V to paste',
        tone: 'success',
        assetId: result.assetId,
      }),
    );
  });

  it('skips OS clipboard when copyToClipboard is false', async () => {
    const result = await screenshotService.uploadFromPhone({
      dataUrl: TINY_PNG_DATA_URL,
      route: '/phone',
      copyToClipboard: false,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.copiedToClipboard).toBe(false);
    expect(result.title).toContain('Phone · Chat · ');
    expect(mockWriteImage).not.toHaveBeenCalled();
    expect(mockBrowserWindowCtor).not.toHaveBeenCalled();
  });

  it('rejects invalid, empty, or oversized data URLs without touching clipboard or store', async () => {
    const empty = await screenshotService.uploadFromPhone({ dataUrl: '' });
    expect(empty.ok).toBe(false);

    const wrongMime = await screenshotService.uploadFromPhone({
      dataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    });
    expect(wrongMime.ok).toBe(false);

    const tooLarge = await screenshotService.uploadFromPhone({
      dataUrl: `data:image/png;base64,${'A'.repeat(20_000_005)}`,
    });
    expect(tooLarge.ok).toBe(false);

    const badBytes = await screenshotService.uploadFromPhone({
      dataUrl: `data:image/png;base64,${Buffer.from('xx').toString('base64')}`,
    });
    expect(badBytes.ok).toBe(false);

    expect(mockWriteImage).not.toHaveBeenCalled();
    expect(mockBrowserWindowCtor).not.toHaveBeenCalled();
    expect(TINY_PNG_BUF.byteLength).toBeGreaterThan(0);
  });
});
