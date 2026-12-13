/**
 * Work Gantt model — pure helpers over canonical tasks + sprint windows.
 * No Electron / React / filesystem. Library JSON tasks remain the source of truth.
 */

export type GanttDateSource = 'scheduled' | 'planned' | 'completed_fallback';

export type GanttZoomLevel = 'day' | 'week' | 'month';

export const GANTT_ZOOM_PX_PER_DAY: Readonly<Record<GanttZoomLevel, number>> = {
  day: 32,
  week: 16,
  month: 6,
};

export const GANTT_WINDOW_BUFFER_DAYS: Readonly<
  Record<GanttZoomLevel, { before: number; after: number; extendStep: number; navStep: number }>
> = {
  day: { before: 90, after: 120, extendStep: 60, navStep: 14 },
  week: { before: 120, after: 180, extendStep: 90, navStep: 30 },
  month: { before: 180, after: 365, extendStep: 180, navStep: 90 },
};

export type GanttDateWindow = {
  rangeStart: string;
  rangeEnd: string;
};

export type GanttSpan = {
  startDay: string;
  endDay: string;
  source: GanttDateSource;
};

export type WorkScopeFilter = {
  projectId?: string;
  sprintId?: string;
};

export type GanttTaskSource = {
  id: string;
  record: Record<string, unknown>;
};

export type GanttSprintSource = {
  id: string;
  title?: string;
  status?: string;
  startAt?: string;
  endAt?: string;
  projectId?: string;
};

export type GanttTaskBar = {
  taskId: string;
  title: string;
  status: string;
  projectId: string;
  sprintId: string;
  assignee: string;
  completedAt?: string;
  rank?: number;
  startDay: string;
  endDay: string;
  source: GanttDateSource;
  /** Inclusive day offset from model rangeStart (0-based). */
  offsetDays: number;
  /** Inclusive span length in days (≥ 1; always 1 for milestones). */
  durationDays: number;
  dependsOn: string[];
  /** True when the task is a single-date milestone diamond marker. */
  isMilestone: boolean;
};

export type GanttUndatedRow = {
  taskId: string;
  title: string;
  status: string;
  projectId: string;
  sprintId: string;
  assignee: string;
  rank?: number;
  dependsOn: string[];
  isMilestone: boolean;
};

export type GanttSprintBand = {
  sprintId: string;
  title: string;
  status: string;
  projectId: string;
  startDay: string;
  endDay: string;
  offsetDays: number;
  durationDays: number;
};

export type GanttDependencyEdge = {
  fromTaskId: string;
  toTaskId: string;
};

export type GanttHistoricalSprintInfo = {
  sprintId: string;
  title: string;
  status: string;
  startDay: string;
  endDay: string;
  completedCount: number;
  totalCount: number;
};

export type GanttModel = {
  rangeStart: string;
  rangeEnd: string;
  days: string[];
  bars: GanttTaskBar[];
  undated: GanttUndatedRow[];
  sprintBands: GanttSprintBand[];
  edges: GanttDependencyEdge[];
  /** Non-null when viewing a completed/past sprint in retrospective mode. */
  historicalSprint: GanttHistoricalSprintInfo | null;
  /** Number of completed tasks hidden by default in active/unfiltered mode. */
  hiddenCompletedCount: number;
};

const CLOSED_EXCLUDED_STATUSES = new Set(['cancelled', 'rejected', 'archived']);

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function calendarDay(value: unknown): string {
  const text = stringValue(value);
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : '';
}

function normalizedRange(
  startValue: unknown,
  endValue: unknown,
): { startDay: string; endDay: string } | null {
  let startDay = calendarDay(startValue);
  let endDay = calendarDay(endValue);
  if (!startDay && !endDay) return null;
  if (!startDay) startDay = endDay;
  if (!endDay) endDay = startDay;
  if (endDay < startDay) [startDay, endDay] = [endDay, startDay];
  return { startDay, endDay };
}

function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
}

function formatDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addGanttDays(day: string, delta: number): string {
  const date = parseDay(day);
  date.setUTCDate(date.getUTCDate() + delta);
  return formatDay(date);
}

function dayDiff(from: string, to: string): number {
  const ms = parseDay(to).getTime() - parseDay(from).getTime();
  return Math.round(ms / 86_400_000);
}

function enumerateDays(startDay: string, endDay: string): string[] {
  const days: string[] = [];
  let cursor = startDay;
  while (cursor <= endDay) {
    days.push(cursor);
    cursor = addGanttDays(cursor, 1);
    if (days.length > 3660) break;
  }
  return days;
}

function dependsOnIds(record: Record<string, unknown>): string[] {
  const raw = record.dependsOn;
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => stringValue(item)).filter(Boolean);
}

function extractAssignee(record: Record<string, unknown>): string {
  const direct = stringValue(record.assignee);
  if (direct) return direct;
  const assignment = record.assignment;
  if (assignment && typeof assignment === 'object') {
    const empId = stringValue((assignment as Record<string, unknown>).assigneeEmployeeId);
    if (empId) return empId;
  }
  return '';
}

function extractRank(record: Record<string, unknown>): number | undefined {
  return typeof record.rank === 'number' && Number.isFinite(record.rank)
    ? record.rank
    : undefined;
}

function compareByRankThenFallback(
  a: { rank?: number; startDay?: string; title: string },
  b: { rank?: number; startDay?: string; title: string },
): number {
  const aHas = a.rank !== undefined;
  const bHas = b.rank !== undefined;
  if (aHas && bHas && a.rank !== b.rank) return a.rank! - b.rank!;
  if (aHas && !bHas) return -1;
  if (!aHas && bHas) return 1;
  if (a.startDay !== undefined && b.startDay !== undefined) {
    const cmp = a.startDay.localeCompare(b.startDay);
    if (cmp !== 0) return cmp;
  }
  return a.title.localeCompare(b.title);
}

/**
 * Determine whether a sprint is historical (completed, archived, or ended in the past
 * and no longer active). Used to trigger Historical Sprint Retrospective mode.
 */
export function isHistoricalSprint(
  sprint: GanttSprintSource,
  todayDay: string = new Date().toISOString().slice(0, 10),
): boolean {
  const status = stringValue(sprint.status);
  if (status === 'completed' || status === 'archived') return true;
  if (status === 'active') return false;
  const endDay = calendarDay(sprint.endAt);
  return Boolean(endDay) && endDay < todayDay;
}

/** Return true when a canonical task record is marked as a Gantt milestone. */
export function isTaskMilestone(record: Record<string, unknown>): boolean {
  return record.isMilestone === true;
}

/**
 * Resolve the bar span for a task.
 * 1. Prefer scheduledStart/scheduledEnd when either is set.
 * 2. Otherwise startAt/dueAt.
 * 3. When allowCompletedFallback is true (e.g. historical sprint retrospective),
 *    fall back to createdAt/startAt → completedAt so historical tasks completed
 *    without pre-scheduled dates still render cleanly on the timeline.
 * 4. Milestones normalize to a single calendar day (`startDay === endDay`, using `endDay`).
 * Missing all → null (undated — never invent a silent wrong bar).
 */
export function resolveTaskGanttSpan(
  record: Record<string, unknown>,
  options: { allowCompletedFallback?: boolean } = {},
): GanttSpan | null {
  const milestone = isTaskMilestone(record);
  const collapse = (span: GanttSpan): GanttSpan =>
    milestone ? { startDay: span.endDay, endDay: span.endDay, source: span.source } : span;

  const scheduled = normalizedRange(record.scheduledStart, record.scheduledEnd);
  if (scheduled) return collapse({ ...scheduled, source: 'scheduled' });
  const planned = normalizedRange(record.startAt, record.dueAt);
  if (planned) return collapse({ ...planned, source: 'planned' });
  if (options.allowCompletedFallback) {
    const completedDay = calendarDay(record.completedAt);
    if (completedDay) {
      const fallbackStart = calendarDay(record.startAt) || calendarDay(record.createdAt) || completedDay;
      const range = normalizedRange(fallbackStart, completedDay);
      if (range) return collapse({ ...range, source: 'completed_fallback' });
    }
  }
  return null;
}

/** Same membership language as Board: optional projectId and/or sprintId. */
export function filterTasksByWorkScope<T extends GanttTaskSource>(
  tasks: readonly T[],
  scope: WorkScopeFilter = {},
): T[] {
  const projectId = stringValue(scope.projectId);
  const sprintId = stringValue(scope.sprintId);
  return tasks.filter((task) => {
    if (projectId && stringValue(task.record.projectId) !== projectId) return false;
    if (sprintId && stringValue(task.record.sprintId) !== sprintId) return false;
    return true;
  });
}

export function filterSprintsByWorkScope<T extends GanttSprintSource>(
  sprints: readonly T[],
  scope: WorkScopeFilter = {},
): T[] {
  const projectId = stringValue(scope.projectId);
  const sprintId = stringValue(scope.sprintId);
  return sprints.filter((sprint) => {
    if (sprintId && sprint.id !== sprintId) return false;
    if (projectId && stringValue(sprint.projectId) !== projectId) return false;
    return true;
  });
}

/**
 * Build a date-field patch that matches the bar source.
 * Never includes status / column — Board drag stays orthogonal to Gantt dates.
 */
export function buildTaskDatePatch(
  source: GanttDateSource,
  startDay: string,
  endDay: string,
): Record<string, string> {
  const range = normalizedRange(startDay, endDay);
  if (!range) {
    throw new Error('Gantt date patch requires at least one valid day.');
  }
  const startIso = `${range.startDay}T00:00:00.000Z`;
  const endIso = `${range.endDay}T23:59:59.999Z`;
  if (source === 'scheduled') {
    return { scheduledStart: startIso, scheduledEnd: endIso };
  }
  return { startAt: startIso, dueAt: endIso };
}

/**
 * Build a patch that clears all Gantt/Calendar schedule dates from a task
 * without deleting the task or changing its status.
 */
export function buildTaskClearDatesPatch(): Record<string, null> {
  return {
    scheduledStart: null,
    scheduledEnd: null,
    startAt: null,
    dueAt: null,
  };
}

/** Seed a generous timeline window around `anchorDay` based on zoom level. */
export function computeInitialGanttWindow(
  anchorDay: string,
  zoom: GanttZoomLevel = 'day',
): GanttDateWindow {
  const safeAnchor = calendarDay(anchorDay) || new Date().toISOString().slice(0, 10);
  const buf = GANTT_WINDOW_BUFFER_DAYS[zoom] ?? GANTT_WINDOW_BUFFER_DAYS.day;
  return {
    rangeStart: addGanttDays(safeAnchor, -buf.before),
    rangeEnd: addGanttDays(safeAnchor, buf.after),
  };
}

/** Seamlessly extend the visible timeline range left or right for infinite scrolling. */
export function extendGanttRange(
  range: GanttDateWindow,
  direction: 'left' | 'right',
  stepDays?: number,
  zoom: GanttZoomLevel = 'day',
): GanttDateWindow & { addedDays: number } {
  const defaultStep = (GANTT_WINDOW_BUFFER_DAYS[zoom] ?? GANTT_WINDOW_BUFFER_DAYS.day).extendStep;
  const step = Math.max(1, Math.round(stepDays ?? defaultStep));
  if (direction === 'left') {
    return {
      rangeStart: addGanttDays(range.rangeStart, -step),
      rangeEnd: range.rangeEnd,
      addedDays: step,
    };
  }
  return {
    rangeStart: range.rangeStart,
    rangeEnd: addGanttDays(range.rangeEnd, step),
    addedDays: step,
  };
}

/** Build a fresh buffered window centered around any target date (past or future). */
export function jumpGanttRangeToDate(
  targetDay: string,
  zoom: GanttZoomLevel = 'day',
): GanttDateWindow & { anchorDay: string } {
  const safeAnchor = calendarDay(targetDay) || new Date().toISOString().slice(0, 10);
  return {
    ...computeInitialGanttWindow(safeAnchor, zoom),
    anchorDay: safeAnchor,
  };
}

/** Step an anchor date backward or forward by one zoom-appropriate navigation increment. */
export function stepGanttAnchorDay(
  anchorDay: string,
  zoom: GanttZoomLevel,
  direction: -1 | 1,
): string {
  const safeAnchor = calendarDay(anchorDay) || new Date().toISOString().slice(0, 10);
  const step = (GANTT_WINDOW_BUFFER_DAYS[zoom] ?? GANTT_WINDOW_BUFFER_DAYS.day).navStep;
  return addGanttDays(safeAnchor, direction * step);
}

/** Shift both start and end dates of a bar by deltaDays. */
export function shiftGanttSpan(
  span: { startDay: string; endDay: string },
  deltaDays: number,
): { startDay: string; endDay: string } {
  if (!deltaDays) return { startDay: span.startDay, endDay: span.endDay };
  return {
    startDay: addGanttDays(span.startDay, deltaDays),
    endDay: addGanttDays(span.endDay, deltaDays),
  };
}

/** Resize the start or end edge of a bar by deltaDays, enforcing minimum 1-day span. */
export function resizeGanttSpan(
  span: { startDay: string; endDay: string },
  edge: 'start' | 'end',
  deltaDays: number,
): { startDay: string; endDay: string } {
  if (!deltaDays) return { startDay: span.startDay, endDay: span.endDay };
  if (edge === 'start') {
    const nextStart = addGanttDays(span.startDay, deltaDays);
    return {
      startDay: nextStart > span.endDay ? span.endDay : nextStart,
      endDay: span.endDay,
    };
  }
  const nextEnd = addGanttDays(span.endDay, deltaDays);
  return {
    startDay: span.startDay,
    endDay: nextEnd < span.startDay ? span.startDay : nextEnd,
  };
}

/**
 * Reorder Gantt rows and return canonical dense integer `rank` patches (1..N)
 * to persist onto task JSON. Preserves exact layout when revisiting a sprint later.
 */
export function computeGanttRowReorderPatches(
  orderedTaskIds: readonly string[],
  fromIndex: number,
  toIndex: number,
): Array<{ taskId: string; rank: number }> {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= orderedTaskIds.length ||
    toIndex >= orderedTaskIds.length ||
    fromIndex === toIndex
  ) {
    return [];
  }
  const next = [...orderedTaskIds];
  const [moved] = next.splice(fromIndex, 1);
  if (!moved) return [];
  next.splice(toIndex, 0, moved);
  return next.map((taskId, idx) => ({ taskId, rank: idx + 1 }));
}

/** Add or remove a predecessor task id in `dependsOn`, guarding against self-links. */
export function toggleTaskDependency(
  currentDependsOn: readonly string[],
  targetTaskId: string,
  selfTaskId: string,
): string[] {
  const target = targetTaskId.trim();
  if (!target || target === selfTaskId) return [...currentDependsOn];
  const existing = new Set(currentDependsOn.map((id) => id.trim()).filter(Boolean));
  if (existing.has(target)) {
    existing.delete(target);
  } else {
    existing.add(target);
  }
  return [...existing];
}

export type DependencyLinkValidation =
  | { ok: true }
  | { ok: false; reason: 'invalid' | 'self' | 'duplicate' | 'cycle' };

/**
 * Return true if adding a directed edge `fromTaskId -> toTaskId` (meaning `toTaskId` depends on `fromTaskId`)
 * would create a cycle in the dependency graph (including self-loops).
 */
export function wouldCreateDependencyCycle(
  edges: readonly GanttDependencyEdge[],
  fromTaskId: string,
  toTaskId: string,
): boolean {
  const from = fromTaskId.trim();
  const to = toTaskId.trim();
  if (!from || !to) return false;
  if (from === to) return true;

  // Adding from -> to creates a cycle iff `from` is already reachable starting from `to`.
  const adj = new Map<string, string[]>();
  for (const edge of edges) {
    const list = adj.get(edge.fromTaskId);
    if (list) list.push(edge.toTaskId);
    else adj.set(edge.fromTaskId, [edge.toTaskId]);
  }

  const visited = new Set<string>([to]);
  const queue: string[] = [to];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of adj.get(current) ?? []) {
      if (next === from) return true;
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  return false;
}

/** Validate whether a directed dependency `fromTaskId -> toTaskId` can be added without self-links, duplicates, or cycles. */
export function canLinkDependency(
  edges: readonly GanttDependencyEdge[],
  fromTaskId: string,
  toTaskId: string,
): DependencyLinkValidation {
  const from = fromTaskId.trim();
  const to = toTaskId.trim();
  if (!from || !to) return { ok: false, reason: 'invalid' };
  if (from === to) return { ok: false, reason: 'self' };
  if (edges.some((e) => e.fromTaskId === from && e.toTaskId === to)) {
    return { ok: false, reason: 'duplicate' };
  }
  if (wouldCreateDependencyCycle(edges, from, to)) {
    return { ok: false, reason: 'cycle' };
  }
  return { ok: true };
}

/** Add a predecessor to `dependsOn` with self-link, duplicate, and cycle guards. */
export function addTaskDependency(
  currentDependsOn: readonly string[],
  predecessorId: string,
  successorId: string,
  existingEdges: readonly GanttDependencyEdge[] = [],
): { dependsOn: string[]; ok: boolean; reason?: 'invalid' | 'self' | 'duplicate' | 'cycle' } {
  const pred = predecessorId.trim();
  const succ = successorId.trim();
  const mergedEdges: GanttDependencyEdge[] = [...existingEdges];
  for (const depId of currentDependsOn) {
    const trimmed = depId.trim();
    if (trimmed && !mergedEdges.some((e) => e.fromTaskId === trimmed && e.toTaskId === succ)) {
      mergedEdges.push({ fromTaskId: trimmed, toTaskId: succ });
    }
  }
  const check = canLinkDependency(mergedEdges, pred, succ);
  if (!check.ok) {
    return { dependsOn: [...currentDependsOn], ok: false, reason: check.reason };
  }
  const next = [...new Set([...currentDependsOn.map((id) => id.trim()).filter(Boolean), pred])];
  return { dependsOn: next, ok: true };
}

/** Remove a predecessor from `dependsOn`. */
export function removeTaskDependency(
  currentDependsOn: readonly string[],
  predecessorId: string,
): string[] {
  const pred = predecessorId.trim();
  return currentDependsOn.map((id) => id.trim()).filter((id) => Boolean(id) && id !== pred);
}

/**
 * Return true when a Finish-to-Start dependency is violated:
 * the successor starts strictly before its predecessor ends.
 */
export function isDependencyViolation(
  predecessor: { endDay: string },
  successor: { startDay: string },
): boolean {
  const predEnd = calendarDay(predecessor.endDay);
  const succStart = calendarDay(successor.startDay);
  return Boolean(predEnd && succStart && succStart < predEnd);
}

/** Return all dependency edges whose scheduled bars currently violate Finish-to-Start ordering. */
export function detectDependencyViolations(
  bars: readonly Pick<GanttTaskBar, 'taskId' | 'startDay' | 'endDay'>[],
  edges: readonly GanttDependencyEdge[],
): GanttDependencyEdge[] {
  const byId = new Map(bars.map((b) => [b.taskId, b]));
  const violations: GanttDependencyEdge[] = [];
  for (const edge of edges) {
    const fromBar = byId.get(edge.fromTaskId);
    const toBar = byId.get(edge.toTaskId);
    if (fromBar && toBar && isDependencyViolation(fromBar, toBar)) {
      violations.push(edge);
    }
  }
  return violations;
}

/** Format the live drag/resize tooltip for duration bars and single-date milestones. */
export function formatGanttDragTooltip(
  startDay: string,
  endDay: string,
  isMilestone = false,
): string {
  if (isMilestone) return `${startDay} · Milestone`;
  const days = Math.max(1, dayDiff(startDay, endDay) + 1);
  return `${startDay} → ${endDay} (${days}d)`;
}

/**
 * Sync `{ projectId, sprintId }` when the user selects a sprint in the Gantt Sprint selector.
 * Selecting a sprint adopts that sprint's `projectId` (or clears `projectId` for library-wide sprints)
 * so cross-project sprint selection never intersects stale project filters into an empty chart.
 */
export function syncGanttScopeForSprint(
  sprints: readonly GanttSprintSource[],
  nextSprintId: string,
  currentProjectId: string,
): { projectId: string; sprintId: string } {
  const sid = stringValue(nextSprintId);
  if (!sid) {
    return { projectId: stringValue(currentProjectId), sprintId: '' };
  }
  const sprint = sprints.find((s) => s.id === sid);
  if (!sprint) {
    return { projectId: stringValue(currentProjectId), sprintId: sid };
  }
  return {
    projectId: stringValue(sprint.projectId),
    sprintId: sid,
  };
}

/**
 * Sync `{ projectId, sprintId }` when the user selects a project in the Gantt Project selector.
 * Clears `sprintId` if the currently selected sprint belongs to a different project.
 */
export function syncGanttScopeForProject(
  sprints: readonly GanttSprintSource[],
  nextProjectId: string,
  currentSprintId: string,
): { projectId: string; sprintId: string } {
  const pid = stringValue(nextProjectId);
  const sid = stringValue(currentSprintId);
  if (!pid || !sid) return { projectId: pid, sprintId: sid };
  const sprint = sprints.find((s) => s.id === sid);
  if (sprint && stringValue(sprint.projectId) !== pid) {
    return { projectId: pid, sprintId: '' };
  }
  return { projectId: pid, sprintId: sid };
}

/**
 * Compute the `{ projectId, sprintId }` target for the "Return to active" button in Historical Sprint mode.
 * Switches to the active sprint (adopting its `projectId` or clearing `projectId` if library-wide),
 * or clears both filters when no active sprint exists.
 */
export function returnToActiveGanttScope(
  sprints: readonly GanttSprintSource[],
  currentSprintId: string,
): { projectId: string; sprintId: string } {
  const active = sprints.find((s) => stringValue(s.status) === 'active' && s.id !== currentSprintId);
  if (!active) {
    return { projectId: '', sprintId: '' };
  }
  return {
    projectId: stringValue(active.projectId),
    sprintId: active.id,
  };
}

export function ganttTaskDeepLink(taskId: string): string {
  return `/tasks/${encodeURIComponent(taskId)}`;
}

export function ganttBoardDeepLink(scope: WorkScopeFilter = {}): string {
  const params = new URLSearchParams();
  if (stringValue(scope.projectId)) params.set('projectId', stringValue(scope.projectId));
  if (stringValue(scope.sprintId)) params.set('sprintId', stringValue(scope.sprintId));
  const q = params.toString();
  return q ? `/boards?${q}` : '/boards';
}

export function ganttSprintDeepLink(sprintId: string, projectId?: string): string {
  const params = new URLSearchParams();
  if (stringValue(sprintId)) params.set('sprintId', stringValue(sprintId));
  if (stringValue(projectId)) params.set('projectId', stringValue(projectId));
  const q = params.toString();
  return q ? `/sprints?${q}` : '/sprints';
}

/** Calendar deep link; optional day uses `date=` (YYYY-MM-DD). */
export function ganttCalendarDeepLink(options: {
  day?: string;
  sprintId?: string;
  projectId?: string;
} = {}): string {
  const params = new URLSearchParams();
  const day = calendarDay(options.day);
  if (day) params.set('date', day);
  if (stringValue(options.sprintId)) params.set('sprintId', stringValue(options.sprintId));
  if (stringValue(options.projectId)) params.set('projectId', stringValue(options.projectId));
  const q = params.toString();
  return q ? `/calendar?${q}` : '/calendar';
}

export function buildGanttModel(input: {
  tasks: readonly GanttTaskSource[];
  sprints?: readonly GanttSprintSource[];
  projectId?: string;
  sprintId?: string;
  /** Include completed tasks in active/unfiltered mode (default false; auto-true for historical sprints). */
  includeCompleted?: boolean;
  /** Reference day YYYY-MM-DD for historical sprint detection and active buffer seeding (defaults to today UTC). */
  todayDay?: string;
  /** Active zoom level used when seeding default timeline buffers. */
  zoom?: GanttZoomLevel;
  /** Explicit viewport start day YYYY-MM-DD (infinite scroll / global date jump). */
  windowStart?: string;
  /** Explicit viewport end day YYYY-MM-DD (infinite scroll / global date jump). */
  windowEnd?: string;
  /** Pad empty ranges so the axis is still usable. */
  fallbackRangeDays?: number;
}): GanttModel {
  const scope: WorkScopeFilter = {
    projectId: input.projectId,
    sprintId: input.sprintId,
  };
  const todayDay = calendarDay(input.todayDay) || new Date().toISOString().slice(0, 10);
  const allSprints = input.sprints ?? [];
  const scopedTasks = filterTasksByWorkScope(input.tasks, scope);
  const sprints = filterSprintsByWorkScope(allSprints, scope);
  const selectedSprint = input.sprintId
    ? sprints.find((s) => s.id === input.sprintId) ?? null
    : null;
  const historicalMode = Boolean(selectedSprint && isHistoricalSprint(selectedSprint, todayDay));
  const effectiveIncludeCompleted = historicalMode || Boolean(input.includeCompleted);

  let hiddenCompletedCount = 0;
  let historicalCompletedCount = 0;
  let historicalTotalCount = 0;

  const tasks = scopedTasks.filter((task) => {
    const status = stringValue(task.record.status) || 'backlog';
    if (CLOSED_EXCLUDED_STATUSES.has(status)) return false;
    if (historicalMode) {
      historicalTotalCount += 1;
      if (status === 'completed') historicalCompletedCount += 1;
      return true;
    }
    if (status === 'completed' && !effectiveIncludeCompleted) {
      hiddenCompletedCount += 1;
      return false;
    }
    return true;
  });

  const bars: GanttTaskBar[] = [];
  const undated: GanttUndatedRow[] = [];
  let minDay = '';
  let maxDay = '';

  const consider = (day: string) => {
    if (!day) return;
    if (!minDay || day < minDay) minDay = day;
    if (!maxDay || day > maxDay) maxDay = day;
  };

  for (const task of tasks) {
    const title = stringValue(task.record.title) || task.id;
    const status = stringValue(task.record.status) || 'backlog';
    const projectId = stringValue(task.record.projectId);
    const sprintId = stringValue(task.record.sprintId);
    const assignee = extractAssignee(task.record);
    const completedAt = calendarDay(task.record.completedAt) || undefined;
    const rank = extractRank(task.record);
    const dependsOn = dependsOnIds(task.record);
    const isMilestone = isTaskMilestone(task.record);
    const span = resolveTaskGanttSpan(task.record, {
      allowCompletedFallback: historicalMode,
    });
    if (!span) {
      undated.push({
        taskId: task.id,
        title,
        status,
        projectId,
        sprintId,
        assignee,
        ...(rank !== undefined ? { rank } : {}),
        dependsOn,
        isMilestone,
      });
      continue;
    }
    consider(span.startDay);
    consider(span.endDay);
    bars.push({
      taskId: task.id,
      title,
      status,
      projectId,
      sprintId,
      assignee,
      ...(completedAt ? { completedAt } : {}),
      ...(rank !== undefined ? { rank } : {}),
      startDay: span.startDay,
      endDay: span.endDay,
      source: span.source,
      offsetDays: 0,
      durationDays: dayDiff(span.startDay, span.endDay) + 1,
      dependsOn,
      isMilestone,
    });
  }

  const sprintBandsDraft: Array<Omit<GanttSprintBand, 'offsetDays' | 'durationDays'> & {
    startDay: string;
    endDay: string;
  }> = [];
  for (const sprint of sprints) {
    const range = normalizedRange(sprint.startAt, sprint.endAt);
    if (!range) continue;
    consider(range.startDay);
    consider(range.endDay);
    sprintBandsDraft.push({
      sprintId: sprint.id,
      title: stringValue(sprint.title) || sprint.id,
      status: stringValue(sprint.status) || 'planned',
      projectId: stringValue(sprint.projectId),
      startDay: range.startDay,
      endDay: range.endDay,
    });
  }

  const explicitStart = calendarDay(input.windowStart);
  const explicitEnd = calendarDay(input.windowEnd);
  const zoom = input.zoom ?? 'day';

  if (explicitStart || explicitEnd) {
    const seeded = computeInitialGanttWindow(todayDay, zoom);
    minDay = explicitStart || (minDay ? addGanttDays(minDay, -1) : seeded.rangeStart);
    maxDay = explicitEnd || (maxDay ? addGanttDays(maxDay, 1) : seeded.rangeEnd);
    if (maxDay < minDay) {
      [minDay, maxDay] = [maxDay, minDay];
    }
  } else if (historicalMode) {
    if (!minDay || !maxDay) {
      const pad = Math.max(1, input.fallbackRangeDays ?? 14);
      minDay = todayDay;
      maxDay = addGanttDays(todayDay, pad - 1);
    } else {
      minDay = addGanttDays(minDay, -1);
      maxDay = addGanttDays(maxDay, 1);
    }
  } else {
    const seeded = computeInitialGanttWindow(todayDay, zoom);
    const dataStart = minDay ? addGanttDays(minDay, -1) : seeded.rangeStart;
    const dataEnd = maxDay ? addGanttDays(maxDay, 1) : seeded.rangeEnd;
    minDay = dataStart < seeded.rangeStart ? dataStart : seeded.rangeStart;
    maxDay = dataEnd > seeded.rangeEnd ? dataEnd : seeded.rangeEnd;
  }

  const days = enumerateDays(minDay, maxDay);
  const positionedBars = bars
    .map((bar) => ({
      ...bar,
      offsetDays: dayDiff(minDay, bar.startDay),
      durationDays: dayDiff(bar.startDay, bar.endDay) + 1,
    }))
    .sort(compareByRankThenFallback);

  const sortedUndated = [...undated].sort(compareByRankThenFallback);

  const sprintBands: GanttSprintBand[] = sprintBandsDraft
    .map((band) => ({
      ...band,
      offsetDays: dayDiff(minDay, band.startDay),
      durationDays: dayDiff(band.startDay, band.endDay) + 1,
    }))
    .sort((a, b) => a.startDay.localeCompare(b.startDay) || a.title.localeCompare(b.title));

  const visibleIds = new Set(positionedBars.map((bar) => bar.taskId));
  for (const row of sortedUndated) visibleIds.add(row.taskId);

  const edges: GanttDependencyEdge[] = [];
  for (const bar of positionedBars) {
    for (const fromId of bar.dependsOn) {
      if (visibleIds.has(fromId)) edges.push({ fromTaskId: fromId, toTaskId: bar.taskId });
    }
  }
  for (const row of sortedUndated) {
    for (const fromId of row.dependsOn) {
      if (visibleIds.has(fromId)) edges.push({ fromTaskId: fromId, toTaskId: row.taskId });
    }
  }

  let historicalSprint: GanttHistoricalSprintInfo | null = null;
  if (historicalMode && selectedSprint) {
    const sprintRange = normalizedRange(selectedSprint.startAt, selectedSprint.endAt);
    historicalSprint = {
      sprintId: selectedSprint.id,
      title: stringValue(selectedSprint.title) || selectedSprint.id,
      status: stringValue(selectedSprint.status) || 'completed',
      startDay: sprintRange?.startDay ?? minDay,
      endDay: sprintRange?.endDay ?? maxDay,
      completedCount: historicalCompletedCount,
      totalCount: historicalTotalCount,
    };
  }

  return {
    rangeStart: minDay,
    rangeEnd: maxDay,
    days,
    bars: positionedBars,
    undated: sortedUndated,
    sprintBands,
    edges,
    historicalSprint,
    hiddenCompletedCount,
  };
}
