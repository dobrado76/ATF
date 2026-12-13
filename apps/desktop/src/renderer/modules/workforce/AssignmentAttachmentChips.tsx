import { Paperclip } from 'lucide-react';
import { useChatAttachmentPreview } from './ChatAttachmentLightbox';
import { isImageAttachmentChip } from './ChatAttachmentTray';

export type AssignmentAttachment = {
  id: string;
  name: string;
  kind: string;
  byteSize?: number;
};

function AssignmentAttachmentChipItem({
  item,
  onOpen,
}: {
  item: AssignmentAttachment;
  onOpen: (item: AssignmentAttachment, isImage: boolean) => void;
}) {
  const isImage = isImageAttachmentChip(item);
  const preview = useChatAttachmentPreview(item.id, isImage);
  const thumbUrl = preview?.ok && preview.isImage ? preview.dataUrl : undefined;
  const displayName = (preview?.ok && preview.name) || item.name || item.id;

  return (
    <button
      type="button"
      className="workforce-assignment-attachment-btn"
      title={isImage ? `Preview ${displayName}` : `Open ${displayName}`}
      aria-label={isImage ? `Preview ${displayName}` : `Open ${displayName}`}
      data-testid={`workforce-assignment-attachment-${item.id}`}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onOpen(
          {
            id: item.id,
            name: displayName,
            kind: item.kind,
            byteSize: preview?.byteSize ?? item.byteSize,
          },
          isImage || Boolean(preview?.ok && preview.isImage),
        );
      }}
    >
      {thumbUrl ? (
        <img
          src={thumbUrl}
          alt={displayName}
          className="workforce-msg-attachment-thumb"
          data-testid={`workforce-assignment-attachment-thumb-${item.id}`}
        />
      ) : (
        <Paperclip size={11} aria-hidden="true" />
      )}
      <span className="workforce-attach-name">{displayName}</span>
    </button>
  );
}

/**
 * Clickable attachment chips for Workforce → Assignments rows.
 * Images open the shared ChatAttachmentLightbox; non-images use the preview/open API via the caller.
 */
export function AssignmentAttachmentChips({
  taskId,
  attachments,
  onOpen,
}: {
  taskId: string;
  attachments: AssignmentAttachment[];
  onOpen: (item: AssignmentAttachment, isImage: boolean) => void;
}) {
  if (!attachments.length) return null;
  return (
    <span
      className="workforce-assignment-attachments"
      data-testid={`workforce-assignment-attachments-${taskId}`}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      role="group"
      aria-label="Assignment attachments"
    >
      {attachments.map((item) => (
        <AssignmentAttachmentChipItem key={item.id} item={item} onOpen={onOpen} />
      ))}
    </span>
  );
}
