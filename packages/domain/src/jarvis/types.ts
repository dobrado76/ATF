/** Jarvis owner-dialog types — principal-scoped, never a workforce employee. */

export const JARVIS_OWNER_PRINCIPAL_ID = 'principal_owner';

export type JarvisMessageRole = 'user' | 'assistant' | 'system' | 'tool';

export type JarvisAttachmentKind = 'image' | 'text';

/** Lightweight attachment metadata persisted on saved user messages (never raw base64). */
export type JarvisMessageAttachmentMeta = {
  name: string;
  mimeType: string;
  kind: JarvisAttachmentKind;
  sizeBytes: number;
  /** Optional inline image preview data URL (populated from session state or lightweight thumbnail). */
  previewDataUrl?: string;
};

/** Runtime attachment payload passed to streamJarvisChat / jarvisService.send. */
export type JarvisTurnAttachment = {
  name: string;
  mimeType: string;
  kind: JarvisAttachmentKind;
  sizeBytes?: number;
  dataUrl?: string;
  textContent?: string;
};

export type JarvisMessage = {
  id: string;
  role: JarvisMessageRole;
  content: string;
  createdAt: string;
  toolCallId?: string;
  toolName?: string;
  provider?: string;
  model?: string;
  /** Stable client-generated idempotency key so durable mobile retries never duplicate turns. */
  clientRequestId?: string;
  /** Lightweight metadata for files/images attached to this message. */
  attachments?: JarvisMessageAttachmentMeta[];
};

export type JarvisThread = {
  id: string;
  /** Owner principal — not an employeeId. */
  principalId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
};

export type JarvisThreadIndex = {
  schema: 'mcc.jarvis-threads';
  version: 1;
  threads: JarvisThread[];
};

export type JarvisMessageStore = {
  schema: 'mcc.jarvis-messages';
  version: 1;
  threadId: string;
  principalId: string;
  messages: JarvisMessage[];
};
