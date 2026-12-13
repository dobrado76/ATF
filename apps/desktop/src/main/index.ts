import { app, BrowserWindow, Menu, Tray, nativeImage, protocol, session, shell, type Session } from 'electron';
import { blockedRequestMessage, liveAllowed, requestAllowedInSandbox, verifySandboxMarker } from './e2eSandbox.js';
import { parseListIconUrl } from './journalMediaLibrary.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerIpcHandlers } from './ipc.js';
import { saveSettings } from './settingsStore.js';
import { libraryService } from './libraryService.js';
import { mmgLibraryRoot, libraryWatcher } from './watcher.js';
import { branchPreviewName, isBranchPreviewMode, isProductionBuild } from './runtimeEnv.js';
import { installDebugForwarder } from './debugForwarder.js';
import { resolvePreloadScript } from './preloadPath.js';
import { resolveAppIconPath } from './appIcon.js';
import { publishingExecutor } from './publishingExecutorInstance.js';
import { loadWindowOptions, trackWindowState } from './windowState.js';
import { workforceService } from './workforce/workforceService.js';
import { stopAllBranchPreviews } from './workforce/branchPreview.js';
import { journalService } from './journalService.js';
import { peekBootTarget, readRemoteMedia, recordLocalOpen } from './libraryAccess/service.js';
import { getInstallAuthState } from './installAuth/service.js';
import { resolveStartupUserDataAction } from './userDataPolicy.js';

protocol.registerSchemesAsPrivileged([
  { scheme: 'mmg-media', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

// Allow Jarvis spoken replies (Hands-Free / async TTS chunks) to play without Chromium autoplay blocks.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// Prevent corrupted Chromium HTTP disk cache (`net::ERR_CACHE_READ_FAILURE`) and Windows 11
// NetworkService sandbox crashes (`network_service_instance_impl.cc`) on dev restarts.
if (!isProductionBuild()) {
  app.commandLine.appendSwitch('disable-http-cache');
  app.commandLine.appendSwitch('disable-features', 'NetworkServiceSandbox');
}

/**
 * Keep Electron userData in an ATF-specific profile so this app never shares
 * BCC settings, licences, or library-access.json.
 */
function resolveStableUserData(): string {
  const appData = app.getPath('appData');
  return path.join(appData, 'automated-testing-framework');
}

try {
  const userDataAction = resolveStartupUserDataAction(process.argv, process.env);
  if (userDataAction.kind === 'use-stable') {
    app.setPath('userData', resolveStableUserData());
  } else {
    // Explicitly honour `--user-data-dir` (or E2E temp fallback) so Playwright / custom profiles
    // NEVER touch the user's real `%APPDATA%` profile, `settings.json`, or `library-access.json`.
    app.setPath('userData', userDataAction.dir);
  }
} catch {
  // app may already be ready in some test harnesses
}

const mainDir = path.dirname(fileURLToPath(import.meta.url));
const isPublishWorker = process.argv.includes('--mmg-publish-worker');
const isE2e = Boolean(process.env.MMG_E2E_LIBRARY_ROOT);
const previewBranch = branchPreviewName();
const isBranchPreview = isBranchPreviewMode();

if (isE2e) {
  const verified = verifySandboxMarker(process.env.MMG_E2E_LIBRARY_ROOT ?? '');
  if (!verified.ok) {
    // Synchronous write and exit before ready: Chromium child processes are not started yet.
    fs.writeSync(2, `[mmg:e2e] Refusing to start: ${verified.reason}\n`);
    process.exit(3);
  }
}

function guardSessionNetwork(target: Session): void {
  target.webRequest.onBeforeRequest((details, callback) => {
    if (requestAllowedInSandbox(details.url)) return callback({});
    console.warn(`[mmg:e2e] ${blockedRequestMessage(details.url)}`);
    callback({ cancel: true });
  });
}

/** Fail closed: in E2E, refuse outbound network from main and every Electron session. */
function installE2eNetworkGuard(): void {
  if (liveAllowed()) return;
  const original = globalThis.fetch;
  globalThis.fetch = ((input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!requestAllowedInSandbox(url)) return Promise.reject(new Error(blockedRequestMessage(url)));
    return original(input, init);
  }) as typeof fetch;
  guardSessionNetwork(session.defaultSession);
  app.on('session-created', guardSessionNetwork);
}

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;

function createWindow(): void {
  const preload = resolvePreloadScript(mainDir);
  if (!isProductionBuild()) {
    console.info('[mmg] preload script:', preload);
  }

  const iconPath = resolveAppIconPath(mainDir);
  const windowOptions = loadWindowOptions();

  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const url = webContents.getURL();
    const trusted = url.startsWith('file://') || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\b/i.test(url);
    if (trusted && (permission === 'media' || permission === 'clipboard-read' || permission === 'clipboard-sanitized-write')) {
      callback(true);
      return;
    }
    callback(false);
  });

  mainWindow = new BrowserWindow({
    x: windowOptions.x,
    y: windowOptions.y,
    width: windowOptions.width,
    height: windowOptions.height,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: '#0b0a12',
    show: false,
    ...(iconPath ? { icon: nativeImage.createFromPath(iconPath) } : {}),
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false,
      // Sandbox disabled: Windows dev builds were failing to load the CJS preload bridge.
      sandbox: false,
      // Skills Discover embeds catalog listing pages (GitHub / SkillsMP / ClawHub).
      webviewTag: true,
    },
  });

  trackWindowState(mainWindow);
  keepNavigationInApp(mainWindow);

  let windowShown = false;
  const revealWindow = () => {
    if (!mainWindow || mainWindow.isDestroyed() || windowShown) return;
    windowShown = true;
    if (isBranchPreview) mainWindow.setTitle(`[Preview (Sandboxed): ${previewBranch}] Automated Testing Framework`);
    if (windowOptions.isMaximized) mainWindow.maximize();
    mainWindow.show();
  };

  mainWindow.once('ready-to-show', revealWindow);
  // Never leave the app running invisibly if Chromium's network service hiccups or Vite cold-starts slowly.
  const showFallbackTimer = setTimeout(revealWindow, 3000);

  if (isBranchPreview) {
    mainWindow.on('page-title-updated', (event, title) => {
      event.preventDefault();
      const base = title?.trim() || 'Automated Testing Framework';
      mainWindow?.setTitle(`[Preview (Sandboxed): ${previewBranch}] ${base}`);
    });
  }

  const rendererUrl = process.env.ELECTRON_RENDERER_URL;
  let initialLoadFinished = false;
  let devLoadRetries = 0;
  let devRetryTimer: NodeJS.Timeout | null = null;

  mainWindow.webContents.once('did-finish-load', () => {
    initialLoadFinished = true;
    revealWindow();
  });

  if (rendererUrl) {
    mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame || errorCode === -3 /* ERR_ABORTED */) return;
      if (!mainWindow || mainWindow.isDestroyed() || devLoadRetries >= 8) return;
      devLoadRetries += 1;
      console.warn(
        `[mmg] Dev renderer load failed (${errorCode}: ${errorDescription} on ${validatedURL || rendererUrl}); retrying (${devLoadRetries}/8)…`,
      );
      if (devRetryTimer) clearTimeout(devRetryTimer);
      devRetryTimer = setTimeout(() => {
        devRetryTimer = null;
        if (mainWindow && !mainWindow.isDestroyed()) {
          void mainWindow.loadURL(rendererUrl);
        }
      }, 750);
    });
    // Clear any stale Chromium HTTP cache before loading Vite dev modules so a prior
    // abrupt exit (Ctrl-C / taskkill) can never trigger net::ERR_CACHE_READ_FAILURE.
    void session.defaultSession
      .clearCache()
      .catch(() => undefined)
      .finally(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          void mainWindow.loadURL(rendererUrl);
        }
      });
  } else {
    void mainWindow.loadFile(path.join(mainDir, '../renderer/index.html'));
  }

  // If Chromium's Network Service crashes mid-startup before the first page load completes, reload automatically.
  const onChildProcessGone = (_event: Electron.Event, details: Electron.Details) => {
    if (details.serviceName === 'network.mojom.NetworkService' && !initialLoadFinished && rendererUrl) {
      if (mainWindow && !mainWindow.isDestroyed() && devLoadRetries < 8) {
        devLoadRetries += 1;
        console.warn(`[mmg] Network service crashed during startup; reloading renderer (${devLoadRetries}/8)…`);
        if (devRetryTimer) clearTimeout(devRetryTimer);
        devRetryTimer = setTimeout(() => {
          devRetryTimer = null;
          if (mainWindow && !mainWindow.isDestroyed()) {
            void mainWindow.loadURL(rendererUrl);
          }
        }, 750);
      }
    }
  };
  app.on('child-process-gone', onChildProcessGone);

  mainWindow.on('focus', () => {
    mainWindow?.webContents.focus();
  });

  mainWindow.on('closed', () => {
    clearTimeout(showFallbackTimer);
    if (devRetryTimer) clearTimeout(devRetryTimer);
    app.removeListener('child-process-gone', onChildProcessGone);
    libraryWatcher.stop();
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  app.setName('Automated Testing Framework');
  installDebugForwarder();
  if (isE2e) installE2eNetworkGuard();

  // Device Access Manager is for remote-home pairing only — never block boot or local work.
  // Log status for diagnostics; do not exit the UI (or the publish worker) for AUTH-MISSING.
  const auth = getInstallAuthState(true);
  if (!auth.authorised) {
    fs.writeSync(
      2,
      `[mmg:auth] ${auth.message} (${auth.diagnostic}) — local libraries still work; licence needed only to pair with a remote home.\n`,
    );
  }

  registerIpcHandlers(() => mainWindow);
  protocol.handle('mmg-media', async (request) => {
    const folioThumbMatch = /(?:^|\/\/)folio-thumb\/([^/?#]+)/i.exec(request.url);
    if (folioThumbMatch?.[1]) {
      try {
        const { newsFolioService } = await import('./newsFolioService.js');
        const thumb = await newsFolioService.readCachedThumbnail(decodeURIComponent(folioThumbMatch[1]));
        if (!thumb) {
          return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
        }
        const body = thumb.bytes.buffer.slice(
          thumb.bytes.byteOffset,
          thumb.bytes.byteOffset + thumb.bytes.byteLength,
        ) as ArrayBuffer;
        return new Response(body, {
          headers: {
            'content-type': thumb.contentType,
            'cache-control': 'public, max-age=31536000, immutable',
          },
        });
      } catch {
        return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
      }
    }
    const folioImgMatch = /(?:^|\/\/)folio-img(?:\/|\?|$)/i.exec(request.url);
    if (folioImgMatch) {
      try {
        const parsed = new URL(request.url);
        const targetUrl = parsed.searchParams.get('url') ?? '';
        const refererUrl = parsed.searchParams.get('ref') ?? undefined;
        const { newsFolioService } = await import('./newsFolioService.js');
        const img = await newsFolioService.readCachedImageUrl(targetUrl, refererUrl);
        if (!img) {
          return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
        }
        const body = img.bytes.buffer.slice(
          img.bytes.byteOffset,
          img.bytes.byteOffset + img.bytes.byteLength,
        ) as ArrayBuffer;
        return new Response(body, {
          headers: {
            'content-type': img.contentType,
            'cache-control': 'public, max-age=31536000, immutable',
          },
        });
      } catch {
        return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
      }
    }
    const assetMatch = /(?:^|\/\/)asset\/([^/?#]+)/i.exec(request.url);
    if (assetMatch?.[1]) {
      try {
        const { videoStudioService } = await import('./media/videoStudioService.js');
        const resolved = videoStudioService.resolveAssetFile(decodeURIComponent(assetMatch[1]));
        if (resolved.ok) {
          const { Readable } = await import('node:stream');
          const { createReadStream } = await import('node:fs');
          const nodeStream = createReadStream(resolved.absolutePath);
          return new Response(Readable.toWeb(nodeStream) as unknown as BodyInit, {
            headers: {
              'content-type': resolved.mimeType,
              'cache-control': 'no-store',
            },
          });
        }
      } catch {
        /* fall through */
      }
    }
    let file = journalService.readMediaPreview(request.url);
    if (!file && parseListIconUrl(request.url)) file = await journalService.materializeListIcon(request.url);
    if (!file) file = await readRemoteMedia(request.url);
    if (!file) return new Response('Not found', { status: 404 });
    const body = file.bytes.buffer.slice(file.bytes.byteOffset, file.bytes.byteOffset + file.bytes.byteLength) as ArrayBuffer;
    const cached = Boolean(parseListIconUrl(request.url));
    return new Response(body, {
      headers: {
        'content-type': file.contentType,
        'cache-control': cached ? 'public, max-age=31536000, immutable' : 'no-store',
      },
    });
  });

  const e2eRoot = process.env.MMG_E2E_LIBRARY_ROOT;
  let openedRoot: string | null = null;

  const openRoot = (libraryRoot: string): boolean => {
    const opened = libraryService.open(libraryRoot, {
      fixture: Boolean(e2eRoot),
    });
    if (opened.ok && opened.status.root) {
      openedRoot = opened.status.root;
      saveSettings({
        libraryRoot: opened.status.root,
        librariesHome: null,
      });
      recordLocalOpen(opened.status.root);
      return true;
    }
    return false;
  };

  if (e2eRoot) {
    openRoot(e2eRoot);
  } else {
    const boot = peekBootTarget();
    if (boot.kind === 'local') openRoot(boot.root);
    else if (boot.kind === 'none' && !isProductionBuild()) openRoot(mmgLibraryRoot());
  }

  if (isPublishWorker) {
    publishingExecutor.start('worker');
    return;
  }

  // Create and show the window immediately so startup is not blocked by background services or demo materialisation.
  createWindow();

  // Defer background schedulers, watchers, and shipped demo sample checks until AFTER the window finishes
  // its initial paint (with a 3s fallback) so heavy disk/network startup never stalls Chromium or Vite.
  let backgroundStarted = false;
  const startBackgroundServices = () => {
    if (backgroundStarted) return;
    backgroundStarted = true;
    if (isBranchPreview) {
      // Strict UI-only preview isolation: never start filesystem watchers, schedulers,
      // Library Access, Telegram, Screenshot service, or demo materialisation.
      return;
    }
    if (mainWindow && openedRoot) {
      libraryWatcher.start(mainWindow);
    }
  };
  mainWindow?.webContents.once('did-finish-load', () => {
    setTimeout(startBackgroundServices, 250);
  });
  setTimeout(startBackgroundServices, 3000);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
      if (!isBranchPreview && mainWindow && libraryService.getRoot()) {
        libraryWatcher.start(mainWindow);
      }
    }
  });
});

let exiting = false;

/** Stop children, then leave. app.quit() can stall on a renderer or a leftover agent; exit does not. */
function endProcess(): void {
  if (exiting) return;
  exiting = true;
  try {
    stopAllBranchPreviews();
    workforceService.stopAllRuns();
  } catch {
    // Still leave.
  }
  tray?.destroy();
  tray = null;
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.destroy();
  }
  app.exit(0);
}

app.on('window-all-closed', () => {
  if (process.platform === 'darwin' && isProductionBuild()) return;
  // electron-vite and the supervisor wait on this process. Dev must actually exit
  // when the window closes, or the terminal stays occupied.
  // An installed build keeps the publishing tray until Quit.
  if (!isProductionBuild() || isE2e || isPublishWorker) {
    endProcess();
    return;
  }
  installTray();
});

process.on('SIGINT', endProcess);
process.on('SIGTERM', endProcess);
process.on('SIGBREAK', endProcess);

app.on('before-quit', () => {
  if (exiting) return;
  stopAllBranchPreviews();
  workforceService.stopAllRuns();
  tray?.destroy();
  tray = null;
});

function installTray(): void {
  if (tray || isE2e || isPublishWorker) return;
  const iconPath = resolveAppIconPath(mainDir);
  const image = iconPath ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty();
  tray = new Tray(image);
  tray.setToolTip('Automated Testing Framework');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: 'Open Automated Testing Framework',
        click: () => {
          if (!mainWindow) createWindow();
          else mainWindow.show();
        },
      },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => {
          endProcess();
        },
      },
    ]),
  );
}

function keepNavigationInApp(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(({ url }) => {
    openOutsideApp(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (staysInApp(url, win.webContents.getURL())) return;
    event.preventDefault();
    openOutsideApp(url);
  });
}

app.on('web-contents-created', (_event, contents) => {
  if (contents.getType() !== 'webview') return;
  contents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        void contents.loadURL(parsed.toString());
      }
    } catch {
      /* ignore invalid popup URLs */
    }
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event, url) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return;
    } catch {
      /* fall through to block */
    }
    event.preventDefault();
  });
});

function staysInApp(url: string, current: string): boolean {
  if (url.startsWith('file:')) return true;
  try {
    return new URL(url).origin === new URL(current).origin;
  } catch {
    return false;
  }
}

function openOutsideApp(url: string): void {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
    void shell.openExternal(parsed.toString());
  } catch {
    // Leave the app on its own page.
  }
}
