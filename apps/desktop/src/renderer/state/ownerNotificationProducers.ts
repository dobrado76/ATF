/**
 * Owner notification producers — explicit lifecycle hooks into NotificationCenter.
 * Not a second Attention / Executive inbox bus. Add kinds here without rewriting the toast surface.
 */

import { listOwnerBoardReviews, type EngineeringReviewExclusion } from '../modules/workforce/pendingEngineeringReviews';
import { notify, type AppNotification, type NotificationMeta, type NotificationTone } from './notifications';

export const OWNER_NOTIFICATION_KIND_AWAITING_REVIEW = 'awaiting_review';

export type OwnerNotificationProducerKind = typeof OWNER_NOTIFICATION_KIND_AWAITING_REVIEW;

export type OwnerReviewableTask = {
  id: string;
  title?: string;
  assignment?: { lifecycle?: string };
};

export type OwnerNotificationDesk = {
  snapshot?: { tasks?: OwnerReviewableTask[] };
  engineering?: EngineeringReviewExclusion & {
    branches?: Record<string, string>;
  };
};

export type OwnerNotificationDraft = {
  tone: NotificationTone;
  message: string;
  meta: NotificationMeta;
};

type Producer = {
  kind: OwnerNotificationProducerKind;
  /** Build a draft for a newly owner-reviewable task, or null to skip. */
  fromAwaitingReviewTask: (task: OwnerReviewableTask) => OwnerNotificationDraft | null;
};

/** Desktop deep-link into Workforce Verify dialog. */
export function ownerReviewHrefDesktop(taskId: string): string {
  return `/workforce?review=${encodeURIComponent(taskId)}`;
}

/** Phone deep-link into Approvals (engineering review list). */
export function ownerReviewHrefPhone(taskId: string): string {
  return `/phone/approvals?review=${encodeURIComponent(taskId)}`;
}

function taskTitle(task: OwnerReviewableTask): string {
  const title = typeof task.title === 'string' ? task.title.trim() : '';
  return title || task.id;
}

const awaitingReviewProducer: Producer = {
  kind: OWNER_NOTIFICATION_KIND_AWAITING_REVIEW,
  fromAwaitingReviewTask: (task) => {
    const title = taskTitle(task);
    return {
      tone: 'info',
      message: `Waiting for you: “${title}” is ready to Verify.`,
      meta: {
        kind: OWNER_NOTIFICATION_KIND_AWAITING_REVIEW,
        taskId: task.id,
        href: ownerReviewHrefDesktop(task.id),
        dedupeKey: `${OWNER_NOTIFICATION_KIND_AWAITING_REVIEW}:${task.id}`,
      },
    };
  },
};

/** Registry — append future status kinds here. */
export const OWNER_NOTIFICATION_PRODUCERS: ReadonlyArray<Producer> = [awaitingReviewProducer];

export function getOwnerNotificationProducer(kind: OwnerNotificationProducerKind): Producer | undefined {
  return OWNER_NOTIFICATION_PRODUCERS.find((p) => p.kind === kind);
}

/**
 * Tasks currently owner-reviewable — same Owner board list as Waiting for you / Phone Verify.
 */
export function listOwnerReviewableTaskIds(desk: OwnerNotificationDesk | null | undefined): string[] {
  return listOwnerBoardReviews(desk?.snapshot?.tasks ?? [], {
    branches: desk?.engineering?.branches,
    running: desk?.engineering?.running,
    queued: desk?.engineering?.queued,
    qaReviewing: desk?.engineering?.qaReviewing,
  })
    .filter((item) => item.lifecycle === 'awaiting_review')
    .map((item) => item.id);
}

export function listOwnerReviewableTasks(desk: OwnerNotificationDesk | null | undefined): OwnerReviewableTask[] {
  const idSet = new Set(listOwnerReviewableTaskIds(desk));
  return (desk?.snapshot?.tasks ?? []).filter((task) => idSet.has(task.id));
}

/**
 * Diff previous vs current reviewable task ids; returns tasks that newly entered awaiting_review.
 */
export function detectNewAwaitingReviewTasks(
  previousIds: ReadonlySet<string> | readonly string[],
  desk: OwnerNotificationDesk | null | undefined,
): OwnerReviewableTask[] {
  const prev = previousIds instanceof Set ? previousIds : new Set(previousIds);
  const nextTasks = listOwnerReviewableTasks(desk);
  return nextTasks.filter((task) => !prev.has(task.id));
}

/**
 * Emit Owner notifications for tasks newly in awaiting_review. Dedupe is enforced by notify(meta.taskId/kind).
 */
export function emitAwaitingReviewNotifications(
  tasks: readonly OwnerReviewableTask[],
  options?: { hrefForTask?: (taskId: string) => string },
): AppNotification[] {
  const producer = getOwnerNotificationProducer(OWNER_NOTIFICATION_KIND_AWAITING_REVIEW);
  if (!producer) return [];
  const created: AppNotification[] = [];
  for (const task of tasks) {
    const draft = producer.fromAwaitingReviewTask(task);
    if (!draft) continue;
    const href = options?.hrefForTask?.(task.id) ?? draft.meta.href;
    const result = notify(draft.tone, draft.message, { ...draft.meta, href });
    if (result) created.push(result);
  }
  return created;
}
