import fs from 'node:fs';
import type { BrowserWindow } from 'electron';
import { resolveVault } from '@mmg/domain/wiki';
import { IPC } from '../shared/contracts.js';
import { libraryService } from './libraryService.js';
import { isBranchPreviewMode } from './runtimeEnv.js';

const DEBOUNCE_MS = 600;

/** Refresh the Wiki screen when Obsidian or another editor saves a vault file. */
export class WikiVaultWatcher {
  private watcher: fs.FSWatcher | null = null;
  private watched: string | null = null;
  private timer: NodeJS.Timeout | null = null;
  private win: BrowserWindow | null = null;
  private revision = 0;
  /** Startup notifications from a new recursive watch are not edits. */
  private live = false;
  private arm: NodeJS.Timeout | null = null;

  /** Increases on each vault change. Directory mtimes do not move when a file inside them is edited. */
  currentRevision(): number {
    return this.revision;
  }

  /** Bumps revision and notifies the renderer when library-scoped wiki state changes (e.g. owner read flags). */
  bump(reason = 'state'): void {
    this.revision += 1;
    this.win?.webContents.send(IPC.eventsWikiChanged, { reason });
  }

  start(win: BrowserWindow): void {
    if (isBranchPreviewMode()) {
      this.stop();
      return;
    }
    this.win = win;
    this.sync();
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.close();
    this.win = null;
  }

  sync(): void {
    if (!this.win) return;
    const libraryRoot = libraryService.getRoot();
    if (!libraryRoot) {
      this.close();
      return;
    }
    let vault = '';
    try {
      vault = resolveVault(libraryRoot);
    } catch {
      this.close();
      return;
    }
    if (!vault || !fs.existsSync(vault)) {
      this.close();
      return;
    }
    if (this.watched === vault && this.watcher) return;
    this.close();
    this.watched = vault;
    this.live = false;
    try {
      this.watcher = fs.watch(vault, { recursive: true }, (_event, filename) => {
        if (!this.live) return;
        const name = String(filename ?? '');
        if (!name || name.includes('.git') || name.startsWith('.')) return;
        this.revision += 1;
        if (this.timer) clearTimeout(this.timer);
        this.timer = setTimeout(() => {
          this.win?.webContents.send(IPC.eventsWikiChanged, { reason: 'vault' });
        }, DEBOUNCE_MS);
      });
      // Arm on a later turn than the watch's own queued notifications, so those
      // do not look like a vault edit and force a second full read.
      this.arm = setTimeout(() => {
        this.arm = setTimeout(() => {
          this.live = true;
          this.arm = null;
        }, 0);
      }, 400);
    } catch {
      this.close();
    }
  }

  private close(): void {
    try {
      this.watcher?.close();
    } catch {
      // The vault may already be gone.
    }
    this.watcher = null;
    this.watched = null;
    this.live = false;
    if (this.arm) clearTimeout(this.arm);
    this.arm = null;
  }
}

export const wikiVaultWatcher = new WikiVaultWatcher();
