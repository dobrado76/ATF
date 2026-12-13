import { useEffect, useState } from 'react';
import { CloudUpload, Copy, Download, FolderOpen, Image, ImagePlus, LayoutGrid, List, Plus, RefreshCw, Trash2, Upload } from 'lucide-react';
import type { JournalMediaItemDto, JournalViewState } from '../../../shared/contracts';
import { flashStatus } from '../../state/statusBar';
import { MediaAddDialog } from './MediaAddDialog';

const MEDIA_PAGE_SIZES = [10, 25, 50] as const;

export function MediaLibrary({
  view,
  setView,
  items,
  busy,
  message,
  onRefresh,
  onUpload,
  onImportSource,
  onPush,
  onPushAll,
  onDelete,
  onDownload,
  onOpenFolder,
  onInsert,
  onCover,
}: {
  view: JournalViewState;
  setView(next: JournalViewState): void;
  items: JournalMediaItemDto[];
  busy: boolean;
  message?: string;
  onRefresh(): void;
  onUpload(file: File): void | Promise<void>;
  onImportSource(source: string): Promise<boolean> | boolean;
  onPush(item: JournalMediaItemDto): void;
  onPushAll(): void;
  onDelete(item: JournalMediaItemDto): void;
  onDownload(item: JournalMediaItemDto): void;
  onOpenFolder(): void;
  onInsert?(item: JournalMediaItemDto): void;
  onCover?(item: JournalMediaItemDto): void;
}) {
  const pending = items.filter((item) => item.syncState !== 'synced').length;
  const pageSize = MEDIA_PAGE_SIZES.includes(view.mediaPageSize) ? view.mediaPageSize : 25;
  const [page, setPage] = useState(1);
  const [addOpen, setAddOpen] = useState(false);
  useEffect(() => {
    setPage(1);
  }, [items.length, pageSize, view.mediaView]);
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageStart = items.length === 0 ? 0 : (currentPage - 1) * pageSize;
  const pageItems = items.slice(pageStart, pageStart + pageSize);
  return (
    <section
      className="panel journal-media"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        const file = event.dataTransfer.files?.[0];
        if (file) {
          event.preventDefault();
          onUpload(file);
        }
      }}
    >
      <div className="toolbar">
        <button
          type="button"
          className={`btn icon${view.mediaView === 'grid' ? ' primary' : ''}`}
          title="Thumbnails"
          aria-label="Thumbnails"
          aria-pressed={view.mediaView === 'grid'}
          onClick={() => setView({ ...view, mediaView: 'grid' })}
        >
          <LayoutGrid size={15} strokeWidth={1.75} aria-hidden />
        </button>
        <button
          type="button"
          className={`btn icon${view.mediaView === 'list' ? ' primary' : ''}`}
          title="List"
          aria-label="List"
          aria-pressed={view.mediaView === 'list'}
          onClick={() => setView({ ...view, mediaView: 'list' })}
        >
          <List size={15} strokeWidth={1.75} aria-hidden />
        </button>
        <button
          type="button"
          className="btn icon"
          title="Add image"
          aria-label="Add image"
          disabled={busy}
          onClick={() => setAddOpen(true)}
        >
          <Plus size={15} strokeWidth={1.75} aria-hidden />
        </button>
        <label className="btn icon" title="Upload file" aria-label="Upload file">
          <Upload size={15} strokeWidth={1.75} aria-hidden />
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void onUpload(file);
              event.target.value = '';
            }}
          />
        </label>
        <button
          type="button"
          className={`btn icon${busy ? ' is-busy' : ''}`}
          title="Compare with the server and copy images that are not in this folder yet"
          aria-label="Compare with the server and copy images that are not in this folder yet"
          disabled={busy}
          onClick={onRefresh}
        >
          <RefreshCw size={15} strokeWidth={1.75} aria-hidden />
        </button>
        <button
          type="button"
          className="btn icon"
          title={pending > 0 ? `Push ${pending} local image${pending === 1 ? '' : 's'} to the server` : 'Every local image is already on the server'}
          aria-label="Push local images to the server"
          disabled={busy || pending === 0}
          onClick={onPushAll}
        >
          <CloudUpload size={15} strokeWidth={1.75} aria-hidden />
        </button>
        <button type="button" className="btn icon" title="Open the media folder" aria-label="Open the media folder" onClick={onOpenFolder}>
          <FolderOpen size={15} strokeWidth={1.75} aria-hidden />
        </button>
        {pending > 0 ? <span className="badge warning">{pending} to push</span> : null}
      </div>
      {message ? <p className="page-sub">{message}</p> : null}
      {items.length === 0 ? (
        <div className="empty">No images in this blog's media folder yet. Refresh copies the server library into the folder, or drop an image here.</div>
      ) : (
        <>
          <div className={view.mediaView === 'grid' ? 'journal-media-grid' : 'journal-media-list'}>
            {pageItems.map((item) => {
              const canUse = Boolean(item.publicUrl);
              const label = item.syncState === 'modified' ? 'Locally edited image' : item.syncState === 'local_only' ? 'New local image' : 'Image';
              return (
                <article key={item.localName || item.previewUrl} className="journal-media-card" aria-label={label}>
                  <div className="journal-media-frame">
                    <img src={item.previewUrl || item.publicUrl} alt="" />
                    {item.syncState === 'local_only' ? <span className="badge warning journal-media-flag">New</span> : null}
                    {item.syncState === 'modified' ? <span className="badge warning journal-media-flag">Changed</span> : null}
                  </div>
                  <div className="toolbar">
                    {onInsert ? (
                      <button type="button" className="btn icon" title={canUse ? 'Insert' : 'Push this image before inserting it'} aria-label="Insert" disabled={!canUse} onClick={() => onInsert(item)}>
                        <ImagePlus size={15} strokeWidth={1.75} aria-hidden />
                      </button>
                    ) : null}
                    {onCover ? (
                      <button type="button" className="btn icon" title={canUse ? 'Use as cover' : 'Push this image before using it as the cover'} aria-label="Use as cover" disabled={!canUse} onClick={() => onCover(item)}>
                        <Image size={15} strokeWidth={1.75} aria-hidden />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="btn icon"
                      title={canUse ? 'Copy URL' : 'Push this image before copying its URL'}
                      aria-label="Copy URL"
                      disabled={!canUse}
                      onClick={() => void navigator.clipboard.writeText(item.publicUrl).then(() => flashStatus('Image URL copied.', 'success'))}
                    >
                      <Copy size={15} strokeWidth={1.75} aria-hidden />
                    </button>
                    <button type="button" className="btn icon" title="Download" aria-label="Download" onClick={() => void onDownload(item)}>
                      <Download size={15} strokeWidth={1.75} aria-hidden />
                    </button>
                    {item.syncState !== 'synced' ? (
                      <button type="button" className="btn icon" title="Push to the server" aria-label="Push to the server" disabled={busy} onClick={() => onPush(item)}>
                        <CloudUpload size={15} strokeWidth={1.75} aria-hidden />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="btn icon danger journal-media-delete"
                      title="Delete"
                      aria-label="Delete"
                      onClick={() => {
                        if (window.confirm('Delete this image? Deletion is refused while any article still references it.')) void onDelete(item);
                      }}
                    >
                      <Trash2 size={15} strokeWidth={1.75} aria-hidden />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
          <div className="journal-pagination">
            <span className="journal-page-range">
              {pageStart + 1}–{pageStart + pageItems.length} of {items.length}
            </span>
            <div className="journal-page-buttons">
              <button type="button" className="btn" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>
                Previous
              </button>
              {pageWindow(currentPage, pageCount).map((item, index) => item === 'gap' ? (
                <span key={`gap-${index}`} className="journal-page-gap" aria-hidden>…</span>
              ) : (
                <button
                  key={item}
                  type="button"
                  className={`btn${item === currentPage ? ' primary' : ''}`}
                  aria-current={item === currentPage ? 'page' : undefined}
                  onClick={() => setPage(item)}
                >
                  {item}
                </button>
              ))}
              <button type="button" className="btn" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>
                Next
              </button>
            </div>
            <label className="journal-page-size">
              <select
                aria-label="Images per page"
                value={pageSize}
                onChange={(event) => setView({ ...view, mediaPageSize: mediaPageSizeOf(Number(event.target.value)) })}
              >
                {MEDIA_PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
              </select>
              per page
            </label>
          </div>
        </>
      )}
      {addOpen ? (
        <MediaAddDialog
          busy={busy}
          onClose={() => setAddOpen(false)}
          onUploadFile={async (file) => {
            await onUpload(file);
            return true;
          }}
          onImportSource={onImportSource}
        />
      ) : null}
    </section>
  );
}

function mediaPageSizeOf(value: number): (typeof MEDIA_PAGE_SIZES)[number] {
  return MEDIA_PAGE_SIZES.includes(value as (typeof MEDIA_PAGE_SIZES)[number]) ? value as (typeof MEDIA_PAGE_SIZES)[number] : 25;
}

function pageWindow(current: number, count: number): Array<number | 'gap'> {
  if (count <= 7) return Array.from({ length: count }, (_, index) => index + 1);
  const wanted = [1, count, current - 1, current, current + 1].filter((page) => page >= 1 && page <= count);
  const pages = [...new Set(wanted)].sort((a, b) => a - b);
  const window: Array<number | 'gap'> = [];
  for (const page of pages) {
    const previous = window[window.length - 1];
    if (typeof previous === 'number' && page - previous > 1) window.push('gap');
    window.push(page);
  }
  return window;
}
