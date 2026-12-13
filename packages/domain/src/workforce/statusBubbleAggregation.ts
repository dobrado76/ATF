/**
 * Aggregate consecutive Workforce chat Status messages into one bubble.
 *
 * Owner: this module (`@mmg/domain/workforce/statusBubbleAggregation`).
 * Presentation only — canonical events stay one record each for Work Log / audit.
 * Agent activity cards are already filtered out of the chat message list before
 * this runs, so “consecutive” matches what the owner sees.
 */

export type StatusAggregatableEvent = {
  id: string;
  title: string;
  category: string;
  at: string;
  detail?: string;
  artifactRefs?: string[];
};

export type ChatDisplayEventItem<T extends StatusAggregatableEvent = StatusAggregatableEvent> = {
  kind: 'event';
  event: T;
};

export type ChatDisplayStatusGroup<T extends StatusAggregatableEvent = StatusAggregatableEvent> = {
  kind: 'status_group';
  id: string;
  events: T[];
  at: string;
};

export type ChatDisplayItem<T extends StatusAggregatableEvent = StatusAggregatableEvent> =
  | ChatDisplayEventItem<T>
  | ChatDisplayStatusGroup<T>;

export function isStatusChatCategory(category: string): boolean {
  return category === 'status';
}

/** Split a single stored title into bullet lines when it already uses list markers. */
export function statusBulletItems(title: string): string[] {
  const only = title.trim();
  if (!only) return [];
  const lines = only.split(/\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length > 1 && lines.every((line) => /^[-•*]\s+\S/.test(line))) {
    return lines.map((line) => line.replace(/^[-•*]\s+/, '').trim()).filter(Boolean);
  }
  return [only];
}

/** Flatten one or more status titles into the lines shown in a Status bubble. */
export function flattenStatusTitles(titles: readonly string[]): string[] {
  const out: string[] = [];
  for (const title of titles) {
    for (const item of statusBulletItems(title)) {
      if (!item) continue;
      if (out[out.length - 1] === item) continue;
      out.push(item);
    }
  }
  return out;
}

/**
 * Grow a stored status title when appending another status line (push-time helper).
 * Single line stays plain; two or more become `• …` lines.
 */
export function growStatusBulletTitle(existing: string, addition: string): string {
  const items = flattenStatusTitles([existing, addition]);
  if (items.length <= 1) return items[0] ?? '';
  return items.map((item) => `• ${item}`).join('\n');
}

type GrowableStatusEvent = {
  category: string;
  title: string;
  at: string;
  detail?: string;
  correlationId?: string;
  assignmentTaskId?: string;
};

function sameStatusThread(prev: GrowableStatusEvent, next: GrowableStatusEvent): boolean {
  const prevConv = prev.correlationId ?? '';
  const nextConv = next.correlationId ?? '';
  if (prevConv || nextConv) return prevConv === nextConv;
  const prevTask = prev.assignmentTaskId ?? '';
  const nextTask = next.assignmentTaskId ?? '';
  if (prevTask || nextTask) return prevTask === nextTask;
  // Unscoped consecutive statuses (e.g. mock / hire notes) may still grow together.
  return true;
}

/**
 * When the newest chat-visible event is already a status, mutate it instead of pushing.
 * Skips hidden agent-activity detail events so consecutive Status bubbles still grow.
 * Only grows within the same conversation / assignment thread.
 * Returns true when the new status was folded into the previous event.
 */
export function tryGrowLastStatusEvent<T extends GrowableStatusEvent>(
  events: T[],
  next: T,
): boolean {
  if (!isStatusChatCategory(next.category)) return false;
  const addition = next.title.trim();
  if (!addition) return false;
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const prev = events[i]!;
    if (isHiddenAgentActivityEvent(prev)) continue;
    if (!isStatusChatCategory(prev.category)) return false;
    if (!sameStatusThread(prev, next)) return false;
    prev.title = growStatusBulletTitle(prev.title, addition);
    prev.at = next.at;
    return true;
  }
  return false;
}

export function appendOrGrowStatusEvent<T extends GrowableStatusEvent>(
  events: T[],
  next: T,
): void {
  if (tryGrowLastStatusEvent(events, next)) return;
  events.push(next);
}

function isHiddenAgentActivityEvent(item: { detail?: string }): boolean {
  if (!item.detail) return false;
  try {
    const parsed = JSON.parse(item.detail) as { kind?: unknown; source?: unknown };
    return Boolean(
      parsed
      && typeof parsed.kind === 'string'
      && typeof parsed.source === 'string',
    );
  } catch {
    return false;
  }
}

/**
 * Group consecutive `status` messages for chat rendering.
 * Non-status categories (and context dividers) always break the group.
 */
export function aggregateConsecutiveStatusMessages<T extends StatusAggregatableEvent>(
  messages: readonly T[],
): ChatDisplayItem<T>[] {
  const out: ChatDisplayItem<T>[] = [];
  let pending: T[] = [];

  const flush = () => {
    if (pending.length === 0) return;
    if (pending.length === 1) {
      out.push({ kind: 'event', event: pending[0]! });
    } else {
      const first = pending[0]!;
      const last = pending[pending.length - 1]!;
      out.push({
        kind: 'status_group',
        id: `status-group:${first.id}:${last.id}`,
        events: pending,
        at: last.at,
      });
    }
    pending = [];
  };

  for (const message of messages) {
    if (isStatusChatCategory(message.category)) {
      pending.push(message);
      continue;
    }
    flush();
    out.push({ kind: 'event', event: message });
  }
  flush();
  return out;
}
