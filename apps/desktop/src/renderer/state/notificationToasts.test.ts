import { describe, expect, it } from 'vitest';
import type { AppNotification } from './notifications';
import {
  mergeToastIds,
  planNewToastIds,
  pruneToastIds,
  selectUnreadToastItems,
} from './notificationToasts';

function note(id: string, overrides: Partial<AppNotification> = {}): AppNotification {
  return {
    id,
    tone: 'info',
    message: `Message ${id}`,
    createdAt: Date.now(),
    read: false,
    ...overrides,
  };
}

describe('notificationToasts', () => {
  it('selectUnreadToastItems drops read and missing ids', () => {
    const items = [note('a'), note('b', { read: true }), note('c')];
    const visible = selectUnreadToastItems(['a', 'b', 'c', 'gone'], items);
    expect(visible.map((i) => i.id)).toEqual(['a', 'c']);
  });

  it('pruneToastIds removes markRead / dismissed / cleared ids from the stack', () => {
    const unread = [note('a'), note('b')];
    expect(pruneToastIds(['a', 'b'], unread)).toEqual(['a', 'b']);

    const afterMarkRead = [note('a', { read: true }), note('b')];
    expect(pruneToastIds(['a', 'b'], afterMarkRead)).toEqual(['b']);

    const afterDismiss = [note('b')];
    expect(pruneToastIds(['a', 'b'], afterDismiss)).toEqual(['b']);

    expect(pruneToastIds(['a', 'b'], [])).toEqual([]);
  });

  it('markRead removes toast; toast does not reappear after read', () => {
    const seen = new Set<string>();
    const unread = [note('n1')];
    const planned = planNewToastIds({ items: unread, seenIds: seen, panelOpen: false });
    expect(planned.enqueueIds).toEqual(['n1']);
    let stack = mergeToastIds([], planned.enqueueIds);
    expect(selectUnreadToastItems(stack, unread).map((i) => i.id)).toEqual(['n1']);

    const afterRead = [note('n1', { read: true })];
    stack = pruneToastIds(stack, afterRead);
    expect(stack).toEqual([]);
    expect(selectUnreadToastItems(stack, afterRead)).toEqual([]);

    // Re-planning with the same seen set must not re-enqueue a read item.
    const again = planNewToastIds({ items: afterRead, seenIds: seen, panelOpen: false });
    expect(again.enqueueIds).toEqual([]);
    stack = mergeToastIds(stack, again.enqueueIds);
    expect(selectUnreadToastItems(stack, afterRead)).toEqual([]);
  });

  it('notify while panel open then markRead → never shows a toast', () => {
    const seen = new Set<string>();
    const unread = [note('n2')];
    const whileOpen = planNewToastIds({ items: unread, seenIds: seen, panelOpen: true });
    expect(whileOpen.enqueueIds).toEqual([]);
    expect(seen.has('n2')).toBe(true);

    const afterRead = [note('n2', { read: true })];
    // Panel closes after Owner handled the row — still no toast.
    const afterClose = planNewToastIds({ items: afterRead, seenIds: seen, panelOpen: false });
    expect(afterClose.enqueueIds).toEqual([]);
    expect(selectUnreadToastItems(['n2'], afterRead)).toEqual([]);
  });

  it('mark read before/as toast would show (panel closed race) → no toast', () => {
    const seen = new Set<string>();
    // Owner marked read before the enqueue effect observed the push.
    const alreadyRead = [note('n3', { read: true })];
    const planned = planNewToastIds({ items: alreadyRead, seenIds: seen, panelOpen: false });
    expect(planned.enqueueIds).toEqual([]);
    expect(seen.has('n3')).toBe(true);
  });

  it('mergeToastIds prepends and caps the stack', () => {
    expect(mergeToastIds(['a', 'b'], ['c'], 3)).toEqual(['c', 'a', 'b']);
    expect(mergeToastIds(['a', 'b', 'c'], ['d', 'e'], 3)).toEqual(['d', 'e', 'a']);
  });
});
