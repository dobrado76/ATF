import { ipcMain } from 'electron';
import { IPC, type BlogSaveInput, type JournalConnectInput, type JournalMediumPublishInput, type JournalRemixRewriteInput, type JournalSaveInput } from '../shared/contracts.js';
import { journalService } from './journalService.js';
import { publishMediumDraft } from './mediumClient.js';
import { readMediumToken } from './settingsStore.js';
import { findWorkforceEmployee } from './workforce/workforceService.js';
import { refuseInDemo } from './demoIsolation.js';

function text(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.length === 0) throw new Error(`Invalid ${name}`);
  return value;
}

/** Remote blog and Medium writes never run from a demo library. */
function demoGuarded<A extends unknown[], R>(name: string, handler: (...args: A) => R) {
  return (...args: A): R | Promise<{ ok: false; message: string }> => {
    const refused = refuseInDemo('journal_publish', name);
    if (refused) return Promise.resolve({ ok: false as const, message: refused });
    return handler(...args);
  };
}

function blogId(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export function registerJournalHandlers(): void {
  ipcMain.handle(IPC.journalStatus, (_event, id: unknown) => journalService.status(blogId(id)));
  ipcMain.handle(IPC.journalConnect, (_event, input: unknown) => journalService.connect((input ?? {}) as JournalConnectInput));
  ipcMain.handle(IPC.journalDisconnect, (_event, id: unknown) => journalService.disconnect(blogId(id)));
  ipcMain.handle(IPC.journalTest, (_event, id: unknown) => journalService.test(blogId(id)));
  ipcMain.handle(IPC.journalSetWrites, (_event, enabled: unknown, id: unknown) => journalService.setWritesEnabled(enabled === true, blogId(id)));
  ipcMain.handle(IPC.journalListBlogs, () => journalService.listBlogs());
  ipcMain.handle(IPC.journalCreateBlog, (_event, input: unknown) => {
    const body = (input ?? {}) as { title?: string; description?: string };
    return journalService.createBlog({
      title: typeof body.title === 'string' ? body.title : '',
      description: typeof body.description === 'string' ? body.description : undefined,
    });
  });
  ipcMain.handle(IPC.journalSaveBlog, (_event, input: unknown) => journalService.saveBlog((input ?? {}) as BlogSaveInput));
  ipcMain.handle(IPC.journalDeleteBlog, (_event, id: unknown) => journalService.deleteBlog(typeof id === 'string' ? id : ''));
  ipcMain.handle(IPC.journalForEmployee, async (_event, input: unknown) => {
    const body = (input ?? {}) as { employeeId?: string; blogId?: string; operation?: string; localId?: string };
    const employee = findWorkforceEmployee(typeof body.employeeId === 'string' ? body.employeeId : '');
    const operation = body.operation === 'status' || body.operation === 'open' ? body.operation : 'list';
    return journalService.forEmployee(employee, typeof body.blogId === 'string' ? body.blogId : '', operation, body.localId);
  });
  ipcMain.handle(IPC.journalList, (_event, id: unknown) => journalService.list(blogId(id)));
  ipcMain.handle(IPC.journalRefresh, (_event, id: unknown) => journalService.refresh(blogId(id)));
  ipcMain.handle(IPC.journalOpen, (_event, localId: unknown, id: unknown) => journalService.open(text(localId, 'localId'), blogId(id)));
  ipcMain.handle(IPC.journalOpenRemote, (_event, postId: unknown, id: unknown) => journalService.openRemote(text(postId, 'postId'), blogId(id)));
  ipcMain.handle(IPC.journalSyncRemote, (_event, id: unknown) => journalService.syncRemote(blogId(id)));
  ipcMain.handle(IPC.journalCreate, (_event, input: unknown) => {
    const body = (input ?? {}) as { title?: string; slug?: string; blogId?: string };
    return journalService.create({ title: typeof body.title === 'string' ? body.title : '', slug: body.slug, blogId: body.blogId });
  });
  ipcMain.handle(IPC.journalSave, (_event, input: unknown) => journalService.save(input as JournalSaveInput));
  ipcMain.handle(IPC.journalDiscardLocal, (_event, localId: unknown, revision: unknown, id: unknown) =>
    journalService.discardLocal(text(localId, 'localId'), text(revision, 'revision'), blogId(id)),
  );
  ipcMain.handle(IPC.journalRebase, (_event, localId: unknown, revision: unknown, id: unknown) =>
    journalService.rebase(text(localId, 'localId'), text(revision, 'revision'), blogId(id)),
  );
  ipcMain.handle(IPC.journalPublish, demoGuarded('journalPublish', (_event, localId: unknown, revision: unknown, id: unknown) =>
    journalService.publish(text(localId, 'localId'), text(revision, 'revision'), blogId(id))),
  );
  ipcMain.handle(IPC.journalUnpublish, demoGuarded('journalUnpublish', (_event, localId: unknown, revision: unknown, id: unknown) =>
    journalService.unpublish(text(localId, 'localId'), text(revision, 'revision'), blogId(id))),
  );
  ipcMain.handle(IPC.journalRepublish, demoGuarded('journalRepublish', (_event, localId: unknown, revision: unknown, id: unknown) =>
    journalService.republish(text(localId, 'localId'), text(revision, 'revision'), blogId(id))),
  );
  ipcMain.handle(IPC.journalDeleteArticle, demoGuarded('journalDeleteArticle', (_event, localId: unknown, revision: unknown, id: unknown) =>
    journalService.deleteArticle(text(localId, 'localId'), text(revision, 'revision'), blogId(id))),
  );
  ipcMain.handle(IPC.journalRestore, (_event, input: unknown) => {
    const body = (input ?? {}) as { localId?: string; expectedRevision?: string; revisionKey?: string; sha256?: string };
    return journalService.restore({
      localId: text(body.localId, 'localId'),
      expectedRevision: text(body.expectedRevision, 'expectedRevision'),
      revisionKey: text(body.revisionKey, 'revisionKey'),
      sha256: text(body.sha256, 'sha256'),
    });
  });
  ipcMain.handle(IPC.journalVerify, (_event, localId: unknown, id: unknown) => journalService.verify(text(localId, 'localId'), blogId(id)));
  ipcMain.handle(IPC.journalHistory, (_event, localId: unknown, id: unknown) => journalService.history(text(localId, 'localId'), blogId(id)));
  ipcMain.handle(IPC.journalMediaList, (_event, input: unknown) => {
    const body = (input ?? {}) as { blogId?: string; continuationToken?: string };
    return journalService.listMedia({ blogId: body.blogId, continuationToken: body.continuationToken });
  });
  ipcMain.handle(IPC.journalMediaSync, (_event, id: unknown) => journalService.syncMedia(blogId(id)));
  ipcMain.handle(IPC.journalMediaPush, demoGuarded('journalMediaPush', (_event, input: unknown) => {
    const body = (input ?? {}) as { blogId?: string; localName?: string };
    return journalService.pushMedia({ blogId: body.blogId, localName: typeof body.localName === 'string' ? body.localName : undefined });
  }));
  ipcMain.handle(IPC.journalMediaOpenFolder, (_event, id: unknown) => journalService.openMediaFolder(blogId(id)));
  ipcMain.handle(IPC.journalMediaUpload, demoGuarded('journalMediaUpload', (_event, input: unknown) => {
    const body = (input ?? {}) as { blogId?: string; fileName?: string; bytesBase64?: string };
    return journalService.uploadMedia({ blogId: body.blogId, fileName: text(body.fileName, 'fileName'), bytesBase64: text(body.bytesBase64, 'bytesBase64') });
  }));
  ipcMain.handle(IPC.journalMediaImport, (_event, input: unknown) => {
    const body = (input ?? {}) as { blogId?: string; source?: string };
    return journalService.importMedia({ blogId: body.blogId, source: text(body.source, 'source') });
  });
  ipcMain.handle(IPC.journalMediaDelete, demoGuarded('journalMediaDelete', (_event, key: unknown, id: unknown, localName: unknown) =>
    journalService.deleteMedia(typeof key === 'string' ? key : '', blogId(id), typeof localName === 'string' ? localName : undefined)));
  ipcMain.handle(IPC.journalMediaDownload, (_event, key: unknown, id: unknown, localName: unknown) =>
    journalService.downloadMedia(typeof key === 'string' ? key : '', blogId(id), typeof localName === 'string' ? localName : undefined));
  ipcMain.handle(IPC.journalRewriteRemix, (_event, input: unknown) => {
    const body = (input ?? {}) as Partial<JournalRemixRewriteInput>;
    const piece = (value: unknown) => {
      const row = value && typeof value === 'object' ? (value as { title?: unknown; description?: unknown; markdown?: unknown }) : {};
      return {
        title: typeof row.title === 'string' ? row.title : '',
        description: typeof row.description === 'string' ? row.description : '',
        markdown: typeof row.markdown === 'string' ? row.markdown : '',
      };
    };
    return journalService.rewriteRemix({
      targetId: typeof body.targetId === 'string' ? body.targetId : '',
      targetLabel: typeof body.targetLabel === 'string' ? body.targetLabel : '',
      permalink: typeof body.permalink === 'string' ? body.permalink : '',
      notes: typeof body.notes === 'string' ? body.notes : undefined,
      instruction: typeof body.instruction === 'string' ? body.instruction : undefined,
      selection: typeof body.selection === 'string' ? body.selection : undefined,
      parent: piece(body.parent),
      current: piece(body.current),
    });
  });
  ipcMain.handle(IPC.journalPublishMedium, demoGuarded('journalPublishMedium', (_event, input: unknown) => {
    const body = (input ?? {}) as Partial<JournalMediumPublishInput>;
    return publishMediumDraft({
      token: readMediumToken(),
      title: typeof body.title === 'string' ? body.title : '',
      markdown: typeof body.markdown === 'string' ? body.markdown : '',
      canonicalUrl: typeof body.canonicalUrl === 'string' ? body.canonicalUrl : undefined,
      tags: Array.isArray(body.tags) ? body.tags.filter((tag): tag is string => typeof tag === 'string') : [],
    });
  }));
}
