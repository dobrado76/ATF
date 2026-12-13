import type { JournalMediaItemDto } from '../../../shared/contracts';
import { ModalBackdrop } from '../../components/ModalBackdrop';

export function MediaPickerDialog({
  items,
  busy,
  message,
  onClose,
  onSelect,
  onRefresh,
}: {
  items: JournalMediaItemDto[];
  busy?: boolean;
  message?: string;
  onClose(): void;
  onSelect(item: JournalMediaItemDto): void;
  onRefresh?(): void;
}) {
  return (
    <ModalBackdrop onClose={onClose}>
      <div className="modal-dialog journal-media-picker" role="dialog" aria-modal="true" aria-label="Media library" onClick={(event) => event.stopPropagation()}>
        <h3>Media library</h3>
        <div className="toolbar">
          {onRefresh ? (
            <button type="button" className="btn" disabled={busy} onClick={onRefresh}>Refresh</button>
          ) : null}
        </div>
        {message ? <p className="page-sub">{message}</p> : null}
        {items.length === 0 ? (
          <p className="empty">No images in this blog's media folder yet. Refresh copies the server library into the folder.</p>
        ) : (
          <div className="journal-media-picker-grid">
            {items.map((item) => {
              const canUse = Boolean(item.publicUrl);
              return (
                <button
                  key={item.localName || item.previewUrl}
                  type="button"
                  className="journal-media-picker-card"
                  disabled={!canUse || busy}
                  title={canUse ? 'Select this image' : 'Push this image before selecting it'}
                  aria-label={canUse ? 'Select this image' : 'Push this image before selecting it'}
                  onClick={() => onSelect(item)}
                >
                  <img src={item.previewUrl || item.publicUrl} alt="" />
                </button>
              );
            })}
          </div>
        )}
        <div className="toolbar">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </ModalBackdrop>
  );
}
