import type { ChatAttachment } from './types.js';

export type { ChatAttachment } from './types.js';

/**
 * Browser-safe attachment prompt helpers.
 * Keep this module free of Node imports. The renderer loads it directly;
 * the `@mmg/domain` barrel also re-exports Node-only modules and cannot
 * be imported from client code.
 */

/** Prompt block for model context — paths + labels; never pretend vision happened. */
export function formatAttachmentManifestForPrompt(attachments: ChatAttachment[]): string {
  if (!attachments.length) return '';
  const lines = attachments.map((item, index) => {
    const n = index + 1;
    const pathHint =
      item.stagedPath
      ?? (item.libraryRelativePath ? `library:${item.libraryRelativePath}` : undefined)
      ?? item.mediaAssetId
      ?? item.screenshotAssetId
      ?? item.documentId
      ?? '(reference only)';
    const size = item.byteSize != null ? ` · ${item.byteSize} bytes` : '';
    return `${n}. [${item.kind}] ${item.name}${size} — ${pathHint} (${item.prepStatus})`;
  });
  return [
    'Attachments (inspect authorised paths when available; do not invent contents you cannot read):',
    ...lines,
  ].join('\n');
}

/** Owner → Cosner prompt body used by converse/say (text + optional attachment manifest). */
export function formatOwnerPromptWithAttachments(text: string, attachments: ChatAttachment[]): string {
  const manifest = formatAttachmentManifestForPrompt(attachments);
  return manifest
    ? `The owner says:\n${text}\n\n${manifest}`
    : `The owner says:\n${text}`;
}

/** Stable chat-attachment draft conversation id for Verify / Review Suggest staging. */
export function reviewDraftConversationId(taskId: string): string {
  return `review:${String(taskId ?? '').trim()}`;
}

/**
 * Owner revision feedback for the GitHub Copilot engineer session.
 * Includes readable staged / library paths so the agent can open screenshots.
 */
export function formatRevisionFeedbackWithAttachments(comment: string, attachments: ChatAttachment[]): string {
  const body = String(comment ?? '').trim();
  const manifest = formatAttachmentManifestForPrompt(attachments);
  const head = 'The owner reviewed your work and asks for these changes:';
  if (body && manifest) return `${head}\n${body}\n\n${manifest}`;
  if (body) return `${head}\n${body}`;
  if (manifest) return `${head}\n(See attachments.)\n\n${manifest}`;
  return `${head}\n`;
}

/** Mid-assignment Softeng chat → follow-up body (text and/or attachment manifest). */
export function formatFollowUpFeedbackWithAttachments(text: string, attachments: ChatAttachment[]): string {
  const body = String(text ?? '').trim();
  const manifest = formatAttachmentManifestForPrompt(attachments);
  const payload = [body, manifest].filter(Boolean).join('\n\n');
  return payload
    ? `Follow-up from the owner. Do this as well, then finish:\n${payload}`
    : 'Follow-up from the owner. Do this as well, then finish:';
}
