import type { ChatAttachmentChip } from './ChatAttachmentTray';

export function filterClaimedComposerAttachments(
  attachments: ChatAttachmentChip[] | null | undefined,
  claimedIds: ReadonlySet<string>,
): ChatAttachmentChip[] {
  if (!Array.isArray(attachments) || attachments.length === 0) return [];
  return attachments.filter((item) => item && !claimedIds.has(item.id));
}

