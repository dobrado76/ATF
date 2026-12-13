import { ClipboardPaste, Paperclip, X } from 'lucide-react';
import { useChatAttachmentPreview } from './ChatAttachmentLightbox';

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif)$/i;

export function isImageAttachmentChip(item: { kind?: string; name?: string }): boolean {
  if (item.kind === 'image') return true;
  if (item.name && IMAGE_EXT_RE.test(item.name)) return true;
  return false;
}

export type ChatAttachmentChip = {
  id: string;
  name: string;
  kind: string;
  byteSize?: number;
  prepStatus?: string;
  suggestions?: string[];
};

type Props = {
  attachments: ChatAttachmentChip[];
  summaryLabel?: string;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onRemove: (id: string) => void;
  onPreview: (id: string) => void;
  onAttachFiles: () => void;
  /** Phone / browser: paste a copied screenshot without saving a file first. */
  onPasteImage?: () => void;
  /**
   * Attach/Paste live in the composer head (icon-only). Tray only shows chips.
   * Empty drafts render nothing so Ask + icons stay on one line.
   */
  actionsExternal?: boolean;
  suggestion?: string | null;
};

function kindGlyph(kind: string): string {
  switch (kind) {
    case 'image': return 'IMG';
    case 'video': return 'VID';
    case 'audio': return 'AUD';
    case 'pdf': return 'PDF';
    case 'code': return '<>';
    case 'folder': return 'DIR';
    case 'archive': return 'ZIP';
    case 'document': return 'DOC';
    default: return 'FILE';
  }
}

function AttachActions({
  onAttachFiles,
  onPasteImage,
  addLabel,
}: {
  onAttachFiles: () => void;
  onPasteImage?: () => void;
  addLabel: string;
}) {
  return (
    <>
      <button type="button" className="btn workforce-attach-add" onClick={onAttachFiles} title="Attach files or a folder" data-testid="workforce-attach-files">
        <Paperclip size={14} aria-hidden />
        {addLabel}
      </button>
      {onPasteImage ? (
        <button
          type="button"
          className="btn workforce-attach-add"
          onClick={onPasteImage}
          title="Paste a screenshot or image from the clipboard"
          data-testid="workforce-attach-paste"
        >
          <ClipboardPaste size={14} aria-hidden />
          Paste
        </button>
      ) : null}
    </>
  );
}

export function ChatAttachmentTray({
  attachments,
  summaryLabel,
  collapsed,
  onToggleCollapsed,
  onRemove,
  onPreview,
  onAttachFiles,
  onPasteImage,
  actionsExternal = false,
  suggestion,
}: Props) {
  if (!attachments.length) {
    if (actionsExternal) return null;
    return (
      <div className="workforce-attach-bar">
        <AttachActions onAttachFiles={onAttachFiles} onPasteImage={onPasteImage} addLabel="Attach" />
      </div>
    );
  }

  return (
    <div className="workforce-attach-tray" data-testid="workforce-attach-tray">
      <div className="workforce-attach-tray-head">
        <button type="button" className="btn" onClick={onToggleCollapsed} aria-expanded={!collapsed}>
          {summaryLabel ?? `${attachments.length} attachments`}
          <span className="page-sub">{collapsed ? ' · expand' : ' · collapse'}</span>
        </button>
        {actionsExternal ? null : (
          <AttachActions onAttachFiles={onAttachFiles} onPasteImage={onPasteImage} addLabel="Add" />
        )}
      </div>
      {!collapsed ? (
        <ul className="workforce-attach-chips">
          {attachments.map((item) => (
            <li key={item.id} className="workforce-attach-chip">
              <button type="button" className="workforce-attach-chip-main" onClick={() => onPreview(item.id)} title="Open preview">
                <span className="workforce-attach-kind" aria-hidden>{kindGlyph(item.kind)}</span>
                <span className="workforce-attach-name">{item.name}</span>
                {item.prepStatus && item.prepStatus !== 'ready' ? (
                  <span className="page-sub">{item.prepStatus}</span>
                ) : null}
              </button>
              <button type="button" className="workforce-attach-remove" aria-label={`Remove ${item.name}`} onClick={() => onRemove(item.id)}>
                <X size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {suggestion ? <p className="workforce-attach-suggestion page-sub">{suggestion}</p> : null}
    </div>
  );
}

function MessageAttachmentChipItem({
  item,
  onOpenAttachment,
}: {
  item: ChatAttachmentChip;
  onOpenAttachment?: (item: ChatAttachmentChip) => void;
}) {
  const isImage = isImageAttachmentChip(item);
  const preview = useChatAttachmentPreview(item.id, isImage);
  const thumbUrl = preview?.ok && preview.isImage ? preview.dataUrl : undefined;

  if (!onOpenAttachment) {
    return (
      <li className="workforce-msg-attachment">
        {thumbUrl ? (
          <img src={thumbUrl} alt={item.name} className="workforce-msg-attachment-thumb" />
        ) : (
          <span className="workforce-attach-kind" aria-hidden>{kindGlyph(item.kind)}</span>
        )}
        <span>{item.name}</span>
      </li>
    );
  }

  return (
    <li className="workforce-msg-attachment is-clickable">
      <button
        type="button"
        className="workforce-msg-attachment-btn"
        onClick={() => onOpenAttachment(item)}
        title={isImage ? `Preview ${item.name}` : `Open ${item.name}`}
        data-testid={`workforce-msg-attachment-${item.id}`}
      >
        {thumbUrl ? (
          <img
            src={thumbUrl}
            alt={item.name}
            className="workforce-msg-attachment-thumb"
            data-testid={`workforce-msg-attachment-thumb-${item.id}`}
          />
        ) : (
          <span className="workforce-attach-kind" aria-hidden>{kindGlyph(item.kind)}</span>
        )}
        <span className="workforce-attach-name">{item.name}</span>
      </button>
    </li>
  );
}

export function MessageAttachmentChips({
  attachments,
  onOpenAttachment,
}: {
  attachments: ChatAttachmentChip[];
  onOpenAttachment?: (item: ChatAttachmentChip) => void;
}) {
  if (!attachments.length) return null;
  return (
    <ul className="workforce-msg-attachments" aria-label="Attachments">
      {attachments.map((item) => (
        <MessageAttachmentChipItem
          key={item.id}
          item={item}
          onOpenAttachment={onOpenAttachment}
        />
      ))}
    </ul>
  );
}
