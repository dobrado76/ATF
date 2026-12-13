export const CALENDAR_EVENT_KINDS = [
  'task',
  'campaign_range',
  'promotion_schedule',
  'promotion_published',
  'sprint_range',
] as const;

export type CalendarEventKind = (typeof CALENDAR_EVENT_KINDS)[number];

export type CalendarTaskSource = {
  id: string;
  record: Record<string, unknown>;
};

export type CalendarSprintSource = {
  id: string;
  title?: string;
  status?: string;
  startAt?: string;
  endAt?: string;
  projectId?: string;
  goal?: string;
};

export type CalendarCampaignSource = {
  id: string;
  title?: string;
  status?: string;
  startsAt?: string;
  endsAt?: string;
  projectId?: string;
};

export type CalendarPromotionSource = {
  id: string;
  title?: string;
  status?: string;
  scheduledAt?: string;
  publishedAt?: string;
  campaignId?: string;
  channel?: string;
};

export type CalendarEvent = {
  id: string;
  kind: CalendarEventKind;
  entityType: 'task' | 'campaign' | 'promotion' | 'sprint';
  entityId: string;
  title: string;
  startDay: string;
  endDay: string;
  timedStart?: string;
  timedEnd?: string;
  allDay: boolean;
  status?: string;
  priority?: string;
  assignee?: string;
  projectId?: string;
  sprintId?: string;
  campaignId?: string;
  channel?: string;
  color?: string;
  notes?: string;
  reschedule: 'task_editor' | 'promotion_schedule' | 'readonly';
};

export type CalendarQueryInput = {
  /** Single calendar day in YYYY-MM-DD format (takes precedence over from/to). */
  date?: string;
  /** Inclusive range start date (YYYY-MM-DD) or ISO-8601 timestamp. */
  from?: string;
  /** Inclusive range end date (YYYY-MM-DD) or ISO-8601 timestamp. */
  to?: string;
  /** Optional case-insensitive substring filter. */
  query?: string;
  /** Maximum number of events to return (default 25, max 100). */
  limit?: number;
};

export type CalendarQueryItem = {
  id: string;
  kind: CalendarEventKind;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  status?: string;
  assignee?: string;
  notes?: string;
};

export type CalendarQueryResult = {
  totalMatches: number;
  returned: number;
  truncated: boolean;
  range: { from: string | null; to: string | null };
  items: CalendarQueryItem[];
};

export type CalendarEventScope = {
  campaignId?: string;
  projectId?: string;
  sprintId?: string;
};

export type CalendarWeekBar = {
  event: CalendarEvent;
  col: number;
  lane: number;
  isStart: boolean;
  isEnd: boolean;
  showTitle: boolean;
};

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function compactNotes(value: unknown, maxChars = 160): string {
  const text = stringValue(value).replace(/\s+/g, ' ');
  if (!text) return '';
  return text.length > maxChars ? `${text.slice(0, maxChars - 1).trimEnd()}…` : text;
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

/**
 * Task calendar span: Start → Due when due is set, then Start → Finish,
 * then a single-day Due, Start, or Finish, and finally completedAt for
 * historical completed tasks that were never pre-scheduled.
 */
export function taskCalendarRange(
  record: Record<string, unknown>,
): { startDay: string; endDay: string } | null {
  const start = calendarDay(record.scheduledStart);
  const finish = calendarDay(record.scheduledEnd);
  const due = calendarDay(record.dueAt);
  if (start && due) return normalizedRange(start, due);
  if (start && finish) return normalizedRange(start, finish);
  const primary = due || start || finish;
  if (primary) return normalizedRange(primary, primary);
  const completed = calendarDay(record.completedAt);
  if (completed) return normalizedRange(completed, completed);
  return null;
}

function taskAssigneeValue(record: Record<string, unknown>): string {
  const direct = stringValue(record.assignee);
  if (direct) return direct;
  const assignment = record.assignment;
  if (assignment && typeof assignment === 'object') {
    return stringValue((assignment as Record<string, unknown>).assigneeEmployeeId);
  }
  return '';
}

export function taskCalendarEvent(source: CalendarTaskSource): CalendarEvent | null {
  const range = taskCalendarRange(source.record);
  if (!range) return null;
  const title = stringValue(source.record.title) || 'Untitled task';
  const scheduledStart = stringValue(source.record.scheduledStart);
  const scheduledEnd = stringValue(source.record.scheduledEnd);
  const assignee = taskAssigneeValue(source.record);
  const allDay =
    source.record.allDay === true ||
    (source.record.allDay !== false && !scheduledStart);
  return {
    id: `task:${source.id}`,
    kind: 'task',
    entityType: 'task',
    entityId: source.id,
    title,
    ...range,
    ...(scheduledStart ? { timedStart: scheduledStart } : {}),
    ...(scheduledEnd ? { timedEnd: scheduledEnd } : {}),
    allDay,
    ...(stringValue(source.record.status) ? { status: stringValue(source.record.status) } : {}),
    ...(stringValue(source.record.priority)
      ? { priority: stringValue(source.record.priority) }
      : {}),
    ...(assignee ? { assignee } : {}),
    ...(stringValue(source.record.projectId)
      ? { projectId: stringValue(source.record.projectId) }
      : {}),
    ...(stringValue(source.record.sprintId)
      ? { sprintId: stringValue(source.record.sprintId) }
      : {}),
    ...(stringValue(source.record.color) ? { color: stringValue(source.record.color) } : {}),
    ...(compactNotes(source.record.notes ?? source.record.description)
      ? { notes: compactNotes(source.record.notes ?? source.record.description) }
      : {}),
    reschedule: 'task_editor',
  };
}

export function sprintCalendarEvent(source: CalendarSprintSource): CalendarEvent | null {
  const range = normalizedRange(source.startAt, source.endAt);
  if (!range) return null;
  return {
    id: `sprint_range:${source.id}`,
    kind: 'sprint_range',
    entityType: 'sprint',
    entityId: source.id,
    title: source.title?.trim() || 'Untitled sprint',
    ...range,
    allDay: true,
    ...(source.status ? { status: source.status } : {}),
    ...(source.projectId ? { projectId: source.projectId } : {}),
    sprintId: source.id,
    ...(compactNotes(source.goal) ? { notes: compactNotes(source.goal) } : {}),
    reschedule: 'readonly',
  };
}

export function campaignCalendarEvent(
  source: CalendarCampaignSource,
): CalendarEvent | null {
  const range = normalizedRange(source.startsAt, source.endsAt);
  if (!range) return null;
  return {
    id: `campaign_range:${source.id}`,
    kind: 'campaign_range',
    entityType: 'campaign',
    entityId: source.id,
    title: source.title?.trim() || 'Untitled campaign',
    ...range,
    allDay: true,
    ...(source.status ? { status: source.status } : {}),
    ...(source.projectId ? { projectId: source.projectId } : {}),
    reschedule: 'readonly',
  };
}

export function promotionCalendarEvents(
  source: CalendarPromotionSource,
): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  const common = {
    entityType: 'promotion' as const,
    entityId: source.id,
    title: source.title?.trim() || 'Untitled promotion',
    allDay: false,
    ...(source.status ? { status: source.status } : {}),
    ...(source.campaignId ? { campaignId: source.campaignId } : {}),
    ...(source.channel ? { channel: source.channel } : {}),
  };
  const scheduledDay = calendarDay(source.scheduledAt);
  if (scheduledDay) {
    events.push({
      ...common,
      id: `promotion_schedule:${source.id}`,
      kind: 'promotion_schedule',
      startDay: scheduledDay,
      endDay: scheduledDay,
      timedStart: source.scheduledAt,
      reschedule: 'promotion_schedule',
    });
  }
  const publishedDay = calendarDay(source.publishedAt);
  if (publishedDay) {
    events.push({
      ...common,
      id: `promotion_published:${source.id}`,
      kind: 'promotion_published',
      startDay: publishedDay,
      endDay: publishedDay,
      timedStart: source.publishedAt,
      reschedule: 'readonly',
    });
  }
  return events;
}

export function buildCalendarEvents(input: {
  tasks?: CalendarTaskSource[];
  campaigns?: CalendarCampaignSource[];
  promotions?: CalendarPromotionSource[];
  sprints?: CalendarSprintSource[];
}): CalendarEvent[] {
  return [
    ...(input.tasks ?? []).map(taskCalendarEvent).filter((event) => event !== null),
    ...(input.campaigns ?? []).map(campaignCalendarEvent).filter((event) => event !== null),
    ...(input.promotions ?? []).flatMap(promotionCalendarEvents),
    ...(input.sprints ?? []).map(sprintCalendarEvent).filter((event) => event !== null),
  ];
}

export function filterCalendarEvents(
  events: CalendarEvent[],
  enabledKinds: Iterable<CalendarEventKind>,
  scope: CalendarEventScope = {},
): CalendarEvent[] {
  const enabled = new Set(enabledKinds);
  return events.filter((event) => {
    if (!enabled.has(event.kind)) return false;
    if (scope.sprintId) {
      if (event.kind === 'sprint_range') return event.entityId === scope.sprintId;
      if (event.kind === 'task') return event.sprintId === scope.sprintId;
      return false;
    }
    if (!scope.campaignId) return true;
    if (event.kind === 'task') {
      return Boolean(scope.projectId) && event.projectId === scope.projectId;
    }
    if (event.kind === 'sprint_range') {
      return Boolean(scope.projectId) && event.projectId === scope.projectId;
    }
    if (event.kind === 'campaign_range') return event.entityId === scope.campaignId;
    return event.campaignId === scope.campaignId;
  });
}

/** Pack inclusive event ranges into stacked week lanes and emit one bar per day. */
export function calendarBarsForWeek(
  weekDays: string[],
  events: CalendarEvent[],
): CalendarWeekBar[] {
  if (weekDays.length !== 7) return [];
  const weekStart = weekDays[0]!;
  const weekEnd = weekDays[6]!;
  const dayIndex = new Map(weekDays.map((day, index) => [day, index]));
  const occupancy = events
    .filter((event) => event.endDay >= weekStart && event.startDay <= weekEnd)
    .map((event) => {
      const clippedStart = event.startDay < weekStart ? weekStart : event.startDay;
      const clippedEnd = event.endDay > weekEnd ? weekEnd : event.endDay;
      return {
        event,
        startCol: dayIndex.get(clippedStart),
        endCol: dayIndex.get(clippedEnd),
      };
    })
    .filter(
      (
        item,
      ): item is { event: CalendarEvent; startCol: number; endCol: number } =>
        item.startCol !== undefined && item.endCol !== undefined,
    )
    .sort(
      (a, b) =>
        a.startCol - b.startCol ||
        b.endCol - b.startCol - (a.endCol - a.startCol) ||
        a.event.title.localeCompare(b.event.title),
    );

  const laneEnds: number[] = [];
  const bars: CalendarWeekBar[] = [];
  for (const item of occupancy) {
    let lane = laneEnds.findIndex((end) => end < item.startCol);
    if (lane < 0) {
      lane = laneEnds.length;
      laneEnds.push(-1);
    }
    laneEnds[lane] = item.endCol;
    for (let col = item.startCol; col <= item.endCol; col++) {
      const day = weekDays[col]!;
      const isStart = day === item.event.startDay;
      const isEnd = day === item.event.endDay;
      bars.push({
        event: item.event,
        col,
        lane,
        isStart,
        isEnd,
        showTitle: isStart || isEnd || col === 0,
      });
    }
  }
  return bars;
}

/** Move a date-time to a calendar day while preserving its time and offset. */
export function calendarTimestampOnDay(timestamp: string | undefined, day: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    throw new Error(`Invalid calendar day: ${day}`);
  }
  const value = stringValue(timestamp);
  if (/^\d{4}-\d{2}-\d{2}T/.test(value)) return `${day}${value.slice(10)}`;
  return `${day}T09:00:00.000Z`;
}

function parseTimestampMs(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}T/.test(value)) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Pure read-only calendar query helper for Jarvis and other read surfaces.
 * Filters projected CalendarEvents by single-day `date` or `[from, to]` overlap,
 * optional case-insensitive `query` substring, sorts chronologically, and caps output size.
 */
export function queryCalendarEvents(
  events: readonly CalendarEvent[],
  input: CalendarQueryInput = {},
): CalendarQueryResult {
  const dateRaw = stringValue(input.date);
  const fromRaw = stringValue(input.from);
  const toRaw = stringValue(input.to);
  const query = stringValue(input.query).toLowerCase();
  const limitRaw = typeof input.limit === 'number' && Number.isFinite(input.limit) ? Math.floor(input.limit) : 25;
  const limit = Math.max(1, Math.min(100, limitRaw));

  const dateDay = calendarDay(dateRaw);
  if (dateRaw && !dateDay) {
    return {
      totalMatches: 0,
      returned: 0,
      truncated: false,
      range: { from: null, to: null },
      items: [],
    };
  }
  let fromDay = dateDay || calendarDay(fromRaw);
  let toDay = dateDay || calendarDay(toRaw);
  let fromMs = dateDay ? null : parseTimestampMs(fromRaw);
  let toMs = dateDay ? null : parseTimestampMs(toRaw);

  if (
    (fromDay && toDay && toDay < fromDay) ||
    (fromMs !== null && toMs !== null && toMs < fromMs)
  ) {
    [fromDay, toDay] = [toDay, fromDay];
    [fromMs, toMs] = [toMs, fromMs];
  }

  const matched = events
    .filter((event) => {
      if (fromDay && event.endDay < fromDay) return false;
      if (toDay && event.startDay > toDay) return false;

      if (!event.allDay && event.timedStart && (fromMs !== null || toMs !== null)) {
        const eventStartMs = parseTimestampMs(event.timedStart);
        if (eventStartMs !== null) {
          const eventEndMs = (event.timedEnd ? parseTimestampMs(event.timedEnd) : null) ?? eventStartMs;
          if (fromMs !== null && eventEndMs < fromMs) return false;
          if (toMs !== null && eventStartMs > toMs) return false;
        }
      }

      if (query) {
        const haystack = [
          event.title,
          event.kind,
          event.status,
          event.assignee,
          event.channel,
          event.projectId,
          event.campaignId,
          event.notes,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }

      return true;
    })
    .sort((a, b) => {
      const startDayCmp = a.startDay.localeCompare(b.startDay);
      if (startDayCmp !== 0) return startDayCmp;
      if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
      const aTimed = a.timedStart ?? '';
      const bTimed = b.timedStart ?? '';
      const timedCmp = aTimed.localeCompare(bTimed);
      if (timedCmp !== 0) return timedCmp;
      const endDayCmp = a.endDay.localeCompare(b.endDay);
      if (endDayCmp !== 0) return endDayCmp;
      return a.title.localeCompare(b.title);
    });

  const items: CalendarQueryItem[] = matched.slice(0, limit).map((event) => ({
    id: event.id,
    kind: event.kind,
    title: event.title,
    start: event.timedStart || event.startDay,
    end: event.timedEnd || event.endDay,
    allDay: event.allDay,
    ...(event.status ? { status: event.status } : {}),
    ...(event.assignee ? { assignee: event.assignee } : {}),
    ...(event.notes ? { notes: event.notes } : {}),
  }));

  return {
    totalMatches: matched.length,
    returned: items.length,
    truncated: matched.length > items.length,
    range: {
      from: dateDay || fromRaw || null,
      to: dateDay || toRaw || null,
    },
    items,
  };
}
