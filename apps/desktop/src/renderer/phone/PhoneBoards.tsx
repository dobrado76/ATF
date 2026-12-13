import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useModuleMemory } from '../hooks/useModuleMemory';
import {
  BOARD_COLUMNS,
  DEFAULT_BOARD_COMPLETED_CAP,
  boardWipBadge,
  capBoardColumnTasks,
  groupTasksByBoardColumn,
  phoneBoardDeepLink,
  visibleBoardColumns,
} from '@mmg/domain/boards';
import { CalendarClock, CheckCircle2, ClipboardList, EyeOff, RefreshCw, Timer, Waypoints } from 'lucide-react';
import type { SprintRecordDto, TaskRecordDto } from '../../shared/contracts';
import { formatLabel } from '../lib/formatLabel';
import { flashStatus } from '../state/statusBar';
import { boardCompletedToggleMeta, useBoardHideCompleted } from '../modules/boards/boardPrefs';
import { phoneCalendarDeepLink, phoneTaskDeepLink } from './phoneWorkDeepLinks';

function str(v: unknown): string {
  return typeof v === 'string' ? v : v == null ? '' : String(v);
}

export type PhoneBoardsProps = {
  initialTasks?: TaskRecordDto[];
};

export function PhoneBoards({ initialTasks }: PhoneBoardsProps) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const projectId = searchParams.get('projectId') ?? '';
  const sprintId = searchParams.get('sprintId') ?? '';

  const [tasks, setTasks] = useState<TaskRecordDto[]>(() => initialTasks ?? []);
  const [sprints, setSprints] = useState<SprintRecordDto[]>([]);
  const [loading, setLoading] = useState(() => initialTasks === undefined);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [phoneBoardsMemory, updatePhoneBoardsMemory] = useModuleMemory('phone.boards', {
    showAllCompleted: false,
  });
  const showAllCompleted = phoneBoardsMemory.showAllCompleted;
  const setShowAllCompleted = (next: boolean | ((prev: boolean) => boolean)) => {
    updatePhoneBoardsMemory((prev) => ({
      showAllCompleted: typeof next === 'function' ? next(prev.showAllCompleted) : next,
    }));
  };
  const [hideCompleted, toggleHideCompleted] = useBoardHideCompleted();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [taskListed, sprintListed] = await Promise.all([
        window.mmg?.tasks?.list?.() ?? [],
        window.mmg?.sprints?.list?.() ?? [],
      ]);
      setTasks(Array.isArray(taskListed) ? taskListed : []);
      setSprints(Array.isArray(sprintListed) ? sprintListed : []);
    } catch {
      setTasks([]);
      setSprints([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const columns = useMemo(
    () =>
      groupTasksByBoardColumn(tasks, {
        projectId: projectId || undefined,
        sprintId: sprintId || undefined,
      }),
    [projectId, sprintId, tasks],
  );

  const projectOptions = useMemo(() => {
    const ids = new Set<string>();
    for (const t of tasks) {
      const id = str(t.record.projectId);
      if (id) ids.add(id);
    }
    return [...ids].sort();
  }, [tasks]);

  const moveToStatus = async (taskId: string, status: string) => {
    const task = tasks.find((t) => t.id === taskId);
    if (!task || str(task.record.status) === status) return;
    setBusyId(taskId);
    try {
      const result = await window.mmg?.tasks?.transition?.(taskId, status);
      flashStatus(
        result?.ok
          ? `Moved to ${formatLabel(status)}`
          : `Could not move: ${result?.reason ?? 'unknown error'}`,
        result?.ok ? 'success' : 'warning',
      );
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const visibleColumns = useMemo(
    () => visibleBoardColumns({ hideCompleted }),
    [hideCompleted],
  );
  const completedToggle = boardCompletedToggleMeta(hideCompleted);
  const columnRefs = useRef<Record<string, HTMLElement | null>>({});
  const [activeColumn, setActiveColumn] = useState<string | null>(null);

  const columnViews = useMemo(
    () =>
      visibleColumns.map((status) => {
        const rawCards = columns[status] ?? [];
        const capped = capBoardColumnTasks(rawCards, status, { showAllCompleted });
        const badge = boardWipBadge(capped.totalCount, status);
        return { status, capped, badge };
      }),
    [columns, showAllCompleted, visibleColumns],
  );

  const jumpToColumn = useCallback((status: string) => {
    setActiveColumn(status);
    columnRefs.current[status]?.scrollIntoView({
      behavior: 'smooth',
      inline: 'start',
      block: 'nearest',
    });
  }, []);

  const scopeQuery = phoneBoardDeepLink({
    projectId: projectId || undefined,
    sprintId: sprintId || undefined,
  }).replace('/phone/boards', '');

  return (
    <div className="phone-screen phone-boards" data-testid="phone-boards">
      <div className="phone-toolbar-row phone-board-toolbar" data-testid="phone-board-toolbar">
        <button
          type="button"
          className="kf-icon-btn"
          title="Open Gantt with same filters"
          aria-label="Open Gantt with same filters"
          onClick={() => navigate(`/phone/gantt${scopeQuery}`)}
        >
          <Waypoints size={16} />
        </button>
        <button
          type="button"
          className="kf-icon-btn"
          title="Open Sprints"
          aria-label="Open Sprints"
          onClick={() => navigate(sprintId ? `/phone/sprints?sprintId=${encodeURIComponent(sprintId)}` : '/phone/sprints')}
        >
          <Timer size={16} />
        </button>
        <button
          type="button"
          className="kf-icon-btn"
          title="Open Agenda with same filters"
          aria-label="Open Agenda with same filters"
          onClick={() =>
            navigate(
              phoneCalendarDeepLink({
                sprintId: sprintId || undefined,
                projectId: projectId || undefined,
              }),
            )
          }
        >
          <CalendarClock size={16} />
        </button>
        <div className="phone-board-toolbar-right">
          <button
            type="button"
            className={`kf-icon-btn${hideCompleted ? '' : ' is-ok'}`}
            data-testid="phone-board-toggle-completed"
            aria-pressed={completedToggle.pressed}
            title={completedToggle.title}
            aria-label={completedToggle.ariaLabel}
            onClick={toggleHideCompleted}
          >
            {hideCompleted ? <EyeOff size={16} /> : <CheckCircle2 size={16} />}
          </button>
          <button
            type="button"
            className="kf-icon-btn"
            title="Refresh Board"
            aria-label="Refresh Board"
            disabled={loading || !!busyId}
            onClick={() => void load()}
          >
            <RefreshCw size={16} className={loading || busyId ? 'spin' : undefined} />
          </button>
        </div>
      </div>

      <div className="phone-board-filters" data-testid="phone-board-filters">
        <label className="phone-board-filter-field">
          <span className="sr-only">Project filter</span>
          <select
            className="kf-select"
            value={projectId}
            aria-label="Filter board by project"
            data-testid="phone-board-project-filter"
            onChange={(e) => {
              const next = new URLSearchParams(searchParams);
              if (e.target.value) next.set('projectId', e.target.value);
              else next.delete('projectId');
              setSearchParams(next);
            }}
          >
            <option value="">All Projects</option>
            {projectOptions.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        </label>
        <label className="phone-board-filter-field">
          <span className="sr-only">Sprint filter</span>
          <select
            className="kf-select"
            value={sprintId}
            aria-label="Filter board by sprint"
            data-testid="phone-board-sprint-filter"
            onChange={(e) => {
              const next = new URLSearchParams(searchParams);
              if (e.target.value) next.set('sprintId', e.target.value);
              else next.delete('sprintId');
              setSearchParams(next);
            }}
          >
            <option value="">All Sprints</option>
            {sprints.map((sprint) => (
              <option key={sprint.id} value={sprint.id}>
                {str(sprint.record.title) || sprint.id}
              </option>
            ))}
          </select>
        </label>
      </div>

      {!loading ? (
        <nav
          className="phone-board-jump-bar"
          aria-label="Jump to board column"
          data-testid="phone-board-jump-bar"
        >
          {columnViews.map(({ status, capped, badge }) => (
            <button
              key={status}
              type="button"
              className={`phone-board-jump-pill${activeColumn === status ? ' is-active' : ''}${badge.overLimit ? ' is-over' : ''}`}
              data-testid={`phone-board-jump-${status}`}
              onClick={() => jumpToColumn(status)}
            >
              <span>{formatLabel(status)}</span>
              <span className="phone-board-jump-count">({capped.totalCount})</span>
            </button>
          ))}
        </nav>
      ) : null}

      {loading ? (
        <p className="topbar-meta">Loading…</p>
      ) : (
        <div className="phone-board-columns" data-testid="phone-board-columns">
          {columnViews.map(({ status, capped, badge }) => {
            const cards = capped.visible;
            const badgeLabel =
              status === 'completed' && capped.isCapped
                ? `${cards.length}/${capped.totalCount}`
                : badge.label;
            const badgeTitle =
              status === 'completed' && capped.isCapped
                ? `Showing ${cards.length} most recently completed of ${capped.totalCount}`
                : badge.title;
            return (
              <section
                key={status}
                ref={(el) => {
                  columnRefs.current[status] = el;
                }}
                className="phone-board-column"
                data-testid={`phone-board-column-${status}`}
                aria-label={formatLabel(status)}
              >
                <div className="phone-board-column-head">
                  <strong>{formatLabel(status)}</strong>
                  <span
                    className={`badge ${badge.overLimit ? 'danger' : 'info'}`}
                    title={badgeTitle}
                  >
                    {badgeLabel}
                  </span>
                </div>
                {cards.length === 0 ? (
                  <p className="phone-muted phone-board-empty">—</p>
                ) : (
                  cards.map((task) => {
                    const taskTitle = str(task.record.title) || task.id;
                    const rawPriority = str(task.record.priority).trim();
                    const priorityLabel = rawPriority ? formatLabel(rawPriority) : '';
                    const dueDate = str(task.record.dueAt).trim().slice(0, 10);
                    const metaParts = [priorityLabel, dueDate ? `due ${dueDate}` : ''].filter(Boolean);
                    return (
                      <article key={task.id} className="phone-board-card" data-testid={`phone-board-card-${task.id}`}>
                        <button
                          type="button"
                          className="phone-board-card-title"
                          onClick={() => navigate(phoneTaskDeepLink(task.id))}
                        >
                          {taskTitle}
                        </button>
                        {metaParts.length > 0 ? (
                          <div className="phone-board-card-meta">{metaParts.join(' · ')}</div>
                        ) : null}
                        <div className="phone-board-card-actions">
                          <label className="phone-board-card-status">
                            <span className="sr-only">Move status</span>
                            <select
                              className="kf-select"
                              value={str(task.record.status) || 'inbox'}
                              aria-label={`Move ${taskTitle} status`}
                              disabled={busyId === task.id}
                              onChange={(e) => void moveToStatus(task.id, e.target.value)}
                            >
                              {BOARD_COLUMNS.map((col) => (
                                <option key={col} value={col}>
                                  {formatLabel(col)}
                                </option>
                              ))}
                            </select>
                          </label>
                          <button
                            type="button"
                            className="kf-icon-btn"
                            title="Open task"
                            aria-label="Open task"
                            onClick={() => navigate(phoneTaskDeepLink(task.id))}
                          >
                            <ClipboardList size={15} />
                          </button>
                        </div>
                      </article>
                    );
                  })
                )}
                {status === 'completed' && capped.isCapped ? (
                  <button
                    type="button"
                    className="btn board-completed-cap-btn"
                    data-testid="phone-board-completed-expand"
                    onClick={() => setShowAllCompleted(true)}
                  >
                    Show all completed (+{capped.hiddenCount})
                  </button>
                ) : null}
                {status === 'completed' &&
                showAllCompleted &&
                capped.totalCount > DEFAULT_BOARD_COMPLETED_CAP ? (
                  <button
                    type="button"
                    className="btn board-completed-cap-btn"
                    data-testid="phone-board-completed-collapse"
                    onClick={() => setShowAllCompleted(false)}
                  >
                    Show latest {DEFAULT_BOARD_COMPLETED_CAP}
                  </button>
                ) : null}
                {status === 'completed' && capped.totalCount > 0 ? (
                  <button
                    type="button"
                    className="btn board-completed-cap-btn"
                    data-testid="phone-board-completed-view-tasks"
                    onClick={() => navigate('/phone/tasks')}
                  >
                    View all in Tasks
                  </button>
                ) : null}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
