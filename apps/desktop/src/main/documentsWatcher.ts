import fs from 'node:fs';
import path from 'node:path';
import type { BrowserWindow } from 'electron';
import { IPC } from '../shared/contracts.js';
import { documentsService } from './documentsService.js';
import { flushDocumentsMirror } from './libraryAccess/documentsMirror.js';
import { isBranchPreviewMode } from './runtimeEnv.js';

const DEBOUNCE_MS = 600;

/** Noise from Office atomic saves, OS junk, download leftovers. */
export function shouldIgnoreDocumentsWatchPath(relativeOrName: string): boolean {
  const normalised = relativeOrName.replaceAll('\\', '/');
  const base = normalised.split('/').pop() ?? normalised;
  if (!base) return true;
  if (base.startsWith('~$')) return true;
  if (base.startsWith('.~')) return true;
  if (base === 'Thumbs.db' || base === 'desktop.ini' || base === '.DS_Store') return true;
  if (/\.(tmp|temp|crdownload|partial|bak)$/i.test(base)) return true;
  if (/^~\$/i.test(base)) return true;
  return false;
}

type RootWatch = {
  categoryId: string;
  absoluteRoot: string;
  watcher: fs.FSWatcher;
};

/**
 * One recursive watcher per Documents category rootFolder.
 * Debounced rescan + reconcile keeps overlay ids fresh across Explorer/
 * Office atomic-save races while MMC is running.
 */
export class DocumentsRootsWatcher {
  private watches = new Map<string, RootWatch>();
  private pending = new Set<string>();
  private timer: NodeJS.Timeout | null = null;
  private pauseDepth = 0;
  private win: BrowserWindow | null = null;

  start(win: BrowserWindow): void {
    if (isBranchPreviewMode()) {
      this.stop();
      return;
    }
    this.win = win;
    this.syncFromCatalogue();
  }

  stop(): void {
    this.clearTimer();
    this.pending.clear();
    this.pauseDepth = 0;
    for (const entry of this.watches.values()) {
      try {
        entry.watcher.close();
      } catch {
        // ignore
      }
    }
    this.watches.clear();
    this.win = null;
  }

  /** Rebuild watches from the current documents catalogue. */
  syncFromCatalogue(): void {
    if (!this.win) return;
    const catalogue = documentsService.get();
    const desired = new Map<string, string>();
    for (const cat of catalogue.categories) {
      const root = cat.rootFolder?.trim();
      if (!root) continue;
      const absolute = path.resolve(root);
      if (!fs.existsSync(absolute) || !fs.statSync(absolute).isDirectory()) continue;
      desired.set(cat.id, absolute);
    }

    for (const [categoryId, entry] of [...this.watches.entries()]) {
      const nextRoot = desired.get(categoryId);
      if (!nextRoot || path.resolve(entry.absoluteRoot) !== nextRoot) {
        this.closeWatch(categoryId);
      }
    }

    for (const [categoryId, absoluteRoot] of desired) {
      const existing = this.watches.get(categoryId);
      if (existing && path.resolve(existing.absoluteRoot) === absoluteRoot) continue;
      this.closeWatch(categoryId);
      this.openWatch(categoryId, absoluteRoot);
    }
  }

  beginInternalMutation(): void {
    this.pauseDepth += 1;
    this.clearTimer();
    this.pending.clear();
  }

  endInternalMutation(): void {
    this.pauseDepth = Math.max(0, this.pauseDepth - 1);
    if (this.pauseDepth === 0) {
      this.clearTimer();
      this.pending.clear();
    }
  }

  private openWatch(categoryId: string, absoluteRoot: string): void {
    try {
      const watcher = fs.watch(absoluteRoot, { recursive: true }, (_event, filename) => {
        if (this.pauseDepth > 0) return;
        if (filename && shouldIgnoreDocumentsWatchPath(filename.toString())) return;
        this.pending.add(categoryId);
        this.scheduleFlush();
      });
      watcher.on('error', () => {
        this.closeWatch(categoryId);
      });
      this.watches.set(categoryId, { categoryId, absoluteRoot, watcher });
    } catch {
      // Path unreadable — skip until next sync
    }
  }

  private closeWatch(categoryId: string): void {
    const entry = this.watches.get(categoryId);
    if (!entry) return;
    try {
      entry.watcher.close();
    } catch {
      // ignore
    }
    this.watches.delete(categoryId);
  }

  private scheduleFlush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, DEBOUNCE_MS);
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private async flush(): Promise<void> {
    if (this.pauseDepth > 0) {
      this.pending.clear();
      return;
    }
    const ids = [...this.pending];
    this.pending.clear();
    if (ids.length === 0) return;

    const touched: string[] = [];
    for (const categoryId of ids) {
      try {
        // showHidden=true: reconcile all overlay rows; UI re-filters on its own rescan.
        const result = documentsService.scanCategory(categoryId, true);
        if (result.ok) touched.push(categoryId);
      } catch {
        // Keep UI alive if a write is mid-flight
      }
    }

    if (touched.length === 0) return;
    await flushDocumentsMirror();
    this.win?.webContents.send(IPC.eventsDocumentsFsChanged, {
      reason: 'documents-filesystem',
      categoryIds: touched,
    });
  }
}

export const documentsRootsWatcher = new DocumentsRootsWatcher();
