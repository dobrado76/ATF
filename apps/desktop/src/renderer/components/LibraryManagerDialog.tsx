import { useCallback, useEffect, useState } from 'react';
import { FolderInput, FolderOpen, Pencil, Trash2 } from 'lucide-react';
import type { LibrarySummaryDto } from '../../shared/contracts';
import { hasMmg } from '../mmg/api';
import { useAppStore } from '../state/appStore';
import { flashStatus } from '../state/statusBar';
import { ModalBackdrop, blockedDismissMessage } from './ModalBackdrop';

export function LibraryManagerDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const status = useAppStore((s) => s.status);
  const selectLibrary = useAppStore((s) => s.selectLibrary);
  const refresh = useAppStore((s) => s.refresh);
  const [libraries, setLibraries] = useState<LibrarySummaryDto[]>([]);
  const [paired, setPaired] = useState(false);
  const [connectionMessage, setConnectionMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!hasMmg()) {
      setLibraries([]);
      setPaired(false);
      return;
    }
    const listed = await window.mmg.libraryAccess.refresh();
    setLibraries(listed.libraries);
    setPaired(listed.paired === true);
    setConnectionMessage(listed.connectionMessage ?? null);
  }, []);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setCreating(false);
    setNewName('');
    setRenamingId(null);
    setRenameValue('');
    void reload();
  }, [open, reload]);

  if (!open) return null;

  const openFolder = async () => {
    if (!hasMmg()) {
      flashStatus('Backend unavailable — restart the desktop app.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await window.mmg.library.pickHome();
      if (!result.ok) {
        if (!result.cancelled) setError(result.error);
        return;
      }
      setLibraries(result.libraries);
      if (result.opened) {
        await refresh();
        flashStatus(`Opened ${result.opened.name ?? 'library'}.`);
        onClose();
        return;
      }
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const openLibraryId = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      const ok = await selectLibrary(id);
      if (ok) {
        flashStatus('Library selected.');
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  const createLibrary = async (where: 'local' | 'server') => {
    const name = newName.trim();
    if (!name) {
      setError('Enter a library name.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await window.mmg.library.create({ name, where });
      if (!result.ok) {
        if (!result.cancelled) setError(result.error);
        return;
      }
      await refresh();
      flashStatus(`Created and opened ${result.status.name ?? name}.`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const startRename = (lib: LibrarySummaryDto) => {
    setRenamingId(lib.id);
    setRenameValue(lib.name);
    setError(null);
  };

  const saveRename = async (lib: LibrarySummaryDto) => {
    const name = renameValue.trim();
    if (!name) {
      setError('Enter a library name.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = lib.location === 'remote'
        ? await window.mmg.library.rename({ id: lib.id, name })
        : await window.mmg.library.rename({ root: lib.root, name });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setRenamingId(null);
      await reload();
      if (status?.libraryId === lib.id) await refresh();
      flashStatus('Library renamed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const updateLocation = async (root: string) => {
    setBusy(true);
    setError(null);
    try {
      const result = await window.mmg.library.relocate({ from: root });
      if (!result.ok) {
        if (!result.cancelled) setError(result.error);
        return;
      }
      setLibraries(result.libraries);
      await refresh();
      flashStatus('Library location updated. Nothing inside the library was rewritten.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const revealLibrary = async (lib: LibrarySummaryDto) => {
    if (lib.location === 'remote' || !lib.root) {
      flashStatus('Home libraries stay on the home computer — browse them in MCC.', 'warning');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // openAbsolute uses the OS file manager for local folders (not Documents MFE).
      const result = await window.mmg.shell.openAbsolute(lib.root);
      if (!result.ok) setError(result.message ?? 'Could not reveal that folder.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const removeLibrary = async (lib: LibrarySummaryDto) => {
    setBusy(true);
    setError(null);
    try {
      const result = lib.location === 'remote'
        ? await window.mmg.library.delete({ id: lib.id })
        : await window.mmg.library.delete({ root: lib.root, id: lib.id });
      if (!result.ok && result.cancelled) return;
      if (!result.ok) {
        setError(result.error ?? 'Could not remove library.');
        return;
      }
      setRenamingId(null);
      await reload();
      await refresh();
      flashStatus(
        result.mode === 'unlinked'
          ? 'Removed from list. Files on disk were left unchanged.'
          : 'Library folder deleted.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const activeId = status?.libraryId ?? null;
  const hasUnsaved = creating || renamingId != null;

  return (
    <ModalBackdrop
      onClose={onClose}
      allowBackdropDismiss={!hasUnsaved}
      onBlockedDismiss={() => flashStatus(blockedDismissMessage())}
    >
      <div
        className="modal-dialog library-manager-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Library Manager"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="toolbar" style={{ marginBottom: 12 }}>
          <h2 style={{ margin: 0, flex: 1 }}>Library Manager</h2>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Close
          </button>
        </div>

        <p className="page-sub" style={{ marginTop: 0 }}>
          Libraries on this computer stay here. Home-server libraries appear only after Access Manager
          approval and pairing.
          {connectionMessage ? ` ${connectionMessage}` : ''}
        </p>

        <div className="toolbar" style={{ marginBottom: 16 }}>
          <button type="button" className="btn" disabled={busy} onClick={() => void reload()}>
            Refresh
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => void openFolder()}>
            Open library…
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={busy}
            onClick={() => {
              setCreating(true);
              setError(null);
            }}
          >
            Create new library…
          </button>
        </div>

        {creating ? (
          <div className="panel" style={{ marginBottom: 16 }}>
            <label className="form-field">
              <span>Library name</span>
              <input
                autoFocus
                value={newName}
                disabled={busy}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void createLibrary('local');
                }}
                placeholder="e.g. Personal library"
              />
            </label>
            <div className="toolbar" style={{ marginBottom: 0, marginTop: 12 }}>
              <button
                type="button"
                className="btn primary"
                disabled={busy}
                onClick={() => void createLibrary('local')}
              >
                Create on this computer
              </button>
              {paired ? (
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => void createLibrary('server')}
                >
                  Create on home server
                </button>
              ) : null}
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => {
                  setCreating(false);
                  setNewName('');
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : null}

        {error ? (
          <p className="page-sub" style={{ color: 'var(--color-danger, #c44)' }}>
            {error}
          </p>
        ) : null}

        <section>
          <h3 style={{ marginTop: 0 }}>Libraries</h3>
          {libraries.length === 0 ? (
            <div className="empty">No libraries yet. Open a library folder, or create one.</div>
          ) : (
            <table className="table library-manager-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Location</th>
                  <th className="library-manager-actions-col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {libraries.map((lib) => {
                  const active = activeId != null && activeId === lib.id;
                  const renaming = renamingId === lib.id;
                  const unavailable = lib.available === false;
                  const place = lib.location === 'remote' ? (lib.ownerLabel || 'Home server') : 'This computer';
                  return (
                    <tr key={lib.id} className={active ? 'row-active' : undefined}>
                      <td className="library-manager-name">
                        {renaming ? (
                          <input
                            className="library-manager-rename-input"
                            autoFocus
                            value={renameValue}
                            disabled={busy}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void saveRename(lib);
                              if (e.key === 'Escape') setRenamingId(null);
                            }}
                          />
                        ) : (
                          <>
                            {lib.name}
                            {active ? ' · selected' : ''}
                            {unavailable ? ' · unavailable' : ''}
                          </>
                        )}
                      </td>
                      <td className="topbar-meta library-manager-path" title={lib.availabilityMessage || (lib.location === 'remote' ? place : lib.root)}>
                        {place}
                      </td>
                      <td className="library-manager-actions-col">
                        <div className="library-manager-actions">
                          {renaming ? (
                            <>
                              <button
                                type="button"
                                className="btn primary"
                                disabled={busy}
                                onClick={() => void saveRename(lib)}
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                className="btn"
                                disabled={busy}
                                onClick={() => setRenamingId(null)}
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="btn primary"
                                disabled={busy || active}
                                onClick={() => void openLibraryId(lib.id)}
                              >
                                Open
                              </button>
                              {lib.location === 'remote' ? null : (
                                <>
                                  <button
                                    type="button"
                                    className="btn icon"
                                    disabled={busy || !lib.root}
                                    title={lib.root ? `Reveal in Explorer\n${lib.root}` : 'Reveal in Explorer'}
                                    aria-label="Reveal in Explorer"
                                    onClick={() => void revealLibrary(lib)}
                                  >
                                    <FolderOpen size={15} strokeWidth={1.75} aria-hidden />
                                  </button>
                                  <button
                                    type="button"
                                    className="btn icon"
                                    disabled={busy}
                                    title="Update location"
                                    aria-label="Update location"
                                    onClick={() => void updateLocation(lib.root)}
                                  >
                                    <FolderInput size={15} strokeWidth={1.75} aria-hidden />
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                className="btn icon"
                                disabled={busy}
                                title="Rename library"
                                aria-label="Rename library"
                                onClick={() => startRename(lib)}
                              >
                                <Pencil size={15} strokeWidth={1.75} aria-hidden />
                              </button>
                              <button
                                type="button"
                                className="btn icon danger"
                                disabled={busy}
                                title="Remove from list or delete folder"
                                aria-label="Remove library"
                                onClick={() => void removeLibrary(lib)}
                              >
                                <Trash2 size={15} strokeWidth={1.75} aria-hidden />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </ModalBackdrop>
  );
}
