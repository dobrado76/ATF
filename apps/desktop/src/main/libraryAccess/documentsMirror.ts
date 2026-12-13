import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import {
  presentDropboxCatalogue,
  restoreDropboxCatalogue,
  localiseDropboxPath,
  isDropboxAliasPath,
} from '@mmg/domain';
import { IPC } from '../../shared/contracts.js';
import {
  bindDocumentsMirror,
  documentsService,
  normalizeDocumentsCatalogue,
  resolveUnderRoot,
  type DocumentsCatalogue,
} from '../documentsService.js';
import { decodeLibraryPath, isLibraryPathToken } from './paths.js';
import { configuredDocumentsDropboxRoot, DOCUMENTS_DROPBOX_MISSING, documentsDropboxDirectory } from './documentsRoot.js';

const MIRROR_CHANNELS = new Set<string>([
  IPC.documentsGet,
  IPC.documentsSave,
  IPC.documentsScanCategory,
  IPC.documentsGetCategoryTree,
  IPC.documentsSetEntryMeta,
  IPC.documentsMkdir,
  IPC.documentsMove,
  IPC.documentsResolveEntryLink,
  IPC.documentsRenameOnDisk,
  IPC.documentsWriteText,
  IPC.documentsDiskAction,
]);

type DocumentsMirrorHost = {
  isRemote: () => boolean;
  remoteLibraryId: () => string | null;
  readCatalogue: (libraryId: string) => Promise<unknown | null>;
  writeCatalogue: (libraryId: string, catalogue: unknown) => Promise<void>;
  watch: () => void;
};

let host: DocumentsMirrorHost | null = null;
let stored: DocumentsCatalogue | null = null;
let libraryId: string | null = null;
let dirty = false;

export function registerDocumentsMirrorHost(next: DocumentsMirrorHost): void {
  host = next;
}

export function clearDocumentsMirror(): void {
  stored = null;
  libraryId = null;
  dirty = false;
  bindDocumentsMirror(null);
}

export function shouldServeDocumentsLocally(channel: string): boolean {
  if (!MIRROR_CHANNELS.has(channel)) return false;
  if (!host?.isRemote()) return false;
  if (!configuredDocumentsDropboxRoot()) return false;
  if (!documentsDropboxDirectory()) throw new Error(DOCUMENTS_DROPBOX_MISSING);
  return true;
}

function cacheRootFor(id: string): string {
  const safe = id.replace(/[^a-zA-Z0-9._-]+/g, '_');
  return path.join(app.getPath('userData'), 'documents-mirror', safe);
}

export async function ensureDocumentsMirror(): Promise<void> {
  if (stored && libraryId && libraryId === host?.remoteLibraryId()) return;
  await reloadDocumentsMirror();
}

export async function reloadDocumentsMirror(): Promise<void> {
  const root = documentsDropboxDirectory();
  const id = host?.remoteLibraryId() ?? null;
  if (!host || !root || !id) throw new Error('Pair with the home library and set the Documents Dropbox folder on this computer.');
  const raw = await host.readCatalogue(id);
  const normalised = normalizeDocumentsCatalogue(raw ?? {});
  stored = normalised;
  libraryId = id;
  dirty = false;
  const shown = presentDropboxCatalogue(normalised, root);
  bindDocumentsMirror({
    cacheRoot: cacheRootFor(id),
    catalogue: shown,
    stage: (catalogue) => {
      const baseline = stored ?? { ...catalogue, categories: [] };
      const restored = restoreDropboxCatalogue(catalogue, baseline, root);
      if (!restored.ok) return restored;
      stored = restored.catalogue;
      dirty = true;
      return { ok: true };
    },
  });
  host.watch();
}

export async function flushDocumentsMirror(): Promise<void> {
  if (!dirty || !stored || !libraryId || !host) return;
  const catalogue = stored;
  const id = libraryId;
  dirty = false;
  try {
    await host.writeCatalogue(id, catalogue);
  } catch (error) {
    dirty = true;
    throw error;
  }
}

/** Map a home path, a Dropbox alias, or a document token onto this computer. */
export async function mapDocumentsPath(value: string): Promise<string | null> {
  const root = documentsDropboxDirectory();
  if (!root || !value.trim()) return null;
  const trimmed = value.trim();
  if (isLibraryPathToken(trimmed)) {
    if (host?.isRemote()) {
      try {
        await ensureDocumentsMirror();
      } catch {
        return null;
      }
    }
    const ref = decodeLibraryPath(trimmed);
    if (!ref?.scope.startsWith('doc~')) return null;
    const category = documentsService.get().categories.find((item) => item.id === ref.scope.slice(4));
    if (!category?.rootFolder) return null;
    return resolveUnderRoot(category.rootFolder, ref.relative);
  }
  if (isDropboxAliasPath(trimmed) || path.win32.isAbsolute(trimmed) || path.posix.isAbsolute(trimmed)) {
    return localiseDropboxPath(trimmed, root);
  }
  return null;
}

export async function preferLocalDocumentsFile(value: string): Promise<string | null> {
  const mapped = await mapDocumentsPath(value);
  if (!mapped) return null;
  try {
    if (!fs.existsSync(mapped)) return null;
  } catch {
    return null;
  }
  return mapped;
}
