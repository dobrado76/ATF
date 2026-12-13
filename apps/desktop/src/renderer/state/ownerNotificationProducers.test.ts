import { beforeEach, describe, expect, it } from 'vitest';
import { useNotifications } from './notifications';
import {
  detectNewAwaitingReviewTasks,
  emitAwaitingReviewNotifications,
  listOwnerReviewableTaskIds,
  OWNER_NOTIFICATION_KIND_AWAITING_REVIEW,
  type OwnerNotificationDesk,
  type OwnerReviewableTask,
} from './ownerNotificationProducers';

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

function desk(
  tasks: OwnerReviewableTask[],
  engineering?: OwnerNotificationDesk['engineering'],
): OwnerNotificationDesk {
  return { snapshot: { tasks }, engineering };
}

describe('awaiting_review Owner notification producer', () => {
  beforeEach(() => {
    installMemoryStorage();
    useNotifications.setState({ items: [] });
  });

  it('emits one Owner notification when Softeng work enters awaiting_review after QA clears', () => {
    const before = desk([
      {
        id: 'TASK-SHIP',
        title: 'Ship toast overlay',
        assignment: { lifecycle: 'executing' },
      },
    ]);
    expect(listOwnerReviewableTaskIds(before)).toEqual([]);

    const after = desk([
      {
        id: 'TASK-SHIP',
        title: 'Ship toast overlay',
        assignment: { lifecycle: 'awaiting_review' },
      },
    ]);
    const newcomers = detectNewAwaitingReviewTasks(listOwnerReviewableTaskIds(before), after);
    expect(newcomers).toHaveLength(1);

    const created = emitAwaitingReviewNotifications(newcomers);
    expect(created).toHaveLength(1);
    expect(created[0]?.kind).toBe(OWNER_NOTIFICATION_KIND_AWAITING_REVIEW);
    expect(created[0]?.taskId).toBe('TASK-SHIP');
    expect(created[0]?.message).toContain('Ship toast overlay');
    expect(created[0]?.href).toContain('review=TASK-SHIP');

    // Same task again must not spam.
    expect(emitAwaitingReviewNotifications(newcomers)).toHaveLength(0);
    expect(useNotifications.getState().items).toHaveLength(1);
  });

  it('skips tasks still in live QA (qaReviewing)', () => {
    const withQa = desk(
      [
        {
          id: 'TASK-QA',
          title: 'Still in QA',
          assignment: { lifecycle: 'awaiting_review' },
        },
      ],
      { qaReviewing: ['TASK-QA'] },
    );
    expect(listOwnerReviewableTaskIds(withQa)).toEqual([]);
    expect(detectNewAwaitingReviewTasks([], withQa)).toHaveLength(0);
  });
});
