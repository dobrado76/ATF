import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useModuleMemory } from '../../hooks/useModuleMemory';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  addGanttDays,
  addTaskDependency,
  buildGanttModel,
  buildTaskClearDatesPatch,
  buildTaskDatePatch,
  computeGanttRowReorderPatches,
  ganttBoardDeepLink,
  ganttCalendarDeepLink,
  ganttSprintDeepLink,
  ganttTaskDeepLink,
  isHistoricalSprint,
  removeTaskDependency,
  resolveTaskGanttSpan,
  returnToActiveGanttScope,
  syncGanttScopeForProject,
  syncGanttScopeForSprint,
  toggleTaskDependency,
  type GanttDateSource,
  type GanttTaskBar,
  type GanttZoomLevel,
} from '@mmg/domain/gantt';
import {
  CalendarClock,
  CheckCircle2,
  Eye,
  EyeOff,
  GitBranch,
  History,
  Inbox,
  LayoutGrid,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Timer,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import type { SprintRecordDto, TaskRecordDto } from '../../../shared/contracts';
import { asArray, hasMmg, subscribeDataChanged } from '../../mmg/api';
import { ModalBackdrop, blockedDismissMessage } from '../../components/ModalBackdrop';
import { PageTitle } from '../../components/PageTitle';
import { useAssigneeDirectory } from '../../lib/taskAssignee';
import { useAppStore } from '../../state/appStore';
import { flashStatus } from '../../state/statusBar';
import { GanttAddTaskModal } from './GanttAddTaskModal';
import { GanttTimelineControls } from './GanttTimelineControls';
import { GanttUnscheduledPanel } from './GanttUnscheduledPanel';
import { SharedGanttChart } from './SharedGanttChart';
import { useGanttTimelineWindow } from './useGanttTimelineWindow';

function str(v: unknown): string {
  return typeof v === 'string' ? v : v == null ? '' : String(v);
}

function dateSlice(v: unknown): string {
  const s = str(v);
  return s ? s.slice(0, 10) : '';
}

type DateForm = {
  taskId: string;
  title: string;
  source: GanttDateSource;
  startDay: string;
  endDay: string;
  sprintId: string;
  dependsOn: string[];
  isMilestone: boolean;
};

const ZOOM_LEVELS: readonly { id: GanttZoomLevel; label: string }[] = [
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
];

export function GanttPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const projectId = searchParams.get('projectId') ?? '';
  const sprintId = searchParams.get('sprintId') ?? '';
  const projects = useAppStore((s) => s.projects);
  const refresh = useAppStore((s) => s.refresh);
  const assignees = useAssigneeDirectory();

  const [tasks, setTasks] = useState<TaskRecordDto[]>([]);
  const [sprints, setSprints] = useState<SprintRecordDto[]>([]);
  const [ganttMemory, updateGanttMemory] = useModuleMemory<{
    zoom: GanttZoomLevel;
    includeCompleted: boolean;
    showDependencies: boolean;
  }>('gantt', { zoom: 'day', includeCompleted: false, showDependencies: true });
  const zoom = ganttMemory.zoom;
  const setZoom = (next: GanttZoomLevel) => updateGanttMemory({ zoom: next });
  const includeCompleted = ganttMemory.includeCompleted;
  const setIncludeCompleted = (next: boolean | ((prev: boolean) => boolean)) => {
    updateGanttMemory((prev) => ({
      includeCompleted: typeof next === 'function' ? next(prev.includeCompleted) : next,
    }));
  };
  const showDependencies = ganttMemory.showDependencies !== false;
  const setShowDependencies = (next: boolean | ((prev: boolean) => boolean)) => {
    updateGanttMemory((prev) => {
      const current = prev.showDependencies !== false;
      return {
        showDependencies: typeof next === 'function' ? next(current) : next,
      };
    });
  };

  const [unscheduledOpen, setUnscheduledOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dateForm, setDateForm] = useState<DateForm | null>(null);
  const [formBaseline, setFormBaseline] = useState('');
  const [addDepId, setAddDepId] = useState('');
  const reloadGen = useRef(0);

  const reload = useCallback(async () => {
    const gen = ++reloadGen.current;
    if (!hasMmg()) {
      if (gen === reloadGen.current) {
        setTasks([]);
        setSprints([]);
      }
      return;
    }
    const [taskListed, sprintListed] = await Promise.all([
      window.mmg.tasks.list(),
      window.mmg.sprints.list(),
    ]);
    if (gen !== reloadGen.current) return;
    setTasks(asArray<TaskRecordDto>(taskListed));
    setSprints(asArray<SprintRecordDto>(sprintListed));
  }, []);

  useEffect(() => {
    void reload();
    return subscribeDataChanged(() => void reload());
  }, [reload]);

  const ganttSprints = useMemo(
    () =>
      sprints.map((sprint) => ({
        id: sprint.id,
        title: str(sprint.record.title) || undefined,
        status: str(sprint.record.status) || undefined,
        startAt: str(sprint.record.startAt) || undefined,
        endAt: str(sprint.record.endAt) || undefined,
        projectId: str(sprint.record.projectId) || undefined,
      })),
    [sprints],
  );

  const selectedHistoricalSprint = useMemo(() => {
    if (!sprintId) return null;
    const found = ganttSprints.find((s) => s.id === sprintId);
    if (!found) return null;
    if (projectId && found.projectId && found.projectId !== projectId) return null;
    return isHistoricalSprint(found) ? found : null;
  }, [ganttSprints, projectId, sprintId]);

  const timeline = useGanttTimelineWindow({
    zoom,
    historicalSprintId: selectedHistoricalSprint?.id ?? null,
    historicalStartDay: selectedHistoricalSprint?.startAt?.slice(0, 10) ?? null,
  });

  const model = useMemo(
    () =>
      buildGanttModel({
        tasks,
        sprints: ganttSprints,
        projectId: projectId || undefined,
        sprintId: sprintId || undefined,
        includeCompleted,
        todayDay: timeline.todayDay,
        zoom,
        windowStart: timeline.windowRange?.rangeStart,
        windowEnd: timeline.windowRange?.rangeEnd,
      }),
    [
      ganttSprints,
      includeCompleted,
      projectId,
      sprintId,
      tasks,
      timeline.todayDay,
      timeline.windowRange,
      zoom,
    ],
  );

  const scopedUnscheduled = useMemo(
    () => model.undated.filter((row) => row.status !== 'completed'),
    [model.undated],
  );

  const allUnscheduledTasks = useMemo(
    () =>
      buildGanttModel({
        tasks,
        sprints: ganttSprints,
        includeCompleted: false,
        todayDay: timeline.todayDay,
      }).undated.filter((row) => row.status !== 'completed'),
    [ganttSprints, tasks, timeline.todayDay],
  );

  const applyScopeParams = (scope: { projectId: string; sprintId: string }) => {
    const next = new URLSearchParams(searchParams);
    if (scope.projectId) next.set('projectId', scope.projectId);
    else next.delete('projectId');
    if (scope.sprintId) next.set('sprintId', scope.sprintId);
    else next.delete('sprintId');
    setSearchParams(next);
  };

  const returnToActive = () => {
    applyScopeParams(returnToActiveGanttScope(ganttSprints, sprintId));
  };

  const formDirty =
    !!dateForm &&
    JSON.stringify({
      startDay: dateForm.startDay,
      endDay: dateForm.endDay,
      sprintId: dateForm.sprintId,
      dependsOn: dateForm.dependsOn,
      isMilestone: dateForm.isMilestone,
    }) !== formBaseline;

  const openEdit = (bar: GanttTaskBar) => {
    const task = tasks.find((t) => t.id === bar.taskId);
    const initial: DateForm = {
      taskId: bar.taskId,
      title: bar.title,
      source: bar.source,
      startDay: bar.startDay,
      endDay: bar.endDay,
      sprintId: task ? str(task.record.sprintId) : bar.sprintId,
      dependsOn: [...bar.dependsOn],
      isMilestone: Boolean(bar.isMilestone),
    };
    setDateForm(initial);
    setAddDepId('');
    setFormBaseline(
      JSON.stringify({
        startDay: initial.startDay,
        endDay: initial.endDay,
        sprintId: initial.sprintId,
        dependsOn: initial.dependsOn,
        isMilestone: initial.isMilestone,
      }),
    );
  };

  const closeEdit = () => {
    setDateForm(null);
    setFormBaseline('');
    setAddDepId('');
  };

  const handleChangeBarDates = async (bar: GanttTaskBar, startDay: string, endDay: string) => {
    if (!hasMmg()) return;
    setBusy(true);
    try {
      const patch = buildTaskDatePatch(bar.source, startDay, endDay);
      const results = await window.mmg.tasks.bulkPatch([bar.taskId], patch);
      const result = results[0];
      if (!result?.ok) {
        flashStatus(`Could not update dates: ${result?.message ?? 'unknown error'}`, 'warning');
        return;
      }
      flashStatus(`Updated ${bar.title}: ${startDay} → ${endDay}`);
      await reload();
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveFromChart = async (bar: GanttTaskBar) => {
    if (!hasMmg()) return;
    setBusy(true);
    try {
      const results = await window.mmg.tasks.bulkPatch([bar.taskId], buildTaskClearDatesPatch());
      const result = results[0];
      if (!result?.ok) {
        flashStatus(`Could not remove from chart: ${result?.message ?? 'unknown error'}`, 'warning');
        return;
      }
      flashStatus(`Removed "${bar.title}" from chart (kept in Unscheduled).`);
      await reload();
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const scheduleTaskOntoRange = async (
    taskId: string,
    startDay: string,
    endDay: string,
    nextSprintId?: string,
    isMilestone?: boolean,
  ): Promise<boolean> => {
    if (!hasMmg()) return false;
    setBusy(true);
    try {
      const effectiveEnd = isMilestone ? startDay : endDay;
      const patch: Record<string, unknown> = {
        ...buildTaskDatePatch('planned', startDay, effectiveEnd),
        ...(isMilestone !== undefined ? { isMilestone } : {}),
      };
      const results = await window.mmg.tasks.bulkPatch([taskId], patch);
      const result = results[0];
      if (!result?.ok) {
        flashStatus(`Could not schedule task: ${result?.message ?? 'unknown error'}`, 'warning');
        return false;
      }
      if (nextSprintId !== undefined) {
        const currentSprint = str(tasks.find((t) => t.id === taskId)?.record.sprintId);
        if (nextSprintId.trim() !== currentSprint) {
          await window.mmg.sprints.setTaskSprint(taskId, nextSprintId.trim() || null);
        }
      }
      const title = str(tasks.find((t) => t.id === taskId)?.record.title) || taskId;
      flashStatus(
        isMilestone
          ? `Scheduled milestone "${title}": ${startDay}`
          : `Scheduled "${title}": ${startDay} → ${effectiveEnd}`,
      );
      timeline.handleJumpToDate(startDay);
      await reload();
      await refresh();
      return true;
    } finally {
      setBusy(false);
    }
  };

  const handleScheduleQuick = async (taskId: string) => {
    const startDay = timeline.anchorDay || timeline.todayDay;
    const endDay = addGanttDays(startDay, 2);
    await scheduleTaskOntoRange(taskId, startDay, endDay);
  };

  const handleDropUnscheduledTask = async (taskId: string, startDay: string, endDay: string) => {
    await scheduleTaskOntoRange(taskId, startDay, endDay);
  };

  const handleCreateNewTask = async (input: {
    title: string;
    startDay: string;
    endDay: string;
    projectId: string;
    sprintId: string;
    status: string;
    isMilestone?: boolean;
  }): Promise<boolean> => {
    if (!hasMmg()) return false;
    setBusy(true);
    try {
      const effectiveEnd = input.isMilestone ? input.startDay : input.endDay;
      const record: Record<string, unknown> = {
        title: input.title,
        status: input.status || 'planned',
        ...buildTaskDatePatch('planned', input.startDay, effectiveEnd),
        ...(input.isMilestone ? { isMilestone: true } : {}),
        ...(input.projectId ? { projectId: input.projectId } : {}),
        ...(input.sprintId ? { sprintId: input.sprintId } : {}),
      };
      const result = await window.mmg.entities.create({
        entityType: 'task',
        record,
      });
      if (!result?.ok) {
        flashStatus(`Could not create task: ${result?.message ?? 'unknown error'}`, 'warning');
        return false;
      }
      flashStatus(
        input.isMilestone
          ? `Created milestone "${input.title}": ${input.startDay}`
          : `Created & scheduled "${input.title}": ${input.startDay} → ${effectiveEnd}`,
      );
      timeline.handleJumpToDate(input.startDay);
      await reload();
      await refresh();
      return true;
    } finally {
      setBusy(false);
    }
  };

  const handleAddDependency = async (fromTaskId: string, toTaskId: string) => {
    if (!hasMmg()) return;
    const targetTask = tasks.find((t) => t.id === toTaskId);
    const currentDeps = Array.isArray(targetTask?.record.dependsOn)
      ? (targetTask.record.dependsOn as unknown[]).map((v) => str(v)).filter(Boolean)
      : [];
    const added = addTaskDependency(currentDeps, fromTaskId, toTaskId, model.edges);
    if (!added.ok) {
      const msg =
        added.reason === 'cycle'
          ? 'Cannot link: would create a dependency cycle.'
          : added.reason === 'duplicate'
            ? 'Dependency link already exists.'
            : 'Cannot link a task to itself.';
      flashStatus(msg, 'warning');
      return;
    }
    setBusy(true);
    try {
      const results = await window.mmg.tasks.bulkPatch([toTaskId], { dependsOn: added.dependsOn });
      const result = results[0];
      if (!result?.ok) {
        flashStatus(`Could not add dependency: ${result?.message ?? 'unknown error'}`, 'warning');
        return;
      }
      flashStatus(`Linked "${taskTitle(fromTaskId)}" → "${taskTitle(toTaskId)}".`);
      await reload();
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveDependency = async (fromTaskId: string, toTaskId: string) => {
    if (!hasMmg()) return;
    const targetTask = tasks.find((t) => t.id === toTaskId);
    const currentDeps = Array.isArray(targetTask?.record.dependsOn)
      ? (targetTask.record.dependsOn as unknown[]).map((v) => str(v)).filter(Boolean)
      : [];
    const nextDeps = removeTaskDependency(currentDeps, fromTaskId);
    setBusy(true);
    try {
      const results = await window.mmg.tasks.bulkPatch([toTaskId], { dependsOn: nextDeps });
      const result = results[0];
      if (!result?.ok) {
        flashStatus(`Could not remove dependency: ${result?.message ?? 'unknown error'}`, 'warning');
        return;
      }
      flashStatus(`Removed dependency "${taskTitle(fromTaskId)}" → "${taskTitle(toTaskId)}".`);
      await reload();
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleReorderBars = async (fromIndex: number, toIndex: number) => {
    if (!hasMmg()) return;
    const patches = computeGanttRowReorderPatches(
      model.bars.map((b) => b.taskId),
      fromIndex,
      toIndex,
    );
    if (patches.length === 0) return;
    setBusy(true);
    try {
      await Promise.all(
        patches.map(({ taskId, rank }) => window.mmg.tasks.bulkPatch([taskId], { rank })),
      );
      flashStatus('Gantt row order saved.');
      await reload();
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async () => {
    if (!dateForm || !hasMmg()) return;
    const start = dateForm.startDay.trim();
    const end = dateForm.isMilestone ? start : dateForm.endDay.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) {
      flashStatus('Start and end dates are required (YYYY-MM-DD).', 'warning');
      return;
    }
    setBusy(true);
    try {
      const patch: Record<string, unknown> = {
        ...buildTaskDatePatch(dateForm.source, start, end),
        dependsOn: dateForm.dependsOn,
        isMilestone: dateForm.isMilestone,
      };
      const results = await window.mmg.tasks.bulkPatch([dateForm.taskId], patch);
      const result = results[0];
      if (!result?.ok) {
        flashStatus(`Could not save dates: ${result?.message ?? 'unknown error'}`, 'warning');
        return;
      }
      const currentSprint = str(tasks.find((t) => t.id === dateForm.taskId)?.record.sprintId);
      const nextSprint = dateForm.sprintId.trim();
      if (nextSprint !== currentSprint) {
        const sprintResult = await window.mmg.sprints.setTaskSprint(
          dateForm.taskId,
          nextSprint || null,
        );
        if (!sprintResult?.ok) {
          flashStatus(
            `Dates saved; sprint update failed: ${sprintResult?.reason ?? 'unknown error'}`,
            'warning',
          );
        }
      }
      flashStatus('Gantt dates and dependencies updated on the canonical task.');
      closeEdit();
      await reload();
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const projectTitle = (id: string) =>
    projects.find((p) => p.id === id)?.title ?? id;

  const taskTitle = (id: string) =>
    str(tasks.find((t) => t.id === id)?.record.title) || id;

  return (
    <div className="kf-root">
      <PageTitle hint="Interactive infinite-scroll Gantt over canonical tasks. Drag bars to reschedule, resize edges, reorder rows, jump to any date, or open Unscheduled to place undated tasks.">
        Gantt
      </PageTitle>

      <div className="kf-toolbar" style={{ flexWrap: 'wrap', gap: 8 }}>
        <label className="form-field" style={{ marginBottom: 0, minWidth: 160 }}>
          <span className="sr-only">Project filter</span>
          <select
            className="kf-select"
            value={projectId}
            title="Filter Gantt by Project"
            aria-label="Filter Gantt by project"
            data-testid="gantt-filter-project"
            onChange={(event) => {
              const nextProjectId = event.currentTarget.value;
              applyScopeParams(syncGanttScopeForProject(ganttSprints, nextProjectId, sprintId));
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
        <label className="form-field" style={{ marginBottom: 0, minWidth: 180 }}>
          <span className="sr-only">Sprint filter</span>
          <select
            className="kf-select"
            value={sprintId}
            title="Filter Gantt by Sprint"
            aria-label="Filter Gantt by sprint"
            data-testid="gantt-filter-sprint"
            onChange={(event) => {
              const nextSprintId = event.currentTarget.value;
              applyScopeParams(syncGanttScopeForSprint(ganttSprints, nextSprintId, projectId));
            }}
          >
            <option value="">All Sprints</option>
            {sprints.map((sprint) => {
              const status = str(sprint.record.status);
              return (
                <option key={sprint.id} value={sprint.id}>
                  {str(sprint.record.title) || sprint.id}
                  {status ? ` (${status})` : ''}
                </option>
              );
            })}
          </select>
        </label>

        <div className="gantt-zoom-group" role="group" aria-label="Gantt zoom level" data-testid="gantt-zoom-group">
          {ZOOM_LEVELS.map((z) => (
            <button
              key={z.id}
              type="button"
              className={`btn${zoom === z.id ? ' primary' : ''}`}
              data-testid={`gantt-zoom-${z.id}`}
              aria-pressed={zoom === z.id}
              onClick={() => setZoom(z.id)}
            >
              {z.label}
            </button>
          ))}
        </div>

        <GanttTimelineControls
          anchorDay={timeline.anchorDay}
          todayDay={timeline.todayDay}
          onStep={timeline.handleStep}
          onJumpToday={timeline.handleJumpToday}
          onJumpToDate={timeline.handleJumpToDate}
        />

        <div className="kf-toolbar-actions">
          <button
            type="button"
            className="kf-icon-btn is-accent"
            title="Add or schedule task on Gantt"
            aria-label="Add task to Gantt"
            data-testid="gantt-add-task-btn"
            disabled={busy}
            onClick={() => setAddModalOpen(true)}
          >
            <Plus size={16} />
          </button>

          <button
            type="button"
            className={`btn gantt-unscheduled-toggle${unscheduledOpen ? ' primary' : ''}`}
            data-testid="gantt-unscheduled-toggle"
            aria-expanded={unscheduledOpen}
            title={unscheduledOpen ? 'Collapse unscheduled tasks sidebar' : 'Show unscheduled tasks sidebar'}
            onClick={() => setUnscheduledOpen((v) => !v)}
          >
            <Inbox size={14} aria-hidden />
            <span>Unscheduled ({scopedUnscheduled.length})</span>
          </button>

          <button
            type="button"
            className={`kf-icon-btn${showDependencies ? ' is-accent' : ''}`}
            data-testid="gantt-toggle-deps"
            title={showDependencies ? 'Hide dependency lines' : 'Show dependency lines'}
            aria-label={showDependencies ? 'Hide dependency lines' : 'Show dependency lines'}
            aria-pressed={showDependencies}
            onClick={() => setShowDependencies((v) => !v)}
          >
            <GitBranch size={16} />
          </button>

          {!model.historicalSprint ? (
            <button
              type="button"
              className={`kf-icon-btn${includeCompleted ? ' is-ok' : ''}`}
              data-testid="gantt-toggle-completed"
              title={
                includeCompleted
                  ? 'Hide completed tasks'
                  : `Show completed tasks${model.hiddenCompletedCount > 0 ? ` (${model.hiddenCompletedCount} hidden)` : ''}`
              }
              aria-label={includeCompleted ? 'Hide completed tasks' : 'Show completed tasks'}
              aria-pressed={includeCompleted}
              onClick={() => setIncludeCompleted((v) => !v)}
            >
              {includeCompleted ? <Eye size={16} /> : <EyeOff size={16} />}
            </button>
          ) : null}

          <Link
            className="kf-icon-btn"
            title="Open Board with the same filters"
            aria-label="Open Board with the same filters"
            to={ganttBoardDeepLink({ projectId, sprintId })}
            data-testid="gantt-open-board"
          >
            <LayoutGrid size={16} />
          </Link>
          <Link
            className="kf-icon-btn"
            title="Open Calendar with the same sprint filter"
            aria-label="Open Calendar with the same sprint filter"
            to={ganttCalendarDeepLink({
              day: model.historicalSprint?.startDay ?? timeline.anchorDay,
              sprintId: sprintId || undefined,
              projectId: projectId || undefined,
            })}
            data-testid="gantt-open-calendar"
          >
            <CalendarClock size={16} />
          </Link>
          {sprintId ? (
            <Link
              className="kf-icon-btn"
              title="Open Sprint"
              aria-label="Open Sprint"
              to={ganttSprintDeepLink(sprintId, projectId || undefined)}
              data-testid="gantt-open-sprint"
            >
              <Timer size={16} />
            </Link>
          ) : null}
          <button
            type="button"
            className="kf-icon-btn"
            title="Refresh Gantt"
            aria-label="Refresh Gantt"
            disabled={busy}
            onClick={() => void reload()}
          >
            <RefreshCw size={16} className={busy ? 'spin' : undefined} />
          </button>
        </div>
      </div>

      {model.historicalSprint ? (
        <div
          className="gantt-historical-banner"
          data-testid="gantt-historical-banner"
          role="status"
        >
          <div className="gantt-historical-banner-left">
            <span className="kf-badge is-warn">
              <History size={12} aria-hidden />
              <span>Historical Sprint</span>
            </span>
            <strong>{model.historicalSprint.title}</strong>
            <span className="kf-badge">
              {model.historicalSprint.startDay} → {model.historicalSprint.endDay}
            </span>
            <span className="kf-badge is-ok" data-testid="gantt-historical-completion">
              <CheckCircle2 size={12} aria-hidden />
              <span>
                {model.historicalSprint.completedCount}/{model.historicalSprint.totalCount} completed
              </span>
            </span>
          </div>
          <button
            type="button"
            className="btn gantt-return-active-btn"
            data-testid="gantt-return-active"
            onClick={returnToActive}
          >
            <RotateCcw size={13} aria-hidden />
            <span>Return to active</span>
          </button>
        </div>
      ) : null}

      {(projectId || sprintId || model.hiddenCompletedCount > 0) && (
        <div className="kf-meta-strip" style={{ marginBottom: 8 }}>
          {projectId ? <span className="kf-badge">Project: {projectTitle(projectId)}</span> : null}
          {sprintId ? (
            <span className="kf-badge is-accent">
              Sprint: {str(sprints.find((s) => s.id === sprintId)?.record.title) || sprintId}
            </span>
          ) : null}
          <span className="kf-badge is-muted">
            {model.bars.length} scheduled · {scopedUnscheduled.length} unscheduled
          </span>
          {!model.historicalSprint && model.hiddenCompletedCount > 0 ? (
            <span className="kf-badge is-muted" data-testid="gantt-hidden-completed-badge">
              {model.hiddenCompletedCount} completed hidden
            </span>
          ) : null}
        </div>
      )}

      <div className="gantt-workspace">
        <section className="kf-section gantt-section">
          <SharedGanttChart
            model={model}
            zoom={zoom}
            todayDay={timeline.todayDay}
            assigneeLabel={assignees.label}
            scrollToDay={timeline.scrollToDay}
            showDependencies={showDependencies}
            onExtendRange={timeline.handleExtendRange}
            onVisibleDayChange={timeline.handleVisibleDayChange}
            onEditBar={openEdit}
            onChangeBarDates={handleChangeBarDates}
            onRemoveFromChart={handleRemoveFromChart}
            onDropUnscheduledTask={handleDropUnscheduledTask}
            onReorderBars={handleReorderBars}
            onAddDependency={handleAddDependency}
            onRemoveDependency={handleRemoveDependency}
            onOpenTask={(taskId) => navigate(ganttTaskDeepLink(taskId))}
          />
        </section>

        {unscheduledOpen ? (
          <GanttUnscheduledPanel
            tasks={scopedUnscheduled}
            projects={projectId ? [] : projects}
            sprints={sprintId ? [] : ganttSprints}
            assigneeLabel={assignees.label}
            busy={busy}
            draggable
            onScheduleTask={handleScheduleQuick}
            onOpenTask={(taskId) => navigate(ganttTaskDeepLink(taskId))}
            onClose={() => setUnscheduledOpen(false)}
          />
        ) : null}
      </div>

      <GanttAddTaskModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        unscheduledTasks={allUnscheduledTasks}
        projects={projects}
        sprints={ganttSprints}
        defaultProjectId={projectId}
        defaultSprintId={sprintId}
        defaultStartDay={timeline.anchorDay || timeline.todayDay}
        busy={busy}
        onScheduleExisting={({ taskId, startDay, endDay, sprintId: nextSprint, isMilestone }) =>
          scheduleTaskOntoRange(taskId, startDay, endDay, nextSprint, isMilestone)
        }
        onCreateNew={handleCreateNewTask}
      />

      {dateForm ? (
        <ModalBackdrop
          onClose={closeEdit}
          allowBackdropDismiss={!formDirty}
          onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
        >
          <div
            className="modal-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="gantt-date-dialog-title"
            onClick={(e) => e.stopPropagation()}
            data-testid="gantt-date-dialog"
          >
            <div className="kf-viewer-head">
              <h2 id="gantt-date-dialog-title" style={{ margin: 0, fontSize: 16 }}>
                Edit Gantt bar
              </h2>
              <button
                type="button"
                className="kf-icon-btn"
                title="Close"
                aria-label="Close"
                onClick={closeEdit}
              >
                ×
              </button>
            </div>
            <p className="topbar-meta">{dateForm.title}</p>
            <p className="topbar-meta">
              Source fields:{' '}
              {dateForm.source === 'scheduled'
                ? 'scheduledStart / scheduledEnd'
                : 'startAt / dueAt'}
            </p>
            <div className="kf-toolbar" style={{ marginTop: 12, flexWrap: 'wrap' }}>
              <label className="form-field">
                <span>{dateForm.isMilestone ? 'Milestone date' : 'Start'}</span>
                <input
                  className="kf-input"
                  type="date"
                  value={dateForm.startDay}
                  aria-label="Gantt bar start date"
                  data-testid="gantt-edit-start"
                  onChange={(e) =>
                    setDateForm({
                      ...dateForm,
                      startDay: e.target.value,
                      ...(dateForm.isMilestone ? { endDay: e.target.value } : {}),
                    })
                  }
                />
              </label>
              {!dateForm.isMilestone ? (
                <label className="form-field">
                  <span>End</span>
                  <input
                    className="kf-input"
                    type="date"
                    value={dateForm.endDay}
                    aria-label="Gantt bar end date"
                    data-testid="gantt-edit-end"
                    onChange={(e) => setDateForm({ ...dateForm, endDay: e.target.value })}
                  />
                </label>
              ) : null}
              <label className="form-field" style={{ minWidth: 200 }}>
                <span>Sprint</span>
                <select
                  className="kf-select"
                  value={dateForm.sprintId}
                  aria-label="Assign sprint"
                  data-testid="gantt-edit-sprint"
                  onChange={(e) => setDateForm({ ...dateForm, sprintId: e.target.value })}
                >
                  <option value="">No sprint</option>
                  {sprints.map((sprint) => (
                    <option key={sprint.id} value={sprint.id}>
                      {str(sprint.record.title) || sprint.id}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="form-field reminder-preset-option" style={{ marginTop: 8 }}>
              <input
                type="checkbox"
                checked={dateForm.isMilestone}
                data-testid="gantt-edit-milestone"
                onChange={(e) => {
                  const nextMilestone = e.target.checked;
                  setDateForm({
                    ...dateForm,
                    isMilestone: nextMilestone,
                    ...(nextMilestone ? { endDay: dateForm.startDay } : {}),
                  });
                }}
              />
              <span>Milestone (single-date diamond marker)</span>
            </label>

            <div className="gantt-dep-editor" style={{ marginTop: 12 }}>
              <span className="topbar-meta">Predecessors (dependsOn)</span>
              <div className="kf-rel-chips" style={{ marginTop: 6 }}>
                {dateForm.dependsOn.length === 0 ? (
                  <span className="topbar-meta">None</span>
                ) : (
                  dateForm.dependsOn.map((depId) => (
                    <button
                      key={depId}
                      type="button"
                      className="kf-rel-chip"
                      title={`Remove dependency on ${taskTitle(depId)}`}
                      onClick={() =>
                        setDateForm({
                          ...dateForm,
                          dependsOn: toggleTaskDependency(dateForm.dependsOn, depId, dateForm.taskId),
                        })
                      }
                    >
                      {taskTitle(depId)} ×
                    </button>
                  ))
                )}
              </div>
              <div className="kf-toolbar" style={{ marginTop: 8, gap: 6 }}>
                <select
                  className="kf-select"
                  value={addDepId}
                  aria-label="Add predecessor task"
                  onChange={(e) => setAddDepId(e.target.value)}
                >
                  <option value="">Add predecessor…</option>
                  {tasks
                    .filter((t) => t.id !== dateForm.taskId && !dateForm.dependsOn.includes(t.id))
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {str(t.record.title) || t.id}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  className="btn"
                  disabled={!addDepId}
                  onClick={() => {
                    if (!addDepId) return;
                    const added = addTaskDependency(dateForm.dependsOn, addDepId, dateForm.taskId, model.edges);
                    if (!added.ok) {
                      flashStatus(
                        added.reason === 'cycle'
                          ? 'Cannot link: would create a dependency cycle.'
                          : 'Cannot add this dependency.',
                        'warning',
                      );
                      return;
                    }
                    setDateForm({
                      ...dateForm,
                      dependsOn: added.dependsOn,
                    });
                    setAddDepId('');
                  }}
                >
                  Add
                </button>
              </div>
            </div>

            <div className="kf-card-action-bar" style={{ marginTop: 16 }}>
              <div className="kf-card-actions-left">
                <button
                  type="button"
                  className="kf-icon-btn is-accent"
                  title="Save dates"
                  aria-label="Save dates"
                  disabled={busy}
                  data-testid="gantt-save-dates"
                  onClick={() => void saveEdit()}
                >
                  <Pencil size={16} />
                </button>
                {dateForm.sprintId ? (
                  <button
                    type="button"
                    className="kf-icon-btn is-warn"
                    title="Remove from sprint"
                    aria-label="Remove from sprint"
                    disabled={busy}
                    onClick={() => setDateForm({ ...dateForm, sprintId: '' })}
                  >
                    <UserMinus size={16} />
                  </button>
                ) : (
                  <span className="kf-icon-btn is-disabled" title="No sprint assigned" aria-hidden>
                    <UserPlus size={16} />
                  </span>
                )}
              </div>
              <div className="kf-card-actions-right">
                {dateForm.startDay ? (
                  <Link
                    className="kf-icon-btn"
                    title="Open calendar day"
                    aria-label="Open calendar day"
                    to={ganttCalendarDeepLink({
                      day: dateForm.startDay,
                      sprintId: dateForm.sprintId || undefined,
                      projectId: projectId || undefined,
                    })}
                  >
                    <CalendarClock size={16} />
                  </Link>
                ) : null}
              </div>
            </div>
          </div>
        </ModalBackdrop>
      ) : null}
    </div>
  );
}

/** Exported for UI tests — apply a date patch the same way the page saves. */
export function applyGanttDatePatchForTest(
  record: Record<string, unknown>,
  startDay: string,
  endDay: string,
): Record<string, unknown> {
  const span = resolveTaskGanttSpan(record);
  const source = span?.source ?? 'planned';
  return { ...record, ...buildTaskDatePatch(source, startDay, endDay) };
}

export { dateSlice };
