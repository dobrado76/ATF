import { runWithLibrary } from '../libraryAccess/context.js';
import { listKnownLibraries } from '../libraryAccess/service.js';
import { listCtoConversations } from './conversations.js';
import { ctoTurnActive, workforceService } from './workforceService.js';

export type CtoLibrary = { id: string; name: string; root: string };

function localLibraries(): CtoLibrary[] {
  return listKnownLibraries().libraries
    .filter((item) => item.location === 'local' && item.available && item.root)
    .map((item) => ({ id: item.id, name: item.name, root: item.root }));
}

function libraryById(libraryId: string): CtoLibrary | undefined {
  return localLibraries().find((item) => item.id === libraryId);
}

async function inLibrary<T>(libraryId: string, fn: () => T | Promise<T>): Promise<T | { ok: false; message: string }> {
  const library = libraryById(libraryId);
  if (!library) return { ok: false, message: 'That library is not on this computer.' };
  return runWithLibrary({ root: library.root, libraryId: library.id, remoteCaller: false }, fn);
}

/** The CTO path Telegram and the desktop share. The library is explicit and is not the desktop selection. */
export const ctoGateway = {
  libraries: localLibraries,

  conversations(libraryId: string): Array<{ id: string; title: string; employeeId: string; updatedAt: string }> | { ok: false; message: string } {
    const library = libraryById(libraryId);
    if (!library) return { ok: false, message: 'That library is not on this computer.' };
    return runWithLibrary({ root: library.root, libraryId: library.id, remoteCaller: false }, () =>
      listCtoConversations().map((item) => ({
        id: item.id,
        title: item.title,
        employeeId: item.employeeId,
        updatedAt: item.updatedAt,
      })),
    );
  },

  createConversation(libraryId: string, title: string): { ok: true; id: string; title: string } | { ok: false; message: string } {
    const library = libraryById(libraryId);
    if (!library) return { ok: false, message: 'That library is not on this computer.' };
    return runWithLibrary({ root: library.root, libraryId: library.id, remoteCaller: false }, () => {
      const result = workforceService.command({ action: 'createConversation', title, origin: 'telegram' });
      if (!result.ok) return result;
      const created = result.conversation;
      if (!created) return { ok: false, message: 'The conversation was not saved.' };
      return { ok: true, id: created.id, title: created.title };
    });
  },

  async say(input: { libraryId: string; conversationId: string; text: string }): Promise<{ ok: true; message: string } | { ok: false; message: string }> {
    const library = libraryById(input.libraryId);
    if (!library) return { ok: false, message: 'That library is not on this computer.' };
    return runWithLibrary({ root: library.root, libraryId: library.id, remoteCaller: false }, async () => {
      const employeeId = listCtoConversations().find((item) => item.id === input.conversationId)?.employeeId;
      if (!employeeId) return { ok: false, message: 'That conversation is not in this library.' };
      const replied = await workforceService.converse({
        action: 'say',
        employeeId,
        conversationId: input.conversationId,
        text: input.text,
      });
      if (!replied.ok) return replied;
      const text = replied.reply?.trim() || replied.message?.trim();
      return { ok: true, message: text || 'The CTO replied.' };
    });
  },

  cancel(input: { libraryId: string; conversationId: string }): { ok: true; message: string } | { ok: false; message: string } {
    const library = libraryById(input.libraryId);
    if (!library) return { ok: false, message: 'That library is not on this computer.' };
    return runWithLibrary({ root: library.root, libraryId: library.id, remoteCaller: false }, () =>
      workforceService.cancelConversation(input.conversationId),
    );
  },

  status(input: { libraryId: string | null; conversationId: string | null }): {
    libraryName: string | null;
    conversationTitle: string | null;
    active: boolean;
  } {
    const library = input.libraryId ? libraryById(input.libraryId) : undefined;
    if (!library) return { libraryName: null, conversationTitle: null, active: false };
    return runWithLibrary({ root: library.root, libraryId: library.id, remoteCaller: false }, () => {
      const conversation = input.conversationId
        ? listCtoConversations().find((item) => item.id === input.conversationId)
        : undefined;
      return {
        libraryName: library.name,
        conversationTitle: conversation?.title ?? null,
        active: input.conversationId ? ctoTurnActive(input.conversationId) : false,
      };
    });
  },

  async approve(input: { libraryId: string; taskId: string }): Promise<{ ok: boolean; message: string }> {
    const result = await inLibrary(input.libraryId, () => workforceService.approveRun({ taskId: input.taskId }));
    if (!result.ok) return { ok: false, message: result.message };
    return { ok: true, message: result.message ?? 'Approved.' };
  },

  async discard(input: { libraryId: string; taskId: string }): Promise<{ ok: boolean; message: string }> {
    const result = await inLibrary(input.libraryId, () => workforceService.discardRun({ taskId: input.taskId }));
    if (!result.ok) return { ok: false, message: result.message };
    return { ok: true, message: result.message ?? 'Discarded.' };
  },

  async rebootBcc(): Promise<{ ok: boolean; message: string }> {
    return workforceService.rebootBcc();
  },

  async pushMain(input?: { includeUncommitted?: boolean; commitMessage?: string }): Promise<{ ok: boolean; message: string }> {
    return workforceService.pushMain(input);
  },

  pendingReviews(libraryId: string): Array<{ taskId: string; title: string; branch?: string }> {
    const library = libraryById(libraryId);
    if (!library) return [];
    return runWithLibrary({ root: library.root, libraryId: library.id, remoteCaller: false }, () =>
      workforceService.pendingReviews(),
    );
  },
};
