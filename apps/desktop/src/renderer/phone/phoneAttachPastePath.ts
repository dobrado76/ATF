/**
 * Phone Attach + Paste screenshot contracts (after home restart + phone hard-refresh).
 *
 * 1. Attach photo → gallery/file picker → dataUrl → stageClipboard on home → chip.
 * 2. Paste screenshot → clipboard image → same stageClipboard path (no gallery save first).
 * 3. Send with attachmentIds → Cosner owner prompt includes the attachment manifest.
 */

import { formatOwnerPromptWithAttachments, type ChatAttachment } from '@mmg/domain/chatAttachments/prompt';
import { IPC } from '../../shared/contracts';

/** Phone never stages home disk paths; Attach/Paste both use clipboard/dataUrl staging. */
export const PHONE_ATTACH_STAGE_CHANNEL = IPC.workforceChatAttachmentsStageClipboard;

export const PHONE_ATTACH_DRAFT_CHANNEL = IPC.workforceChatAttachmentsGetDraft;

/** Disk-path staging stays desktop-only — phone must not hit this for Attach. */
export const PHONE_ATTACH_REFUSED_PATH_CHANNEL = IPC.workforceChatAttachmentsStagePaths;

/** Clipboard / dataUrl staging never requires the user to save a gallery file first. */
export function phonePasteSkipsGallerySave(): true {
  return true;
}

/** Build the owner prompt Cosner receives when the phone sends with attachments. */
export function ownerPromptWithAttachments(text: string, attachments: ChatAttachment[]): string {
  return formatOwnerPromptWithAttachments(text, attachments);
}

/** Generic phone refusals must not be treated as a home-restart Attach failure. */
export function isGenericPhoneRefusal(message: string): boolean {
  return /not available on the phone/i.test(message)
    && !/not available through library access|stale home main process|orange Restart|Phone Attach needs a/i.test(message);
}
