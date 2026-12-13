import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, X, ZoomIn, ZoomOut } from 'lucide-react';
import { ModalBackdrop } from './ModalBackdrop';
import { isSafeHttpUrl } from './chatMedia';

export type ChatMediaLightboxItem = {
  src: string;
  caption?: string;
  subtitle?: string;
  externalUrl?: string;
};

/**
 * Shared full-resolution image lightbox modal for ChatMarkdown inline images
 * and Jarvis inline image attachment thumbnails (Desktop + Phone).
 * Always uses ModalBackdrop (press+release backdrop dismiss) per modal-dismiss-ux.mdc.
 */
export function ChatMediaLightbox({
  item,
  onClose,
  onOpenLink,
}: {
  item: ChatMediaLightboxItem | null;
  onClose: () => void;
  onOpenLink?: (url: string) => void;
}) {
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    setZoomed(false);
  }, [item?.src]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const title = item.caption?.trim() || 'Image preview';
  const externalHref =
    item.externalUrl && isSafeHttpUrl(item.externalUrl) ? item.externalUrl.trim() : undefined;

  const modal = (
    <ModalBackdrop
      onClose={onClose}
      ignoreDismissMs={200}
      className="modal-backdrop chat-lightbox-backdrop"
    >
      <div
        className="modal-dialog chat-lightbox-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid="chat-media-lightbox"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="chat-lightbox-head">
          <div className="chat-lightbox-meta">
            <strong className="chat-lightbox-title" title={title}>
              {title}
            </strong>
            {item.subtitle ? <span className="chat-lightbox-sub">{item.subtitle}</span> : null}
          </div>
          <div className="chat-lightbox-actions">
            <button
              type="button"
              className="kf-icon-btn"
              onClick={() => setZoomed((z) => !z)}
              title={zoomed ? 'Fit to window' : 'Zoom in'}
              aria-label={zoomed ? 'Fit to window' : 'Zoom in'}
              data-testid="chat-media-lightbox-zoom"
            >
              {zoomed ? <ZoomOut size={15} aria-hidden /> : <ZoomIn size={15} aria-hidden />}
            </button>
            {externalHref ? (
              <a
                href={externalHref}
                target="_blank"
                rel="noopener noreferrer"
                className="kf-icon-btn"
                title="Open image externally"
                aria-label="Open image externally"
                data-testid="chat-media-lightbox-external"
                onClick={
                  onOpenLink
                    ? (event) => {
                        event.preventDefault();
                        onOpenLink(externalHref);
                      }
                    : undefined
                }
              >
                <ExternalLink size={15} aria-hidden />
              </a>
            ) : null}
            <button
              type="button"
              className="kf-icon-btn"
              onClick={onClose}
              title="Close preview"
              aria-label="Close preview"
              data-testid="chat-media-lightbox-close"
            >
              <X size={15} aria-hidden />
            </button>
          </div>
        </div>

        <div className={`chat-lightbox-body${zoomed ? ' is-zoomed' : ''}`}>
          <img
            src={item.src}
            alt={title}
            className={`chat-lightbox-img${zoomed ? ' is-zoomed' : ''}`}
            onClick={() => setZoomed((z) => !z)}
            data-testid="chat-media-lightbox-img"
          />
        </div>
      </div>
    </ModalBackdrop>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modal, document.body);
  }
  return modal;
}
