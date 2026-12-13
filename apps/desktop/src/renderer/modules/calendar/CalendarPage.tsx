import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  calendarTimestampOnDay,
  type CalendarEvent,
} from '@mmg/domain/calendar';
import type { SprintRecordDto, TaskAnalyticsDto, TaskRecordDto } from '../../../shared/contracts';
import { asArray, hasMmg, normalizeTaskAnalytics, subscribeDataChanged } from '../../mmg/api';
import { PageTitle } from '../../components/PageTitle';
import { TaskEditorDialog } from '../../components/TaskEditorDialog';
import { formatLocalTime } from '../../lib/datetimeLocal';
import { useAssigneeDirectory } from '../../lib/taskAssignee';
import { useAppStore } from '../../state/appStore';
import { flashStatus } from '../../state/statusBar';
import { PromotionEditorDialog } from '../campaigns/PromotionEditorDialog';
import { campaignDetailPath } from '../campaigns/marketingRoutes';
import { SharedCalendarView } from './SharedCalendarView';

function str(v: unknown): string {
  return typeof v === 'string' ? v : v == null ? '' : String(v);
}

/** User-facing task label — never surface MMG-TASK-* ids in calendar UI. */
function taskLabel(title: unknown, fallback = 'Untitled task'): string {
  const t = str(title).trim();
  return t || fallback;
}

function allDayBounds(day: string): { start: string; end: string } {
  return {
    start: `${day}T00:00:00.000Z`,
    end: `${day}T23:59:59.999Z`,
  };
}

export function CalendarPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const sprintId = searchParams.get('sprintId') ?? '';
  const dateParam = searchParams.get('date') ?? '';
  const refresh = useAppStore((s) => s.refresh);
  const campaigns = useAppStore((s) => s.campaigns);
  const promotions = useAppStore((s) => s.promotions);
  const assignees = useAssigneeDirectory();
  const [tasks, setTasks] = useState<TaskRecordDto[]>([]);
  const [sprints, setSprints] = useState<SprintRecordDto[]>([]);
  const [analytics, setAnalytics] = useState<TaskAnalyticsDto | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [createDate, setCreateDate] = useState<string | null>(null);
  const [promotionEditorId, setPromotionEditorId] = useState<string | null>(null);

  const reloadGen = useRef(0);
  /** Ids removed this session — calendar must not show them again after a list refresh. */
  const removedIds = useRef(new Set<string>());

  const visibleTasks = useMemo(
    () => tasks.filter((t) => !removedIds.current.has(t.id)),
    [tasks],
  );

  const reload = async () => {
    const gen = ++reloadGen.current;
    if (!hasMmg()) {
      if (gen !== reloadGen.current) return;
      setTasks([]);
      setSprints([]);
      setAnalytics(null);
      return;
    }
    const [listed, analyticsRaw, sprintListed] = await Promise.all([
      window.mmg.tasks.list(),
      window.mmg.tasks.analytics(),
      window.mmg.sprints.list(),
    ]);
    if (gen !== reloadGen.current) return;
    const raw = asArray<TaskRecordDto>(listed).filter((t) => !removedIds.current.has(t.id));
    setTasks(raw);
    setSprints(asArray<SprintRecordDto>(sprintListed));
    const analytics = normalizeTaskAnalytics(analyticsRaw);
    if (analytics) {
      setAnalytics({
        ...analytics,
        conflicts: analytics.conflicts.filter(
          (c) => !removedIds.current.has(c.a) && !removedIds.current.has(c.b),
        ),
      });
    } else {
      setAnalytics(null);
    }
  };

  useEffect(() => {
    void reload();
    return subscribeDataChanged(() => void reload());
  }, []);

  const unscheduled = visibleTasks.filter(
    (t) =>
      !t.record.scheduledStart &&
      !t.record.scheduledEnd &&
      !t.record.dueAt &&
      str(t.record.status) !== 'completed' &&
      str(t.record.status) !== 'cancelled' &&
      str(t.record.status) !== 'archived',
  );

  const scheduleTask = async (id: string, dayValue: string) => {
    if (!dayValue) return;
    const { start, end } = allDayBounds(dayValue);
    const [res] = await window.mmg.tasks.bulkPatch([id], {
      scheduledStart: start,
      scheduledEnd: end,
      allDay: true,
      status: 'scheduled',
    });
    flashStatus(res?.ok ? `Scheduled all-day for ${dayValue}` : `Failed: ${res?.message}`, res?.ok ? 'success' : 'error');
    await reload();
    await refresh();
  };

  const titleById = useMemo(() => {
    const m = new Map<string, string>();
    for (const t of visibleTasks) m.set(t.id, taskLabel(t.record.title));
    return m;
  }, [visibleTasks]);

  const conflictLabel = (id: string, fromAnalytics?: string) => {
    const fromMap = titleById.get(id);
    if (fromMap && fromMap !== 'Untitled task') return fromMap;
    const t = str(fromAnalytics).trim();
    return t || fromMap || 'Untitled task';
  };

  const openEdit = (id: string) => {
    setCreateDate(null);
    setEditingId(id);
  };

  const openCreateForDate = (day: string) => {
    setEditingId(null);
    setCreateDate(day);
  };

  const openCalendarEvent = (event: CalendarEvent) => {
    if (event.entityType === 'task') {
      openEdit(event.entityId);
      return;
    }
    if (event.entityType === 'campaign') {
      navigate(campaignDetailPath(event.entityId));
      return;
    }
    if (event.entityType === 'sprint') {
      navigate(`/sprints?sprintId=${encodeURIComponent(event.entityId)}`);
      return;
    }
    setPromotionEditorId(event.entityId);
  };

  const reschedulePromotion = async (event: CalendarEvent, day: string) => {
    const detail = await window.mmg.entities.get(event.entityId);
    if (!detail || detail.summary.entityType !== 'promotion') {
      flashStatus('Promotion not found.', 'error');
      return;
    }
    const result = await window.mmg.entities.save({
      id: detail.summary.id,
      record: {
        scheduledAt: calendarTimestampOnDay(
          typeof detail.record.scheduledAt === 'string'
            ? detail.record.scheduledAt
            : undefined,
          day,
        ),
      },
      expectedRevision: detail.revision,
    });
    if (!result.ok) {
      flashStatus(result.message ?? 'Promotion schedule could not be saved.', 'error');
      return;
    }
    flashStatus('Canonical Promotion schedule updated. Publishing was not triggered.', 'success');
    await refresh();
  };

  return (
    <div>
      <PageTitle hint="All-day drops don’t conflict. Set start/end times on a task to use timed scheduling (conflicts only when timed blocks overlap). Reminders appear in Notifications. Sprint windows appear as range bars; filter with ?sprintId=.">
        Calendar
      </PageTitle>

      <div className="toolbar" style={{ marginBottom: 12, gap: 8, flexWrap: 'wrap' }}>
        <label className="topbar-meta" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          Sprint
          <select
            className="kf-select"
            value={sprintId}
            aria-label="Filter calendar by sprint"
            onChange={(e) => {
              const next = new URLSearchParams(searchParams);
              if (e.target.value) next.set('sprintId', e.target.value);
              else next.delete('sprintId');
              setSearchParams(next, { replace: true });
            }}
          >
            <option value="">All sprints</option>
            {sprints.map((sprint) => (
              <option key={sprint.id} value={sprint.id}>
                {str(sprint.record.title) || sprint.id}
              </option>
            ))}
          </select>
        </label>
      </div>

      {analytics ? (
        <div className="calendar-metrics">
          <span className="badge info">Throughput (30d): {analytics.flow.throughput}</span>
          <span className="badge info">
            Avg cycle: {analytics.flow.avgCycleTimeDays ?? '—'}d
          </span>
          <span className={`badge ${analytics.conflicts.length ? 'danger' : 'success'}`}>
            Conflicts: {analytics.conflicts.length}
          </span>
        </div>
      ) : null}

      <SharedCalendarView
        tasks={visibleTasks}
        campaigns={campaigns}
        promotions={promotions}
        sprints={sprints}
        scope={sprintId ? { sprintId } : undefined}
        initialDay={/^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : undefined}
        assigneeLabel={assignees.label}
        onOpenEvent={openCalendarEvent}
        onCreateTask={openCreateForDate}
        onReschedule={reschedulePromotion}
      />

      {analytics && analytics.conflicts.length > 0 ? (
        <section className="panel" style={{ marginTop: 16 }}>
          <h3>Scheduling conflicts</h3>
          <p className="topbar-meta" style={{ marginBottom: 8 }}>
            Timed events with overlapping hours (all-day entries never conflict).
          </p>
          {analytics.conflicts.map((c, i) => (
            <div key={i} className="topbar-meta">
              {conflictLabel(c.a, c.aTitle)} overlaps {conflictLabel(c.b, c.bTitle)} (
              {formatLocalTime(c.overlapStart) || c.overlapStart.slice(11, 16)}–
              {formatLocalTime(c.overlapEnd) || c.overlapEnd.slice(11, 16)} on {c.overlapStart.slice(0, 10)})
            </div>
          ))}
        </section>
      ) : null}

      <section className="panel" style={{ marginTop: 16 }}>
        <h3>Unscheduled work ({unscheduled.length})</h3>
        {unscheduled.length === 0 ? <div className="empty">Everything is scheduled.</div> : null}
        {unscheduled.slice(0, 30).map((t) => (
          <div key={t.id} className="toolbar calendar-unscheduled-row">
            <button type="button" className="btn calendar-unscheduled-title" onClick={() => openEdit(t.id)}>
              {taskLabel(t.record.title)}
            </button>
            <input
              type="date"
              title="Schedule on date"
              aria-label={`Schedule ${taskLabel(t.record.title)}`}
              onChange={(e) => void scheduleTask(t.id, e.target.value)}
            />
          </div>
        ))}
      </section>

      <TaskEditorDialog
        taskId={editingId}
        createDefaults={createDate ? { date: createDate } : null}
        onClose={() => {
          setEditingId(null);
          setCreateDate(null);
        }}
        onRemoved={(id) => {
          removedIds.current.add(id);
          setTasks((prev) => prev.filter((t) => t.id !== id));
          setAnalytics((prev) =>
            prev
              ? {
                  ...prev,
                  conflicts: prev.conflicts.filter((c) => c.a !== id && c.b !== id),
                }
              : prev,
          );
        }}
        onChanged={() => {
          // Saves / creates only — delete uses onRemoved and must not list-reload.
          void reload();
          void refresh();
        }}
      />
      <PromotionEditorDialog
        open={Boolean(promotionEditorId)}
        promotionId={promotionEditorId}
        onClose={() => setPromotionEditorId(null)}
        onChanged={() => {
          setPromotionEditorId(null);
          void refresh();
        }}
      />
    </div>
  );
}
