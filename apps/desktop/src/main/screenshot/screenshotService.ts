import {
  BrowserWindow,
  clipboard,
  desktopCapturer,
  globalShortcut,
  nativeImage,
  screen,
  type BrowserWindowConstructorOptions,
} from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  absoluteScreenshotPath,
  appendAttachment,
  beginSend,
  createEmptyDraft,
  createScreenshotAsset,
  discardDraft,
  dismissDraft,
  findResumableDraft,
  getScreenshotAsset,
  markComposing,
  markSendFailed,
  markSent,
  readScreenshotStore,
  removeAttachment,
  reorderAttachments,
  setDraftPrompt,
  upsertScreenshotAsset,
  upsertScreenshotDraft,
  writeScreenshotBinary,
  writeScreenshotStore,
  type ScreenshotAsset,
  type ScreenshotCaptureDraft,
  type ScreenshotCaptureMode,
  type ScreenshotComposerBounds,
  type ScreenshotStore,
} from '@mmg/domain/screenshots';
import { newId } from '@mmg/domain/wiki';
import { resolvePreloadScript } from '../preloadPath.js';
import { libraryService } from '../libraryService.js';
import { loadSettings, saveSettings } from '../settingsStore.js';
import { workforceService } from '../workforce/workforceService.js';
import { registerScreenshotInMediaManager } from '../media/mediaManagerService.js';
import { IPC } from '../../shared/contracts.js';
import {
  filterAndSortScreenshots,
  isChatAttachmentAssetId,
  readChatAttachmentImageDataUrl,
  scanChatAttachmentScreenshots,
  type ChatAttachmentScreenshotAsset,
  type ScreenshotSourceFilter,
  type WorkforceSnapshotLike,
} from './chatAttachmentScreenshots.js';

const DEFAULT_SHORTCUT = 'CommandOrControl+Shift+S';
const MAX_PHONE_SCREENSHOT_DATA_URL_CHARS = 20_000_000;
const MAX_PHONE_SCREENSHOT_BYTES = 15 * 1024 * 1024;
const PHONE_SCREENSHOT_DATA_URL_RE = /^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=\s]+)$/i;
const mainDir = path.dirname(fileURLToPath(import.meta.url));

type Result<T> = { ok: true } & T | { ok: false; message: string };
type RegionResult = { displayId: number; x: number; y: number; width: number; height: number } | null;

let composerWindow: BrowserWindow | null = null;
let overlayWindow: BrowserWindow | null = null;
let registeredShortcut: string | null = null;
let captureInFlight = false;
let regionResolver: ((result: RegionResult) => void) | null = null;
let getMainWindow: () => BrowserWindow | null = () => null;

function libraryContext(): { root: string; libraryId: string } | null {
  const root = libraryService.getRoot();
  if (!root) return null;
  const status = libraryService.status();
  const libraryId = status.libraryId ?? path.basename(root);
  return { root, libraryId };
}

function loadStore(): { ctx: { root: string; libraryId: string }; store: ScreenshotStore } | null {
  const ctx = libraryContext();
  if (!ctx) return null;
  return { ctx, store: readScreenshotStore(ctx.root, ctx.libraryId) };
}

function persist(ctx: { root: string; libraryId: string }, store: ScreenshotStore): void {
  writeScreenshotStore(ctx.root, { ...store, libraryId: ctx.libraryId });
}

function preferredMode(): ScreenshotCaptureMode {
  const mode = loadSettings().screenshotCaptureMode;
  if (mode === 'region' || mode === 'window' || mode === 'screen' || mode === 'all_monitors') return mode;
  return 'region';
}

function maxAttachments(): number {
  const n = Number(loadSettings().screenshotMaxAttachments);
  return Number.isFinite(n) ? Math.min(48, Math.max(1, Math.round(n))) : 12;
}

function resolveCosnerId(): string | null {
  const configured = loadSettings().screenshotDestinationEmployeeId?.trim();
  if (configured) return configured;
  try {
    const snap = workforceService.snapshot();
    if (!snap.ok) return null;
    const snapshot = snap.desk.snapshot;
    const cos = snapshot.employees.find((item) => {
      if (item.status !== 'active') return false;
      if (/chief of staff/i.test(item.title ?? '')) return true;
      const position = snapshot.positions.find((row) => row.id === item.positionId);
      return /chief_of_staff/i.test(position?.templateKey ?? '');
    });
    return cos?.id ?? null;
  } catch {
    return null;
  }
}

function ensureDraft(store: ScreenshotStore, libraryId: string, destination: string | null): ScreenshotCaptureDraft {
  const existing = findResumableDraft(store, destination)
    ?? (destination ? findResumableDraft(store, null) : undefined)
    ?? store.drafts.find((draft) => draft.state === 'composing' || draft.state === 'dismissed' || draft.state === 'send_failed');
  if (existing) {
    if (destination && existing.destinationEmployeeId !== destination) {
      return { ...existing, destinationEmployeeId: destination };
    }
    return existing;
  }
  return createEmptyDraft({ libraryId, destinationEmployeeId: destination });
}

function makeThumb(png: Buffer): Buffer {
  try {
    return nativeImage.createFromBuffer(png).resize({ width: 320, height: 180, quality: 'better' }).toPNG();
  } catch {
    return png;
  }
}

async function captureDisplayPng(displayId: number): Promise<{ png: Buffer; width: number; height: number; label: string } | null> {
  const display = screen.getAllDisplays().find((item) => item.id === displayId) ?? screen.getPrimaryDisplay();
  const { width, height } = display.size;
  const scale = display.scaleFactor || 1;
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: {
      width: Math.round(width * scale),
      height: Math.round(height * scale),
    },
  });
  const match = sources.find((source) => {
    const sourceDisplay = screen.getAllDisplays().find((d) => String(d.id) === source.display_id);
    return sourceDisplay?.id === display.id || source.id.includes(String(display.id));
  }) ?? sources[0];
  if (!match) return null;
  const image = match.thumbnail;
  if (image.isEmpty()) return null;
  const size = image.getSize();
  return {
    png: image.toPNG(),
    width: size.width,
    height: size.height,
    label: display.label || `Display ${display.id}`,
  };
}

async function captureActiveWindowPng(): Promise<{ png: Buffer; width: number; height: number; title: string } | null> {
  const sources = await desktopCapturer.getSources({
    types: ['window'],
    thumbnailSize: { width: 3840, height: 2160 },
    fetchWindowIcons: false,
  });
  const usable = sources.filter((source) => {
    const title = source.name.toLowerCase();
    return !title.includes('mmg control centre') && !source.thumbnail.isEmpty();
  });
  const pick = usable[0] ?? sources[0];
  if (!pick || pick.thumbnail.isEmpty()) return null;
  const size = pick.thumbnail.getSize();
  return {
    png: pick.thumbnail.toPNG(),
    width: size.width,
    height: size.height,
    title: pick.name,
  };
}

function openAuxWindow(route: string, options: BrowserWindowConstructorOptions): BrowserWindow {
  const preload = resolvePreloadScript(path.join(mainDir, '..'));
  const win = new BrowserWindow({
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#12141a',
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
    ...options,
  });
  const hashRoute = route.startsWith('/') ? route : `/${route}`;
  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(`${process.env.ELECTRON_RENDERER_URL}#${hashRoute}`);
  } else {
    void win.loadFile(path.join(mainDir, '../../renderer/index.html'), { hash: hashRoute });
  }
  return win;
}

function composerBounds(): ScreenshotComposerBounds {
  const saved = loadSettings().screenshotComposerBounds;
  if (
    saved
    && Number.isFinite(saved.x)
    && Number.isFinite(saved.y)
    && Number.isFinite(saved.width)
    && Number.isFinite(saved.height)
  ) {
    return {
      x: Math.round(saved.x),
      y: Math.round(saved.y),
      width: Math.round(Math.max(420, saved.width)),
      height: Math.round(Math.max(360, saved.height)),
    };
  }
  const area = screen.getPrimaryDisplay().workArea;
  return {
    x: Math.round(area.x + area.width - 520),
    y: Math.round(area.y + 80),
    width: 480,
    height: 520,
  };
}

function showComposer(): void {
  if (loadSettings().screenshotOpenComposer === false) return;
  const bounds = composerBounds();
  if (!composerWindow || composerWindow.isDestroyed()) {
    composerWindow = openAuxWindow('/screenshot-composer', {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      minWidth: 420,
      minHeight: 360,
      alwaysOnTop: true,
      skipTaskbar: false,
      title: 'Screenshot → Cosner',
      frame: true,
    });
    composerWindow.on('moved', () => persistComposerBounds());
    composerWindow.on('resized', () => persistComposerBounds());
    composerWindow.on('closed', () => {
      composerWindow = null;
      void screenshotService.dismissDraft();
    });
  } else {
    composerWindow.setBounds(bounds);
  }
  composerWindow.show();
  composerWindow.focus();
  composerWindow.webContents.send('mmg:screenshot:draft-changed');
  for (const win of BrowserWindow.getAllWindows()) {
    if (win !== composerWindow && !win.isDestroyed()) win.webContents.send('mmg:screenshot:draft-changed');
  }
}

function persistComposerBounds(): void {
  if (!composerWindow || composerWindow.isDestroyed()) return;
  const b = composerWindow.getBounds();
  saveSettings({
    screenshotComposerBounds: { x: b.x, y: b.y, width: b.width, height: b.height },
  });
}

function broadcastDraftChanged(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(IPC.screenshotDraftChanged);
  }
}

function broadcastDataChanged(reason: string): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(IPC.eventsChanged, { reason });
  }
}

function broadcastScreenshotNotice(payload: {
  message: string;
  tone?: 'info' | 'success' | 'warning' | 'error';
  assetId?: string;
}): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(IPC.screenshotNotice, payload);
  }
}

function formatPhoneScreenshotRoute(route?: string): string {
  const raw = (route ?? '').trim().replace(/^#/, '').replace(/^\/+/, '');
  if (!raw || raw === 'phone') return 'Chat';
  const stripped = raw.replace(/^phone\/?/i, '');
  if (!stripped) return 'Chat';
  return stripped
    .split(/[/-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

async function waitForRegion(): Promise<RegionResult> {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const { x, y, width, height } = display.bounds;
  return new Promise<RegionResult>((resolve) => {
    if (regionResolver) {
      regionResolver(null);
      regionResolver = null;
    }
    if (overlayWindow && !overlayWindow.isDestroyed()) overlayWindow.destroy();
    overlayWindow = openAuxWindow('/screenshot-region', {
      x,
      y,
      width,
      height,
      frame: false,
      transparent: true,
      resizable: false,
      movable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      focusable: true,
      hasShadow: false,
      backgroundColor: '#00000000',
    });
    overlayWindow.setAlwaysOnTop(true, 'screen-saver');
    overlayWindow.setIgnoreMouseEvents(false);
    overlayWindow.show();
    overlayWindow.focus();

    let settled = false;
    const finish = (result: RegionResult) => {
      if (settled) return;
      settled = true;
      regionResolver = null;
      clearTimeout(timeout);
      if (overlayWindow && !overlayWindow.isDestroyed()) {
        overlayWindow.removeAllListeners('closed');
        overlayWindow.destroy();
      }
      overlayWindow = null;
      resolve(result);
    };
    regionResolver = finish;

    const timeout = setTimeout(() => finish(null), 120_000);
    overlayWindow.on('closed', () => finish(null));
  }).then((result) => {
    if (!result) return null;
    return { ...result, displayId: display.id };
  });
}

async function ingestPng(input: {
  png: Buffer;
  width: number;
  height: number;
  mode: ScreenshotCaptureMode;
  title: string;
  monitorLabel?: string;
  windowTitle?: string;
}): Promise<Result<{ assetId: string; draftId: string }>> {
  const loaded = loadStore();
  if (!loaded) return { ok: false, message: 'Open a library before capturing screenshots.' };
  const destination = resolveCosnerId();
  let { store } = loaded;
  const { ctx } = loaded;
  let draft = ensureDraft(store, ctx.libraryId, destination);
  if (draft.attachments.length >= maxAttachments()) {
    return { ok: false, message: `This draft already has ${maxAttachments()} screenshots. Remove one or send it first.` };
  }

  const assetId = newId('shot');
  const file = writeScreenshotBinary(ctx.root, assetId, input.png, 'file');
  const thumb = writeScreenshotBinary(ctx.root, assetId, makeThumb(input.png), 'thumb');
  const asset: ScreenshotAsset = {
    ...createScreenshotAsset({
      libraryId: ctx.libraryId,
      title: input.title,
      captureMode: input.mode,
      relativePath: file.relativePath,
      thumbnailRelativePath: thumb.relativePath,
      width: input.width,
      height: input.height,
      byteSize: file.byteSize,
      contentHash: file.contentHash,
      draftId: draft.id,
      monitorLabel: input.monitorLabel,
      windowTitle: input.windowTitle,
    }),
    id: assetId,
  };
  store = upsertScreenshotAsset(store, asset, asset.updatedAt);
  draft = appendAttachment(markComposing(draft), asset.id);
  store = upsertScreenshotDraft(store, draft, draft.updatedAt);
  persist(ctx, store);
  try {
    registerScreenshotInMediaManager(asset.id);
  } catch {
    /* Media Manager registration is best-effort; capture already persisted. */
  }
  broadcastDraftChanged();
  return { ok: true, assetId: asset.id, draftId: draft.id };
}

async function runCapture(mode: ScreenshotCaptureMode): Promise<Result<{ count: number }>> {
  if (captureInFlight) return { ok: false, message: 'A capture is already in progress.' };
  captureInFlight = true;
  try {
    if (mode === 'region') {
      const region = await waitForRegion();
      if (!region || region.width < 2 || region.height < 2) return { ok: false, message: 'Capture cancelled.' };
      const full = await captureDisplayPng(region.displayId);
      if (!full) return { ok: false, message: 'Could not capture that display.' };
      const display = screen.getAllDisplays().find((item) => item.id === region.displayId) ?? screen.getPrimaryDisplay();
      const scale = display.scaleFactor || 1;
      const crop = nativeImage.createFromBuffer(full.png).crop({
        x: Math.max(0, Math.round(region.x * scale)),
        y: Math.max(0, Math.round(region.y * scale)),
        width: Math.max(1, Math.round(region.width * scale)),
        height: Math.max(1, Math.round(region.height * scale)),
      });
      if (crop.isEmpty()) return { ok: false, message: 'That region was empty.' };
      const size = crop.getSize();
      const saved = await ingestPng({
        png: crop.toPNG(),
        width: size.width,
        height: size.height,
        mode,
        title: `Region ${new Date().toLocaleString()}`,
        monitorLabel: full.label,
      });
      if (!saved.ok) return saved;
      showComposer();
      return { ok: true, count: 1 };
    }

    if (mode === 'window') {
      const shot = await captureActiveWindowPng();
      if (!shot) return { ok: false, message: 'No window was available to capture.' };
      const saved = await ingestPng({
        png: shot.png,
        width: shot.width,
        height: shot.height,
        mode,
        title: shot.title || `Window ${new Date().toLocaleString()}`,
        windowTitle: shot.title,
      });
      if (!saved.ok) return saved;
      showComposer();
      return { ok: true, count: 1 };
    }

    if (mode === 'all_monitors') {
      let count = 0;
      for (const display of screen.getAllDisplays()) {
        const shot = await captureDisplayPng(display.id);
        if (!shot) continue;
        const saved = await ingestPng({
          png: shot.png,
          width: shot.width,
          height: shot.height,
          mode,
          title: `${shot.label} ${new Date().toLocaleString()}`,
          monitorLabel: shot.label,
        });
        if (!saved.ok) return saved;
        count += 1;
      }
      if (!count) return { ok: false, message: 'No monitors were available to capture.' };
      showComposer();
      return { ok: true, count };
    }

    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const shot = await captureDisplayPng(display.id);
    if (!shot) return { ok: false, message: 'Could not capture the screen.' };
    const saved = await ingestPng({
      png: shot.png,
      width: shot.width,
      height: shot.height,
      mode: 'screen',
      title: `${shot.label} ${new Date().toLocaleString()}`,
      monitorLabel: shot.label,
    });
    if (!saved.ok) return saved;
    showComposer();
    return { ok: true, count: 1 };
  } finally {
    captureInFlight = false;
  }
}

function unregisterShortcut(): void {
  if (registeredShortcut) {
    try {
      globalShortcut.unregister(registeredShortcut);
    } catch {
      /* ignore */
    }
    registeredShortcut = null;
  }
}

function registerShortcut(accelerator: string): Result<{ accelerator: string }> {
  unregisterShortcut();
  const key = accelerator.trim() || DEFAULT_SHORTCUT;
  try {
    const ok = globalShortcut.register(key, () => {
      void screenshotService.capture();
    });
    if (!ok) {
      return { ok: false, message: `Could not register ${key}. Another app may already own that shortcut.` };
    }
    registeredShortcut = key;
    return { ok: true, accelerator: key };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : `Could not register ${key}.` };
  }
}

export const screenshotService = {
  start(getWindow: () => BrowserWindow | null): void {
    getMainWindow = getWindow;
    const settings = loadSettings();
    const result = registerShortcut(settings.screenshotShortcut || DEFAULT_SHORTCUT);
    if (!result.ok) {
      console.warn(`[mmg:screenshot] ${result.message}`);
    }
  },

  stop(): void {
    unregisterShortcut();
    if (composerWindow && !composerWindow.isDestroyed()) composerWindow.destroy();
    composerWindow = null;
    if (overlayWindow && !overlayWindow.isDestroyed()) overlayWindow.destroy();
    overlayWindow = null;
  },

  async capture(mode?: ScreenshotCaptureMode): Promise<Result<{ count: number }>> {
    return runCapture(mode ?? preferredMode());
  },

  setShortcut(accelerator: string): Result<{ accelerator: string }> {
    const result = registerShortcut(accelerator);
    if (result.ok) saveSettings({ screenshotShortcut: result.accelerator });
    return result;
  },

  getShortcutStatus(): { accelerator: string; registered: boolean } {
    return {
      accelerator: registeredShortcut ?? loadSettings().screenshotShortcut ?? DEFAULT_SHORTCUT,
      registered: Boolean(registeredShortcut),
    };
  },

  getDraft(): Result<{ draft: ScreenshotCaptureDraft | null; assets: ReturnType<typeof enrichAttachments> }> {
    const loaded = loadStore();
    if (!loaded) return { ok: false, message: 'Open a library first.' };
    const destination = loadSettings().screenshotDestinationEmployeeId?.trim() ?? null;
    const draft = findResumableDraft(loaded.store, destination)
      ?? loaded.store.drafts.find((item) => item.state === 'composing' || item.state === 'dismissed' || item.state === 'send_failed')
      ?? null;
    return { ok: true, draft, assets: enrichAttachments(loaded.ctx.root, loaded.store, draft) };
  },

  updatePrompt(prompt: string): Result<{ draft: ScreenshotCaptureDraft }> {
    const loaded = loadStore();
    if (!loaded) return { ok: false, message: 'Open a library first.' };
    const destination = resolveCosnerId();
    let draft = ensureDraft(loaded.store, loaded.ctx.libraryId, destination);
    draft = setDraftPrompt(draft, prompt);
    const store = upsertScreenshotDraft(loaded.store, draft, draft.updatedAt);
    persist(loaded.ctx, store);
    broadcastDraftChanged();
    return { ok: true, draft };
  },

  dismissDraft(): Result<{ draft: ScreenshotCaptureDraft | null }> {
    const loaded = loadStore();
    if (!loaded) return { ok: true, draft: null };
    const destination = resolveCosnerId();
    const existing = findResumableDraft(loaded.store, destination);
    if (!existing) return { ok: true, draft: null };
    const draft = dismissDraft(existing);
    persist(loaded.ctx, upsertScreenshotDraft(loaded.store, draft, draft.updatedAt));
    broadcastDraftChanged();
    return { ok: true, draft };
  },

  discardDraft(): Result<{ draft: ScreenshotCaptureDraft | null }> {
    const loaded = loadStore();
    if (!loaded) return { ok: true, draft: null };
    const destination = resolveCosnerId();
    const existing = findResumableDraft(loaded.store, destination);
    if (!existing) return { ok: true, draft: null };
    const draft = discardDraft(existing);
    persist(loaded.ctx, upsertScreenshotDraft(loaded.store, draft, draft.updatedAt));
    if (composerWindow && !composerWindow.isDestroyed()) composerWindow.hide();
    broadcastDraftChanged();
    return { ok: true, draft };
  },

  removeAttachment(assetId: string): Result<{ draft: ScreenshotCaptureDraft }> {
    const loaded = loadStore();
    if (!loaded) return { ok: false, message: 'Open a library first.' };
    const destination = resolveCosnerId();
    const existing = ensureDraft(loaded.store, loaded.ctx.libraryId, destination);
    const draft = removeAttachment(existing, assetId);
    persist(loaded.ctx, upsertScreenshotDraft(loaded.store, draft, draft.updatedAt));
    broadcastDraftChanged();
    return { ok: true, draft };
  },

  reorderAttachments(assetIds: string[]): Result<{ draft: ScreenshotCaptureDraft }> {
    const loaded = loadStore();
    if (!loaded) return { ok: false, message: 'Open a library first.' };
    const destination = resolveCosnerId();
    const existing = ensureDraft(loaded.store, loaded.ctx.libraryId, destination);
    const draft = reorderAttachments(existing, assetIds);
    persist(loaded.ctx, upsertScreenshotDraft(loaded.store, draft, draft.updatedAt));
    broadcastDraftChanged();
    return { ok: true, draft };
  },

  list(input?: { q?: string; includeArchived?: boolean; source?: ScreenshotSourceFilter }): Result<{ assets: Array<ReturnType<typeof presentAsset> | ChatAttachmentScreenshotAsset> }> {
    const loaded = loadStore();
    if (!loaded) return { ok: false, message: 'Open a library first.' };
    const captures = loaded.store.assets
      .filter((item) => input?.includeArchived || !item.archived)
      .map((item) => presentAsset(loaded.ctx.root, item));
    const chatAttachments = scanChatAttachmentScreenshots(loaded.ctx.root, readWorkforceSnapshotSafe());
    const assets = filterAndSortScreenshots([...captures, ...chatAttachments], {
      q: input?.q,
      source: input?.source,
    });
    return { ok: true, assets };
  },

  get(assetId: string): Result<{ asset: ReturnType<typeof presentAsset> | ChatAttachmentScreenshotAsset }> {
    const loaded = loadStore();
    if (!loaded) return { ok: false, message: 'Open a library first.' };
    if (isChatAttachmentAssetId(assetId)) {
      const match = scanChatAttachmentScreenshots(loaded.ctx.root, readWorkforceSnapshotSafe())
        .find((item) => item.id === assetId);
      if (!match) return { ok: false, message: 'Screenshot not found.' };
      return { ok: true, asset: match };
    }
    const asset = getScreenshotAsset(loaded.store, assetId);
    if (!asset) return { ok: false, message: 'Screenshot not found.' };
    return { ok: true, asset: presentAsset(loaded.ctx.root, asset) };
  },

  readDataUrl(assetId: string, thumb = false): Result<{ dataUrl: string }> {
    const loaded = loadStore();
    if (!loaded) return { ok: false, message: 'Open a library first.' };
    if (isChatAttachmentAssetId(assetId)) {
      return readChatAttachmentImageDataUrl(loaded.ctx.root, assetId);
    }
    const asset = getScreenshotAsset(loaded.store, assetId);
    if (!asset) return { ok: false, message: 'Screenshot not found.' };
    const relative = thumb && asset.thumbnailRelativePath ? asset.thumbnailRelativePath : asset.relativePath;
    try {
      const absolute = absoluteScreenshotPath(loaded.ctx.root, relative);
      const image = nativeImage.createFromPath(absolute);
      if (image.isEmpty()) return { ok: false, message: 'Image file is missing.' };
      return { ok: true, dataUrl: image.toDataURL() };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Could not read screenshot.' };
    }
  },

  async pasteImage(dataUrl: string): Promise<Result<{ assetId: string }>> {
    const match = /^data:image\/\w+;base64,(.+)$/i.exec(dataUrl.trim());
    if (!match) return { ok: false, message: 'Clipboard did not contain an image.' };
    const image = nativeImage.createFromDataURL(dataUrl);
    if (image.isEmpty()) return { ok: false, message: 'Clipboard image was empty.' };
    const size = image.getSize();
    const saved = await ingestPng({
      png: image.toPNG(),
      width: size.width,
      height: size.height,
      mode: 'region',
      title: `Pasted ${new Date().toLocaleString()}`,
    });
    if (!saved.ok) return saved;
    showComposer();
    return { ok: true, assetId: saved.assetId };
  },

  async uploadFromPhone(input: {
    dataUrl: string;
    route?: string;
    title?: string;
    copyToClipboard?: boolean;
  }): Promise<Result<{ assetId: string; copiedToClipboard: boolean; title: string; width: number; height: number }>> {
    const rawDataUrl = typeof input?.dataUrl === 'string' ? input.dataUrl.trim() : '';
    if (!rawDataUrl) {
      return { ok: false, message: 'Screenshot image data is empty.' };
    }
    if (rawDataUrl.length > MAX_PHONE_SCREENSHOT_DATA_URL_CHARS) {
      return { ok: false, message: 'Screenshot image exceeds the 15 MB upload limit.' };
    }
    const match = PHONE_SCREENSHOT_DATA_URL_RE.exec(rawDataUrl);
    if (!match) {
      return { ok: false, message: 'Screenshot must be a base64 PNG or JPEG data URL.' };
    }
    const base64Body = (match[2] ?? '').replace(/\s+/g, '');
    const decoded = Buffer.from(base64Body, 'base64');
    if (decoded.byteLength === 0) {
      return { ok: false, message: 'Screenshot image data was empty.' };
    }
    if (decoded.byteLength > MAX_PHONE_SCREENSHOT_BYTES) {
      return { ok: false, message: 'Screenshot image exceeds the 15 MB upload limit.' };
    }

    const image = nativeImage.createFromBuffer(decoded);
    if (image.isEmpty()) {
      return { ok: false, message: 'Could not decode screenshot image.' };
    }
    const size = image.getSize();
    if (size.width <= 0 || size.height <= 0) {
      return { ok: false, message: 'Screenshot image has invalid dimensions.' };
    }
    const png = image.toPNG();
    if (!png || png.byteLength === 0) {
      return { ok: false, message: 'Could not encode screenshot as PNG.' };
    }

    const loaded = loadStore();
    if (!loaded) {
      return { ok: false, message: 'Open a library on the home Desktop before uploading screenshots.' };
    }
    const { ctx } = loaded;
    let { store } = loaded;

    const routeLabel = formatPhoneScreenshotRoute(input.route);
    const customTitle = typeof input.title === 'string' ? input.title.trim() : '';
    const title = customTitle || `Phone · ${routeLabel} · ${new Date().toLocaleString()}`;

    const assetId = newId('shot');
    const file = writeScreenshotBinary(ctx.root, assetId, png, 'file');
    const thumb = writeScreenshotBinary(ctx.root, assetId, makeThumb(png), 'thumb');
    const asset: ScreenshotAsset = {
      ...createScreenshotAsset({
        libraryId: ctx.libraryId,
        title,
        captureMode: 'screen',
        relativePath: file.relativePath,
        thumbnailRelativePath: thumb.relativePath,
        width: size.width,
        height: size.height,
        byteSize: file.byteSize,
        contentHash: file.contentHash,
        monitorLabel: 'Phone',
      }),
      id: assetId,
      tags: ['phone'],
    };
    store = upsertScreenshotAsset(store, asset, asset.updatedAt);
    persist(ctx, store);
    try {
      registerScreenshotInMediaManager(asset.id);
    } catch {
      /* Media Manager registration is best-effort; capture already persisted. */
    }

    const shouldCopy = input.copyToClipboard !== false;
    let copiedToClipboard = false;
    if (shouldCopy) {
      try {
        clipboard.writeImage(image);
        copiedToClipboard = true;
      } catch {
        copiedToClipboard = false;
      }
    }

    broadcastDraftChanged();
    broadcastDataChanged('screenshots');
    broadcastScreenshotNotice({
      message: copiedToClipboard
        ? 'Phone screenshot saved & copied to clipboard — press Ctrl+V to paste'
        : 'Phone screenshot saved to Screenshots',
      tone: 'success',
      assetId: asset.id,
    });

    return {
      ok: true,
      assetId: asset.id,
      copiedToClipboard,
      title: asset.title,
      width: size.width,
      height: size.height,
    };
  },

  /**
   * Persist an already-captured PNG buffer directly into the open library's canonical
   * Screenshots store and register it in Media Manager → Screenshots without opening
   * the Screenshot Composer window. Used by the topbar Camera button.
   */
  saveCapturedImage(input: {
    png: Buffer;
    width: number;
    height: number;
    title?: string;
    screenLabel?: string;
    monitorLabel?: string;
    tags?: string[];
  }): Result<{ assetId: string; title: string }> {
    const loaded = loadStore();
    if (!loaded) {
      return { ok: false, message: 'Open a library before saving screenshots.' };
    }
    if (!input.png || input.png.byteLength === 0 || input.width <= 0 || input.height <= 0) {
      return { ok: false, message: 'Captured screenshot image was empty.' };
    }
    const { ctx } = loaded;
    let { store } = loaded;

    const cleanLabel = typeof input.screenLabel === 'string' ? input.screenLabel.trim() : '';
    const customTitle = typeof input.title === 'string' ? input.title.trim() : '';
    const title = customTitle
      || (cleanLabel ? `BCC · ${cleanLabel} · ${new Date().toLocaleString()}` : `BCC · ${new Date().toLocaleString()}`);

    const assetId = newId('shot');
    const file = writeScreenshotBinary(ctx.root, assetId, input.png, 'file');
    const thumb = writeScreenshotBinary(ctx.root, assetId, makeThumb(input.png), 'thumb');
    const asset: ScreenshotAsset = {
      ...createScreenshotAsset({
        libraryId: ctx.libraryId,
        title,
        captureMode: 'window',
        relativePath: file.relativePath,
        thumbnailRelativePath: thumb.relativePath,
        width: input.width,
        height: input.height,
        byteSize: file.byteSize,
        contentHash: file.contentHash,
        monitorLabel: input.monitorLabel ?? 'Business Control Centre',
        windowTitle: cleanLabel || 'Business Control Centre',
      }),
      id: assetId,
      ...(input.tags && input.tags.length > 0 ? { tags: input.tags } : {}),
    };
    store = upsertScreenshotAsset(store, asset, asset.updatedAt);
    persist(ctx, store);
    try {
      registerScreenshotInMediaManager(asset.id);
    } catch {
      /* Media Manager registration is best-effort; capture already persisted. */
    }
    broadcastDraftChanged();
    broadcastDataChanged('screenshots');
    return { ok: true, assetId: asset.id, title: asset.title };
  },

  openComposer(): Result<{ opened: true }> {
    const loaded = loadStore();
    if (!loaded) return { ok: false, message: 'Open a library first.' };
    showComposer();
    return { ok: true, opened: true };
  },

  async sendToCosner(): Promise<Result<{ message?: string; reply?: string }>> {
    const loaded = loadStore();
    if (!loaded) return { ok: false, message: 'Open a library first.' };
    const destination = resolveCosnerId();
    if (!destination) return { ok: false, message: 'No Chief of Staff (Cosner) is available in this library.' };
    const existing = findResumableDraft(loaded.store, destination);
    if (!existing || (!existing.prompt.trim() && existing.attachments.length === 0)) {
      return { ok: false, message: 'Add a prompt or screenshots before sending.' };
    }
    if (existing.state === 'sending' && existing.sendAttemptId) {
      return { ok: false, message: 'This draft is already sending.' };
    }

    let draft = beginSend(existing);
    persist(loaded.ctx, upsertScreenshotDraft(loaded.store, draft, draft.updatedAt));
    broadcastDraftChanged();

    const paths: string[] = [];
    for (const attachment of [...draft.attachments].sort((a, b) => a.order - b.order)) {
      const asset = getScreenshotAsset(loaded.store, attachment.assetId);
      if (!asset) continue;
      try {
        paths.push(absoluteScreenshotPath(loaded.ctx.root, asset.relativePath));
      } catch {
        /* skip broken refs */
      }
    }

    const prompt = draft.prompt.trim() || 'Please review the attached screenshots.';
    const imageBlock = paths.length
      ? `\n\nAttached screenshots (inspect each image file visually; they are library evidence assets):\n${paths.map((p, i) => `${i + 1}. ${p}`).join('\n')}`
      : '';
    const text = `${prompt}${imageBlock}\n\nScreenshot asset ids: ${draft.attachments.map((item) => item.assetId).join(', ')}`;

    try {
      const result = await workforceService.converse({
        employeeId: destination,
        text,
        conversationId: draft.conversationId ?? undefined,
        screenshotAssetIds: draft.attachments.map((item) => item.assetId),
        screenshotDraftId: draft.id,
        sendAttemptId: draft.sendAttemptId,
      });
      if (!result.ok) {
        draft = markSendFailed(draft, result.message);
        persist(loaded.ctx, upsertScreenshotDraft(readScreenshotStore(loaded.ctx.root, loaded.ctx.libraryId), draft, draft.updatedAt));
        broadcastDraftChanged();
        return { ok: false, message: result.message };
      }

      const eventId = `sent_${draft.sendAttemptId ?? draft.id}`;
      draft = markSent(draft, eventId);
      let store = readScreenshotStore(loaded.ctx.root, loaded.ctx.libraryId);
      for (const attachment of draft.attachments) {
        const asset = getScreenshotAsset(store, attachment.assetId);
        if (!asset) continue;
        store = upsertScreenshotAsset(store, {
          ...asset,
          conversationId: typeof (result as { conversationId?: string }).conversationId === 'string'
            ? (result as { conversationId?: string }).conversationId
            : asset.conversationId,
          messageEventId: eventId,
          updatedAt: draft.updatedAt,
        }, draft.updatedAt);
      }
      store = upsertScreenshotDraft(store, draft, draft.updatedAt);
      persist(loaded.ctx, store);
      if (composerWindow && !composerWindow.isDestroyed()) composerWindow.hide();
      broadcastDraftChanged();
      return { ok: true, message: result.message, reply: result.reply };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Send failed.';
      draft = markSendFailed(draft, message);
      persist(loaded.ctx, upsertScreenshotDraft(readScreenshotStore(loaded.ctx.root, loaded.ctx.libraryId), draft, draft.updatedAt));
      broadcastDraftChanged();
      return { ok: false, message };
    }
  },

  completeRegion(payload: { cancelled?: boolean; x?: number; y?: number; width?: number; height?: number }): void {
    const resolve = regionResolver;
    regionResolver = null;
    if (!resolve) return;
    if (payload?.cancelled || !payload.width || !payload.height) {
      resolve(null);
      return;
    }
    resolve({
      displayId: 0,
      x: Math.round(Number(payload.x) || 0),
      y: Math.round(Number(payload.y) || 0),
      width: Math.round(Number(payload.width) || 0),
      height: Math.round(Number(payload.height) || 0),
    });
  },
};

function readWorkforceSnapshotSafe(): WorkforceSnapshotLike | null {
  try {
    const snap = workforceService.snapshot();
    if (!snap.ok) return null;
    return snap.desk.snapshot;
  } catch {
    return null;
  }
}

function presentAsset(libraryRoot: string, asset: ReturnType<typeof getScreenshotAsset> & object) {
  const row = asset as NonNullable<ReturnType<typeof getScreenshotAsset>>;
  return {
    ...row,
    source: 'capture' as const,
    absolutePath: absoluteScreenshotPath(libraryRoot, row.relativePath),
  };
}

function enrichAttachments(libraryRoot: string, store: ScreenshotStore, draft: ScreenshotCaptureDraft | null) {
  if (!draft) return [];
  return [...draft.attachments]
    .sort((a, b) => a.order - b.order)
    .map((item) => {
      const asset = getScreenshotAsset(store, item.assetId);
      return asset
        ? { ...item, asset: presentAsset(libraryRoot, asset) }
        : { ...item, asset: null };
    });
}
