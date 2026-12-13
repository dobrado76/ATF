import { useEffect, useState } from 'react';
import { ExternalLink, FileText, X, ZoomIn, ZoomOut } from 'lucide-react';
import { ModalBackdrop } from '../../components/ModalBackdrop';

export type ChatAttachmentPreviewData = {
  ok: boolean;
  attachmentId?: string;
  name?: string;
  mimeType?: string;
  isImage?: boolean;
  byteSize?: number;
  dataUrl?: string;
  message?: string;
};

export type LightboxAttachmentItem = {
  id: string;
  name?: string;
  kind?: string;
  at?: string;
  byteSize?: number;
};

const previewCache = new Map<string, Promise<ChatAttachmentPreviewData>>();

export function clearChatAttachmentPreviewCache(): void {
  previewCache.clear();
}

export function fetchChatAttachmentPreview(attachmentId: string): Promise<ChatAttachmentPreviewData> {
  const key = attachmentId.trim();
  if (!key) return Promise.resolve({ ok: false, message: 'Attachment id is missing.' });
  const existing = previewCache.get(key);
  if (existing) return existing;
  const readFn = window.mmg?.workforce?.chatAttachmentsReadPreview;
  if (!readFn) {
    return Promise.resolve({ ok: false, message: 'Attachment preview is not available.' });
  }
  const promise = readFn({ attachmentId: key })
    .then((res) => {
      if (!res?.ok) previewCache.delete(key);
      return res ?? { ok: false, message: 'Attachment preview unavailable.' };
    })
    .catch((err: unknown) => {
      previewCache.delete(key);
      return { ok: false, message: err instanceof Error ? err.message : 'Failed to load attachment preview.' };
    });
  previewCache.set(key, promise);
  return promise;
}

export function useChatAttachmentPreview(
  attachmentId: string | null | undefined,
  enabled = true,
): ChatAttachmentPreviewData | null {
  const [data, setData] = useState<ChatAttachmentPreviewData | null>(null);

  useEffect(() => {
    if (!enabled || !attachmentId) {
      setData(null);
      return;
    }
    let cancelled = false;
    void fetchChatAttachmentPreview(attachmentId).then((res) => {
      if (!cancelled) setData(res);
    });
    return () => {
      cancelled = true;
    };
  }, [attachmentId, enabled]);

  return data;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatTimestamp(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ChatAttachmentLightbox({
  item,
  onClose,
  onOpenExternal,
  isPhone = false,
}: {
  item: LightboxAttachmentItem | null;
  onClose: () => void;
  onOpenExternal?: (attachmentId: string) => void;
  isPhone?: boolean;
}) {
  const [zoomed, setZoomed] = useState(false);
  const preview = useChatAttachmentPreview(item?.id, Boolean(item));

  useEffect(() => {
    setZoomed(false);
  }, [item?.id]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const displayName = preview?.name || item.name || item.id;
  const sizeLabel = formatBytes(preview?.byteSize ?? item.byteSize);
  const timeLabel = formatTimestamp(item.at);
  const canOpenExternal = !isPhone && Boolean(onOpenExternal);

  return (
    <ModalBackdrop onClose={onClose} ignoreDismissMs={200} className="modal-backdrop chat-lightbox-backdrop">
      <div
        className="modal-dialog chat-lightbox-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={`Attachment preview: ${displayName}`}
        data-testid="chat-attachment-lightbox"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="chat-lightbox-head">
          <div className="chat-lightbox-meta">
            <strong className="chat-lightbox-title" title={displayName}>{displayName}</strong>
            <span className="chat-lightbox-sub">
              {[timeLabel, sizeLabel, preview?.mimeType].filter(Boolean).join(' · ')}
            </span>
          </div>
          <div className="chat-lightbox-actions">
            {preview?.ok && preview.isImage && preview.dataUrl ? (
              <button
                type="button"
                className="kf-icon-btn"
                onClick={() => setZoomed((z) => !z)}
                title={zoomed ? 'Fit to window' : 'Zoom in'}
                aria-label={zoomed ? 'Fit to window' : 'Zoom in'}
                data-testid="chat-lightbox-zoom"
              >
                {zoomed ? <ZoomOut size={15} aria-hidden /> : <ZoomIn size={15} aria-hidden />}
              </button>
            ) : null}
            {canOpenExternal ? (
              <button
                type="button"
                className="kf-icon-btn"
                onClick={() => onOpenExternal?.(item.id)}
                title="Open in system viewer"
                aria-label="Open in system viewer"
                data-testid="chat-lightbox-open-external"
              >
                <ExternalLink size={15} aria-hidden />
              </button>
            ) : null}
            <button
              type="button"
              className="kf-icon-btn"
              onClick={onClose}
              title="Close preview"
              aria-label="Close preview"
              data-testid="chat-lightbox-close"
            >
              <X size={15} aria-hidden />
            </button>
          </div>
        </div>

        <div className={`chat-lightbox-body${zoomed ? ' is-zoomed' : ''}`}>
          {!preview ? (
            <div className="chat-lightbox-empty">Loading preview…</div>
          ) : !preview.ok ? (
            <div className="chat-lightbox-empty" data-testid="chat-lightbox-error">
              {preview.message ?? 'This attachment is no longer available.'}
            </div>
          ) : preview.isImage && preview.dataUrl ? (
            <img
              src={preview.dataUrl}
              alt={displayName}
              className={`chat-lightbox-img${zoomed ? ' is-zoomed' : ''}`}
              onClick={() => setZoomed((z) => !z)}
              data-testid="chat-lightbox-image"
            />
          ) : (
            <div className="chat-lightbox-file" data-testid="chat-lightbox-file-meta">
              <FileText size={32} aria-hidden />
              <strong>{displayName}</strong>
              <span className="chat-lightbox-sub">
                {[preview.mimeType, sizeLabel].filter(Boolean).join(' · ') || 'Binary file'}
              </span>
              {canOpenExternal ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onOpenExternal?.(item.id)}
                >
                  <ExternalLink size={14} aria-hidden /> Open in system viewer
                </button>
              ) : (
                <span className="chat-lightbox-sub">Open non-image files on the home computer.</span>
              )}
            </div>
          )}
        </div>
      </div>
    </ModalBackdrop>
  );
}
