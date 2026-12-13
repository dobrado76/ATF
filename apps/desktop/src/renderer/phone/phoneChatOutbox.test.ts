import assert from 'node:assert/strict';
import { describe, it, beforeEach } from 'vitest';
import {
  clearPhoneChatOutbox,
  enqueuePhoneChatOutbox,
  flushPhoneChatOutbox,
  listPhoneChatOutbox,
  removePhoneChatOutbox,
  resetPhoneChatOutboxFlushLock,
} from './phoneChatOutbox';

const memory = new Map<string, string>();

beforeEach(() => {
  memory.clear();
  clearPhoneChatOutbox();
  resetPhoneChatOutboxFlushLock();
});

// Minimal localStorage for node:test
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => { memory.set(key, value); },
    removeItem: (key: string) => { memory.delete(key); },
  },
});

describe('phoneChatOutbox', () => {
  it('enqueues, lists, removes, and flushes in order', async () => {
    const a = enqueuePhoneChatOutbox({ employeeId: 'e1', text: 'one', attachmentIds: [] });
    const b = enqueuePhoneChatOutbox({ employeeId: 'e1', text: 'two', attachmentIds: [] });
    assert.equal(listPhoneChatOutbox('e1').length, 2);

    const sent: string[] = [];
    const result = await flushPhoneChatOutbox(async (item) => {
      sent.push(item.text);
      return true;
    });
    assert.deepEqual(sent, ['one', 'two']);
    assert.equal(result.sent, 2);
    assert.equal(result.remaining, 0);
    removePhoneChatOutbox(a.id);
    removePhoneChatOutbox(b.id);
    assert.equal(listPhoneChatOutbox().length, 0);
  });

  it('stops flush on first failure', async () => {
    enqueuePhoneChatOutbox({ employeeId: 'e1', text: 'one', attachmentIds: [] });
    enqueuePhoneChatOutbox({ employeeId: 'e1', text: 'two', attachmentIds: [] });
    const result = await flushPhoneChatOutbox(async (item) => item.text === 'one');
    assert.equal(result.sent, 1);
    assert.equal(result.remaining, 1);
    assert.equal(listPhoneChatOutbox()[0]?.text, 'two');
  });

  it('coalesces recent duplicate text for the same conversation', () => {
    const first = enqueuePhoneChatOutbox({
      employeeId: 'e1',
      conversationId: 'c1',
      text: 'same',
      attachmentIds: [],
    });
    const second = enqueuePhoneChatOutbox({
      employeeId: 'e1',
      conversationId: 'c1',
      text: 'same',
      attachmentIds: ['att'],
    });
    assert.equal(second.id, first.id);
    assert.equal(listPhoneChatOutbox('e1').length, 1);
  });

  it('upserts the same outbox id instead of duplicating', () => {
    enqueuePhoneChatOutbox({ id: 'req_1', employeeId: 'e1', text: 'hello', attachmentIds: [] });
    enqueuePhoneChatOutbox({ id: 'req_1', employeeId: 'e1', text: 'hello again', attachmentIds: [] });
    const listed = listPhoneChatOutbox('e1');
    assert.equal(listed.length, 1);
    assert.equal(listed[0]?.text, 'hello again');
  });

  it('shares one in-flight flush so reopen does not double-send', async () => {
    enqueuePhoneChatOutbox({ employeeId: 'e1', text: 'once', attachmentIds: [] });
    let concurrent = 0;
    let maxConcurrent = 0;
    let sends = 0;
    const send = async () => {
      concurrent += 1;
      maxConcurrent = Math.max(maxConcurrent, concurrent);
      sends += 1;
      await new Promise((r) => setTimeout(r, 30));
      concurrent -= 1;
      return true;
    };
    const [a, b] = await Promise.all([flushPhoneChatOutbox(send), flushPhoneChatOutbox(send)]);
    assert.equal(maxConcurrent, 1);
    assert.equal(sends, 1);
    assert.equal(a.sent, 1);
    assert.equal(b.sent, 1);
    assert.equal(listPhoneChatOutbox().length, 0);
  });

  it('kill mid-send leaves a durable record that reopen flushes once with the same id', async () => {
    // Simulate: enqueue before composer clear, then WebView dies before remove/ACK.
    const item = enqueuePhoneChatOutbox({
      id: 'outbox_kill_mid_send',
      employeeId: 'e1',
      conversationId: 'c1',
      text: 'Crafted owner prompt',
      attachmentIds: ['att_1'],
      mode: 'agent',
    });
    assert.equal(listPhoneChatOutbox('e1').length, 1);
    assert.equal(listPhoneChatOutbox('e1')[0]?.id, 'outbox_kill_mid_send');
    assert.equal(listPhoneChatOutbox('e1')[0]?.text, 'Crafted owner prompt');
    assert.deepEqual(listPhoneChatOutbox('e1')[0]?.attachmentIds, ['att_1']);
    assert.equal(listPhoneChatOutbox('e1')[0]?.mode, 'agent');

    const seenIds: string[] = [];
    const result = await flushPhoneChatOutbox(async (row) => {
      seenIds.push(row.id);
      return true;
    });
    assert.deepEqual(seenIds, [item.id]);
    assert.equal(result.sent, 1);
    assert.equal(listPhoneChatOutbox().length, 0);

    // Second flush (duplicate reopen) must not re-post.
    const again = await flushPhoneChatOutbox(async () => {
      seenIds.push('should-not-run');
      return true;
    });
    assert.equal(again.sent, 0);
    assert.deepEqual(seenIds, [item.id]);
  });

  it('duplicate clientRequestId upserts instead of double-queuing', () => {
    enqueuePhoneChatOutbox({
      id: 'req_stable',
      employeeId: 'e1',
      text: 'same turn',
      attachmentIds: [],
      mode: 'ask',
    });
    enqueuePhoneChatOutbox({
      id: 'req_stable',
      employeeId: 'e1',
      text: 'same turn',
      attachmentIds: [],
      mode: 'ask',
    });
    assert.equal(listPhoneChatOutbox('e1').length, 1);
    assert.equal(listPhoneChatOutbox('e1')[0]?.id, 'req_stable');
  });
});
