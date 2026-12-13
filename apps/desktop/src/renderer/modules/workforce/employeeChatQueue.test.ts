import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearDesktopChatQueue,
  createPerEmployeeQueueDrainer,
  enqueueDesktopChatQueue,
  listDesktopChatQueue,
  removeDesktopChatQueue,
  reorderDesktopChatQueue,
  updateDesktopChatQueueText,
  waitingQueuedMessagesForEmployee,
  type QueuedChatMessage,
} from './employeeChatQueue';
import {
  clearPhoneChatOutbox,
  clearPhoneChatOutboxInFlight,
  enqueuePhoneChatOutbox,
  flushPhoneChatOutbox,
  isPhoneChatOutboxEmployeeInFlight,
  isPhoneChatOutboxInFlight,
  listPhoneChatOutbox,
  markPhoneChatOutboxInFlight,
  removePhoneChatOutbox,
  reorderPhoneChatOutbox,
  resetPhoneChatOutboxFlushLock,
  updatePhoneChatOutboxText,
  type PhoneChatOutboxItem,
} from '../../phone/phoneChatOutbox';
import { AgentWorkbench } from './AgentWorkbench';

const memory = new Map<string, string>();

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => { memory.set(key, value); },
    removeItem: (key: string) => { memory.delete(key); },
    clear: () => { memory.clear(); },
  },
});

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
}

beforeEach(() => {
  memory.clear();
  clearDesktopChatQueue();
  clearPhoneChatOutbox();
  resetPhoneChatOutboxFlushLock();
});

describe('non-blocking employee chat queue (Desktop + Phone parity)', () => {
  it('submitting 3 prompts back-to-back while turn #1 is unresolved queues #2 and #3 in FIFO order and drains automatically', async () => {
    const turn1 = deferred<'delivered'>();
    const turn2 = deferred<'delivered'>();
    const turn3 = deferred<'delivered'>();
    const gates = [turn1, turn2, turn3];
    const dispatched: Array<{ id: string; text: string; mode?: string; attachmentIds: string[] }> = [];
    const inFlightHistory: Array<string | null> = [];

    const drainer = createPerEmployeeQueueDrainer<QueuedChatMessage>({
      listForEmployee: (empId) => listDesktopChatQueue(empId),
      remove: (id) => { removeDesktopChatQueue(id); },
      onInFlightChange: (_empId, item) => { inFlightHistory.push(item?.text ?? null); },
      dispatch: async (item) => {
        dispatched.push({
          id: item.id,
          text: item.text,
          mode: item.mode,
          attachmentIds: item.attachmentIds,
        });
        const gate = gates[dispatched.length - 1];
        return gate.promise;
      },
    });

    const p1 = enqueueDesktopChatQueue({ id: 'req_1', employeeId: 'cosner', text: 'First prompt', attachmentIds: ['att_1'], mode: 'agent' });
    const drainPromise = drainer.drain('cosner');
    // While turn #1 is still unresolved, owner immediately sends #2 and #3.
    const p2 = enqueueDesktopChatQueue({ id: 'req_2', employeeId: 'cosner', text: 'Second prompt', attachmentIds: [], mode: 'plan' });
    void drainer.drain('cosner');
    const p3 = enqueueDesktopChatQueue({ id: 'req_3', employeeId: 'cosner', text: 'Third prompt', attachmentIds: ['att_3'], mode: 'ask' });
    void drainer.drain('cosner');

    expect(dispatched.map((d) => d.text)).toEqual(['First prompt']);
    expect(drainer.getInFlight('cosner')?.id).toBe(p1.id);
    const waitingWhileTurn1 = waitingQueuedMessagesForEmployee(
      listDesktopChatQueue('cosner'),
      'cosner',
      drainer.getInFlight('cosner')?.id,
    );
    expect(waitingWhileTurn1.map((item) => item.id)).toEqual([p2.id, p3.id]);

    // Resolve turn #1 -> turn #2 dispatches automatically without user clicks.
    turn1.resolve('delivered');
    await new Promise((r) => setTimeout(r, 0));
    expect(dispatched.map((d) => d.text)).toEqual(['First prompt', 'Second prompt']);
    expect(drainer.getInFlight('cosner')?.id).toBe(p2.id);

    // Resolve turn #2 -> turn #3 dispatches automatically.
    turn2.resolve('delivered');
    await new Promise((r) => setTimeout(r, 0));
    expect(dispatched.map((d) => d.text)).toEqual(['First prompt', 'Second prompt', 'Third prompt']);
    expect(dispatched[2]).toEqual({
      id: 'req_3',
      text: 'Third prompt',
      mode: 'ask',
      attachmentIds: ['att_3'],
    });

    // Resolve turn #3 -> queue is completely empty and idle.
    turn3.resolve('delivered');
    await drainPromise;
    expect(listDesktopChatQueue('cosner')).toEqual([]);
    expect(drainer.getInFlight('cosner')).toBeNull();
    expect(inFlightHistory.at(-1)).toBeNull();
  });

  it('allows editing, reordering, and removing queued items while turn #1 is still running without touching the in-flight turn', async () => {
    const turn1 = deferred<'delivered'>();
    const turnNext = deferred<'delivered'>();
    const dispatched: Array<{ id: string; text: string }> = [];

    const drainer = createPerEmployeeQueueDrainer<QueuedChatMessage>({
      listForEmployee: (empId) => listDesktopChatQueue(empId),
      remove: (id) => { removeDesktopChatQueue(id); },
      dispatch: async (item) => {
        dispatched.push({ id: item.id, text: item.text });
        return dispatched.length === 1 ? turn1.promise : turnNext.promise;
      },
    });

    const p1 = enqueueDesktopChatQueue({ id: 'req_1', employeeId: 'cosner', text: 'Turn 1', attachmentIds: [] });
    const drainPromise = drainer.drain('cosner');
    const p2 = enqueueDesktopChatQueue({ id: 'req_2', employeeId: 'cosner', text: 'Turn 2', attachmentIds: [] });
    const p3 = enqueueDesktopChatQueue({ id: 'req_3', employeeId: 'cosner', text: 'Turn 3', attachmentIds: [] });

    const locked = drainer.getInFlightIds();
    // In-flight item cannot be edited, reordered, or removed.
    updateDesktopChatQueueText(p1.id, 'Hacked Turn 1', locked);
    reorderDesktopChatQueue(p1.id, 'down', locked);
    removeDesktopChatQueue(p1.id, locked);
    expect(listDesktopChatQueue('cosner')[0]?.text).toBe('Turn 1');

    // Edit Turn 2 and move Turn 3 ahead of Turn 2, then remove Turn 2 — all while Turn 1 is running.
    updateDesktopChatQueueText(p2.id, 'Turn 2 edited', locked);
    expect(listDesktopChatQueue('cosner').find((i) => i.id === p2.id)?.text).toBe('Turn 2 edited');

    reorderDesktopChatQueue(p3.id, 'up', locked);
    expect(waitingQueuedMessagesForEmployee(listDesktopChatQueue('cosner'), 'cosner', p1.id).map((i) => i.id))
      .toEqual([p3.id, p2.id]);

    removeDesktopChatQueue(p2.id, locked);
    expect(waitingQueuedMessagesForEmployee(listDesktopChatQueue('cosner'), 'cosner', p1.id).map((i) => i.id))
      .toEqual([p3.id]);

    updateDesktopChatQueueText(p3.id, 'Turn 3 edited', locked);

    // Finish Turn 1 -> edited Turn 3 dispatches next (Turn 2 was removed).
    turn1.resolve('delivered');
    await new Promise((r) => setTimeout(r, 0));
    expect(dispatched).toEqual([
      { id: 'req_1', text: 'Turn 1' },
      { id: 'req_3', text: 'Turn 3 edited' },
    ]);

    turnNext.resolve('delivered');
    await drainPromise;
    expect(listDesktopChatQueue('cosner')).toEqual([]);
  });

  it('supports Phone outbox edit, reorder, and in-flight isolation against background flush', async () => {
    const a = enqueuePhoneChatOutbox({ id: 'out_1', employeeId: 'cosner', text: 'Phone 1', attachmentIds: [] });
    const b = enqueuePhoneChatOutbox({ id: 'out_2', employeeId: 'cosner', text: 'Phone 2', attachmentIds: [] });
    const c = enqueuePhoneChatOutbox({ id: 'out_3', employeeId: 'cosner', text: 'Phone 3', attachmentIds: [] });

    markPhoneChatOutboxInFlight(a.id);

    // Background global flush must skip employee while turn #1 is actively in flight.
    const bgSent: string[] = [];
    const bgRes = await flushPhoneChatOutbox(async (item) => {
      bgSent.push(item.id);
      return true;
    });
    expect(bgSent).toEqual([]);
    expect(bgRes.remaining).toBe(3);

    // Waiting items can be edited and reordered while Phone 1 is in flight.
    updatePhoneChatOutboxText(b.id, 'Phone 2 updated');
    reorderPhoneChatOutbox(c.id, 'up');
    const waiting = waitingQueuedMessagesForEmployee(listPhoneChatOutbox('cosner'), 'cosner', a.id);
    expect(waiting.map((item: PhoneChatOutboxItem) => ({ id: item.id, text: item.text }))).toEqual([
      { id: 'out_3', text: 'Phone 3' },
      { id: 'out_2', text: 'Phone 2 updated' },
    ]);

    // Clearing in-flight allows reconnect flush to deliver in preserved FIFO order.
    clearPhoneChatOutboxInFlight(a.id);
    removePhoneChatOutbox(a.id);
    const flushed: string[] = [];
    await flushPhoneChatOutbox(async (item) => {
      flushed.push(item.text);
      return true;
    });
    expect(flushed).toEqual(['Phone 3', 'Phone 2 updated']);
  });

  it('AgentWorkbench keeps Send, Attach, Paste, and queue controls enabled while employee is thinking', () => {
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(AgentWorkbench, {
          employeeTitle: 'Cosner',
          employeeId: 'cosner',
          conversationId: 'conv_1',
          events: [],
          intents: [],
          peers: [],
          sending: true,
          thinking: true,
          pendingMessage: 'First prompt still thinking',
          queuedMessages: [
            {
              id: 'q1',
              employeeId: 'cosner',
              conversationId: 'conv_1',
              text: 'Second queued prompt',
              attachmentIds: [],
              mode: 'agent',
              createdAt: '2026-12-09T10:00:00.000Z',
            },
            {
              id: 'q2',
              employeeId: 'cosner',
              conversationId: 'conv_1',
              text: 'Third queued prompt',
              attachmentIds: ['att_1'],
              mode: 'plan',
              createdAt: '2026-12-09T10:00:05.000Z',
            },
          ],
          draft: 'Fourth prompt ready to queue',
          onDraft: () => {},
          onSend: async () => true,
          onReport: () => {},
          onSelectPeer: () => {},
          onCommand: async () => true,
          onEditQueuedMessage: () => {},
          onReorderQueuedMessage: () => {},
          onRemoveQueuedMessage: () => {},
        }),
      ),
    );

    // Send button is NEVER disabled while sending/thinking is true and draft is non-empty.
    const sendBtnMatch = html.match(/<button[^>]*data-testid="workforce-send"[^>]*>([^<]*)<\/button>/);
    expect(sendBtnMatch).not.toBeNull();
    expect(sendBtnMatch?.[0]).not.toMatch(/\bdisabled\b/);
    expect(sendBtnMatch?.[1]).toBe('Queue');

    // Attach and Paste buttons remain enabled while thinking.
    const attachMatch = html.match(/<(?:button|label)[^>]*data-testid="workforce-attach-files"[^>]*>/);
    expect(attachMatch).not.toBeNull();
    expect(attachMatch?.[0]).not.toMatch(/\bdisabled\b/);

    const pasteMatch = html.match(/<button[^>]*data-testid="workforce-attach-paste"[^>]*>/);
    expect(pasteMatch).not.toBeNull();
    expect(pasteMatch?.[0]).not.toMatch(/\bdisabled\b/);

    // Live thinking indicator and visible FIFO queue strip with Queued (#1), Queued (#2) badges and controls.
    expect(html).toContain('data-testid="chat-thinking"');
    expect(html).toContain('data-testid="workforce-send-queue"');
    expect(html).toContain('Queued (#1)');
    expect(html).toContain('Queued (#2)');
    expect(html).toContain('Second queued prompt');
    expect(html).toContain('Third queued prompt');

    // Edit and Remove buttons on queued items are enabled while thinking.
    const editBtn = html.match(/<button[^>]*data-testid="workforce-queue-edit-q1"[^>]*>/);
    expect(editBtn).not.toBeNull();
    expect(editBtn?.[0]).not.toMatch(/\bdisabled\b/);

    const removeBtn = html.match(/<button[^>]*data-testid="workforce-queue-remove-q1"[^>]*>/);
    expect(removeBtn).not.toBeNull();
    expect(removeBtn?.[0]).not.toMatch(/\bdisabled\b/);
  });

  it('WorkforcePage and PhoneConversation both wire non-blocking FIFO queue props to AgentWorkbench', () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const desktopSource = readFileSync(path.resolve(dir, 'WorkforcePage.tsx'), 'utf8');
    const phoneSource = readFileSync(path.resolve(dir, '../../phone/PhoneConversation.tsx'), 'utf8');

    // Desktop must NOT lock AgentWorkbench sending on pending !== null.
    expect(desktopSource).not.toContain('sending={sending || pending !== null}');
    expect(desktopSource).toContain('thinking={activeInFlight !== null}');
    expect(desktopSource).toContain('queuedMessages={waitingQueueForSelected}');
    expect(desktopSource).toContain('onEditQueuedMessage=');
    expect(desktopSource).toContain('onReorderQueuedMessage=');
    expect(desktopSource).toContain('onRemoveQueuedMessage=');

    // Phone must NOT lock AgentWorkbench sending on chat turn round-trip, and must scope pendingMessage per employee.
    expect(phoneSource).toContain('sending={false}');
    expect(phoneSource).toContain('thinking={Boolean(activeInFlight)}');
    expect(phoneSource).toContain('pendingMessage={activeInFlight?.text}');
    expect(phoneSource).not.toContain('pendingMessage={activeInFlight?.text || pending || undefined}');
    expect(phoneSource).toContain('queuedMessages={waitingQueuedItems}');
    expect(phoneSource).toContain('onEditQueuedMessage=');
    expect(phoneSource).toContain('onReorderQueuedMessage=');
    expect(phoneSource).toContain('onRemoveQueuedMessage=');
    expect(phoneSource).toContain('restoreDraftFromServer(item.text, item.employeeId, item.conversationId)');
  });

  it('prevents clearDraft race on Turn #1 attachments and isolates attachments across queued turns', () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const workbenchSource = readFileSync(path.resolve(dir, 'AgentWorkbench.tsx'), 'utf8');
    const sendClearBlock = workbenchSource.slice(
      workbenchSource.indexOf('const sendWithComposerClear ='),
      workbenchSource.indexOf('const pending = pendingIntentsForQueue'),
    );
    // Must NOT persist clearDraft on enqueue (races with Turn #1 say resolving attachmentIds).
    expect(sendClearBlock).not.toContain('clearComposerAttachments({ persist: true })');

    const serviceSource = readFileSync(path.resolve(dir, '../../../main/workforce/workforceService.ts'), 'utf8');
    expect(serviceSource).toContain('const explicitAttachmentIds = Array.isArray(input.attachmentIds);');
    expect(serviceSource).toContain('consumedAttachmentIds: attachmentIds');

    const attachmentSource = readFileSync(path.resolve(dir, '../../../main/workforce/chatAttachmentService.ts'), 'utf8');
    expect(attachmentSource).toContain('consumedAttachmentIds?: string[]');
    expect(attachmentSource).toContain('const remaining = d.attachments.filter((att) => !consumed.has(att.id));');
  });

  it('preserves consecutive attachment-only prompts on Phone and locks in-flight items during flushPhoneChatOutbox', async () => {
    const first = enqueuePhoneChatOutbox({
      id: 'out_att_1',
      employeeId: 'cosner',
      conversationId: 'conv_1',
      text: '(See attached files.)',
      attachmentIds: ['att_1'],
    });
    const second = enqueuePhoneChatOutbox({
      id: 'out_att_2',
      employeeId: 'cosner',
      conversationId: 'conv_1',
      text: '(See attached files.)',
      attachmentIds: ['att_2'],
    });
    expect(first.id).not.toBe(second.id);
    expect(listPhoneChatOutbox('cosner').map((item) => item.attachmentIds)).toEqual([
      ['att_1'],
      ['att_2'],
    ]);

    // While flushPhoneChatOutbox is actively sending item #1, item #1 is marked in-flight
    // so neither user edit/reorder nor PhoneConversation's drainer can race with it.
    const gate = deferred<boolean>();
    const flushPromise = flushPhoneChatOutbox(async (item) => {
      if (item.id === 'out_att_1') {
        expect(isPhoneChatOutboxInFlight('out_att_1')).toBe(true);
        expect(isPhoneChatOutboxEmployeeInFlight('cosner')).toBe(true);
        // Edit on in-flight item #1 must be ignored while flush is active.
        updatePhoneChatOutboxText('out_att_1', 'Attempted hijack');
        expect(listPhoneChatOutbox('cosner')[0]?.text).toBe('(See attached files.)');
        return gate.promise;
      }
      return true;
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(isPhoneChatOutboxInFlight('out_att_1')).toBe(true);

    gate.resolve(true);
    const res = await flushPromise;
    expect(res.sent).toBe(2);
    expect(res.remaining).toBe(0);
    expect(isPhoneChatOutboxInFlight('out_att_1')).toBe(false);
    expect(isPhoneChatOutboxEmployeeInFlight('cosner')).toBe(false);
  });

  it('does not leak Thinking or Queue state onto an idle employee when another employee is thinking', () => {
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(AgentWorkbench, {
          employeeTitle: 'Softeng',
          employeeId: 'softeng',
          conversationId: 'conv_2',
          events: [],
          intents: [],
          peers: [],
          sending: false,
          thinking: false,
          pendingMessage: undefined,
          queuedMessages: [],
          draft: 'Fresh prompt for Softeng',
          onDraft: () => {},
          onSend: async () => true,
          onReport: () => {},
          onSelectPeer: () => {},
          onCommand: async () => true,
        }),
      ),
    );
    const sendBtnMatch = html.match(/<button[^>]*data-testid="workforce-send"[^>]*>([^<]*)<\/button>/);
    expect(sendBtnMatch?.[1]).toBe('Send');
    expect(html).not.toContain('data-testid="chat-thinking"');
    expect(html).not.toContain('data-testid="chat-optimistic-you"');
    expect(html).not.toContain('data-testid="workforce-send-queue"');
  });
});
