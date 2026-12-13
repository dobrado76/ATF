import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearNotifications,
  clearReadNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notify,
  OWNER_NOTIFICATIONS_STORAGE_KEY,
  useNotifications,
} from './notifications';

function installMemoryStorage(): void {
  const map = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => {
        map.set(key, String(value));
      },
      removeItem: (key: string) => {
        map.delete(key);
      },
      clear: () => map.clear(),
    },
  });
}

describe('Owner notifications store', () => {
  beforeEach(() => {
    installMemoryStorage();
    useNotifications.setState({ items: [] });
  });

  it('notify pushes unread items with optional meta', () => {
    const created = notify('info', 'Hello owner', {
      kind: 'awaiting_review',
      taskId: 'TASK-1',
      href: '/workforce?review=TASK-1',
    });
    expect(created?.message).toBe('Hello owner');
    expect(created?.read).toBe(false);
    expect(created?.taskId).toBe('TASK-1');
    expect(useNotifications.getState().items).toHaveLength(1);
  });

  it('dedupes by kind+taskId so awaiting_review does not spam', () => {
    expect(notify('info', 'First', { kind: 'awaiting_review', taskId: 'T1' })).not.toBeNull();
    expect(notify('info', 'Second', { kind: 'awaiting_review', taskId: 'T1' })).toBeNull();
    expect(useNotifications.getState().items).toHaveLength(1);
  });

  it('markRead / markAllRead / clearRead / clear behave as expected', () => {
    notify('info', 'A', { kind: 'awaiting_review', taskId: 'A' });
    notify('warning', 'B', { kind: 'awaiting_review', taskId: 'B' });
    const [first] = useNotifications.getState().items;
    markNotificationRead(first!.id);
    expect(useNotifications.getState().items.find((i) => i.id === first!.id)?.read).toBe(true);

    markAllNotificationsRead();
    expect(useNotifications.getState().items.every((i) => i.read)).toBe(true);

    clearReadNotifications();
    expect(useNotifications.getState().items).toHaveLength(0);

    notify('info', 'C');
    clearNotifications();
    expect(useNotifications.getState().items).toHaveLength(0);
  });

  it('persists history under mmg.owner.notifications.v1', () => {
    notify('success', 'Saved', { kind: 'reminder', taskId: 'R1' });
    const raw = localStorage.getItem(OWNER_NOTIFICATIONS_STORAGE_KEY);
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!) as { items: Array<{ message: string }> };
    expect(parsed.items[0]?.message).toBe('Saved');
  });
});
