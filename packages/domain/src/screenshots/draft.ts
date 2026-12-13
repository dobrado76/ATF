import { newId } from '../wiki/paths.js';
import type { ScreenshotCaptureDraft, ScreenshotDraftState } from './types.js';

const RESUMABLE: ReadonlySet<ScreenshotDraftState> = new Set(['composing', 'dismissed', 'send_failed']);

export function isResumableDraftState(state: ScreenshotDraftState): boolean {
  return RESUMABLE.has(state);
}

export function createEmptyDraft(input: {
  libraryId: string;
  destinationEmployeeId: string | null;
  conversationId?: string | null;
  now?: string;
}): ScreenshotCaptureDraft {
  const now = input.now ?? new Date().toISOString();
  return {
    id: newId('scdraft'),
    libraryId: input.libraryId,
    destinationEmployeeId: input.destinationEmployeeId,
    conversationId: input.conversationId ?? null,
    state: 'empty',
    prompt: '',
    attachments: [],
    createdAt: now,
    updatedAt: now,
  };
}

/** Closing the composer is Dismiss, never Discard. */
export function dismissDraft(draft: ScreenshotCaptureDraft, now = new Date().toISOString()): ScreenshotCaptureDraft {
  if (draft.state === 'sending' || draft.state === 'sent' || draft.state === 'discarded') return draft;
  if (draft.attachments.length === 0 && !draft.prompt.trim()) {
    return { ...draft, state: 'empty', updatedAt: now };
  }
  return { ...draft, state: 'dismissed', updatedAt: now };
}

export function markComposing(draft: ScreenshotCaptureDraft, now = new Date().toISOString()): ScreenshotCaptureDraft {
  if (draft.state === 'sending' || draft.state === 'sent' || draft.state === 'discarded') return draft;
  return { ...draft, state: 'composing', updatedAt: now };
}

export function setDraftPrompt(draft: ScreenshotCaptureDraft, prompt: string, now = new Date().toISOString()): ScreenshotCaptureDraft {
  return {
    ...draft,
    prompt,
    state: draft.state === 'empty' && prompt.trim() ? 'composing' : draft.state === 'dismissed' ? 'composing' : draft.state,
    updatedAt: now,
  };
}

export function appendAttachment(
  draft: ScreenshotCaptureDraft,
  assetId: string,
  now = new Date().toISOString(),
  label?: string,
): ScreenshotCaptureDraft {
  if (draft.attachments.some((item) => item.assetId === assetId)) return draft;
  const order = draft.attachments.reduce((max, item) => Math.max(max, item.order), -1) + 1;
  return {
    ...draft,
    attachments: [...draft.attachments, { assetId, order, ...(label ? { label } : {}) }],
    state: draft.state === 'sent' || draft.state === 'discarded' ? draft.state : 'composing',
    updatedAt: now,
  };
}

export function removeAttachment(
  draft: ScreenshotCaptureDraft,
  assetId: string,
  now = new Date().toISOString(),
): ScreenshotCaptureDraft {
  const attachments = draft.attachments
    .filter((item) => item.assetId !== assetId)
    .map((item, index) => ({ ...item, order: index }));
  return {
    ...draft,
    attachments,
    updatedAt: now,
    state: attachments.length === 0 && !draft.prompt.trim() ? 'empty' : draft.state === 'dismissed' ? 'composing' : draft.state,
  };
}

export function reorderAttachments(
  draft: ScreenshotCaptureDraft,
  assetIds: string[],
  now = new Date().toISOString(),
): ScreenshotCaptureDraft {
  const byId = new Map(draft.attachments.map((item) => [item.assetId, item]));
  const attachments = assetIds
    .map((id) => byId.get(id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .map((item, order) => ({ ...item, order }));
  for (const item of draft.attachments) {
    if (!assetIds.includes(item.assetId)) attachments.push({ ...item, order: attachments.length });
  }
  return { ...draft, attachments, updatedAt: now };
}

export function beginSend(draft: ScreenshotCaptureDraft, now = new Date().toISOString()): ScreenshotCaptureDraft {
  return {
    ...draft,
    state: 'sending',
    sendAttemptId: draft.sendAttemptId ?? newId('scsend'),
    lastError: undefined,
    updatedAt: now,
  };
}

export function markSent(
  draft: ScreenshotCaptureDraft,
  messageEventId: string,
  now = new Date().toISOString(),
): ScreenshotCaptureDraft {
  return {
    ...draft,
    state: 'sent',
    sentMessageEventId: messageEventId,
    lastError: undefined,
    updatedAt: now,
  };
}

export function markSendFailed(
  draft: ScreenshotCaptureDraft,
  error: string,
  now = new Date().toISOString(),
): ScreenshotCaptureDraft {
  return {
    ...draft,
    state: 'send_failed',
    lastError: error,
    updatedAt: now,
  };
}

export function discardDraft(draft: ScreenshotCaptureDraft, now = new Date().toISOString()): ScreenshotCaptureDraft {
  return {
    ...draft,
    state: 'discarded',
    attachments: [],
    prompt: '',
    updatedAt: now,
  };
}
