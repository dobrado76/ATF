import { BrowserWindow, Menu, dialog, type MenuItemConstructorOptions } from 'electron';
import path from 'node:path';
import { documentsService } from './documentsService.js';
import {
  clearDocumentsClipboard,
  deleteDocumentPaths,
  getDocumentItemProperties,
  getDocumentsClipboard,
  increaseDocumentVersion,
  openDocumentPathAsync,
  pasteDocumentsClipboard,
  renameDocumentOnDisk,
  setDocumentsClipboard,
  type DocumentItemProperties,
  type DocumentsClipboard,
} from './documentsFsOps.js';
import { canIncreaseFileVersion } from './documentsVersion.js';
import { documentsRootsWatcher } from './documentsWatcher.js';
import { revealInMyFileExplorer } from './myFileExplorer.js';

export type DocumentsContextTarget = {
  relativePath: string;
  absolutePath: string;
  kind: 'file' | 'folder';
  /** Basename on disk (for Rename). */
  name: string;
  /** Cosmetic / display title when set. */
  title?: string;
  entryId?: string;
};

export type DocumentsContextMenuRequest = {
  categoryId: string;
  /** Item under the cursor; omit/null for empty list background. */
  target?: DocumentsContextTarget | null;
  /** Directory relative path that receives Paste ('' = category root). */
  pasteDirectoryRelativePath: string;
  /** True when this catalogue entry already has a Document asset link. */
  documentLinked?: boolean;
};

export type DocumentsContextMenuResult =
  | { action: 'none' }
  | { action: 'notice'; message: string }
  | { action: 'refresh' }
  | {
      action: 'rename-disk';
      relativePath: string;
      /** Basename on disk only — never the cosmetic overlay title. */
      currentName: string;
      itemKind: 'file' | 'folder';
    }
  | { action: 'rename-cosmetic'; entryId: string; currentTitle: string }
  | { action: 'link-asset' }
  | { action: 'properties'; properties: DocumentItemProperties }
  | { action: 'error'; message: string };

/** Disk basename from a documents relative path (posix). */
function diskBaseName(relativePath: string, absolutePath: string, fallback: string): string {
  const fromRel = path.posix.basename(relativePath.replace(/\\/g, '/').replace(/\/+$/, ''));
  if (fromRel) return fromRel;
  const fromAbs = path.basename(absolutePath);
  if (fromAbs) return fromAbs;
  return fallback;
}

function categoryRoot(categoryId: string): string | null {
  const cat = documentsService.get().categories.find((c) => c.id === categoryId);
  const root = cat?.rootFolder?.trim();
  return root ? path.resolve(root) : null;
}

/**
 * Native Explorer-style context menu for Documents files/folders.
 */
export type RemoteDocumentsBridge = {
  open(absolutePath: string, kind: 'file' | 'folder'): Promise<{ ok: boolean; message?: string }>;
  run(input: Record<string, unknown>): Promise<DocumentsContextMenuResult>;
};

export function showDocumentsContextMenu(
  win: BrowserWindow,
  request: DocumentsContextMenuRequest,
  remote?: RemoteDocumentsBridge,
): Promise<DocumentsContextMenuResult> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: DocumentsContextMenuResult) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const root = remote ? 'remote' : categoryRoot(request.categoryId);
    if (!root) {
      finish({ action: 'error', message: 'Category has no root folder' });
      return;
    }

    const target = request.target ?? null;
    const clip = getDocumentsClipboard();
    const canPaste =
      Boolean(clip && clip.categoryId === request.categoryId && clip.items.length > 0);

    const withMutation = async (fn: () => DocumentsContextMenuResult | Promise<DocumentsContextMenuResult>) => {
      documentsRootsWatcher.beginInternalMutation();
      try {
        return await fn();
      } finally {
        documentsRootsWatcher.endInternalMutation();
      }
    };

    const template: MenuItemConstructorOptions[] = [];

    if (target) {
      template.push(
        {
          label: 'Open',
          click: () => {
            const task = remote
              ? remote.open(target.absolutePath, target.kind)
              : openDocumentPathAsync(target.absolutePath, target.kind);
            void task.then((res) => {
              if (!res.ok) finish({ action: 'error', message: res.message ?? 'Could not open' });
              else if (res.message) finish({ action: 'notice', message: res.message });
              else finish({ action: 'none' });
            });
          },
        },
        {
          label: 'Reveal in My File Explorer',
          click: () => {
            if (remote) {
              void remote.open(target.absolutePath, target.kind).then((res) => {
                if (!res.ok) finish({ action: 'error', message: res.message ?? 'Could not reveal' });
                else if (res.message) finish({ action: 'notice', message: res.message });
                else finish({ action: 'none' });
              });
              return;
            }
            void revealInMyFileExplorer(target.absolutePath).then((res) => {
              if (!res.ok) {
                finish({ action: 'error', message: res.message ?? 'Could not reveal' });
              } else {
                finish({ action: 'none' });
              }
            });
          },
        },
      );
      if (target.entryId) {
        template.push({
          label: request.documentLinked ? 'Remove document link' : 'Link to an asset',
          click: () => finish({ action: 'link-asset' }),
        });
      }
      template.push(
        { type: 'separator' },
        {
          label: 'Cut',
          click: () => {
            setDocumentsClipboard({
              categoryId: request.categoryId,
              mode: 'cut',
              items: [{ relativePath: target.relativePath, kind: target.kind }],
            });
            finish({ action: 'none' });
          },
        },
        {
          label: 'Copy',
          click: () => {
            setDocumentsClipboard({
              categoryId: request.categoryId,
              mode: 'copy',
              items: [{ relativePath: target.relativePath, kind: target.kind }],
            });
            finish({ action: 'none' });
          },
        },
      );
    }

    template.push({
      label: 'Paste',
      enabled: canPaste,
      click: () => {
        if (remote) {
          const clip = getDocumentsClipboard();
          void remote.run({
            action: 'paste',
            categoryId: request.categoryId,
            dest: request.pasteDirectoryRelativePath,
            clipboard: clip,
          }).then((result) => {
            if (result.action === 'refresh' && clip?.mode === 'cut') clearDocumentsClipboard();
            finish(result);
          });
          return;
        }
        void withMutation(() => {
          const pasted = pasteDocumentsClipboard(
            root,
            request.categoryId,
            request.pasteDirectoryRelativePath,
          );
          if (!pasted.ok) return { action: 'error', message: pasted.message };
          return { action: 'refresh' };
        }).then(finish);
      },
    });

    if (target) {
      template.push(
        { type: 'separator' },
        {
          label: 'Delete',
          click: () => {
            void (async () => {
              const confirm = await dialog.showMessageBox(win, {
                type: 'warning',
                buttons: ['Delete', 'Cancel'],
                defaultId: 1,
                cancelId: 1,
                title: 'Delete',
                message: `Permanently delete "${target.title?.trim() || target.name}"?`,
                detail: 'This removes the item on disk. It cannot be undone from MMC.',
              });
              if (confirm.response !== 0) {
                finish({ action: 'none' });
                return;
              }
              if (remote) {
                const result = await remote.run({
                  action: 'delete',
                  categoryId: request.categoryId,
                  paths: [target.relativePath],
                });
                if (result.action === 'refresh') {
                  const clipNow = getDocumentsClipboard();
                  if (clipNow?.items.some((item) => item.relativePath === target.relativePath)) {
                    clearDocumentsClipboard();
                  }
                }
                finish(result);
                return;
              }
              const result = await withMutation(() => {
                const deleted = deleteDocumentPaths(root, [target.relativePath]);
                if (!deleted.ok) return { action: 'error' as const, message: deleted.message };
                const clipNow = getDocumentsClipboard();
                if (
                  clipNow?.items.some((i) => i.relativePath === target.relativePath)
                ) {
                  clearDocumentsClipboard();
                }
                return { action: 'refresh' as const };
              });
              finish(result);
            })();
          },
        },
        {
          label: target.kind === 'folder' ? 'Rename Folder' : 'Rename File',
          click: () => {
            finish({
              action: 'rename-disk',
              relativePath: target.relativePath,
              currentName: diskBaseName(
                target.relativePath,
                target.absolutePath,
                target.name,
              ),
              itemKind: target.kind,
            });
          },
        },
      );

      if (target.entryId) {
        template.push({
          label: 'Rename Title',
          click: () => {
            finish({
              action: 'rename-cosmetic',
              entryId: target.entryId!,
              // Overlay title only — fall back to disk basename when unset.
              currentTitle: target.title?.trim() || target.name,
            });
          },
        });
      }

      if (target.kind === 'file' && canIncreaseFileVersion(target.name)) {
        template.push({
          label: 'Increase Version',
          click: () => {
            if (remote) {
              void remote.run({
                action: 'version',
                categoryId: request.categoryId,
                relativePath: target.relativePath,
              }).then(finish);
              return;
            }
            void withMutation(() => {
              const bumped = increaseDocumentVersion(root, target.relativePath);
              if (!bumped.ok) return { action: 'error' as const, message: bumped.message };
              return { action: 'refresh' as const };
            }).then(finish);
          },
        });
      }

      template.push(
        { type: 'separator' },
        {
          label: 'Properties',
          click: () => {
            if (remote) {
              void remote.run({
                action: 'properties',
                categoryId: request.categoryId,
                relativePath: target.relativePath,
                kind: target.kind,
              }).then(finish);
              return;
            }
            const props = getDocumentItemProperties(root, target.relativePath, target.kind);
            if (!props.ok) finish({ action: 'error', message: props.message });
            else finish({ action: 'properties', properties: props.properties });
          },
        },
      );
    }

    const menu = Menu.buildFromTemplate(template);
    menu.popup({
      window: win,
      callback: () => {
        // Defer so item click handlers can settle first.
        setTimeout(() => finish({ action: 'none' }), 50);
      },
    });
  });
}

export function runDocumentsDiskAction(input: Record<string, unknown>): DocumentsContextMenuResult {
  const categoryId = typeof input.categoryId === 'string' ? input.categoryId : '';
  const root = categoryRoot(categoryId);
  if (!root) return { action: 'error', message: 'Category has no root folder' };
  const action = input.action;
  if (action === 'delete') {
    const paths = Array.isArray(input.paths) ? input.paths.filter((item): item is string => typeof item === 'string') : [];
    const deleted = deleteDocumentPaths(root, paths);
    if (!deleted.ok) return { action: 'error', message: deleted.message };
    return { action: 'refresh' };
  }
  if (action === 'paste') {
    const clip = input.clipboard;
    if (!clip || typeof clip !== 'object') return { action: 'error', message: 'Clipboard is empty' };
    const body = clip as DocumentsClipboard;
    const pasted = pasteDocumentsClipboard(root, categoryId, typeof input.dest === 'string' ? input.dest : '', body);
    if (!pasted.ok) return { action: 'error', message: pasted.message };
    return { action: 'refresh' };
  }
  if (action === 'version') {
    const relativePath = typeof input.relativePath === 'string' ? input.relativePath : '';
    const bumped = increaseDocumentVersion(root, relativePath);
    if (!bumped.ok) return { action: 'error', message: bumped.message };
    return { action: 'refresh' };
  }
  if (action === 'properties') {
    const relativePath = typeof input.relativePath === 'string' ? input.relativePath : '';
    const kind = input.kind === 'folder' ? 'folder' : 'file';
    const props = getDocumentItemProperties(root, relativePath, kind);
    if (!props.ok) return { action: 'error', message: props.message };
    return { action: 'properties', properties: props.properties };
  }
  return { action: 'error', message: 'Unknown documents action.' };
}

export { renameDocumentOnDisk };
