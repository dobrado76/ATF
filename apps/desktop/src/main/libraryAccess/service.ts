import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { app, shell, type BrowserWindow } from 'electron';
import {
  findProductRoot,
  initLibrary,
  privateLibrariesHome,
  readIndex,
  readDemoMarker,
  readLibrarySummary,
  relocatedLibraryRoot,
  slugifyLibraryFolder,
} from '@mmg/domain';
import { IPC, type LibraryAccessStatusDto, type LibraryStatus, type LibrarySummaryDto, type ListAvailableLibrariesResult, type OpenLibraryResult, type RemoteAppUpdateDto, type RenameLibraryResult } from '../../shared/contracts.js';
import { documentsRootsWatcher } from '../documentsWatcher.js';
import { documentsService } from '../documentsService.js';
import { journalService } from '../journalService.js';
import { deleteLibrary, renameLibrary, unlinkLibrary } from '../libraryAdminService.js';
import { libraryService } from '../libraryService.js';
import { libraryBrand } from '../libraryProfileService.js';
import { loadSettings, saveSettings } from '../settingsStore.js';
import { libraryWatcher } from '../watcher.js';
import { wikiVaultWatcher } from '../wikiVaultWatcher.js';
import { downloadInstaller } from '../remoteUpdate/download.js';
import { scheduleUpdatePublish, readUpdatePublishStatus, requestUpdatePublish } from '../remoteUpdate/publish.js';
import {
  computeSourceStamp,
  describeClientUpdate,
  INSTALLER_RE,
  readBuildInfo,
  readDesktopVersion,
  readPublishedUpdate,
  resolvePublishedInstaller,
} from '../remoteUpdate/stamp.js';
import { rewriteDropboxOutbound, rewriteIncoming, rewriteOutgoing } from './codec.js';
import { clearDocumentsMirror, registerDocumentsMirrorHost } from './documentsMirror.js';
import { configuredDocumentsDropboxRoot } from './documentsRoot.js';
import { windowsFirewallLaunch } from './firewallRule.js';
import { createLibraryClient, LibraryRemoteError, type LibraryClient } from './client.js';
import { runWithLibrary } from './context.js';
import {
  COPY_OPENED_MESSAGE,
  FOLDER_STAYS_MESSAGE,
  LIBRARY_ACCESS_PORT,
  acceptableListenHost,
  deniedMessage,
  forwardDecision,
  offlineMessage,
  phoneHostChannel,
} from './policy.js';
import {
  decodeLibraryPath,
  encodeLibraryPath,
  isLibraryPathToken,
  isTailscaleIpv4,
  resolveScopedPath,
  type LibraryScope,
} from './paths.js';
import {
  clearListedRemotes,
  forgetLocalLibrary,
  forgetRemoteLibrary,
  isUnlinkedLocalRoot,
  markServerOffline,
  markServerOnline,
  mayListRemoteLibraries,
  pruneUnselectedDemoLocals,
  rememberRemoteCount,
  selectLibrary as chooseLibrary,
  selectedLocation,
  unpairServer,
  upsertLocalLibrary,
  type LibraryAccessState,
  type PublicLibrary,
} from './registry.js';
import { invokeRegisteredHandler } from './router.js';
import { configureLibrarySession } from './session.js';
import { phonePageSource } from './phonePage.js';
import { ensureFreshPhoneRenderer } from './phoneRendererBuild.js';
import { startLibraryServer, type LibraryHost, type RunningLibraryServer } from './server.js';
import { loadLibraryAccess, saveLibraryAccess } from './store.js';
import { configureAccessManagerHostId } from '../installAuth/accessManager.js';
import { installAuthHttpApi } from '../installAuth/httpHandlers.js';
import { isInstallAuthorised } from '../installAuth/service.js';
import { repoRoot } from '../supervisorClient.js';

const execFileAsync = promisify(execFile);

/** Device Access Manager licence — required only for remote home pairing, never for local libraries. */
const REMOTE_ACCESS_REQUIRED =
  'This computer needs Access Manager approval from that home MCC before using remote libraries. Local libraries still work without it — open Settings → This device · Access Manager → Request access.';

let state: LibraryAccessState | null = null;
let running: RunningLibraryServer | null = null;
let serverError: string | null = null;
let client: LibraryClient | null = null;
let getWindow: () => BrowserWindow | null = () => null;
let poll: NodeJS.Timeout | null = null;
let lastStamp: number | null = null;

function current(): LibraryAccessState {
  if (!state) {
    state = migrate(loadLibraryAccess());
    save();
    bindSession();
  }
  return state;
}

function save(): void {
  if (!state) return;
  saveLibraryAccess(state);
  bindSession();
}

function migrate(input: LibraryAccessState): LibraryAccessState {
  let next = input;
  // Stale remote rows without a usable pair must not surface as home libraries.
  if (!next.paired) next = clearListedRemotes(next);
  if (!isInstallAuthorised()) next = clearListedRemotes(next);
  // Drop auto-scanned demos from My Libraries; keep only if currently selected (opened).
  next = pruneUnselectedDemoLocals(next, (root) => Boolean(readDemoMarker(root)));
  if (next.localLibraries.length > 0 || next.selectedLibraryId) return next;
  const settings = loadSettings();
  const productRoot = findProductRoot(process.cwd());
  const roots = [settings.libraryRoot, ...(settings.recentLibraries ?? []), ...(settings.trackedLibraryRoots ?? [])];
  let preferred: string | null = null;
  const seen = new Set<string>();
  for (const root of roots) {
    if (!root) continue;
    const resolved = relocatedLibraryRoot(root, productRoot);
    if (seen.has(resolved.toLowerCase())) continue;
    seen.add(resolved.toLowerCase());
    const summary = readLibrarySummary(resolved);
    if (!summary) continue;
    if (readDemoMarker(resolved)) continue;
    if (settings.libraryRoot && resolved.toLowerCase() === relocatedLibraryRoot(settings.libraryRoot, productRoot).toLowerCase()) preferred = summary.id;
    next = upsertLocalLibrary(next, summary, { select: false });
  }
  if (preferred) next = { ...next, selectedLibraryId: preferred };
  return next;
}

function bindSession(): void {
  configureLibrarySession({
    mode: () => {
      const location = selectedLocation(current());
      return location === 'none' ? 'none' : location;
    },
    forward: (channel, args, timeoutMs) => forward(channel, args, timeoutMs),
  });
}

function activeClient(): LibraryClient | null {
  const paired = current().paired;
  if (!paired?.baseUrl || !paired.token) return null;
  if (!client) client = createLibraryClient({ baseUrl: paired.baseUrl, token: paired.token });
  return client;
}

/** A library this server hosts for paired devices. */
function localRecord(id: string) {
  const local = current().localLibraries.find((item) => item.id === id) ?? null;
  return local && !readDemoMarker(local.root) ? local : null;
}

function scopesFor(root: string): LibraryScope[] {
  const scopes: LibraryScope[] = [{ scope: 'library', root }];
  for (const category of documentsService.get().categories) {
    const folder = category.rootFolder?.trim();
    if (!folder || !category.id) continue;
    scopes.push({ scope: `doc~${category.id}`, root: path.resolve(folder) });
  }
  return scopes;
}

function host(): LibraryHost {
  configureAccessManagerHostId(current().instanceId);
  return {
    instanceId: current().instanceId,
    label: current().instanceLabel,
    token: current().server.token,
    listLibraries: () =>
      current().localLibraries
        .filter((item) => fs.existsSync(path.join(item.root, 'mmg.json')) && !readDemoMarker(item.root))
        .map((item) => ({ id: item.id, name: readLibrarySummary(item.root)?.name ?? item.name, schemaVersion: item.schemaVersion })),
    createLibrary: (name) => createHosted(name),
    renameLibrary: (id, name) => renameHosted(id, name),
    deleteLibrary: (id) => deleteHosted(id),
    libraryStatus: (id) => describeHosted(id),
    libraryStamp: (id) => stampHosted(id),
    invoke: (libraryId, channel, args) => invokeHost(libraryId, channel, args),
    readBlob: (libraryId, scope, relative) => readHostedBlob(libraryId, scope, relative),
    readMedia: (libraryId, url) => readHostedMedia(libraryId, url),
    appUpdate: () => {
      const root = findProductRoot(process.cwd());
      const status = readUpdatePublishStatus(root);
      return {
        phase: status.phase,
        message: status.message,
        update: readPublishedUpdate(path.join(root, 'releases')),
        homeSourceStamp: computeSourceStamp(root),
        homeVersion: readDesktopVersion(root),
      };
    },
    appUpdateFile: () => {
      const root = findProductRoot(process.cwd());
      const published = readPublishedUpdate(path.join(root, 'releases'));
      if (!published) return null;
      const file = resolvePublishedInstaller(path.join(root, 'releases'), published);
      if (!file || !fs.existsSync(file)) return null;
      return { file };
    },
    requestAppUpdatePublish: () => {
      const root = findProductRoot(process.cwd());
      if (!root) return { ok: false, message: 'This home computer is not a source checkout that can publish installers.' };
      const result = requestUpdatePublish(root, { immediate: true });
      if (!result.ok) return { ok: false, message: result.message };
      return {
        ok: true,
        phase: result.phase,
        message: result.message,
        sourceStamp: result.sourceStamp,
      };
    },
    installAuth: installAuthHttpApi(),
    phonePage: phonePageSource(),
  };
}

function createHosted(name: string): PublicLibrary {
  const slug = slugifyLibraryFolder(name) || 'library';
  const home = privateLibrariesHome();
  fs.mkdirSync(home, { recursive: true });
  let folder = path.join(home, slug);
  let suffix = 2;
  while (fs.existsSync(folder)) {
    folder = path.join(home, `${slug}-${suffix}`);
    suffix += 1;
  }
  initLibrary({ root: folder, name });
  const summary = readLibrarySummary(folder);
  if (!summary) throw new Error('The library was created but could not be read.');
  state = upsertLocalLibrary(current(), summary, { select: false });
  save();
  return { id: summary.id, name: summary.name, schemaVersion: summary.schemaVersion };
}

function renameHosted(id: string, name: string): PublicLibrary {
  const local = localRecord(id);
  if (!local) throw new Error('That library is not on this server.');
  const renamed = renameLibrary(local.root, name);
  if (!renamed.ok) throw new Error(renamed.error);
  state = upsertLocalLibrary(current(), { ...local, name: renamed.summary.name, schemaVersion: renamed.summary.schemaVersion }, { select: false });
  save();
  return { id, name: renamed.summary.name, schemaVersion: renamed.summary.schemaVersion };
}

async function deleteHosted(id: string): Promise<void> {
  const local = localRecord(id);
  if (!local) throw new Error('That library is not on this server.');
  const removed = await deleteLibrary(local.root, async () => true);
  if (!removed.ok) throw new Error(removed.error ?? 'Could not delete that library.');
  if (libraryService.getRoot() && path.resolve(libraryService.getRoot()!) === path.resolve(local.root)) {
    libraryService.close();
    stopWatchers();
  }
  state = {
    ...current(),
    localLibraries: current().localLibraries.filter((item) => item.id !== id),
    selectedLibraryId: current().selectedLibraryId === id ? null : current().selectedLibraryId,
  };
  save();
}

function describeHosted(id: string): { id: string; name: string; entityCount: number; schemaVersion: string } | null {
  const local = localRecord(id);
  if (!local || !fs.existsSync(path.join(local.root, 'mmg.json'))) return null;
  const summary = readLibrarySummary(local.root);
  const index = readIndex(local.root);
  return {
    id,
    name: summary?.name ?? local.name,
    schemaVersion: summary?.schemaVersion ?? local.schemaVersion,
    entityCount: index?.entities.length ?? 0,
  };
}

function stampHosted(id: string): { entityCount: number; indexMtimeMs: number } | null {
  const described = describeHosted(id);
  const local = localRecord(id);
  if (!described || !local) return null;
  const indexFile = path.join(local.root, '.generated', 'index.json');
  const indexMtimeMs = fs.existsSync(indexFile) ? fs.statSync(indexFile).mtimeMs : 0;
  return { entityCount: described.entityCount, indexMtimeMs };
}

async function invokeHost(libraryId: string, channel: string, args: unknown[]): Promise<unknown> {
  const decision = forwardDecision(channel, 'remote');
  const phoneHosted = phoneHostChannel(channel);
  if (decision === 'blocked' || (decision !== 'forward' && !phoneHosted)) {
    throw new Error(
      phoneHosted || channel.includes('chatAttachments')
        ? 'Phone Attach is blocked by a stale home main process. On the home computer Workforce page, tap the orange Restart icon in the top bar once. Phone Restart cannot load that fix until desktop has restarted once.'
        : 'That operation is not available through library access.',
    );
  }
  const local = localRecord(libraryId);
  if (!local || !fs.existsSync(path.join(local.root, 'mmg.json'))) {
    throw new Error('That library is not on this server.');
  }
  return runWithLibrary({ root: local.root, libraryId, remoteCaller: true }, async () => {
    const scopes = scopesFor(local.root);
    const incoming = rewriteIncoming(args, libraryId, scopes);
    const result = await invokeRegisteredHandler(channel, Array.isArray(incoming) ? incoming : [incoming]);
    return rewriteOutgoing(result, libraryId, scopes);
  });
}

function readHostedBlob(libraryId: string, scope: string, relative: string): { file: string } | null {
  const local = localRecord(libraryId);
  if (!local) return null;
  return runWithLibrary({ root: local.root, libraryId, remoteCaller: true }, () => {
    const file = resolveScopedPath(scopesFor(local.root), scope, relative);
    if (!fs.existsSync(file)) return null;
    if (fs.statSync(file).isDirectory()) throw new Error(FOLDER_STAYS_MESSAGE);
    if (!fs.statSync(file).isFile()) return null;
    return { file };
  });
}

async function readHostedMedia(libraryId: string, url: string): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  const local = localRecord(libraryId);
  if (!local) return null;
  return runWithLibrary({ root: local.root, libraryId, remoteCaller: true }, async () => {
    const folioThumbMatch = /(?:^|\/\/)folio-thumb\/([^/?#]+)/i.exec(url);
    if (folioThumbMatch?.[1]) {
      const { newsFolioService } = await import('../newsFolioService.js');
      const thumb = await newsFolioService.readCachedThumbnail(decodeURIComponent(folioThumbMatch[1]));
      return thumb ? { bytes: thumb.bytes, contentType: thumb.contentType } : null;
    }
    const folioImgMatch = /(?:^|\/\/)folio-img(?:\/|\?|$)/i.exec(url);
    if (folioImgMatch) {
      try {
        const parsed = new URL(url);
        const targetUrl = parsed.searchParams.get('url') ?? '';
        const refererUrl = parsed.searchParams.get('ref') ?? undefined;
        const { newsFolioService } = await import('../newsFolioService.js');
        const img = await newsFolioService.readCachedImageUrl(targetUrl, refererUrl);
        return img ? { bytes: img.bytes, contentType: img.contentType } : null;
      } catch {
        return null;
      }
    }
    const file = journalService.readMediaPreview(url);
    return file ? { bytes: file.bytes, contentType: file.contentType } : null;
  });
}

async function restartServer(): Promise<void> {
  if (running) {
    await running.close().catch(() => undefined);
    running = null;
  }
  serverError = null;
  if (!current().server.enabled) return;
  if (!current().server.token) {
    state = { ...current(), server: { ...current().server, token: randomBytes(32).toString('base64url') } };
    save();
  }
  try {
    running = await startLibraryServer(current().server.listenHost, current().server.port, host());
    if (!app.isPackaged) scheduleUpdatePublish(findProductRoot(process.cwd()));
  } catch (error) {
    serverError = error instanceof Error ? error.message : 'The library server could not start.';
  }
}

function stopWatchers(): void {
  libraryWatcher.stop();
  documentsRootsWatcher.stop();
  wikiVaultWatcher.stop();
}

function startWatchers(): void {
  const win = getWindow();
  if (!win || win.isDestroyed() || !libraryService.getRoot()) return;
  libraryWatcher.start(win);
  documentsRootsWatcher.start(win);
  wikiVaultWatcher.start(win);
}

function notifyChanged(): void {
  const win = getWindow();
  if (!win || win.isDestroyed()) return;
  win.webContents.send(IPC.eventsChanged, { reason: 'remote-library' });
}

function outboundArgs(args: unknown[]): unknown[] {
  const rewritten = rewriteDropboxOutbound(args, configuredDocumentsDropboxRoot());
  return Array.isArray(rewritten) ? rewritten : args;
}

async function forward(channel: string, args: unknown[], timeoutMs: number): Promise<unknown> {
  const selected = current().remoteLibraries.find((item) => item.id === current().selectedLibraryId);
  const paired = current().paired;
  if (!selected || !paired) throw new LibraryRemoteError(offlineMessage(), 'offline');
  const active = activeClient();
  if (!active) throw new LibraryRemoteError(offlineMessage(), 'offline');
  try {
    const result = await active.invoke(selected.id, channel, outboundArgs(args), timeoutMs);
    return await openRemoteResult(selected.id, result);
  } catch (error) {
    if (error instanceof LibraryRemoteError && (error.code === 'offline' || error.code === 'denied')) {
      state = markServerOffline(current(), paired.id, error.message);
      save();
    }
    throw error;
  }
}

export function remoteLibrarySelected(): boolean {
  return selectedLocation(current()) === 'remote';
}

export function peekBootTarget(): { kind: 'remote' } | { kind: 'local'; root: string } | { kind: 'none' } {
  const location = selectedLocation(current());
  if (location === 'remote') {
    if (!isInstallAuthorised() || !current().paired) return { kind: 'none' };
    return { kind: 'remote' };
  }
  if (location === 'local') {
    const local = current().localLibraries.find((item) => item.id === current().selectedLibraryId);
    if (local && fs.existsSync(path.join(local.root, 'mmg.json'))) return { kind: 'local', root: local.root };
  }
  return { kind: 'none' };
}

export function recordLocalOpen(root: string): void {
  const summary = readLibrarySummary(root);
  if (!summary) return;
  state = upsertLocalLibrary(current(), summary, { select: true });
  save();
}

export function startLibraryAccess(windowOf: () => BrowserWindow | null): void {
  getWindow = windowOf;
  current();
  if (!isInstallAuthorised()) {
    state = clearListedRemotes(current());
    save();
  }
  void restartServer();
  void refreshDiscovery(false);
  if (!app.isPackaged && !process.env.VITEST && !process.env.MMG_E2E_LIBRARY_ROOT) {
    void ensureFreshPhoneRenderer(repoRoot(), {
      reason: 'desktop startup',
      onLog: (line) => console.info(`[phone-renderer] ${line}`),
    }).then((outcome) => {
      if (!outcome.rebuilt) return;
      if (!outcome.result.ok) {
        console.error(`[phone-renderer] Startup rebuild failed (previous bundle kept intact): ${outcome.result.message}`);
      }
      void import('../workforce/workforceService.js')
        .then(({ workforceService }) => {
          workforceService.recordPhoneRendererStatus(outcome.result, 'desktop startup');
        })
        .catch(() => {});
    });
  }
  if (poll) clearInterval(poll);
  poll = setInterval(() => {
    void refreshDiscovery(true);
  }, 20_000);
}

export async function refreshDiscovery(announce = false): Promise<void> {
  const paired = current().paired;
  if (!paired) {
    if (current().remoteLibraries.length > 0) {
      state = clearListedRemotes(current());
      save();
    }
    return;
  }
  // Pair credentials may exist from before Access Manager; do not probe or list until authorised.
  if (!isInstallAuthorised()) {
    state = clearListedRemotes(current());
    save();
    return;
  }
  const active = activeClient();
  if (!active) return;
  const probe = await active.probe();
  if (!probe.ok) {
    state = markServerOffline(current(), paired.id, probe.code === 'denied' ? deniedMessage() : offlineMessage());
    save();
    return;
  }
  state = markServerOnline(current(), paired.id, probe.libraries, { instanceId: probe.instanceId, label: probe.label });
  const selected = current().remoteLibraries.find((item) => item.id === current().selectedLibraryId);
  if (selected) {
    try {
      const stamp = await active.stamp(selected.id);
      const changed = lastStamp !== null && stamp.indexMtimeMs !== lastStamp;
      lastStamp = stamp.indexMtimeMs;
      state = rememberRemoteCount(current(), selected.id, stamp.entityCount);
      if (announce && changed) notifyChanged();
    } catch (error) {
      if (error instanceof LibraryRemoteError) {
        state = markServerOffline(current(), paired.id, error.code === 'denied' ? deniedMessage() : error.message);
      }
    }
  }
  save();
}

function decorateLocal(status: LibraryStatus): LibraryStatus {
  return {
    ...status,
    location: 'local',
    placeLabel: 'This computer',
    ownerLabel: 'This computer',
    availability: status.open ? 'ready' : 'closed',
    availabilityMessage: null,
  };
}

export function currentLibraryStatus(): LibraryStatus {
  const location = selectedLocation(current());
  if (location === 'remote') {
    const remote = current().remoteLibraries.find((item) => item.id === current().selectedLibraryId);
    const paired = current().paired;
    const online = Boolean(paired?.connected && remote?.available);
    const detail = remote?.lastError || paired?.message || null;
    const denied = Boolean(detail && /refused|token|not authorised|not authorized/i.test(detail));
    return {
      open: online,
      root: null,
      libraryId: remote?.id ?? current().selectedLibraryId,
      name: remote?.name ?? 'Home library',
      entityCount: remote?.entityCount ?? 0,
      isFixture: false,
      location: 'remote',
      placeLabel: remote?.ownerLabel ?? paired?.label ?? 'Home server',
      ownerLabel: remote?.ownerLabel ?? paired?.label ?? 'Home server',
      availability: online ? 'ready' : denied ? 'denied' : 'offline',
      availabilityMessage: online ? null : detail || offlineMessage(),
    };
  }
  const opened = libraryService.status();
  if (opened.open) return decorateLocal(opened);
  if (location === 'local') {
    const local = current().localLibraries.find((item) => item.id === current().selectedLibraryId);
    const root = local?.root ?? null;
    const folderPresent = Boolean(root && fs.existsSync(path.join(root, 'mmg.json')));
    // Folder missing → offline. Folder present but not open → closed (do not say "unavailable").
    if (!folderPresent) {
      return {
        open: false,
        root,
        libraryId: local?.id ?? null,
        name: local?.name ?? null,
        entityCount: 0,
        isFixture: false,
        location: 'local',
        placeLabel: 'This computer',
        ownerLabel: 'This computer',
        availability: 'offline',
        availabilityMessage: root
          ? `This library folder is not available on this computer.\n${root}\nUse Select library → Update location if it moved, or Open library… to choose it.`
          : 'This library folder is not available on this computer.',
      };
    }
    return {
      open: false,
      root,
      libraryId: local?.id ?? null,
      name: local?.name ?? null,
      entityCount: 0,
      isFixture: false,
      location: 'local',
      placeLabel: 'This computer',
      ownerLabel: 'This computer',
      availability: 'closed',
      availabilityMessage: 'This library is registered but not open. Choose Open in Select library.',
    };
  }
  return { ...opened, location: 'local', availability: 'closed', placeLabel: null, ownerLabel: null };
}

function discoverHomeLibraries(): void {
  const settings = loadSettings();
  const homes = [
    settings.librariesHome,
  ].filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  let next = current();
  for (const home of homes) {
    const resolvedHome = path.resolve(home);
    if (!fs.existsSync(resolvedHome)) continue;
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(resolvedHome, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const root = path.join(resolvedHome, entry.name);
      const summary = readLibrarySummary(root);
      if (!summary) continue;
      if (readDemoMarker(root)) continue;
      if (isUnlinkedLocalRoot(next, root)) continue;
      next = upsertLocalLibrary(next, { ...summary, root }, { select: false });
    }
  }
  state = next;
}

function refreshLocalNames(): void {
  discoverHomeLibraries();
  state = pruneUnselectedDemoLocals(current(), (root) => Boolean(readDemoMarker(root)));
  state = {
    ...current(),
    localLibraries: current().localLibraries.map((item) => {
      const summary = readLibrarySummary(item.root);
      return summary
        ? { ...item, name: summary.name, schemaVersion: summary.schemaVersion, available: true }
        : { ...item, available: false };
    }),
  };
}

export function listKnownLibraries(): ListAvailableLibrariesResult {
  refreshLocalNames();
  const authorised = isInstallAuthorised();
  const paired = Boolean(current().paired);
  const showRemotes = mayListRemoteLibraries({ installAuthorised: authorised, paired });
  if (!showRemotes && current().remoteLibraries.length > 0) {
    state = clearListedRemotes(current());
    save();
  }
  const locals: LibrarySummaryDto[] = current().localLibraries.map((item) => ({
    id: item.id,
    name: item.name,
    root: item.root,
    schemaVersion: item.schemaVersion,
    location: 'local',
    ownerLabel: 'This computer',
    available: item.available,
    availabilityMessage: item.available ? null : 'This library folder is not available on this computer.',
    ...(item.available ? libraryBrand(item.root) : {}),
  }));
  const remotes: LibrarySummaryDto[] = showRemotes
    ? current().remoteLibraries.map((item) => ({
        id: item.id,
        name: item.name,
        root: '',
        schemaVersion: item.schemaVersion,
        location: 'remote',
        ownerLabel: item.ownerLabel,
        available: item.available && Boolean(current().paired?.connected),
        availabilityMessage: item.available ? null : item.lastError ?? current().paired?.message ?? offlineMessage(),
      }))
    : [];
  return {
    home: null,
    libraries: [...locals, ...remotes],
    paired,
    serverConnected: Boolean(current().paired?.connected),
    connectionMessage: !authorised && paired
      ? REMOTE_ACCESS_REQUIRED
      : current().paired?.message ?? null,
  };
}

export async function selectLibraryById(id: string): Promise<OpenLibraryResult> {
  clearDocumentsMirror();
  const chosen = chooseLibrary(current(), id);
  if (chosen.error || chosen.state.selectedLibraryId !== id) return { ok: false, error: chosen.error ?? 'That library could not be selected.' };
  state = chosen.state;
  save();
  const local = current().localLibraries.find((item) => item.id === id);
  if (local) {
    if (!fs.existsSync(path.join(local.root, 'mmg.json'))) {
      libraryService.close();
      stopWatchers();
      return { ok: false, error: 'This library folder is not available on this computer.' };
    }
    const opened = libraryService.open(local.root);
    if (!opened.ok) return opened;
    saveSettings({ libraryRoot: opened.status.root });
    startWatchers();
    return { ok: true, status: decorateLocal(opened.status) };
  }
  if (!isInstallAuthorised()) {
    return { ok: false, error: REMOTE_ACCESS_REQUIRED };
  }
  libraryService.close();
  stopWatchers();
  await refreshDiscovery(false);
  return { ok: true, status: currentLibraryStatus() };
}

export async function createRemoteLibrary(name: string): Promise<OpenLibraryResult> {
  if (!isInstallAuthorised()) return { ok: false, error: REMOTE_ACCESS_REQUIRED };
  const active = activeClient();
  if (!active || !current().paired) return { ok: false, error: 'Pair with the home MCC before creating a library there.' };
  try {
    const created = await active.createLibrary(name);
    await refreshDiscovery(false);
    return selectLibraryById(created.id);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Could not create the library on the home server.' };
  }
}

export async function renameRemoteLibrary(id: string, name: string): Promise<RenameLibraryResult> {
  const active = activeClient();
  const remote = current().remoteLibraries.find((item) => item.id === id);
  if (!active || !remote) return { ok: false, error: offlineMessage() };
  try {
    const library = await active.renameLibrary(id, name);
    state = {
      ...current(),
      remoteLibraries: current().remoteLibraries.map((item) => (item.id === id ? { ...item, name: library.name } : item)),
    };
    save();
    return {
      ok: true,
      summary: { id, name: library.name, root: '', schemaVersion: library.schemaVersion, location: 'remote', ownerLabel: remote.ownerLabel, available: true },
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Could not rename that library.' };
  }
}

export async function deleteRemoteLibrary(
  id: string,
): Promise<{ ok: true; mode: 'deleted' } | { ok: false; error: string }> {
  const active = activeClient();
  if (!active) return { ok: false, error: offlineMessage() };
  try {
    await active.deleteLibrary(id);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Could not delete that library.' };
  }
  state = forgetRemoteLibrary(current(), id);
  if (!current().selectedLibraryId) {
    libraryService.close();
    stopWatchers();
  }
  save();
  return { ok: true, mode: 'deleted' };
}

/** Drop a remote row from this computer’s list without deleting files on the home computer. */
export function unlinkRemoteLibrary(
  id: string,
): { ok: true; mode: 'unlinked' } | { ok: false; error: string } {
  const remote = current().remoteLibraries.find((item) => item.id === id);
  if (!remote) return { ok: false, error: 'That home library is not in the list.' };
  state = forgetRemoteLibrary(current(), id);
  if (!current().selectedLibraryId) {
    libraryService.close();
    stopWatchers();
  }
  save();
  return { ok: true, mode: 'unlinked' };
}

/**
 * Remove a local library from My Libraries without deleting the folder.
 * Works even when the folder is already missing.
 */
export function unlinkLocalLibrary(input: {
  id?: string;
  root?: string;
}): { ok: true; mode: 'unlinked' } | { ok: false; error: string } {
  const byId = input.id ? current().localLibraries.find((item) => item.id === input.id) : undefined;
  const byRoot = input.root
    ? current().localLibraries.find(
        (item) => path.resolve(item.root).toLowerCase() === path.resolve(input.root!).toLowerCase(),
      )
    : undefined;
  const local = byId ?? byRoot;
  if (!local) {
    if (input.root) {
      const stripped = unlinkLibrary(input.root);
      return stripped.ok
        ? { ok: true, mode: 'unlinked' }
        : { ok: false, error: stripped.error ?? 'Could not remove that library.' };
    }
    return { ok: false, error: 'That library is not in the list.' };
  }
  const stripped = unlinkLibrary(local.root);
  if (!stripped.ok) return { ok: false, error: stripped.error ?? 'Could not remove that library.' };
  state = forgetLocalLibrary(current(), local.id, { rememberUnlink: true });
  save();
  return { ok: true, mode: 'unlinked' };
}

/** After a permanent folder delete, drop the registry row without remembering an unlink. */
export function forgetDeletedLocalLibrary(input: {
  id?: string;
  root?: string;
}): void {
  const byId = input.id ? current().localLibraries.find((item) => item.id === input.id) : undefined;
  const byRoot = input.root
    ? current().localLibraries.find(
        (item) => path.resolve(item.root).toLowerCase() === path.resolve(input.root!).toLowerCase(),
      )
    : undefined;
  const local = byId ?? byRoot;
  if (!local) return;
  state = forgetLocalLibrary(current(), local.id, { rememberUnlink: false });
  save();
}


function localSourceStamp(): string {
  if (!app.isPackaged) return 'development';
  return readBuildInfo(path.join(process.resourcesPath, 'build-info.json'))?.sourceStamp ?? 'unmarked';
}

export async function checkRemoteAppUpdate(): Promise<RemoteAppUpdateDto> {
  if (app.isPackaged && current().paired) {
    const active = activeClient();
    if (!active) {
      return {
        ok: false,
        role: 'client',
        phase: 'idle',
        message: offlineMessage(),
        version: null,
        fileName: null,
        canRequestPublish: false,
      };
    }
    try {
      const offer = await active.appUpdate();
      const described = describeClientUpdate({ packaged: true, sourceStamp: localSourceStamp() }, offer);
      return { ok: true, role: 'client', ...described };
    } catch (error) {
      return {
        ok: false,
        role: 'client',
        phase: 'failed',
        message: error instanceof Error ? error.message : 'The home update could not be checked.',
        version: null,
        fileName: null,
        canRequestPublish: false,
      };
    }
  }
  if (current().server.enabled && !app.isPackaged) {
    const root = findProductRoot(process.cwd());
    const status = readUpdatePublishStatus(root);
    const published = readPublishedUpdate(path.join(root, 'releases'));
    return {
      ok: status.phase !== 'failed',
      role: 'home',
      phase: status.phase,
      message: status.message,
      version: published?.version ?? null,
      fileName: published?.fileName ?? null,
      canRequestPublish: false,
    };
  }
  return {
    ok: true,
    role: 'none',
    phase: 'idle',
    message: 'Pair with a home MCC, or start this computer’s library server from the source checkout.',
    version: null,
    fileName: null,
    canRequestPublish: false,
  };
}

/** Paired client asks home to publish — same requestUpdatePublish Product Evolution deploy uses. */
export async function requestRemoteAppUpdate(): Promise<RemoteAppUpdateDto> {
  if (!app.isPackaged) {
    const root = findProductRoot(process.cwd());
    if (!root || !current().server.enabled) {
      return {
        ok: false,
        role: 'home',
        phase: 'idle',
        message: 'Start the home library server from the source checkout to publish for paired computers.',
        version: null,
        fileName: null,
        canRequestPublish: false,
      };
    }
    const result = requestUpdatePublish(root, { immediate: true });
    const status = readUpdatePublishStatus(root);
    const published = readPublishedUpdate(path.join(root, 'releases'));
    return {
      ok: result.ok,
      role: 'home',
      phase: result.ok ? result.phase : status.phase,
      message: result.ok ? result.message : result.message,
      version: published?.version ?? null,
      fileName: published?.fileName ?? null,
      canRequestPublish: false,
    };
  }
  const active = activeClient();
  if (!active) {
    return {
      ok: false,
      role: 'client',
      phase: 'idle',
      message: offlineMessage(),
      version: null,
      fileName: null,
      canRequestPublish: false,
    };
  }
  try {
    const requested = await active.requestAppUpdatePublish();
    if (!requested.ok) {
      return {
        ok: false,
        role: 'client',
        phase: 'failed',
        message: requested.message,
        version: null,
        fileName: null,
        canRequestPublish: true,
      };
    }
    const offer = await active.appUpdate();
    const described = describeClientUpdate({ packaged: true, sourceStamp: localSourceStamp() }, offer);
    return {
      ok: true,
      role: 'client',
      ...described,
      message: requested.message || described.message,
    };
  } catch (error) {
    return {
      ok: false,
      role: 'client',
      phase: 'failed',
      message: error instanceof Error ? error.message : 'The home computer could not start a publish.',
      version: null,
      fileName: null,
      canRequestPublish: true,
    };
  }
}

function emitRemoteUpdateProgress(progress: {
  phase: 'starting' | 'downloading' | 'verifying' | 'launching' | 'done' | 'error';
  receivedBytes: number;
  totalBytes: number;
  percent: number | null;
  message: string;
}): void {
  const win = getWindow();
  if (!win || win.isDestroyed()) return;
  win.webContents.send(IPC.appRemoteUpdateProgress, progress);
}

function formatDownloadSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function installRemoteAppUpdate(): Promise<{ ok: boolean; message: string }> {
  if (!app.isPackaged) {
    return { ok: false, message: 'An installed app installs this update. This development session keeps running from source.' };
  }
  const paired = current().paired;
  const active = activeClient();
  if (!paired || !active) return { ok: false, message: offlineMessage() };
  const offer = await active.appUpdate();
  const described = describeClientUpdate({ packaged: true, sourceStamp: localSourceStamp() }, offer);
  if (described.phase !== 'available' || !offer.update) return { ok: false, message: described.message };
  const fileName = offer.update.fileName;
  if (!INSTALLER_RE.test(fileName) || fileName !== path.basename(fileName)) {
    return { ok: false, message: 'The home computer named an installer this app will not run.' };
  }
  const totalBytes = offer.update.bytes;
  const dest = path.join(os.tmpdir(), 'mcc-updates', fileName);
  emitRemoteUpdateProgress({
    phase: 'starting',
    receivedBytes: 0,
    totalBytes,
    percent: totalBytes > 0 ? 0 : null,
    message: 'Starting download from the home computer…',
  });
  try {
    await downloadInstaller({
      baseUrl: paired.baseUrl,
      token: paired.token,
      dest,
      expectedBytes: offer.update.bytes,
      expectedSha256: offer.update.sha256,
      onProgress: ({ receivedBytes, totalBytes: total }) => {
        const percent = total > 0 ? Math.min(99, Math.floor((receivedBytes / total) * 100)) : null;
        emitRemoteUpdateProgress({
          phase: 'downloading',
          receivedBytes,
          totalBytes: total,
          percent,
          message:
            total > 0
              ? `Downloading update… ${percent}% (${formatDownloadSize(receivedBytes)} of ${formatDownloadSize(total)})`
              : `Downloading update… ${formatDownloadSize(receivedBytes)}`,
        });
      },
    });
    emitRemoteUpdateProgress({
      phase: 'verifying',
      receivedBytes: totalBytes,
      totalBytes,
      percent: 100,
      message: 'Checking the installer…',
    });
    emitRemoteUpdateProgress({
      phase: 'launching',
      receivedBytes: totalBytes,
      totalBytes,
      percent: 100,
      message: 'Opening the installer…',
    });
    const opened = await shell.openPath(dest);
    if (opened) {
      emitRemoteUpdateProgress({
        phase: 'error',
        receivedBytes: totalBytes,
        totalBytes,
        percent: null,
        message: opened,
      });
      return { ok: false, message: opened };
    }
    emitRemoteUpdateProgress({
      phase: 'done',
      receivedBytes: totalBytes,
      totalBytes,
      percent: 100,
      message: 'Installer launched.',
    });
    return {
      ok: true,
      message: 'Installer launched. Finish the setup wizard, then open the new Business Control Centre. The library stays on the home computer.',
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The update download failed.';
    emitRemoteUpdateProgress({
      phase: 'error',
      receivedBytes: 0,
      totalBytes,
      percent: null,
      message,
    });
    return { ok: false, message };
  }
}

export function accessStatus(): LibraryAccessStatusDto {
  const paired = current().paired;
  return {
    instanceId: current().instanceId,
    instanceLabel: current().instanceLabel,
    server: {
      enabled: current().server.enabled,
      listenHost: current().server.listenHost,
      port: running?.port ?? current().server.port,
      running: Boolean(running),
      tokenConfigured: Boolean(current().server.token),
      error: serverError,
    },
    paired: paired
      ? { baseUrl: paired.baseUrl, label: paired.label, connected: paired.connected, message: paired.message }
      : null,
  };
}

/** Paired home credentials for Access Manager remote admin calls. */
export function pairedHomeCredentials(): { baseUrl: string; token: string } | null {
  const paired = current().paired;
  if (!paired?.baseUrl || !paired.token) return null;
  return { baseUrl: paired.baseUrl, token: paired.token };
}

export function isHomeServerRunning(): boolean {
  return Boolean(running);
}

/** True when this computer is configured as the home library server (even if momentarily stopped). */
export function isHomeServerEnabled(): boolean {
  return Boolean(current().server.enabled);
}

export async function pairWithServer(baseUrl: string, token: string): Promise<{ ok: true; status: LibraryAccessStatusDto } | { ok: false; message: string }> {
  if (!isInstallAuthorised()) {
    return { ok: false, message: REMOTE_ACCESS_REQUIRED };
  }
  const normalised = baseUrl.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(normalised)) {
    return { ok: false, message: 'Enter the home address, including http:// and the port.' };
  }
  const trial = createLibraryClient({ baseUrl: normalised, token: token.trim() });
  const probe = await trial.probe();
  if (!probe.ok) return { ok: false, message: probe.message };
  client = trial;
  lastStamp = null;
  state = {
    ...current(),
    paired: {
      id: `server-${probe.instanceId}`,
      label: probe.label,
      baseUrl: normalised,
      token: token.trim(),
      remoteInstanceId: probe.instanceId,
      connected: true,
      message: null,
    },
  };
  state = markServerOnline(current(), current().paired!.id, probe.libraries, { instanceId: probe.instanceId, label: probe.label });
  save();
  return { ok: true, status: accessStatus() };
}

export function unpairFromServer(): LibraryAccessStatusDto {
  const selectedWasRemote = selectedLocation(current()) === 'remote';
  state = unpairServer(current());
  client = null;
  lastStamp = null;
  if (selectedWasRemote) {
    libraryService.close();
    stopWatchers();
  }
  save();
  return accessStatus();
}

export async function configureLibraryServer(input: {
  enabled: boolean;
  listenHost: string;
  port: number;
}): Promise<{ ok: true; status: LibraryAccessStatusDto } | { ok: false; message: string }> {
  const listenHost = input.listenHost.trim() || '127.0.0.1';
  const port = input.port || LIBRARY_ACCESS_PORT;
  if (input.enabled) {
    if (!acceptableListenHost(listenHost)) {
      return { ok: false, message: 'Enter this computer’s Tailscale address, or 127.0.0.1. Listening on every network interface is not available.' };
    }
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return { ok: false, message: 'Enter a port between 1 and 65535.' };
    }
  }
  state = {
    ...current(),
    server: {
      ...current().server,
      enabled: input.enabled,
      listenHost,
      port,
      token: current().server.token || (input.enabled ? randomBytes(32).toString('base64url') : current().server.token),
    },
  };
  save();
  await restartServer();
  if (input.enabled && serverError) return { ok: false, message: serverError };
  return { ok: true, status: accessStatus() };
}

export function revealServerToken(): string | null {
  return current().server.token || null;
}

export async function detectTailscaleAddress(): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync('tailscale', ['ip', '-4'], { timeout: 4000, windowsHide: true });
    return stdout.split(/\s+/).find((part) => isTailscaleIpv4(part)) ?? null;
  } catch {
    return null;
  }
}

export async function addLibraryFirewallRule(): Promise<{ ok: boolean; message: string }> {
  const port = current().server.port || LIBRARY_ACCESS_PORT;
  if (process.platform !== 'win32') {
    return { ok: false, message: `Allow inbound TCP ${port} from 100.64.0.0/10 on this computer’s firewall.` };
  }
  const launch = windowsFirewallLaunch(port);
  if ('error' in launch) return { ok: false, message: launch.error };
  try {
    await execFileAsync(launch.file, launch.args, { windowsHide: true, timeout: 120_000 });
    return { ok: true, message: `Windows Firewall allows TCP ${port} from Tailscale and this computer.` };
  } catch (error) {
    const detail = error instanceof Error ? error.message : '';
    if (/cancel/i.test(detail)) {
      return { ok: false, message: 'The administrator prompt was dismissed. The firewall rule was not added.' };
    }
    return {
      ok: false,
      message: `Windows did not add the firewall rule. Approve the administrator prompt, or add an inbound TCP ${port} rule limited to 100.64.0.0/10.`,
    };
  }
}

async function openRemoteResult(libraryId: string, result: unknown): Promise<unknown> {
  if (!result || typeof result !== 'object' || !('remoteOpen' in result)) return result;
  const remoteOpen = (result as { remoteOpen?: { scope?: string; relative?: string; kind?: string } }).remoteOpen;
  if (!remoteOpen || remoteOpen.kind !== 'file' || !remoteOpen.scope || typeof remoteOpen.relative !== 'string') {
    return { ...(result as Record<string, unknown>), ok: false, message: FOLDER_STAYS_MESSAGE };
  }
  const opened = await materializeLibraryFile(
    encodeLibraryPath({ libraryId, scope: remoteOpen.scope, relative: remoteOpen.relative }),
    'file',
  );
  if (!opened.ok || !opened.file) return { ...(result as Record<string, unknown>), ok: false, message: opened.message };
  const error = await shell.openPath(opened.file);
  if (error) return { ...(result as Record<string, unknown>), ok: false, message: error };
  return { ...(result as Record<string, unknown>), ok: true, message: opened.message ?? COPY_OPENED_MESSAGE };
}

export async function materializeLibraryFile(
  target: string,
  kind?: 'file' | 'folder',
): Promise<{ ok: true; file?: string; message?: string } | { ok: false; message: string }> {
  if (!isLibraryPathToken(target)) {
    if (selectedLocation(current()) === 'remote') {
      return { ok: false, message: 'That path belongs to the computer that owns the library and cannot be opened here.' };
    }
    return { ok: true, file: target };
  }
  const ref = decodeLibraryPath(target);
  if (!ref) return { ok: false, message: 'That library path is not valid.' };
  if (kind === 'folder' || ref.relative.length === 0) return { ok: false, message: FOLDER_STAYS_MESSAGE };
  const active = activeClient();
  if (!active) return { ok: false, message: offlineMessage() };
  try {
    const bytes = await active.blob(ref.libraryId, ref.scope, ref.relative);
    const dest = path.join(os.tmpdir(), 'mcc-remote-copies', ref.libraryId, ref.scope, ...ref.relative.split('/'));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, bytes);
    return { ok: true, file: dest, message: COPY_OPENED_MESSAGE };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Could not download that file.' };
  }
}

export async function forwardToLibrary(
  libraryId: string,
  channel: string,
  args: unknown[],
  timeoutMs = 45_000,
): Promise<unknown> {
  const paired = current().paired;
  const known = current().remoteLibraries.some((item) => item.id === libraryId);
  if (!paired || !known) throw new LibraryRemoteError(offlineMessage(), 'offline');
  const active = activeClient();
  if (!active) throw new LibraryRemoteError(offlineMessage(), 'offline');
  try {
    return await active.invoke(libraryId, channel, outboundArgs(args), timeoutMs);
  } catch (error) {
    if (error instanceof LibraryRemoteError && (error.code === 'offline' || error.code === 'denied')) {
      state = markServerOffline(current(), paired.id, error.message);
      save();
    }
    throw error;
  }
}

registerDocumentsMirrorHost({
  isRemote: () => selectedLocation(current()) === 'remote',
  remoteLibraryId: () => (selectedLocation(current()) === 'remote' ? current().selectedLibraryId : null),
  readCatalogue: async (libraryId) => {
    const active = activeClient();
    if (!active) throw new LibraryRemoteError(offlineMessage(), 'offline');
    try {
      const bytes = await active.blob(libraryId, 'library', 'documents/catalogue.json');
      return JSON.parse(bytes.toString('utf8')) as unknown;
    } catch (error) {
      if (error instanceof LibraryRemoteError && error.code === 'missing') return null;
      throw error;
    }
  },
  writeCatalogue: async (libraryId, catalogue) => {
    await forwardToLibrary(libraryId, IPC.documentsSave, [catalogue]);
  },
  watch: () => {
    const win = getWindow();
    if (win && !win.isDestroyed()) documentsRootsWatcher.start(win);
  },
});

export async function readRemoteMedia(url: string): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  if (selectedLocation(current()) !== 'remote') return null;
  const selected = current().remoteLibraries.find((item) => item.id === current().selectedLibraryId);
  const active = activeClient();
  if (!selected || !active) return null;
  const file = await active.media(selected.id, url);
  return file ? { bytes: file.bytes, contentType: file.contentType } : null;
}
