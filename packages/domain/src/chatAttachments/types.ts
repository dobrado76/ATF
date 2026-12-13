/** Shared chat attachment model for Workforce (and future surfaces). */

export type ChatAttachmentSourceKind =
  | 'external_file'
  | 'library_file'
  | 'document'
  | 'media_asset'
  | 'screenshot'
  | 'folder'
  | 'clipboard_image'
  | 'url'
  | 'generated';

export type ChatAttachmentKind =
  | 'image'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'document'
  | 'code'
  | 'archive'
  | 'folder'
  | 'text'
  | 'other';

export type ChatAttachmentPrepStatus =
  | 'attached'
  | 'preparing'
  | 'ready'
  | 'requires_attention'
  | 'unsupported'
  | 'unavailable'
  | 'failed';

export type ChatAttachment = {
  id: string;
  sourceKind: ChatAttachmentSourceKind;
  kind: ChatAttachmentKind;
  /** Display name (filename or title). */
  name: string;
  mimeType?: string;
  byteSize?: number;
  /** Absolute path when staged/local; never required for library refs. */
  stagedPath?: string;
  /** Path relative to library root when library-owned. */
  libraryRelativePath?: string;
  mediaAssetId?: string;
  documentId?: string;
  screenshotAssetId?: string;
  contentHash?: string;
  prepStatus: ChatAttachmentPrepStatus;
  prepMessage?: string;
  /** Lightweight suggestion labels for the UI (not auto-executed). */
  suggestions?: string[];
  createdAt: string;
};

export type ChatComposerDraft = {
  id: string;
  libraryId: string;
  employeeId: string;
  conversationId: string;
  prompt: string;
  /** Instruction mode stored with the draft (Agent / Plan / Ask). */
  mode?: 'agent' | 'plan' | 'ask';
  attachments: ChatAttachment[];
  updatedAt: string;
};

export type ChatAttachmentDraftStore = {
  schema: 'mcc.chat-attachments';
  schemaVersion: 1;
  drafts: ChatComposerDraft[];
};

export function draftKey(conversationId: string, employeeId: string): string {
  return `${conversationId}::${employeeId}`;
}
