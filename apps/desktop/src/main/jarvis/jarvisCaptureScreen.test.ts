import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { absoluteScreenshotPath, readScreenshotStore } from '@mmg/domain/screenshots';
import { IPC } from '../../shared/contracts.js';

const TINY_PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const TINY_PNG_BUF = Buffer.from(TINY_PNG_B64, 'base64');
const FAKE_JPEG_BUF = Buffer.from('fake-jpeg-bytes');

const {
  mockWriteImage,
  mockWindowSend,
  mockCapturePage,
  mockGetFocusedWindow,
  mockGetAllWindows,
  mockBrowserWindowCtor,
  mockCreateFromBuffer,
  mockGetRoot,
  mockLibraryStatus,
  mockRegisterMedia,
} = vi.hoisted(() => {
  const mockWriteImage = vi.fn();
  const mockWindowSend = vi.fn();
  const mockCapturePage = vi.fn();
  const mockBrowserWindowCtor = vi.fn();
  const fakeWin = {
    isDestroyed: () => false,
    webContents: {
      send: mockWindowSend,
      capturePage: mockCapturePage,
    },
  };
  const mockGetFocusedWindow = vi.fn(() => fakeWin);
  const mockGetAllWindows = vi.fn(() => [fakeWin]);
  const mockCreateFromBuffer = vi.fn((buf: Buffer) => ({
    isEmpty: () => buf.byteLength === 0,
    getSize: () => ({ width: 2560, height: 1440 }),
    toPNG: () => buf,
    resize: () => ({ toPNG: () => buf }),
  }));
  const mockGetRoot = vi.fn<() => string | null>(() => null);
  const mockLibraryStatus = vi.fn(() => ({ libraryId: 'lib-topbar-test' }));
  const mockRegisterMedia = vi.fn();
  return {
    mockWriteImage,
    mockWindowSend,
    mockCapturePage,
    mockGetFocusedWindow,
    mockGetAllWindows,
    mockBrowserWindowCtor,
    mockCreateFromBuffer,
    mockGetRoot,
    mockLibraryStatus,
    mockRegisterMedia,
  };
});

vi.mock('electron', () => {
  class BrowserWindow {
    static getFocusedWindow = mockGetFocusedWindow;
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
      getPrimaryDisplay: vi.fn(() => ({
        id: 1,
        size: { width: 2560, height: 1440 },
        scaleFactor: 1,
        workArea: { x: 0, y: 0, width: 2560, height: 1440 },
      })),
      getCursorScreenPoint: vi.fn(() => ({ x: 0, y: 0 })),
      getDisplayNearestPoint: vi.fn(() => ({
        id: 1,
        bounds: { x: 0, y: 0, width: 2560, height: 1440 },
        scaleFactor: 1,
      })),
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

vi.mock('./jarvisToolRunner.js', () => ({
  runJarvisTool: vi.fn(),
}));

import { jarvisService } from './jarvisService.js';

const tempRoots: string[] = [];

function makeTempLibrary(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-jarvis-shot-'));
  tempRoots.push(root);
  return root;
}

function makeFakeFullResImage() {
  const resized = {
    getSize: () => ({ width: 1280, height: 720 }),
    toJPEG: vi.fn(() => FAKE_JPEG_BUF),
    toPNG: vi.fn(() => TINY_PNG_BUF),
  };
  const full = {
    getSize: () => ({ width: 2560, height: 1440 }),
    toPNG: vi.fn(() => TINY_PNG_BUF),
    toJPEG: vi.fn(() => FAKE_JPEG_BUF),
    resize: vi.fn(() => resized),
  };
  return { full, resized };
}

describe('jarvisService.captureScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const root = makeTempLibrary();
    mockGetRoot.mockReturnValue(root);
    mockLibraryStatus.mockReturnValue({ libraryId: 'lib-topbar-test' });
  });

  afterEach(() => {
    for (const root of tempRoots.splice(0)) {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('manual capture writes full-res image to clipboard, saves to Screenshots + Media Manager, and returns resized Jarvis JPEG', async () => {
    const root = mockGetRoot()!;
    const { full, resized } = makeFakeFullResImage();
    mockCapturePage.mockResolvedValue(full);

    const res = await jarvisService.captureScreen({
      copyToClipboard: true,
      saveToScreenshots: true,
      screenLabel: 'Tasks',
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    // 1. Full-resolution image written to OS clipboard BEFORE resize
    expect(mockWriteImage).toHaveBeenCalledTimes(1);
    expect(mockWriteImage).toHaveBeenCalledWith(full);
    expect(res.copiedToClipboard).toBe(true);

    // 2. Full-resolution PNG persisted in canonical Screenshots store + Media Manager
    expect(res.screenshotAssetId).toMatch(/^shot_/);
    const store = readScreenshotStore(root, 'lib-topbar-test');
    expect(store.assets).toHaveLength(1);
    const saved = store.assets[0]!;
    expect(saved.id).toBe(res.screenshotAssetId);
    expect(saved.title).toContain('BCC · Tasks · ');
    expect(saved.width).toBe(2560);
    expect(saved.height).toBe(1440);
    expect(fs.existsSync(absoluteScreenshotPath(root, saved.relativePath))).toBe(true);
    expect(saved.thumbnailRelativePath).toBeTruthy();
    expect(fs.existsSync(absoluteScreenshotPath(root, saved.thumbnailRelativePath!))).toBe(true);
    expect(mockRegisterMedia).toHaveBeenCalledTimes(1);
    expect(mockRegisterMedia).toHaveBeenCalledWith(saved.id);
    expect(mockWindowSend).toHaveBeenCalledWith(IPC.eventsChanged, { reason: 'screenshots' });
    expect(mockBrowserWindowCtor).not.toHaveBeenCalled();

    // 3. Compact resized JPEG returned for Jarvis
    expect(full.resize).toHaveBeenCalledWith({ width: 1280, quality: 'good' });
    expect(resized.toJPEG).toHaveBeenCalledWith(78);
    expect(res.width).toBe(1280);
    expect(res.height).toBe(720);
    expect(res.dataUrl).toBe(`data:image/jpeg;base64,${FAKE_JPEG_BUF.toString('base64')}`);
  });

  it('auto capture (copyToClipboard: false, saveToScreenshots: false) does NOT touch clipboard or Screenshots', async () => {
    const root = mockGetRoot()!;
    const { full } = makeFakeFullResImage();
    mockCapturePage.mockResolvedValue(full);

    const res = await jarvisService.captureScreen({
      copyToClipboard: false,
      saveToScreenshots: false,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(mockWriteImage).not.toHaveBeenCalled();
    expect(mockRegisterMedia).not.toHaveBeenCalled();
    expect(res.copiedToClipboard).toBe(false);
    expect(res.screenshotAssetId).toBeUndefined();
    expect(readScreenshotStore(root, 'lib-topbar-test').assets).toHaveLength(0);
    expect(res.dataUrl).toBe(`data:image/jpeg;base64,${FAKE_JPEG_BUF.toString('base64')}`);
  });

  it('default no-args captureScreen() stays backward-compatible and Jarvis-only', async () => {
    const root = mockGetRoot()!;
    const { full } = makeFakeFullResImage();
    mockCapturePage.mockResolvedValue(full);

    const res = await jarvisService.captureScreen();

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(mockWriteImage).not.toHaveBeenCalled();
    expect(mockRegisterMedia).not.toHaveBeenCalled();
    expect(res.copiedToClipboard).toBe(false);
    expect(res.screenshotAssetId).toBeUndefined();
    expect(readScreenshotStore(root, 'lib-topbar-test').assets).toHaveLength(0);
  });

  it('manual capture when no library is open still copies to clipboard and returns Jarvis JPEG', async () => {
    mockGetRoot.mockReturnValue(null);
    const { full } = makeFakeFullResImage();
    mockCapturePage.mockResolvedValue(full);

    const res = await jarvisService.captureScreen({
      copyToClipboard: true,
      saveToScreenshots: true,
      screenLabel: 'Dashboard',
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(mockWriteImage).toHaveBeenCalledTimes(1);
    expect(res.copiedToClipboard).toBe(true);
    expect(res.screenshotAssetId).toBeUndefined();
    expect(mockRegisterMedia).not.toHaveBeenCalled();
    expect(res.dataUrl).toBe(`data:image/jpeg;base64,${FAKE_JPEG_BUF.toString('base64')}`);
  });
});
