import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BrowserWindow } from 'electron';
import { findProductRoot, privateLibrary, WORKFORCE_STORE_DIRS } from '@mmg/domain';
import { IPC } from '../shared/contracts.js';
import { libraryService } from './libraryService.js';
import { isBranchPreviewMode } from './runtimeEnv.js';

export class LibraryWatcher {
  private watcher: fs.FSWatcher | null = null;
  private timer: NodeJS.Timeout | null = null;
  private changed = new Set<string>();
  private fullRebuild = false;
  /** Depth-counted pause so internal save/delete/create FS noise does not stomp the index. */
  private pauseDepth = 0;
  private win: BrowserWindow | null = null;
  private listeners = new Set<(paths: string[]) => void>();

  /** In-process listeners for library changes; `paths` is empty for intentional mutations. */
  onChange(listener: (paths: string[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(paths: string[]): void {
    for (const listener of this.listeners) {
      try {
        listener(paths);
      } catch {
        // Listeners must not break index maintenance.
      }
    }
  }

  start(win: BrowserWindow): void {
    this.stop();
    if (isBranchPreviewMode()) return;
    this.win = win;
    const root = libraryService.getRoot();
    if (!root) return;

    const flush = (): void => {
      if (this.timer) clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        this.timer = null;
        if (this.pauseDepth > 0) {
          this.changed.clear();
          this.fullRebuild = false;
          return;
        }
        const paths = [...this.changed];
        const wasFull = this.fullRebuild;
        this.changed.clear();
        this.fullRebuild = false;
        if (!wasFull && paths.length === 0) return;
        try {
          // Targeted incremental update for the batch of changed files; only fall
          // back to a full rebuild when a directory-level or bulk event was seen.
          libraryService.applyExternalChanges(wasFull ? undefined : paths);
          this.win?.webContents.send(IPC.eventsChanged, { reason: 'filesystem' });
          this.emit(paths);
        } catch {
          // Keep UI alive if a transient write is mid-flight
        }
      }, 250);
    };

    this.watcher = fs.watch(root, { recursive: true }, (event, filename) => {
      if (this.pauseDepth > 0) return;
      if (!filename) return;
      const name = filename.toString().replaceAll('\\', '/');
      if (name.includes('.generated/') || name.startsWith('.generated/') || name.endsWith('.tmp.json') || name.endsWith('.tmp') || name.includes('.bak.')) return;
      if (name.includes('/archive/') || name.includes('/.trash/') || name.startsWith('archive/') || name.startsWith('.trash/')) return;
      if (name.startsWith('.git/') || name.includes('/.git/') || name.startsWith('.mcc-local/') || name.includes('/.mcc-local/') || name.startsWith('node_modules/') || name.includes('/node_modules/')) return;
      const firstSeg = name.split('/')[0] ?? '';
      if (
        firstSeg === 'documents' ||
        firstSeg === 'media' ||
        firstSeg === 'knowledge' ||
        firstSeg === 'wiki' ||
        firstSeg === 'applications' ||
        firstSeg === 'videos' ||
        firstSeg === 'screenshots' ||
        firstSeg === 'news-folio'
      ) {
        return;
      }
      if (firstSeg === 'workforce') {
        const secondSeg = name.split('/')[1] ?? '';
        if (WORKFORCE_STORE_DIRS.has(secondSeg) || secondSeg === 'logs') return;
      }
      // Single-file JSON edits take the fast incremental path; only directory-level
      // renames (no file extension) trigger a full canonical sync.
      if (name.endsWith('.json')) {
        this.changed.add(path.resolve(path.join(root, name)));
      } else if (event === 'rename' && !path.extname(name)) {
        this.fullRebuild = true;
      } else {
        return;
      }
      flush();
    });
  }

  /**
   * Ignore filesystem events while MCC itself mutates the library.
   * Clears any pending debounce so a delete cannot be followed by a stale index write.
   */
  beginInternalMutation(): void {
    this.pauseDepth += 1;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.changed.clear();
    this.fullRebuild = false;
  }

  endInternalMutation(): void {
    this.pauseDepth = Math.max(0, this.pauseDepth - 1);
    if (this.pauseDepth === 0) {
      // Drop events that arrived during the mutation window.
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
      this.changed.clear();
      this.fullRebuild = false;
    }
  }

  /** Notify renderer after an intentional library mutation (index already updated). */
  notifyMutation(reason = 'mutation'): void {
    this.win?.webContents.send(IPC.eventsChanged, { reason });
    this.emit([]);
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.changed.clear();
    this.fullRebuild = false;
    this.pauseDepth = 0;
    this.watcher?.close();
    this.watcher = null;
    this.win = null;
  }
}

export const libraryWatcher = new LibraryWatcher();

/**
 * Development default when no library has been chosen yet.
 * The folder is beside this repository. `MMG_LIBRARY_ROOT` overrides it.
 * A missing folder means the app starts with no library open.
 */
export function mmgLibraryRoot(): string {
  const override = process.env.MMG_LIBRARY_ROOT;
  if (override && override.trim().length > 0) return path.resolve(override);
  const here = path.dirname(fileURLToPath(import.meta.url));
  return privateLibrary('sample-library', findProductRoot(here));
}

/** @deprecated Use {@link mmgLibraryRoot} — kept for import-source path resolution. */
export function defaultFixtureRoot(): string {
  return mmgLibraryRoot();
}
