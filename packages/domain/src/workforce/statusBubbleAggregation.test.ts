import { describe, expect, it } from 'vitest';
import {
  aggregateConsecutiveStatusMessages,
  appendOrGrowStatusEvent,
  flattenStatusTitles,
  growStatusBulletTitle,
  statusBulletItems,
  tryGrowLastStatusEvent,
} from './statusBubbleAggregation.js';

function msg(
  id: string,
  category: string,
  title: string,
  extra?: { detail?: string; at?: string },
) {
  return {
    id,
    category,
    title,
    at: extra?.at ?? `2026-01-01T00:00:0${id.length}Z`,
    ...(extra?.detail ? { detail: extra.detail } : {}),
  };
}

describe('statusBubbleAggregation', () => {
  it('leaves a single status as its own event', () => {
    const items = aggregateConsecutiveStatusMessages([
      msg('1', 'status', 'Started on branch wf/demo.'),
    ]);
    expect(items).toEqual([
      { kind: 'event', event: expect.objectContaining({ id: '1', category: 'status' }) },
    ]);
  });

  it('groups consecutive statuses into one status_group', () => {
    const items = aggregateConsecutiveStatusMessages([
      msg('1', 'instruction', 'Please fix the composer.'),
      msg('2', 'status', 'Started “Fix composer” on branch wf/demo.'),
      msg('3', 'status', 'Running the typecheck and the tests for the changed files.'),
      msg('4', 'status', 'desktop typecheck failed. Sending the errors back.'),
      msg('5', 'reply', 'Here is the report.'),
    ]);
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({ kind: 'event', event: { id: '1' } });
    expect(items[1]).toMatchObject({
      kind: 'status_group',
      id: 'status-group:2:4',
      events: [{ id: '2' }, { id: '3' }, { id: '4' }],
      at: expect.any(String),
    });
    expect(items[2]).toMatchObject({ kind: 'event', event: { id: '5' } });
  });

  it('breaks the group when a non-status message appears between statuses', () => {
    const items = aggregateConsecutiveStatusMessages([
      msg('1', 'status', 'First status.'),
      msg('2', 'reply', 'A reply.'),
      msg('3', 'status', 'Later status.'),
    ]);
    expect(items.map((item) => item.kind)).toEqual(['event', 'event', 'event']);
  });

  it('flattens bullet-marked titles and drops exact duplicate tails', () => {
    expect(statusBulletItems('Only one.')).toEqual(['Only one.']);
    expect(statusBulletItems('• Alpha\n• Beta')).toEqual(['Alpha', 'Beta']);
    expect(flattenStatusTitles(['• Alpha\n• Beta', 'Beta', 'Gamma'])).toEqual([
      'Alpha',
      'Beta',
      'Gamma',
    ]);
    expect(growStatusBulletTitle('Started.', 'Running checks.')).toBe(
      '• Started.\n• Running checks.',
    );
  });

  it('grows the previous chat-visible status instead of pushing a new event', () => {
    const events = [
      { ...msg('1', 'status', 'Started “Fix” on branch wf/demo.'), assignmentTaskId: 'task-1' },
      {
        ...msg('2', 'agent_activity', 'edit file', {
          detail: JSON.stringify({ kind: 'file', source: 'copilot_cli', name: 'edit' }),
        }),
        assignmentTaskId: 'task-1',
      },
    ];
    const grown = tryGrowLastStatusEvent(
      events,
      { ...msg('3', 'status', 'Running the typecheck and the tests for the changed files.'), assignmentTaskId: 'task-1' },
    );
    expect(grown).toBe(true);
    expect(events).toHaveLength(2);
    expect(events[0]!.title).toBe(
      '• Started “Fix” on branch wf/demo.\n• Running the typecheck and the tests for the changed files.',
    );
    appendOrGrowStatusEvent(events, msg('4', 'reply', 'Done.'));
    expect(events).toHaveLength(3);
    appendOrGrowStatusEvent(events, { ...msg('5', 'status', 'Taken out of the queue.'), assignmentTaskId: 'task-1' });
    expect(events).toHaveLength(4);
    expect(events[3]!.title).toBe('Taken out of the queue.');
  });

  it('does not grow a status into a different conversation thread', () => {
    const events = [
      { ...msg('1', 'status', 'Cosner joined Leadership.'), correlationId: undefined as string | undefined },
    ];
    const grown = tryGrowLastStatusEvent(
      events,
      {
        ...msg('2', 'status', 'BCC restarted while this chat turn was active. Automatically resuming the reply.'),
        correlationId: 'conv-1',
      },
    );
    expect(grown).toBe(false);
    appendOrGrowStatusEvent(events, {
      ...msg('2', 'status', 'BCC restarted while this chat turn was active. Automatically resuming the reply.'),
      correlationId: 'conv-1',
    });
    expect(events).toHaveLength(2);
    expect(events[1]!.title).toMatch(/Automatically resuming/i);
  });
});
