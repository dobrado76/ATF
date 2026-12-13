import { useMemo, useState } from 'react';
import { usePersistedTab } from '../../hooks/useModuleMemory';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  CALENDAR_EVENT_KINDS,
  buildCalendarEvents,
  calendarBarsForWeek,
  filterCalendarEvents,
  type CalendarEvent,
  type CalendarEventKind,
  type CalendarEventScope,
} from '@mmg/domain/calendar';
import type { EntitySummary, SprintRecordDto, TaskRecordDto } from '../../../shared/contracts';
import { formatLocalTime } from '../../lib/datetimeLocal';
import { formatLabel } from '../../lib/formatLabel';
import { taskColor, taskTitleColor } from '../../lib/taskColor';

const EVENT_KIND_LABELS: Record<CalendarEventKind, string> = {
  task: 'Tasks',
  campaign_range: 'Campaigns',
  promotion_schedule: 'Scheduled',
  promotion_published: 'Published',
  sprint_range: 'Sprints',
};

const EVENT_KIND_COLORS: Record<Exclude<CalendarEventKind, 'task'>, string> = {
  campaign_range: '#7b68ee',
  promotion_schedule: '#f4a261',
  promotion_published: '#2a9d8f',
  sprint_range: '#38bdf8',
};

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function monthMatrix(year: number, month: number): Date[][] {
  const first = new Date(Date.UTC(year, month, 1));
  const start = new Date(first);
  start.setUTCDate(1 - first.getUTCDay());
  const weeks: Date[][] = [];
  const cursor = new Date(start);
  for (let weekIndex = 0; weekIndex < 6; weekIndex++) {
    const week: Date[] = [];
    for (let dayIndex = 0; dayIndex < 7; dayIndex++) {
      week.push(new Date(cursor));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    weeks.push(week);
  }
  return weeks;
}

function eventColor(event: CalendarEvent): string {
  return event.kind === 'task'
    ? taskColor({ color: event.color })
    : EVENT_KIND_COLORS[event.kind];
}

function eventTooltip(event: CalendarEvent, assigneeLabel?: (id: string) => string): string {
  const lines = [event.title, EVENT_KIND_LABELS[event.kind]];
  if (event.status) lines.push(`Status: ${formatLabel(event.status)}`);
  if (event.assignee) {
    const who = assigneeLabel ? assigneeLabel(event.assignee) || event.assignee : event.assignee;
    lines.push(`Assignee: ${who}`);
  }
  if (event.priority) lines.push(`Priority: ${formatLabel(event.priority)}`);
  if (event.channel) lines.push(`Channel: ${formatLabel(event.channel)}`);
  if (event.startDay === event.endDay) lines.push(event.startDay);
  else lines.push(`${event.startDay} → ${event.endDay}`);
  const startTime = event.allDay ? '' : formatLocalTime(event.timedStart);
  if (startTime) lines.push(`Time: ${startTime}`);
  return lines.join('\n');
}

export function SharedCalendarView({
  tasks,
  campaigns,
  promotions,
  sprints = [],
  scope,
  initialDay,
  assigneeLabel,
  onOpenEvent,
  onCreateTask,
  onReschedule,
  emptyMessage = 'No calendar events match these filters.',
}: {
  tasks: TaskRecordDto[];
  campaigns: EntitySummary[];
  promotions: EntitySummary[];
  sprints?: SprintRecordDto[];
  scope?: CalendarEventScope;
  /** YYYY-MM-DD from deep links (e.g. Gantt → Open calendar day). */
  initialDay?: string;
  assigneeLabel?: (id: string) => string;
  onOpenEvent: (event: CalendarEvent) => void;
  onCreateTask?: (day: string) => void;
  onReschedule?: (event: CalendarEvent, day: string) => Promise<void>;
  emptyMessage?: string;
}) {
const CALENDAR_VIEWS = ['month', 'agenda'] as const;

  const [view, setView] = usePersistedTab<'month' | 'agenda'>(
    'calendar',
    'view',
    CALENDAR_VIEWS,
    'month',
  );
  const [cursor, setCursor] = useState(() => {
    if (initialDay && /^\d{4}-\d{2}-\d{2}$/.test(initialDay)) {
      const [y, m] = initialDay.split('-').map(Number);
      return new Date(Date.UTC(y!, m! - 1, 1));
    }
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  });
  const [enabledKinds, setEnabledKinds] = useState<Set<CalendarEventKind>>(
    () => new Set(CALENDAR_EVENT_KINDS),
  );
  const [rescheduleBusy, setRescheduleBusy] = useState<string | null>(null);

  const allEvents = useMemo(
    () =>
      buildCalendarEvents({
        tasks,
        campaigns,
        promotions,
        sprints: sprints.map((sprint) => ({
          id: sprint.id,
          title: typeof sprint.record.title === 'string' ? sprint.record.title : undefined,
          status: typeof sprint.record.status === 'string' ? sprint.record.status : undefined,
          startAt: typeof sprint.record.startAt === 'string' ? sprint.record.startAt : undefined,
          endAt: typeof sprint.record.endAt === 'string' ? sprint.record.endAt : undefined,
          projectId: typeof sprint.record.projectId === 'string' ? sprint.record.projectId : undefined,
          goal: typeof sprint.record.goal === 'string' ? sprint.record.goal : undefined,
        })),
      }),
    [campaigns, promotions, sprints, tasks],
  );
  const events = useMemo(
    () => filterCalendarEvents(allEvents, enabledKinds, scope),
    [allEvents, enabledKinds, scope?.campaignId, scope?.projectId, scope?.sprintId],
  );
  const year = cursor.getUTCFullYear();
  const month = cursor.getUTCMonth();
  const weeks = useMemo(() => monthMatrix(year, month), [month, year]);
  const weekBars = useMemo(
    () =>
      weeks.map((week) =>
        calendarBarsForWeek(
          week.map(isoDay),
          events,
        ),
      ),
    [events, weeks],
  );
  const monthLabel = cursor.toLocaleString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const today = isoDay(new Date());

  const toggleKind = (kind: CalendarEventKind) => {
    setEnabledKinds((current) => {
      const next = new Set(current);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });
  };

  const reschedule = async (event: CalendarEvent, day: string) => {
    if (!day || !onReschedule) return;
    setRescheduleBusy(event.id);
    try {
      await onReschedule(event, day);
    } finally {
      setRescheduleBusy(null);
    }
  };

  return (
    <>
      <div className="calendar-toolbar">
        <div className="calendar-nav">
          <button
            type="button"
            className="btn icon"
            title="Previous month"
            aria-label="Previous month"
            onClick={() => setCursor(new Date(Date.UTC(year, month - 1, 1)))}
          >
            <ChevronLeft size={16} strokeWidth={1.75} aria-hidden />
          </button>
          <strong className="calendar-nav-label">{monthLabel}</strong>
          <button
            type="button"
            className="btn icon"
            title="Next month"
            aria-label="Next month"
            onClick={() => setCursor(new Date(Date.UTC(year, month + 1, 1)))}
          >
            <ChevronRight size={16} strokeWidth={1.75} aria-hidden />
          </button>
          <input
            type="month"
            className="kf-input calendar-month-jump"
            aria-label="Jump to month and year"
            title="Jump to month and year"
            value={`${year}-${String(month + 1).padStart(2, '0')}`}
            onChange={(e) => {
              const parts = e.currentTarget.value.split('-').map(Number);
              if (parts.length === 2 && parts[0] && parts[1]) {
                setCursor(new Date(Date.UTC(parts[0], parts[1] - 1, 1)));
              }
            }}
          />
        </div>
        <button
          type="button"
          className="btn"
          onClick={() => {
            const now = new Date();
            setCursor(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)));
          }}
        >
          Today
        </button>
        {(['month', 'agenda'] as const).map((candidate) => (
          <button
            key={candidate}
            type="button"
            className={`btn${view === candidate ? ' primary' : ''}`}
            onClick={() => setView(candidate)}
          >
            {formatLabel(candidate)}
          </button>
        ))}
      </div>

      <div className="calendar-type-filters" aria-label="Calendar event types">
        {CALENDAR_EVENT_KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            className={`btn${enabledKinds.has(kind) ? ' primary' : ''}`}
            aria-pressed={enabledKinds.has(kind)}
            onClick={() => toggleKind(kind)}
          >
            {EVENT_KIND_LABELS[kind]}
          </button>
        ))}
      </div>

      {view === 'month' ? (
        <section className="panel calendar-month">
          <div className="calendar-weekday-header">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
              <div key={day} className="calendar-weekday-label">
                {day}
              </div>
            ))}
          </div>
          {weeks.map((week, weekIndex) => {
            const bars = weekBars[weekIndex] ?? [];
            const laneCount = bars.reduce((max, bar) => Math.max(max, bar.lane + 1), 0);
            const laneRows = Math.max(laneCount, 1);
            const weekMinHeight = 30 + laneRows * 22 + Math.max(0, laneRows - 1) * 2 + 10;
            return (
              <div
                key={isoDay(week[0]!)}
                className="calendar-week"
                style={{
                  minHeight: weekMinHeight,
                  ['--calendar-lanes' as string]: String(laneRows),
                }}
              >
                <div className="calendar-week-days">
                  {week.map((day) => {
                    const dayValue = isoDay(day);
                    const canCreate = Boolean(onCreateTask);
                    return (
                      <div
                        key={dayValue}
                        className={[
                          'calendar-day-cell',
                          canCreate ? 'can-create' : '',
                          day.getUTCMonth() === month ? '' : 'other-month',
                          dayValue === today ? 'today' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        onClick={() => onCreateTask?.(dayValue)}
                        onKeyDown={(event) => {
                          if (canCreate && (event.key === 'Enter' || event.key === ' ')) {
                            event.preventDefault();
                            onCreateTask?.(dayValue);
                          }
                        }}
                        role={canCreate ? 'button' : undefined}
                        tabIndex={canCreate ? 0 : undefined}
                        title={canCreate ? `Add task on ${dayValue}` : dayValue}
                      >
                        <span className="calendar-day-number">{day.getUTCDate()}</span>
                      </div>
                    );
                  })}
                </div>
                <div
                  className="calendar-week-events"
                  style={{ gridTemplateRows: `repeat(${laneRows}, 22px)` }}
                >
                  {bars.map((bar) => {
                    const color = eventColor(bar.event);
                    const isCompleted = bar.event.status === 'completed';
                    const who = bar.event.assignee
                      ? (assigneeLabel ? assigneeLabel(bar.event.assignee) || bar.event.assignee : bar.event.assignee)
                      : '';
                    return (
                      <button
                        key={`${bar.event.id}-${bar.col}-${bar.lane}`}
                        type="button"
                        className={[
                          'calendar-event-bar',
                          `kind-${bar.event.kind}`,
                          isCompleted ? 'is-completed' : '',
                          bar.isStart ? 'starts' : '',
                          bar.isEnd ? 'ends' : '',
                          !bar.isStart && !bar.isEnd ? 'mid' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        style={{
                          gridColumn: bar.col + 1,
                          gridRow: bar.lane + 1,
                          ['--task-color' as string]: color,
                          ['--task-title-color' as string]: taskTitleColor(color),
                        }}
                        title={eventTooltip(bar.event, assigneeLabel)}
                        aria-label={`${EVENT_KIND_LABELS[bar.event.kind]}: ${bar.event.title}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          onOpenEvent(bar.event);
                        }}
                      >
                        {bar.showTitle ? (
                          <span className="calendar-event-bar-label">
                            {isCompleted ? '✓ ' : ''}
                            {!bar.event.allDay && bar.isStart && formatLocalTime(bar.event.timedStart)
                              ? `${formatLocalTime(bar.event.timedStart)} `
                              : ''}
                            {bar.event.title}
                            {who ? ` · ${who}` : ''}
                          </span>
                        ) : (
                          <span className="calendar-event-bar-label sr-only">
                            {bar.event.title}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </section>
      ) : (
        <section className="panel">
          <h3>Agenda</h3>
          {events.length === 0 ? <div className="empty">{emptyMessage}</div> : null}
          {[...events]
            .sort(
              (a, b) =>
                a.startDay.localeCompare(b.startDay) || a.title.localeCompare(b.title),
            )
            .map((event) => {
              const color = eventColor(event);
              return (
                <div key={event.id} className="calendar-agenda-row">
                  <button
                    type="button"
                    className="calendar-agenda-event"
                    onClick={() => onOpenEvent(event)}
                  >
                    <span className="task-color-dot" style={{ background: color }} aria-hidden />
                    <span className="topbar-meta">
                      {event.startDay === event.endDay
                        ? event.startDay
                        : `${event.startDay} → ${event.endDay}`}
                      {!event.allDay && formatLocalTime(event.timedStart)
                        ? ` · ${formatLocalTime(event.timedStart)}`
                        : ''}
                    </span>
                    <span>{event.title}</span>
                    {event.assignee ? (
                      <span className="badge info">
                        {assigneeLabel ? assigneeLabel(event.assignee) || event.assignee : event.assignee}
                      </span>
                    ) : null}
                    {event.status ? (
                      <span className={`badge${event.status === 'completed' ? ' success' : ''}`}>
                        {formatLabel(event.status)}
                      </span>
                    ) : null}
                    <span className="badge">{EVENT_KIND_LABELS[event.kind]}</span>
                  </button>
                  {event.reschedule === 'promotion_schedule' && onReschedule ? (
                    <input
                      type="date"
                      value={event.startDay}
                      disabled={rescheduleBusy === event.id}
                      title="Change canonical Promotion schedule"
                      aria-label={`Reschedule ${event.title}`}
                      onChange={(changeEvent) =>
                        void reschedule(event, changeEvent.currentTarget.value)
                      }
                    />
                  ) : null}
                </div>
              );
            })}
        </section>
      )}
    </>
  );
}
