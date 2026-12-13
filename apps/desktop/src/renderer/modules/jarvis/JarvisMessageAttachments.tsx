import { useState } from 'react';
import { Paperclip } from 'lucide-react';
import { ChatMediaLightbox, type ChatMediaLightboxItem } from '../../components/ChatMediaLightbox';
import {
  formatAttachmentSize,
  resolveAttachmentPreviewUrl,
  type JarvisAttachmentPreviewItem,
} from './jarvisAttachments';

/**
 * Shared inline attachment strip for Jarvis user messages (Desktop + Phone).
 * Image attachments with a safe `previewDataUrl` / `dataUrl` render a clickable
 * thumbnail (opening the shared ModalBackdrop lightbox) alongside the filename/size badge.
 */
export function JarvisMessageAttachments({
  messageId,
  attachments,
}: {
  messageId: string;
  attachments: readonly JarvisAttachmentPreviewItem[];
}) {
  const [lightboxItem, setLightboxItem] = useState<ChatMediaLightboxItem | null>(null);

  if (!attachments || attachments.length === 0) return null;

  return (
    <>
      <div className="jarvis-msg-attachments" data-testid="jarvis-msg-attachments">
        {attachments.map((att, idx) => {
          const previewUrl = resolveAttachmentPreviewUrl(att);
          const sizeLabel =
            typeof att.sizeBytes === 'number' && att.sizeBytes > 0
              ? formatAttachmentSize(att.sizeBytes)
              : '';
          const subtitle = [att.mimeType, sizeLabel].filter(Boolean).join(' · ') || undefined;

          if (previewUrl) {
            return (
              <div
                key={`${messageId}-att-${idx}`}
                className="jarvis-msg-attachment-thumb-card"
                data-testid="jarvis-msg-attachment-thumb"
              >
                <button
                  type="button"
                  className="jarvis-msg-attachment-thumb-btn"
                  onClick={() =>
                    setLightboxItem({
                      src: previewUrl,
                      caption: att.name,
                      subtitle,
                    })
                  }
                  title={`View ${att.name}`}
                  aria-label={`View attached image ${att.name}`}
                >
                  <img
                    src={previewUrl}
                    alt={att.name}
                    loading="lazy"
                    className="jarvis-msg-attachment-thumb-img"
                  />
                </button>
                <span className="jarvis-msg-attachment-badge">
                  <Paperclip size={11} aria-hidden />
                  <span className="jarvis-msg-attachment-name" title={att.name}>
                    {att.name}
                  </span>
                  {sizeLabel ? <span>({sizeLabel})</span> : null}
                </span>
              </div>
            );
          }

          return (
            <span key={`${messageId}-att-${idx}`} className="jarvis-msg-attachment-badge">
              <Paperclip size={11} aria-hidden />
              <span className="jarvis-msg-attachment-name" title={att.name}>
                {att.name}
              </span>
              {sizeLabel ? <span>({sizeLabel})</span> : null}
            </span>
          );
        })}
      </div>
      <ChatMediaLightbox item={lightboxItem} onClose={() => setLightboxItem(null)} />
    </>
  );
}
