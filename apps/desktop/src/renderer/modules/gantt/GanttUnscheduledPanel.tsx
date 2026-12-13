import { useMemo, useState } from 'react';
import { CalendarPlus, GripVertical, Search, User, X } from 'lucide-react';
import type { GanttUndatedRow } from '@mmg/domain/gantt';
import { formatLabel } from '../../lib/formatLabel';

export const GANTT_UNSCHEDULED_DRAG_MIME = 'application/x-mmg-gantt-task-id';

export function GanttUnscheduledPanel({
  tasks,
  projects = [],
  sprints = [],
  assigneeLabel,
  busy = false,
  draggable = true,
  onScheduleTask,
  onOpenTask,
  onClose,
}: {
  tasks: readonly GanttUndatedRow[];
  projects?: readonly { id: string; title?: string }[];
  sprints?: readonly { id: string; title?: string; status?: string }[];
  assigneeLabel?: (assigneeId: string) => string;
  busy?: boolean;
  draggable?: boolean;
  onScheduleTask: (taskId: string) => void | Promise<void>;
  onOpenTask?: (taskId: string) => void;
  onClose?: () => void;
}) {
  const [query, setQuery] = useState('');
  const [filterProjectId, setFilterProjectId] = useState('');
  const [filterSprintId, setFilterSprintId] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks.filter((row) => {
      if (row.status === 'completed') return false;
      if (filterProjectId && row.projectId !== filterProjectId) return false;
      if (filterSprintId && row.sprintId !== filterSprintId) return false;
      if (q) {
        const assignee = row.assignee && assigneeLabel ? assigneeLabel(row.assignee) : row.assignee;
        const haystack = `${row.title} ${row.status} ${assignee}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [assigneeLabel, filterProjectId, filterSprintId, query, tasks]);

  const nonCompletedTotal = useMemo(
    () => tasks.filter((row) => row.status !== 'completed').length,
    [tasks],
  );

  return (
    <aside
      className="gantt-unscheduled-sidebar"
      data-testid="gantt-unscheduled-sidebar"
      aria-label="Unscheduled tasks"
    >
      <div className="gantt-unscheduled-head">
        <div className="gantt-unscheduled-title">
          <strong>Unscheduled</strong>
          <span className="kf-badge is-muted" data-testid="gantt-unscheduled-count">
            {nonCompletedTotal}
          </span>
        </div>
        {onClose ? (
          <button
            type="button"
            className="kf-icon-btn"
            title="Collapse unscheduled sidebar"
            aria-label="Collapse unscheduled sidebar"
            data-testid="gantt-unscheduled-close"
            onClick={onClose}
          >
            <X size={15} />
          </button>
        ) : null}
      </div>

      <div className="gantt-unscheduled-filters">
        <div className="gantt-search-wrap">
          <Search size={13} className="gantt-search-icon" aria-hidden />
          <input
            type="search"
            className="kf-input gantt-unscheduled-search"
            placeholder="Search unscheduled tasks…"
            aria-label="Search unscheduled tasks"
            data-testid="gantt-unscheduled-search"
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
          />
        </div>
        {projects.length > 0 || sprints.length > 0 ? (
          <div className="gantt-unscheduled-select-row">
            {projects.length > 0 ? (
              <select
                className="kf-select"
                value={filterProjectId}
                aria-label="Filter unscheduled by project"
                data-testid="gantt-unscheduled-project"
                onChange={(e) => setFilterProjectId(e.currentTarget.value)}
              >
                <option value="">All Projects</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title || p.id}
                  </option>
                ))}
              </select>
            ) : null}
            {sprints.length > 0 ? (
              <select
                className="kf-select"
                value={filterSprintId}
                aria-label="Filter unscheduled by sprint"
                data-testid="gantt-unscheduled-sprint"
                onChange={(e) => setFilterSprintId(e.currentTarget.value)}
              >
                <option value="">All Sprints</option>
                {sprints.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title || s.id}
                  </option>
                ))}
              </select>
            ) : null}
          </div>
        ) : null}
      </div>

      {draggable ? (
        <p className="topbar-meta gantt-unscheduled-hint">
          Click Schedule or drag any task onto the timeline.
        </p>
      ) : null}

      <div className="gantt-unscheduled-list" data-testid="gantt-unscheduled-list">
        {filtered.length === 0 ? (
          <p className="topbar-meta gantt-unscheduled-empty" data-testid="gantt-unscheduled-empty">
            {nonCompletedTotal === 0
              ? 'All open tasks in this view are scheduled.'
              : 'No unscheduled tasks match your search.'}
          </p>
        ) : (
          filtered.map((row) => {
            const resolvedAssignee =
              row.assignee && assigneeLabel ? assigneeLabel(row.assignee) || row.assignee : row.assignee;
            return (
              <div
                key={row.taskId}
                className="gantt-unscheduled-item"
                data-testid={`gantt-unscheduled-item-${row.taskId}`}
                draggable={draggable}
                onDragStart={(e) => {
                  if (!draggable) return;
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData(GANTT_UNSCHEDULED_DRAG_MIME, row.taskId);
                  e.dataTransfer.setData('text/plain', row.taskId);
                }}
              >
                <div className="gantt-unscheduled-item-main">
                  {draggable ? (
                    <span className="gantt-row-grip" title="Drag onto timeline to schedule" aria-hidden>
                      <GripVertical size={12} />
                    </span>
                  ) : null}
                  <div className="gantt-unscheduled-item-text">
                    <button
                      type="button"
                      className="gantt-task-link gantt-unscheduled-link"
                      title={`Open task ${row.title}`}
                      onClick={() => onOpenTask?.(row.taskId)}
                    >
                      {row.title}
                    </button>
                    <div className="gantt-unscheduled-meta">
                      <span className="kf-badge is-muted">{formatLabel(row.status)}</span>
                      {resolvedAssignee ? (
                        <span className="kf-badge gantt-assignee-badge" title={resolvedAssignee}>
                          <User size={10} aria-hidden />
                          <span>{resolvedAssignee}</span>
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn gantt-schedule-btn"
                  data-testid={`gantt-schedule-task-${row.taskId}`}
                  title={`Schedule "${row.title}" onto the Gantt chart`}
                  disabled={busy}
                  onClick={() => void onScheduleTask(row.taskId)}
                >
                  <CalendarPlus size={13} aria-hidden />
                  <span>Schedule</span>
                </button>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
