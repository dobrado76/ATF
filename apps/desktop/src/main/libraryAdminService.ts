import fs from 'node:fs';
import path from 'node:path';
import { atomicWriteJson, invalidateSnapshotCache, readLibrarySummary } from '@mmg/domain';
import type { DeleteLibraryResult, RenameLibraryResult } from '../shared/contracts.js';
import { globalTrackerService } from './globalTrackerService.js';
import { libraryService } from './libraryService.js';
import { loadSettings, saveSettings } from './settingsStore.js';
import { documentsRootsWatcher } from './documentsWatcher.js';
import { libraryWatcher } from './watcher.js';

function rootsEqual(a: string, b: string): boolean {
  return path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
}

function stripRootFromSettings(root: string): void {
  const resolved = path.resolve(root);
  const settings = loadSettings();
  const filter = (roots: string[]) =>
    roots.filter((r) => !rootsEqual(r, resolved));
  saveSettings({
    libraryRoot: settings.libraryRoot && rootsEqual(settings.libraryRoot, resolved) ? null : settings.libraryRoot,
    recentLibraries: filter(settings.recentLibraries ?? []),
    trackedLibraryRoots: filter(settings.trackedLibraryRoots ?? []),
  });
}

export function renameLibrary(root: string, name: string): RenameLibraryResult {
  const trimmed = name.trim();
  if (!trimmed) return { ok: false, error: 'Enter a library name.' };

  const resolved = path.resolve(root);
  const manifestPath = path.join(resolved, 'mmg.json');
  if (!fs.existsSync(manifestPath)) {
    return { ok: false, error: 'Not a valid library root (missing mmg.json).' };
  }

  let record: Record<string, unknown>;
  try {
    record = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Record<string, unknown>;
  } catch {
    return { ok: false, error: 'Could not read mmg.json.' };
  }

  const result = atomicWriteJson({
    absolutePath: manifestPath,
    record: { ...record, name: trimmed },
  });
  if (!result.ok) {
    return { ok: false, error: result.message };
  }

  if (libraryService.getRoot() && rootsEqual(libraryService.getRoot()!, resolved)) {
    libraryService.rebuild();
  }

  const summary = readLibrarySummary(resolved);
  if (!summary) return { ok: false, error: 'Library renamed but summary could not be read.' };
  globalTrackerService.invalidate();
  return { ok: true, summary };
}

/**
 * Close the library if it is open and forget its path from settings.
 * Does not delete any files.
 */
export function unlinkLibrary(root: string): DeleteLibraryResult {
  const resolved = path.resolve(root);
  const wasActive =
    libraryService.getRoot() != null && rootsEqual(libraryService.getRoot()!, resolved);

  if (wasActive) {
    libraryWatcher.stop();
    documentsRootsWatcher.stop();
    libraryService.close();
  }

  invalidateSnapshotCache(resolved);
  stripRootFromSettings(resolved);
  globalTrackerService.invalidate();
  return { ok: true, mode: 'unlinked' };
}

export async function deleteLibrary(
  root: string,
  confirm: (message: string, detail: string) => Promise<boolean>,
): Promise<DeleteLibraryResult> {
  const resolved = path.resolve(root);
  const summary = readLibrarySummary(resolved);
  const label = summary?.name ?? path.basename(resolved);
  if (!summary && !fs.existsSync(resolved)) {
    // Folder already gone — unlink-only is the right recovery.
    return unlinkLibrary(resolved);
  }

  const ok = await confirm(
    `Delete “${label}”?`,
    `This permanently removes the library folder and all canonical files:\n${resolved}\n\nThis cannot be undone.`,
  );
  if (!ok) return { ok: false, cancelled: true };

  const wasActive =
    libraryService.getRoot() != null && rootsEqual(libraryService.getRoot()!, resolved);

  if (wasActive) {
    libraryWatcher.stop();
    documentsRootsWatcher.stop();
    libraryService.close();
  }

  try {
    if (fs.existsSync(resolved)) fs.rmSync(resolved, { recursive: true, force: true });
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }

  invalidateSnapshotCache(resolved);
  stripRootFromSettings(resolved);
  globalTrackerService.invalidate();
  return { ok: true, mode: 'deleted' };
}
