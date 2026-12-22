import { describe, expect, it, vi } from 'vitest';
import { IPC } from '../../shared/contracts';
import { createPhoneBridge, phoneIdempotencyKey } from './phoneBridge';
import { PHONE_REFUSAL, phoneInvokeAllowed } from './phoneBridgePolicy';
import { PHONE_SAY_TIMEOUT_MS } from './phoneChatReplyPath';
import {
  getPhoneHomeLinkState,
  notePhoneHomeResume,
  resetPhoneHomeLinkForTests,
  signalPhoneHomeDown,
} from './phoneHomeLink';
import { phoneLayoutNeedsPairing } from './phoneLocation';

describe('phone layout', () => {
  it('asks a plain browser to pair and leaves the desktop app on its own connection', () => {
    expect(phoneLayoutNeedsPairing(true, false)).toBe(true);
    expect(phoneLayoutNeedsPairing(true, true)).toBe(false);
    expect(phoneLayoutNeedsPairing(false, false)).toBe(false);
  });
});

describe('phone bridge', () => {
  it('allows the Chief of Staff thread, dashboard, approvals, and deliverable review', () => {
    expect(phoneInvokeAllowed(IPC.workforceSnapshot, [])).toBe(true);
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'say', text: 'Hello' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.executiveCommandHome, [])).toBe(true);
    expect(phoneInvokeAllowed(IPC.hitlListPending, [])).toBe(true);
    expect(phoneInvokeAllowed(IPC.hitlDecide, [{ id: 'HITL-1', transition: 'approve' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.deliverablesList, [])).toBe(true);
    expect(phoneInvokeAllowed(IPC.deliverablesGet, ['DEL-1'])).toBe(true);
    expect(phoneInvokeAllowed(IPC.deliverablesAccept, [{ id: 'DEL-1' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.deliverablesReject, [{ id: 'DEL-1' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.newsFolioOverview, [])).toBe(true);
    expect(phoneInvokeAllowed(IPC.newsFolioRefresh, [])).toBe(true);
    expect(phoneInvokeAllowed(IPC.newsFolioSetArticle, [{ id: 'art_1', read: true }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.newsFolioSummarizeArticle, [{ id: 'art_1' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.newsFolioFetchFullArticle, [{ id: 'art_1' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.newsFolioGenerateTopic, [{ prompt: 'Global news' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.newsFolioCreateTopicFromAi, [{ topic: { name: 'Global News' } }])).toBe(true);
    // Full-featured mobile workspace channels
    expect(phoneInvokeAllowed(IPC.tasksList, [])).toBe(true);
    expect(phoneInvokeAllowed(IPC.tasksTransition, ['TASK-1', 'done'])).toBe(true);
    expect(phoneInvokeAllowed(IPC.entitiesQuery, [{ entityType: 'ip' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.entitiesCreate, [{ entityType: 'task', record: { title: 'Follow up' } }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.wikiStatus, [])).toBe(true);
    expect(phoneInvokeAllowed(IPC.wikiCommand, [{ action: 'savePage', path: 'Notes.md', markdown: '# Hi' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.wikiCommand, [{ action: 'setFolderRelevance', folder: 'Private', relevance: 'ignore' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.wikiCommand, [{ action: 'setPageRead', path: 'Notes.md', read: true }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.memoryExplorerQuery, [{ lens: 'business' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.memoryExplorerInspect, ['wiki:Overview.md'])).toBe(true);
    expect(phoneInvokeAllowed(IPC.executiveCommandPrepareBriefing, [{}])).toBe(true);
    expect(phoneInvokeAllowed(IPC.executiveCommandSearchFocus, ['What matters today?'])).toBe(true);
    expect(phoneInvokeAllowed(IPC.journalListBlogs, [])).toBe(true);
    expect(phoneInvokeAllowed(IPC.journalSave, [{ localId: 'art-1' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.searchQuery, [{ q: 'obsidian', includeMarkdown: true, limit: 60 }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'createConversation', employeeId: 'cosner' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'runDiff', taskId: 'TASK-1' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'approveRun', taskId: 'TASK-1' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'resolveConflict', taskId: 'TASK-1' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'requestChanges', taskId: 'TASK-1', comment: 'Fix edge case' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'discardRun', taskId: 'TASK-1' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'previewBranch', taskId: 'TASK-1' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'stopPreview', taskId: 'TASK-1' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'dispatch', taskId: 'TASK-1' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'reorderAssignments', employeeId: 'emp-eng', orderedTaskIds: ['TASK-2', 'TASK-1'] }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'reorderQueue', taskId: 'TASK-1', direction: 'up' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'editQueuedJob', taskId: 'TASK-1', title: 'Updated' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'removeQueuedJob', taskId: 'TASK-1' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'reorderIntent', intentId: 'INT-1', direction: 'earlier' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'editIntent', intentId: 'INT-1', text: 'Updated' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'withdrawIntent', intentId: 'INT-1' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'updateEmployee', employeeId: 'eng-1', preferredModelId: 'composer-2.5' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'updateEmployee', employeeId: 'eng-1', status: 'paused' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'updateEmployee', employeeId: 'eng-1', standingAuthority: ['delegate_task'] }])).toBe(false);
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'listCopilotModels' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'listProviderModels', providerId: 'gemini' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'updateEmployee', employeeId: 'eng-1', preferredModelId: 'gemini-4-neon', preferredProviderId: 'copilot', modelSelection: 'fixed' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'newConversation', employeeId: 'cosner' }])).toBe(false);
    expect(phoneInvokeAllowed(IPC.workforceChatAttachmentsGetDraft, [{ employeeId: 'cos', conversationId: 'c1' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.workforceChatAttachmentsStageClipboard, [{ employeeId: 'cos', conversationId: 'c1', dataUrl: 'data:image/png;base64,aa' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.workforceChatAttachmentsRemove, [{ employeeId: 'cos', conversationId: 'c1', attachmentId: 'a1' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.supervisorStatus, [])).toBe(true);
    expect(phoneInvokeAllowed(IPC.supervisorRestart, [])).toBe(true);
    expect(phoneInvokeAllowed(IPC.screenshotUploadFromPhone, [{ dataUrl: 'data:image/png;base64,aa' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.mediaManagerList, [{}])).toBe(true);
    expect(phoneInvokeAllowed(IPC.mediaManagerGet, ['MMA_1'])).toBe(true);
    expect(phoneInvokeAllowed(IPC.mediaManagerCollection, ['mcol_1'])).toBe(true);
    expect(phoneInvokeAllowed(IPC.mediaManagerCreateCollection, [{ title: 'Brand' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.mediaManagerUpdateAsset, [{ id: 'MMA_1', favourite: true }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.mediaManagerReadDataUrl, ['MMA_1', true])).toBe(true);
    expect(phoneInvokeAllowed(IPC.mediaManagerRunAction, [{ assetId: 'MMA_1', actionId: 'tag' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.mediaManagerRebuild, [])).toBe(true);
    expect(phoneInvokeAllowed(IPC.mediaManagerImport, [['C:\\x.png']])).toBe(false);
  });

  it('refuses shell, settings, local folder import, desktop wiki actions, and any other workforce command', () => {
    expect(phoneInvokeAllowed(IPC.settingsGet, [])).toBe(false);
    expect(phoneInvokeAllowed(IPC.settingsSet, [{}])).toBe(false);
    expect(phoneInvokeAllowed(IPC.shellPickFiles, [])).toBe(false);
    expect(phoneInvokeAllowed(IPC.workforceChatAttachmentsStagePaths, [{ paths: ['C:\\x.png'] }])).toBe(false);
    expect(phoneInvokeAllowed(IPC.workforceChatAttachmentsOpenPreview, [{ attachmentId: 'a1' }])).toBe(false);
    expect(phoneInvokeAllowed(IPC.newsFolioImportVault, [{}])).toBe(false);
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'dispatch' }])).toBe(false);
    expect(phoneInvokeAllowed(IPC.deliverablesSync, [])).toBe(false);
    expect(phoneInvokeAllowed(IPC.wikiCommand, [{ action: 'openObsidian' }])).toBe(false);
    expect(phoneInvokeAllowed(IPC.wikiCommand, [{ action: 'reveal', path: 'Overview.md' }])).toBe(false);
    expect(phoneInvokeAllowed(IPC.wikiCommand, [{ action: 'ingestFile', path: '/etc/passwd' }])).toBe(false);
    expect(phoneInvokeAllowed('mmg:shell:openPath', [])).toBe(false);
  });

  it('does not call home when shell or settings is used', async () => {
    const calls: string[] = [];
    const fetchImpl = async (url: string) => {
      calls.push(url);
      return new Response(JSON.stringify({ ok: true, result: { ok: true, desk: {} } }), { status: 200 });
    };
    const bridge = createPhoneBridge({
      baseUrl: 'http://127.0.0.1:47321',
      token: 'token',
      libraryId: 'lib',
      fetchImpl,
    });
    await expect(bridge.settings.get()).rejects.toThrow(PHONE_REFUSAL);
    await expect(bridge.shell.pickFiles()).rejects.toThrow(PHONE_REFUSAL);
    await expect(bridge.workforce.command({ action: 'deleteLibrary' })).rejects.toThrow(PHONE_REFUSAL);
    const pathsRefused = await bridge.workforce.chatAttachmentsStagePaths({
      employeeId: 'cos',
      conversationId: 'c1',
      paths: ['C:\\x.png'],
    });
    expect(pathsRefused).toMatchObject({ ok: false });
    expect(calls).toEqual([]);
    await bridge.workforce.snapshot();
    expect(calls.some((url) => url.endsWith('/v1/invoke'))).toBe(true);
  });

  it('forwards supervisor restart to home', async () => {
    const invoked: string[] = [];
    const fetchImpl = async (_url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) as { channel?: string } : {};
      if (body.channel) invoked.push(body.channel);
      return new Response(JSON.stringify({
        ok: true,
        result: { ok: true, message: 'Restarting the development process.' },
      }), { status: 200 });
    };
    const bridge = createPhoneBridge({
      baseUrl: 'http://127.0.0.1:47321',
      token: 'token',
      libraryId: 'lib',
      fetchImpl,
    });
    const result = await bridge.supervisor.restart();
    expect(result).toMatchObject({ ok: true });
    expect(invoked).toEqual([IPC.supervisorRestart]);
  });

  it('forwards clipboard/dataUrl staging to home', async () => {
    const invoked: string[] = [];
    const fetchImpl = async (_url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) as { channel?: string } : {};
      if (body.channel) invoked.push(body.channel);
      return new Response(JSON.stringify({
        ok: true,
        result: { ok: true, draft: { attachments: [{ id: 'a1', name: 'shot.png' }] }, summary: { label: '1 attachment' } },
      }), { status: 200 });
    };
    const bridge = createPhoneBridge({
      baseUrl: 'http://127.0.0.1:47321',
      token: 'token',
      libraryId: 'lib',
      fetchImpl,
    });
    const result = await bridge.workforce.chatAttachmentsStageClipboard({
      employeeId: 'cos',
      conversationId: 'c1',
      dataUrl: 'data:image/png;base64,aaa',
      name: 'shot.png',
    });
    expect(result).toMatchObject({ ok: true });
    expect(invoked).toEqual([IPC.workforceChatAttachmentsStageClipboard]);
  });

  it('builds an idempotency key without crypto.randomUUID', () => {
    const original = globalThis.crypto;
    Object.defineProperty(globalThis, 'crypto', {
      configurable: true,
      value: {
        getRandomValues: (bytes: Uint8Array) => {
          for (let i = 0; i < bytes.length; i += 1) bytes[i] = (i * 17) & 0xff;
          return bytes;
        },
      },
    });
    try {
      const key = phoneIdempotencyKey();
      expect(key).toMatch(/^[0-9a-f-]{36}$/i);
    } finally {
      Object.defineProperty(globalThis, 'crypto', { configurable: true, value: original });
    }
  });

  it('builds an idempotency key when crypto is missing entirely', () => {
    const original = globalThis.crypto;
    Object.defineProperty(globalThis, 'crypto', { configurable: true, value: undefined });
    try {
      const key = phoneIdempotencyKey();
      expect(typeof key).toBe('string');
      expect(key.length).toBeGreaterThan(8);
      expect(key.startsWith('phone-')).toBe(true);
    } finally {
      Object.defineProperty(globalThis, 'crypto', { configurable: true, value: original });
    }
  });

  it('reuses clientRequestId as the HTTP idempotency key for say retries', async () => {
    let idempotency: string | null = null;
    const fetchImpl = async (_url: string, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string> | undefined;
      idempotency = headers?.['idempotency-key'] ?? null;
      return new Response(JSON.stringify({ ok: true, result: { ok: true, desk: {} } }), { status: 200 });
    };
    const bridge = createPhoneBridge({
      baseUrl: 'http://127.0.0.1:47321',
      token: 'token',
      libraryId: 'lib',
      fetchImpl,
    });
    await bridge.workforce.command({
      action: 'say',
      employeeId: 'cos',
      text: 'Hello',
      clientRequestId: 'outbox_stable_1',
    });
    expect(idempotency).toBe('outbox_stable_1');
  });

  it('sends say with an idempotency key even when randomUUID is missing', async () => {
    const original = globalThis.crypto;
    Object.defineProperty(globalThis, 'crypto', {
      configurable: true,
      value: {
        getRandomValues: (bytes: Uint8Array) => {
          for (let i = 0; i < bytes.length; i += 1) bytes[i] = (i * 17) & 0xff;
          return bytes;
        },
      },
    });
    try {
      let idempotency: string | null = null;
      const fetchImpl = async (_url: string, init?: RequestInit) => {
        const headers = init?.headers as Record<string, string> | undefined;
        idempotency = headers?.['idempotency-key'] ?? null;
        return new Response(JSON.stringify({ ok: true, result: { ok: true, desk: {} } }), { status: 200 });
      };
      const bridge = createPhoneBridge({
        baseUrl: 'http://127.0.0.1:47321',
        token: 'token',
        libraryId: 'lib',
        fetchImpl,
      });
      await bridge.workforce.command({ action: 'say', employeeId: 'cos', text: 'Hello' });
      expect(idempotency).toBeTruthy();
      expect(idempotency).toMatch(/^[0-9a-f-]{36}$/i);
    } finally {
      Object.defineProperty(globalThis, 'crypto', { configurable: true, value: original });
    }
  });

  it('forwards NewsFolio reading and AI summary calls to home and refuses local folder import', async () => {
    const invoked: string[] = [];
    const fetchImpl = async (_url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) as { channel?: string } : {};
      if (body.channel) invoked.push(body.channel);
      return new Response(JSON.stringify({ ok: true, result: { ok: true } }), { status: 200 });
    };
    const bridge = createPhoneBridge({
      baseUrl: 'http://127.0.0.1:47321',
      token: 'token',
      libraryId: 'lib',
      fetchImpl,
    });
    const refused = await bridge.workforce.newsFolioImportVault();
    expect(refused).toMatchObject({ ok: false });
    expect(invoked).toEqual([]);

    await bridge.workforce.newsFolioOverview();
    await bridge.workforce.newsFolioSummarizeArticle({ id: 'art_1' });
    expect(invoked).toEqual([IPC.newsFolioOverview, IPC.newsFolioSummarizeArticle]);
  });

  it('forwards search.query over /v1/invoke on Phone', async () => {
    const invoked: Array<{ channel?: string; args?: unknown[] }> = [];
    const fetchImpl = async (_url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) as { channel?: string; args?: unknown[] } : {};
      invoked.push(body);
      return new Response(JSON.stringify({
        ok: true,
        result: {
          query: { q: 'obsidian', includeMarkdown: true, limit: 60 },
          hits: [{ kind: 'markdown', entityId: 'concepts/obsidian.md', entityType: 'wiki_page', title: 'Obsidian', path: 'concepts/obsidian.md', score: 600 }],
          total: 1,
          facets: { entityTypes: [{ value: 'wiki_page', count: 1 }], statuses: [], priorities: [] },
        },
      }), { status: 200 });
    };
    const bridge = createPhoneBridge({
      baseUrl: 'http://127.0.0.1:47321',
      token: 'token',
      libraryId: 'lib',
      fetchImpl,
    });
    const res = await bridge.search.query({ q: 'obsidian', includeMarkdown: true, limit: 60 });
    expect(res).toMatchObject({ total: 1 });
    expect(invoked).toEqual([
      expect.objectContaining({
        channel: IPC.searchQuery,
        args: [{ q: 'obsidian', includeMarkdown: true, limit: 60 }],
      }),
    ]);
  });

  it('allows chatAttachmentsReadPreview over /v1/invoke on Phone', async () => {
    expect(phoneInvokeAllowed(IPC.workforceChatAttachmentsReadPreview, [{ attachmentId: 'catt_1' }])).toBe(true);
    const invoked: string[] = [];
    const fetchImpl = async (_url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) as { channel?: string } : {};
      if (body.channel) invoked.push(body.channel);
      return new Response(JSON.stringify({
        ok: true,
        result: {
          ok: true,
          attachmentId: 'catt_1',
          name: 'shot.png',
          mimeType: 'image/png',
          isImage: true,
          byteSize: 42,
          dataUrl: 'data:image/png;base64,AAAA',
        },
      }), { status: 200 });
    };
    const bridge = createPhoneBridge({
      baseUrl: 'http://127.0.0.1:47321',
      token: 'token',
      libraryId: 'lib',
      fetchImpl,
    });
    const res = await bridge.workforce.chatAttachmentsReadPreview?.({ attachmentId: 'catt_1' });
    expect(res).toMatchObject({ ok: true, attachmentId: 'catt_1', isImage: true, dataUrl: 'data:image/png;base64,AAAA' });
    expect(invoked).toEqual([IPC.workforceChatAttachmentsReadPreview]);
  });

  it('clears offline on a single successful /v1/invoke (even during resume grace)', async () => {
    resetPhoneHomeLinkForTests();
    signalPhoneHomeDown('offline', 'Restarting home Business Control Centre…');
    notePhoneHomeResume();
    expect(getPhoneHomeLinkState().status).toBe('offline');

    const fetchImpl = async () =>
      new Response(JSON.stringify({ ok: true, result: { ok: true, threads: [] } }), { status: 200 });
    const bridge = createPhoneBridge({
      baseUrl: 'http://127.0.0.1:47321',
      token: 'token',
      libraryId: 'lib',
      fetchImpl,
    });

    await bridge.jarvis.listThreads();
    expect(getPhoneHomeLinkState().status).toBe('ok');
    expect(getPhoneHomeLinkState().sawOutage).toBe(false);
  });

  it('holds a Cosner say open for the long timeout (queued behind a live desktop turn)', async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      const signal = init?.signal;
      await new Promise<void>((_resolve, reject) => {
        const onAbort = () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
        if (signal?.aborted) onAbort();
        else signal?.addEventListener('abort', onAbort, { once: true });
      });
      return new Response('{}');
    });
    const bridge = createPhoneBridge({
      baseUrl: 'http://127.0.0.1:47321',
      token: 'token',
      libraryId: 'lib',
      fetchImpl,
    });

    vi.useFakeTimers();
    try {
      const pending = bridge.workforce.command({ action: 'say', text: 'Noted for tomorrow.', employeeId: 'cos' });
      const expectation = expect(pending).rejects.toThrow(/aborted/i);
      await vi.advanceTimersByTimeAsync(PHONE_SAY_TIMEOUT_MS);
      await expectation;
      expect(fetchImpl).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('wires window.mmg.mediaManager methods to IPC.mediaManager* channels and refuses local importFiles', async () => {
    const calls: Array<{ channel: string; args: unknown[] }> = [];
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as { channel: string; args: unknown[] };
      calls.push({ channel: parsed.channel, args: parsed.args });
      return new Response(JSON.stringify({ ok: true, result: { ok: true } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    const bridge = createPhoneBridge({
      baseUrl: 'http://127.0.0.1:47321',
      token: 'token',
      libraryId: 'lib',
      fetchImpl,
    });

    await bridge.mediaManager.list({ origin: 'generated' });
    await bridge.mediaManager.get('MMA_1');
    await bridge.mediaManager.collection('mcol_1');
    await bridge.mediaManager.createCollection({ title: 'Brand' });
    await bridge.mediaManager.updateAsset({ id: 'MMA_1', favourite: true });
    await bridge.mediaManager.readDataUrl('MMA_1', true);
    await bridge.mediaManager.runAction({ assetId: 'MMA_1', actionId: 'tag' });
    await bridge.mediaManager.rebuild();

    expect(calls.map((c) => c.channel)).toEqual([
      IPC.mediaManagerList,
      IPC.mediaManagerGet,
      IPC.mediaManagerCollection,
      IPC.mediaManagerCreateCollection,
      IPC.mediaManagerUpdateAsset,
      IPC.mediaManagerReadDataUrl,
      IPC.mediaManagerRunAction,
      IPC.mediaManagerRebuild,
    ]);
    expect(calls[5]?.args).toEqual(['MMA_1', true]);

    const imp = await bridge.mediaManager.importFiles();
    expect(imp).toMatchObject({ ok: false });
  });
});
