/**
 * Scheduling + flow-analytics helpers for the Kanban/Calendar layers.
 * Pure functions over task-like records; no I/O.
 */
export interface SchedulableTask {
  id: string;
  title?: string;
  status?: string;
  scheduledStart?: string;
  scheduledEnd?: string;
  /** Google Calendar–style all-day: date span only, no timed conflict. */
  allDay?: boolean;
  dueAt?: string;
  startAt?: string;
  completedAt?: string;
  assignee?: string;
}

export interface ScheduleConflict {
  a: string;
  b: string;
  /** Human-readable labels for UI (never expose raw ids when a title exists). */
  aTitle?: string;
  bTitle?: string;
  overlapStart: string;
  overlapEnd: string;
}

/** Legacy calendar drops used fixed 09:00–17:00 UTC work blocks without real times. */
export function isImplicitAllDayBlock(startIso?: string, endIso?: string): boolean {
  if (!startIso || !endIso) return false;
  const start = Date.parse(startIso);
  const end = Date.parse(endIso);
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return false;
  const s = new Date(start);
  const e = new Date(end);
  const startIsNine =
    s.getUTCHours() === 9 && s.getUTCMinutes() === 0 && s.getUTCSeconds() === 0;
  const endIsFive =
    e.getUTCHours() === 17 && e.getUTCMinutes() === 0 && e.getUTCSeconds() === 0;
  return startIsNine && endIsFive;
}

export function isTimedSchedule(task: SchedulableTask): boolean {
  if (task.allDay === true) return false;
  if (task.allDay === false) {
    return Boolean(task.scheduledStart && task.scheduledEnd);
  }
  // Missing allDay: treat legacy 09–17 stamps as all-day (not conflicts).
  if (isImplicitAllDayBlock(task.scheduledStart, task.scheduledEnd)) return false;
  return Boolean(task.scheduledStart && task.scheduledEnd);
}

/**
 * Detect overlapping timed work blocks.
 * All-day / date-only spans never conflict (multiple all-day entries on one day are fine).
 * When both tasks have an assignee, only same-assignee overlaps count.
 */
export function detectConflicts(tasks: SchedulableTask[]): ScheduleConflict[] {
  const blocks = tasks
    .filter(isTimedSchedule)
    .map((t) => ({
      id: t.id,
      title: t.title?.trim() || undefined,
      assignee: t.assignee?.trim() || undefined,
      start: Date.parse(t.scheduledStart ?? ''),
      end: Date.parse(t.scheduledEnd ?? ''),
    }))
    .filter((b) => !Number.isNaN(b.start) && !Number.isNaN(b.end) && b.end > b.start)
    .sort((a, b) => a.start - b.start);

  const conflicts: ScheduleConflict[] = [];
  for (let i = 0; i < blocks.length; i++) {
    for (let j = i + 1; j < blocks.length; j++) {
      const a = blocks[i]!;
      const b = blocks[j]!;
      if (b.start >= a.end) break;
      if (a.assignee && b.assignee && a.assignee !== b.assignee) continue;
      const overlapStart = Math.max(a.start, b.start);
      const overlapEnd = Math.min(a.end, b.end);
      if (overlapEnd > overlapStart) {
        conflicts.push({
          a: a.id,
          b: b.id,
          aTitle: a.title,
          bTitle: b.title,
          overlapStart: new Date(overlapStart).toISOString(),
          overlapEnd: new Date(overlapEnd).toISOString(),
        });
      }
    }
  }
  return conflicts;
}

export interface FlowAnalytics {
  throughput: number;
  avgCycleTimeDays: number | null;
  wipByStatus: Record<string, number>;
}

/** Compute simple flow metrics: throughput (completed in window), avg cycle time, WIP by status. */
export function flowAnalytics(tasks: SchedulableTask[], windowDays = 30): FlowAnalytics {
  const now = Date.now();
  const windowStart = now - windowDays * 86_400_000;
  let throughput = 0;
  const cycleTimes: number[] = [];
  const wipByStatus: Record<string, number> = {};

  for (const t of tasks) {
    const status = t.status ?? 'inbox';
    if (status !== 'completed' && status !== 'cancelled' && status !== 'archived') {
      wipByStatus[status] = (wipByStatus[status] ?? 0) + 1;
    }
    const completed = Date.parse(t.completedAt ?? '');
    if (!Number.isNaN(completed) && completed >= windowStart) {
      throughput++;
      const started = Date.parse(t.startAt ?? '');
      if (!Number.isNaN(started) && completed >= started) {
        cycleTimes.push((completed - started) / 86_400_000);
      }
    }
  }

  const avgCycleTimeDays =
    cycleTimes.length > 0
      ? Math.round((cycleTimes.reduce((a, b) => a + b, 0) / cycleTimes.length) * 10) / 10
      : null;

  return { throughput, avgCycleTimeDays, wipByStatus };
}

/** Tasks with a due date or scheduled block that fall on a given calendar day (local ISO date). */
export function tasksOnDay(tasks: SchedulableTask[], isoDate: string): {
  due: SchedulableTask[];
  scheduled: SchedulableTask[];
} {
  const due = tasks.filter((t) => (t.dueAt ?? '').slice(0, 10) === isoDate);
  const scheduled = tasks.filter((t) => {
    const start = (t.scheduledStart ?? '').slice(0, 10);
    const end = (t.scheduledEnd ?? t.scheduledStart ?? '').slice(0, 10);
    return start && isoDate >= start && isoDate <= end;
  });
  return { due, scheduled };
}

/** Build all-day UTC bounds for inclusive calendar dates (YYYY-MM-DD). */
export function allDayBounds(startDay: string, endDay = startDay): { start: string; end: string } {
  return {
    start: `${startDay}T00:00:00.000Z`,
    end: `${endDay}T23:59:59.999Z`,
  };
}
