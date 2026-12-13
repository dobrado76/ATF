import { useEffect, useMemo, useRef, useState } from 'react';
import { useModuleMemory } from '../../hooks/useModuleMemory';
import { CheckCircle2, EyeOff, Pencil, Waypoints } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { filterTasksByWorkScope } from '@mmg/domain/gantt';
import {
  DEFAULT_BOARD_COMPLETED_CAP,
  boardWipBadge,
  capBoardColumnTasks,
  visibleBoardColumns,
} from '@mmg/domain/boards';
import type { TaskRecordDto } from '../../../shared/contracts';
import { asArray, hasMmg, subscribeDataChanged } from '../../mmg/api';
import { PageTitle } from '../../components/PageTitle';
import { TaskEditorDialog } from '../../components/TaskEditorDialog';
import { formatLabel } from '../../lib/formatLabel';
import { useAssigneeDirectory } from '../../lib/taskAssignee';
import { taskColor } from '../../lib/taskColor';
import { useAppStore } from '../../state/appStore';
import { flashStatus } from '../../state/statusBar';
import { boardCompletedToggleMeta, useBoardHideCompleted } from './boardPrefs';

function str(v: unknown): string {
  return typeof v === 'string' ? v : v == null ? '' : String(v);
}

export type BoardsPageProps = {
  initialTasks?: TaskRecordDto[];
  initialDragId?: string | null;
};

export function BoardsPage({ initialTasks, initialDragId = null }: BoardsPageProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const projectId = searchParams.get('projectId') ?? '';
  const sprintId = searchParams.get('sprintId') ?? '';
  const refresh = useAppStore((s) => s.refresh);
  const projects = useAppStore((s) => s.projects);
  const [tasks, setTasks] = useState<TaskRecordDto[]>(() => initialTasks ?? []);
  const [sprints, setSprints] = useState<Array<{ id: string; title: string }>>([]);
  const [boardsMemory, updateBoardsMemory] = useModuleMemory<{
    swimlane: 'none' | 'priority' | 'assignee';
    showAllCompleted: boolean;
  }>('boards', { swimlane: 'none', showAllCompleted: false });
  const swimlane = boardsMemory.swimlane;
  const setSwimlane = (next: 'none' | 'priority' | 'assignee') => updateBoardsMemory({ swimlane: next });
  const showAllCompleted = boardsMemory.showAllCompleted;
  const setShowAllCompleted = (next: boolean | ((prev: boolean) => boolean)) => {
    updateBoardsMemory((prev) => ({
      showAllCompleted: typeof next === 'function' ? next(prev.showAllCompleted) : next,
    }));
  };
  const [hideCompleted, toggleHideCompleted] = useBoardHideCompleted();
  const [dragId, setDragId] = useState<string | null>(initialDragId);
  const [editingId, setEditingId] = useState<string | null>(null);
  const assignees = useAssigneeDirectory();

  const reloadGen = useRef(0);

  const reload = async () => {
    const gen = ++reloadGen.current;
    if (!hasMmg()) {
      if (gen === reloadGen.current) {
        setTasks([]);
        setSprints([]);
      }
      return;
    }
    const [listed, sprintListed] = await Promise.all([
      window.mmg.tasks.list(),
      window.mmg.sprints.list(),
    ]);
    if (gen !== reloadGen.current) return;
    setTasks(asArray<TaskRecordDto>(listed));
    setSprints(
      asArray<{ id: string; record: Record<string, unknown> }>(sprintListed).map((sprint) => ({
        id: sprint.id,
        title: str(sprint.record.title) || sprint.id,
      })),
    );
  };

  useEffect(() => {
    void reload();
    return subscribeDataChanged(() => void reload());
  }, []);

  const visibleTasks = useMemo(
    () =>
      filterTasksByWorkScope(tasks, {
        projectId: projectId || undefined,
        sprintId: sprintId || undefined,
      }),
    [projectId, sprintId, tasks],
  );

  const lanes = useMemo(() => {
    if (swimlane === 'none') return [{ key: 'all', label: 'All tasks' }];
    const values = new Set<string>();
    for (const t of visibleTasks) values.add(str(t.record[swimlane]) || '(none)');
    return [...values].sort().map((v) => ({
      key: v,
      label: swimlane === 'assignee'
        ? (assignees.label(v === '(none)' ? '' : v) || 'Unassigned')
        : formatLabel(v),
    }));
  }, [assignees, visibleTasks, swimlane]);

  const laneOf = (t: TaskRecordDto): string =>
    swimlane === 'none' ? 'all' : str(t.record[swimlane]) || '(none)';

  const drop = async (status: string) => {
    if (!dragId) return;
    const id = dragId;
    setDragId(null);
    const task = tasks.find((t) => t.id === id);
    if (!task || str(task.record.status) === status) return;
    const result = await window.mmg.tasks.transition(id, status);
    flashStatus(
      result.ok
        ? `Moved to ${formatLabel(status)}`
        : `Could not move: ${result.reason ?? 'unknown error'}`,
    );
    await reload();
    await refresh();
  };

  const visibleColumns = useMemo(
    () => visibleBoardColumns({ hideCompleted }),
    [hideCompleted],
  );
  const completedToggle = boardCompletedToggleMeta(hideCompleted);

  return (
    <div>
      <PageTitle hint="Task kanban for the whole library. New tasks land in Inbox. Drag to any lane — moves are unrestricted. WIP numbers are advisory capacity hints, not hard caps.">
        Board
      </PageTitle>

      <div className="toolbar">
        <label className="form-field" style={{ marginBottom: 0, minWidth: 220 }}>
          <span className="sr-only">Project filter</span>
          <select
            className="kf-select"
            value={projectId}
            title="Filter Board by Project"
            aria-label="Filter board by project"
            onChange={(event) => {
              const nextProjectId = event.currentTarget.value;
              const next = new URLSearchParams(searchParams);
              if (nextProjectId) next.set('projectId', nextProjectId);
              else next.delete('projectId');
              setSearchParams(next);
            }}
          >
            <option value="">All Projects</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.title ?? project.id}
              </option>
            ))}
          </select>
        </label>
        <label className="form-field" style={{ marginBottom: 0, minWidth: 220 }}>
          <span className="sr-only">Sprint filter</span>
          <select
            className="kf-select"
            value={sprintId}
            title="Filter Board by Sprint"
            aria-label="Filter board by sprint"
            onChange={(event) => {
              const nextSprintId = event.currentTarget.value;
              const next = new URLSearchParams(searchParams);
              if (nextSprintId) next.set('sprintId', nextSprintId);
              else next.delete('sprintId');
              setSearchParams(next);
            }}
          >
            <option value="">All Sprints</option>
            {sprints.map((sprint) => (
              <option key={sprint.id} value={sprint.id}>
                {sprint.title}
              </option>
            ))}
          </select>
        </label>
        <span>Swimlanes:</span>
        {(['none', 'priority', 'assignee'] as const).map((s) => (
          <button
            key={s}
            type="button"
            className={`btn${swimlane === s ? ' primary' : ''}`}
            onClick={() => setSwimlane(s)}
          >
            {formatLabel(s)}
          </button>
        ))}
        <button
          type="button"
          className={`kf-icon-btn${hideCompleted ? '' : ' is-ok'}`}
          style={{ marginLeft: 'auto' }}
          data-testid="board-toggle-completed"
          aria-pressed={completedToggle.pressed}
          title={completedToggle.title}
          aria-label={completedToggle.ariaLabel}
          onClick={toggleHideCompleted}
        >
          {hideCompleted ? <EyeOff size={16} /> : <CheckCircle2 size={16} />}
        </button>
        <Link
          className="kf-icon-btn"
          title="Open Gantt with same filters"
          aria-label="Open Gantt with same filters"
          to={`/gantt${(() => {
            const p = new URLSearchParams();
            if (projectId) p.set('projectId', projectId);
            if (sprintId) p.set('sprintId', sprintId);
            const q = p.toString();
            return q ? `?${q}` : '';
          })()}`}
        >
          <Waypoints size={16} />
        </Link>
      </div>

      {lanes.map((lane) => (
        <div key={lane.key} style={{ marginBottom: 24 }}>
          {swimlane !== 'none' ? <h3 style={{ margin: '8px 0' }}>{lane.label}</h3> : null}
          <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 8 }}>
            {visibleColumns.map((status) => {
              const rawCards = visibleTasks.filter(
                (task) =>
                  str(task.record.status) === status && laneOf(task) === lane.key,
              );
              const capped = capBoardColumnTasks(rawCards, status, { showAllCompleted });
              const cards = capped.visible;
              const badge = boardWipBadge(capped.totalCount, status);
              const badgeLabel =
                status === 'completed' && capped.isCapped
                  ? `${cards.length}/${capped.totalCount}`
                  : badge.label;
              const badgeTitle =
                status === 'completed' && capped.isCapped
                  ? `Showing ${cards.length} most recently completed of ${capped.totalCount}`
                  : badge.title;
              return (
                <div
                  key={status}
                  data-testid={`board-column-${status}`}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => void drop(status)}
                  style={{
                    minWidth: 220,
                    flex: '0 0 220px',
                    background: 'var(--surface, rgba(255,255,255,0.03))',
                    borderRadius: 8,
                    padding: 8,
                    border: '1px solid var(--border, rgba(255,255,255,0.08))',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, gap: 8 }}>
                    <strong style={{ fontSize: 13 }}>{formatLabel(status)}</strong>
                    <span
                      className={`badge ${badge.overLimit ? 'danger' : 'info'}`}
                      title={badgeTitle}
                    >
                      {badgeLabel}
                    </span>
                  </div>
                  {cards.map((t) => (
                    <div
                      key={t.id}
                      draggable
                      onDragStart={() => setDragId(t.id)}
                      onDragEnd={() => setDragId(null)}
                      className="panel board-task-card"
                      style={{
                        marginBottom: 8,
                        padding: 8,
                        cursor: 'grab',
                        ['--task-color' as string]: taskColor(t.record),
                      }}
                    >
                      <div className="board-card-header">
                        <div style={{ fontSize: 13, minWidth: 0 }}>{str(t.record.title)}</div>
                        <button
                          type="button"
                          className="btn icon"
                          title="Edit task"
                          aria-label="Edit task"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingId(t.id);
                          }}
                          onMouseDown={(e) => e.stopPropagation()}
                        >
                          <Pencil size={14} strokeWidth={1.75} aria-hidden />
                        </button>
                      </div>
                      <div className="topbar-meta">
                        {formatLabel(str(t.record.priority)) || '—'}
                        {str(t.record.assignee) ? ` · ${assignees.label(str(t.record.assignee))}` : ''}
                        {t.record.dueAt ? ` · due ${str(t.record.dueAt).slice(0, 10)}` : ''}
                      </div>
                    </div>
                  ))}
                  {cards.length === 0 ? <div className="topbar-meta">—</div> : null}
                  {status === 'completed' && capped.isCapped ? (
                    <button
                      type="button"
                      className="btn board-completed-cap-btn"
                      data-testid="board-completed-expand"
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
                      data-testid="board-completed-collapse"
                      onClick={() => setShowAllCompleted(false)}
                    >
                      Show latest {DEFAULT_BOARD_COMPLETED_CAP}
                    </button>
                  ) : null}
                  {status === 'completed' && capped.totalCount > 0 ? (
                    <Link
                      className="board-completed-tasks-link"
                      data-testid="board-completed-view-tasks"
                      to="/tasks"
                    >
                      View all in Tasks
                    </Link>
                  ) : null}
                </div>
              );
            })}
            {hideCompleted && dragId ? (
              <div
                className="board-completed-drop-rail"
                data-testid="board-completed-drop-rail"
                role="region"
                aria-label="Drop card here to mark Completed"
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => void drop('completed')}
              >
                <CheckCircle2 size={18} aria-hidden />
                <span>Drop to Complete</span>
              </div>
            ) : null}
          </div>
        </div>
      ))}

      <TaskEditorDialog
        taskId={editingId}
        onClose={() => setEditingId(null)}
        onRemoved={(id) => {
          setTasks((prev) => prev.filter((t) => t.id !== id));
        }}
        onChanged={() => {
          void reload();
          void refresh();
        }}
      />
    </div>
  );
}
