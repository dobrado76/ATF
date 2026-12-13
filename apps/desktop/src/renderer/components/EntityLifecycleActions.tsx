import { useState, type ReactNode } from 'react';
import { Archive, Pencil, Trash2 } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { hasMmg } from '../mmg/api';
import { flashStatus } from '../state/statusBar';

type Props = {
  id: string;
  /** When set, Edit navigates here instead of calling onEdit. */
  editTo?: string;
  onEdit?: () => void;
  onDone: () => void;
  /** Called immediately after a successful delete so callers can remove the row without flicker. */
  onRemoved?: (id: string) => void;
  /** Soft-hide via status=archived (stays in library). */
  canArchive?: boolean;
  compact?: boolean;
  /** Rendered between Edit and Archive (e.g. LSM / external folder). */
  afterEdit?: ReactNode;
};

/**
 * Pair every Create with Edit / Archive / Delete.
 * Archive = status archived (filterable). Delete = move to .trash/.
 */
export function EntityLifecycleActions({
  id,
  editTo,
  onEdit,
  onDone,
  onRemoved,
  canArchive = true,
  compact = false,
  afterEdit,
}: Props) {
  const navigate = useNavigate();
  const location = useLocation();
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    if (!hasMmg()) return;
    setBusy(true);
    try {
      await fn();
      onDone();
    } catch (e) {
      flashStatus(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  const handleEdit = () => {
    if (!editTo) {
      onEdit?.();
      return;
    }
    // Remember the page that opened Edit so Save, Close, and Cancel can return there.
    const editReturnTo = `${location.pathname}${location.search}`;
    navigate(editTo, { state: { editReturnTo } });
  };

  const handleArchive = () =>
    void run(async () => {
      const detail = await window.mmg.entities.get(id);
      if (!detail) throw new Error('Not found');
      const res = await window.mmg.entities.save({
        id,
        record: { ...detail.record, status: 'archived' },
        expectedRevision: detail.revision,
      });
      if (!res.ok) throw new Error(res.message ?? 'Archive failed');
    });

  const handleDelete = () => {
    if (!window.confirm('Delete this record? It will be moved to the library trash (recoverable).')) {
      return;
    }
    void run(async () => {
      const res = await window.mmg.entities.remove(id, 'delete');
      if (!res.ok) throw new Error(res.message ?? 'Delete failed');
      onRemoved?.(id);
    });
  };

  return (
    <div
      className="toolbar icon-action-group"
      style={{ marginBottom: 0, gap: compact ? 4 : 6, flexWrap: 'nowrap' }}
    >
      {editTo || onEdit ? (
        <button
          type="button"
          className="btn icon"
          disabled={busy}
          onClick={handleEdit}
          title="Edit"
          aria-label="Edit"
        >
          <Pencil size={15} strokeWidth={1.75} aria-hidden />
        </button>
      ) : null}
      {afterEdit}
      {canArchive ? (
        <button
          type="button"
          className="btn icon"
          disabled={busy}
          onClick={handleArchive}
          title="Archive"
          aria-label="Archive"
        >
          <Archive size={15} strokeWidth={1.75} aria-hidden />
        </button>
      ) : null}
      <button
        type="button"
        className="btn icon danger"
        disabled={busy}
        onClick={handleDelete}
        title="Delete"
        aria-label="Delete"
      >
        <Trash2 size={15} strokeWidth={1.75} aria-hidden />
      </button>
    </div>
  );
}
