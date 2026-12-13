import { newId } from '../ids.js';
import { classifyAttachment, suggestionsForKind } from './classify.js';
import { draftKey, type ChatAttachment, type ChatComposerDraft, type ChatAttachmentDraftStore } from './types.js';

/**
 * Browser-safe chat-attachment draft helpers.
 * Keep this module free of Node imports. The renderer may load it via
 * `@mmg/domain/chatAttachments/draft`; the `@mmg/domain` barrel also
 * re-exports Node-only modules and must not be imported from client code.
 */
export {
  formatAttachmentManifestForPrompt,
  formatFollowUpFeedbackWithAttachments,
  formatOwnerPromptWithAttachments,
  formatRevisionFeedbackWithAttachments,
  reviewDraftConversationId,
} from './prompt.js';

export function emptyDraftStore(): ChatAttachmentDraftStore {
  return { schema: 'mcc.chat-attachments', schemaVersion: 1, drafts: [] };
}

export function createComposerDraft(input: {
  libraryId: string;
  employeeId: string;
  conversationId: string;
  now?: string;
}): ChatComposerDraft {
  const now = input.now ?? new Date().toISOString();
  return {
    id: newId('catt'),
    libraryId: input.libraryId,
    employeeId: input.employeeId,
    conversationId: input.conversationId,
    prompt: '',
    mode: 'agent',
    attachments: [],
    updatedAt: now,
  };
}

export function findDraft(
  store: ChatAttachmentDraftStore,
  conversationId: string,
  employeeId: string,
): ChatComposerDraft | undefined {
  const key = draftKey(conversationId, employeeId);
  return store.drafts.find((d) => draftKey(d.conversationId, d.employeeId) === key);
}

/**
 * Resolve a draft for a read-only get. Only mark `created` when a new empty row
 * was inserted — callers must not rewrite the store for an existing draft, or a
 * stale get can clobber a concurrent clearDraft after Send.
 */
export function prepareDraftForGet(
  store: ChatAttachmentDraftStore,
  input: { libraryId: string; employeeId: string; conversationId: string; now?: string },
): { store: ChatAttachmentDraftStore; draft: ChatComposerDraft; created: boolean } {
  const existing = findDraft(store, input.conversationId, input.employeeId);
  if (existing) return { store, draft: existing, created: false };
  const draft = createComposerDraft({
    libraryId: input.libraryId,
    employeeId: input.employeeId,
    conversationId: input.conversationId,
    now: input.now,
  });
  return { store: upsertDraft(store, draft), draft, created: true };
}

export function upsertDraft(store: ChatAttachmentDraftStore, draft: ChatComposerDraft): ChatAttachmentDraftStore {
  const key = draftKey(draft.conversationId, draft.employeeId);
  const drafts = store.drafts.filter((d) => draftKey(d.conversationId, d.employeeId) !== key);
  drafts.push(draft);
  return { ...store, drafts };
}

export function setDraftPrompt(draft: ChatComposerDraft, prompt: string, now = new Date().toISOString()): ChatComposerDraft {
  return { ...draft, prompt, updatedAt: now };
}

export function setDraftMode(
  draft: ChatComposerDraft,
  mode: NonNullable<ChatComposerDraft['mode']>,
  now = new Date().toISOString(),
): ChatComposerDraft {
  return { ...draft, mode, updatedAt: now };
}

export function appendAttachment(
  draft: ChatComposerDraft,
  attachment: ChatAttachment,
  now = new Date().toISOString(),
): ChatComposerDraft {
  if (draft.attachments.some((item) => item.id === attachment.id)) return draft;
  return { ...draft, attachments: [...draft.attachments, attachment], updatedAt: now };
}

export function removeAttachment(
  draft: ChatComposerDraft,
  attachmentId: string,
  now = new Date().toISOString(),
): ChatComposerDraft {
  return {
    ...draft,
    attachments: draft.attachments.filter((item) => item.id !== attachmentId),
    updatedAt: now,
  };
}

export function reorderAttachments(
  draft: ChatComposerDraft,
  orderedIds: string[],
  now = new Date().toISOString(),
): ChatComposerDraft {
  const byId = new Map(draft.attachments.map((item) => [item.id, item]));
  const next: ChatAttachment[] = [];
  for (const id of orderedIds) {
    const item = byId.get(id);
    if (item) next.push(item);
  }
  for (const item of draft.attachments) {
    if (!orderedIds.includes(item.id)) next.push(item);
  }
  return { ...draft, attachments: next, updatedAt: now };
}

export function clearDraftAttachments(
  draft: ChatComposerDraft,
  now = new Date().toISOString(),
): ChatComposerDraft {
  return { ...draft, attachments: [], prompt: '', updatedAt: now };
}

export function isDraftEmpty(draft: ChatComposerDraft): boolean {
  return draft.attachments.length === 0 && !draft.prompt.trim();
}

export function removeEmptyDrafts(store: ChatAttachmentDraftStore): ChatAttachmentDraftStore {
  return { ...store, drafts: store.drafts.filter((d) => !isDraftEmpty(d)) };
}

export function buildAttachment(input: {
  id?: string;
  name: string;
  sourceKind: ChatAttachment['sourceKind'];
  mimeType?: string;
  byteSize?: number;
  stagedPath?: string;
  libraryRelativePath?: string;
  mediaAssetId?: string;
  documentId?: string;
  screenshotAssetId?: string;
  contentHash?: string;
  isDirectory?: boolean;
  prepStatus?: ChatAttachment['prepStatus'];
  prepMessage?: string;
  now?: string;
}): ChatAttachment {
  const kind = classifyAttachment({
    name: input.name,
    mimeType: input.mimeType,
    isDirectory: input.isDirectory,
  });
  return {
    id: input.id ?? newId('catt'),
    sourceKind: input.sourceKind,
    kind,
    name: input.name,
    mimeType: input.mimeType,
    byteSize: input.byteSize,
    stagedPath: input.stagedPath,
    libraryRelativePath: input.libraryRelativePath,
    mediaAssetId: input.mediaAssetId,
    documentId: input.documentId,
    screenshotAssetId: input.screenshotAssetId,
    contentHash: input.contentHash,
    prepStatus: input.prepStatus ?? 'ready',
    prepMessage: input.prepMessage,
    suggestions: suggestionsForKind(kind),
    createdAt: input.now ?? new Date().toISOString(),
  };
}

