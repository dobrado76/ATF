import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useModuleMemory } from '../hooks/useModuleMemory';
import {
  addGanttDays,
  addTaskDependency,
  buildGanttModel,
  buildTaskClearDatesPatch,
  buildTaskDatePatch,
  computeGanttRowReorderPatches,
  isHistoricalSprint,
  removeTaskDependency,
  returnToActiveGanttScope,
  syncGanttScopeForProject,
  syncGanttScopeForSprint,
  toggleTaskDependency,
  type GanttDateSource,
  type GanttSprintBand,
  type GanttTaskBar,
  type GanttZoomLevel,
} from '@mmg/domain/gantt';
import {
  Briefcase,
  CalendarClock,
  CalendarOff,
  CalendarRange,
  CheckCircle2,
  ClipboardList,
  Diamond,
  Eye,
  EyeOff,
  GitBranch,
  History,
  Inbox,
  List,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Timer,
  User,
  X,
} from 'lucide-react';
import type { SprintRecordDto, TaskRecordDto } from '../../shared/contracts';
import { ModalBackdrop, blockedDismissMessage } from '../components/ModalBackdrop';
import { formatLabel } from '../lib/formatLabel';
import { useAssigneeDirectory } from '../lib/taskAssignee';
import { taskColor } from '../lib/taskColor';
import { flashStatus } from '../state/statusBar';
import { GanttAddTaskModal } from '../modules/gantt/GanttAddTaskModal';
import { GanttTimelineControls } from '../modules/gantt/GanttTimelineControls';
import { GanttUnscheduledPanel } from '../modules/gantt/GanttUnscheduledPanel';
import { SharedGanttChart } from '../modules/gantt/SharedGanttChart';
import { useGanttTimelineWindow } from '../modules/gantt/useGanttTimelineWindow';
import { phoneBoardDeepLink, phoneCalendarDeepLink, phoneTaskDeepLink } from './phoneWorkDeepLinks';

function str(v: unknown): string {
  return typeof v === 'string' ? v : v == null ? '' : String(v);
}

const STATUS_BAR_COLORS: Record<string, string> = {
  inbox: '#94a3b8',
  backlog: '#64748b',
  planned: '#a78bfa',
  in_progress: '#38bdf8',
  blocked: '#f87171',
  founder_review: '#fbbf24',
  approved: '#34d399',
  scheduled: '#f472b6',
  completed: '#4ade80',
};

function scheduleBarColor(bar: GanttTaskBar): string {
  return STATUS_BAR_COLORS[bar.status] ?? taskColor({});
}

function parseUtcDayMs(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y!, m! - 1, d!);
}

function spanDayDiff(from: string, to: string): number {
  return Math.round((parseUtcDayMs(to) - parseUtcDayMs(from)) / 86_400_000);
}

export type PhoneGanttViewMode = 'timeline' | 'list';

export type PhoneGanttProps = {
  initialTasks?: TaskRecordDto[];
  initialSprints?: SprintRecordDto[];
  initialViewMode?: PhoneGanttViewMode;
  todayDay?: string;
};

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

type ScheduleGroup = {
  key: string;
  title: string;
  rangeLabel: string;
  spanStart: string;
  spanEnd: string;
  bars: GanttTaskBar[];
};

function groupBarsForSchedule(
  bars: readonly GanttTaskBar[],
  sprintBands: readonly GanttSprintBand[],
  sprints: readonly SprintRecordDto[],
): ScheduleGroup[] {
  if (bars.length === 0) return [];
  const sprintMetaById = new Map<string, { title: string; startDay: string; endDay: string }>();
  for (const band of sprintBands) {
    sprintMetaById.set(band.sprintId, {
      title: band.title,
      startDay: band.startDay,
      endDay: band.endDay,
    });
  }
  for (const s of sprints) {
    if (!sprintMetaById.has(s.id)) {
      sprintMetaById.set(s.id, {
        title: str(s.record.title) || s.id,
        startDay: str(s.record.startAt).slice(0, 10),
        endDay: str(s.record.endAt).slice(0, 10),
      });
    }
  }

  const buckets = new Map<string, GanttTaskBar[]>();
  for (const bar of bars) {
    const key = bar.sprintId || '__none__';
    const list = buckets.get(key);
    if (list) list.push(bar);
    else buckets.set(key, [bar]);
  }

  const groups: ScheduleGroup[] = [];
  for (const [key, groupBars] of buckets.entries()) {
    const sorted = [...groupBars].sort(
      (a, b) =>
        a.startDay.localeCompare(b.startDay) ||
        a.endDay.localeCompare(b.endDay) ||
        a.title.localeCompare(b.title),
    );
    const meta = key === '__none__' ? null : sprintMetaById.get(key) ?? null;
    let spanStart = meta?.startDay || sorted[0]!.startDay;
    let spanEnd = meta?.endDay || sorted[0]!.endDay;
    for (const bar of sorted) {
      if (bar.startDay < spanStart) spanStart = bar.startDay;
      if (bar.endDay > spanEnd) spanEnd = bar.endDay;
    }
    const rangeLabel =
      meta?.startDay && meta?.endDay
        ? `${meta.startDay} → ${meta.endDay}`
        : `${spanStart} → ${spanEnd}`;
    groups.push({
      key,
      title: meta ? meta.title : 'No sprint',
      rangeLabel,
      spanStart,
      spanEnd,
      bars: sorted,
    });
  }

  groups.sort((a, b) => {
    if (a.key === '__none__' && b.key !== '__none__') return 1;
    if (b.key === '__none__' && a.key !== '__none__') return -1;
    return a.spanStart.localeCompare(b.spanStart) || a.title.localeCompare(b.title);
  });
  return groups;
}

export function PhoneGantt({
  initialTasks,
  initialSprints,
  initialViewMode,
  todayDay: todayDayProp,
}: PhoneGanttProps) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const projectId = searchParams.get('projectId') ?? '';
  const sprintId = searchParams.get('sprintId') ?? '';
  const assignees = useAssigneeDirectory();

  const [tasks, setTasks] = useState<TaskRecordDto[]>(() => initialTasks ?? []);
  const [sprints, setSprints] = useState<SprintRecordDto[]>(() => initialSprints ?? []);
  const [phoneGanttMemory, updatePhoneGanttMemory] = useModuleMemory<{
    zoom: GanttZoomLevel;
    includeCompleted: boolean;
    showDependencies: boolean;
    viewMode: PhoneGanttViewMode;
  }>('phone.gantt', {
    zoom: 'week',
    includeCompleted: false,
    showDependencies: true,
    viewMode: initialViewMode ?? 'timeline',
  });
  const zoom = phoneGanttMemory.zoom;
  const setZoom = (next: GanttZoomLevel) => updatePhoneGanttMemory({ zoom: next });
  const viewMode: PhoneGanttViewMode =
    initialViewMode ?? (phoneGanttMemory.viewMode === 'list' ? 'list' : 'timeline');
  const setViewMode = (next: PhoneGanttViewMode) => {
    updatePhoneGanttMemory({ viewMode: next });
    if (next === 'timeline') {
      timeline.handleRecenterAnchor();
    }
  };
  const includeCompleted = phoneGanttMemory.includeCompleted;
  const setIncludeCompleted = (next: boolean | ((prev: boolean) => boolean)) => {
    updatePhoneGanttMemory((prev) => ({
      includeCompleted: typeof next === 'function' ? next(prev.includeCompleted) : next,
    }));
  };
  const showDependencies = phoneGanttMemory.showDependencies !== false;
  const setShowDependencies = (next: boolean | ((prev: boolean) => boolean)) => {
    updatePhoneGanttMemory((prev) => {
      const current = prev.showDependencies !== false;
      return {
        showDependencies: typeof next === 'function' ? next(current) : next,
      };
    });
  };
  const [unscheduledOpen, setUnscheduledOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [linksOpen, setLinksOpen] = useState(false);
  const linksWrapRef = useRef<HTMLDivElement | null>(null);
  const [loading, setLoading] = useState(() => initialTasks === undefined);
  const [busy, setBusy] = useState(false);
  const [dateForm, setDateForm] = useState<DateForm | null>(null);
  const [formBaseline, setFormBaseline] = useState('');
  const [addDepId, setAddDepId] = useState('');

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
    if (initialTasks !== undefined) return;
    void load();
  }, [initialTasks, load]);

  useEffect(() => {
    if (!linksOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (linksWrapRef.current && !linksWrapRef.current.contains(event.target as Node)) {
        setLinksOpen(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    return () => window.removeEventListener('pointerdown', handlePointerDown);
  }, [linksOpen]);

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

  const projectOptions = useMemo(() => {
    const ids = new Set<string>();
    for (const t of tasks) {
      const pid = str(t.record.projectId);
      if (pid) ids.add(pid);
    }
    for (const s of ganttSprints) {
      if (s.projectId) ids.add(s.projectId);
    }
    return [...ids].map((id) => ({ id, title: id }));
  }, [ganttSprints, tasks]);

  const selectedHistoricalSprint = useMemo(() => {
    if (!sprintId) return null;
    const found = ganttSprints.find((s) => s.id === sprintId);
    if (!found) return null;
    if (projectId && found.projectId && found.projectId !== projectId) return null;
    return isHistoricalSprint(found) ? found : null;
  }, [ganttSprints, projectId, sprintId]);

  const timeline = useGanttTimelineWindow({
    zoom,
    todayDay: todayDayProp,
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

  const scheduleGroups = useMemo(
    () => groupBarsForSchedule(model.bars, model.sprintBands, sprints),
    [model.bars, model.sprintBands, sprints],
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
    setBusy(true);
    try {
      const patch = buildTaskDatePatch(bar.source, startDay, endDay);
      const results = await window.mmg?.tasks?.bulkPatch?.([bar.taskId], patch);
      const result = Array.isArray(results) ? results[0] : undefined;
      if (!result?.ok) {
        flashStatus(`Could not update dates: ${result?.message ?? 'unknown error'}`, 'warning');
        return;
      }
      flashStatus(`Updated ${bar.title}: ${startDay} → ${endDay}`);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveFromChart = async (bar: Pick<GanttTaskBar, 'taskId' | 'title'>) => {
    setBusy(true);
    try {
      const results = await window.mmg?.tasks?.bulkPatch?.([bar.taskId], buildTaskClearDatesPatch());
      const result = Array.isArray(results) ? results[0] : undefined;
      if (!result?.ok) {
        flashStatus(`Could not remove from chart: ${result?.message ?? 'unknown error'}`, 'warning');
        return;
      }
      flashStatus(`Removed "${bar.title}" from chart.`);
      await load();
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
    setBusy(true);
    try {
      const effectiveEnd = isMilestone ? startDay : endDay;
      const patch: Record<string, unknown> = {
        ...buildTaskDatePatch('planned', startDay, effectiveEnd),
        ...(isMilestone !== undefined ? { isMilestone } : {}),
      };
      const results = await window.mmg?.tasks?.bulkPatch?.([taskId], patch);
      const result = Array.isArray(results) ? results[0] : undefined;
      if (!result?.ok) {
        flashStatus(`Could not schedule task: ${result?.message ?? 'unknown error'}`, 'warning');
        return false;
      }
      if (nextSprintId !== undefined) {
        const currentSprint = str(tasks.find((t) => t.id === taskId)?.record.sprintId);
        if (nextSprintId.trim() !== currentSprint) {
          await window.mmg?.sprints?.setTaskSprint?.(taskId, nextSprintId.trim() || null);
        }
      }
      flashStatus(
        isMilestone ? `Scheduled milestone: ${startDay}` : `Scheduled task: ${startDay} → ${effectiveEnd}`,
      );
      timeline.handleJumpToDate(startDay);
      await load();
      return true;
    } finally {
      setBusy(false);
    }
  };

  const handleScheduleQuick = async (taskId: string) => {
    const startDay = timeline.anchorDay || timeline.todayDay;
    const endDay = addGanttDays(startDay, 2);
    const ok = await scheduleTaskOntoRange(taskId, startDay, endDay);
    if (ok) setUnscheduledOpen(false);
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
      const result = await window.mmg?.entities?.create?.({
        entityType: 'task',
        record,
      });
      if (!result?.ok) {
        flashStatus(`Could not create task: ${result?.message ?? 'unknown error'}`, 'warning');
        return false;
      }
      flashStatus(
        input.isMilestone
          ? `Created milestone "${input.title}".`
          : `Created & scheduled "${input.title}".`,
      );
      timeline.handleJumpToDate(input.startDay);
      await load();
      return true;
    } finally {
      setBusy(false);
    }
  };

  const handleAddDependency = async (fromTaskId: string, toTaskId: string) => {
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
      const results = await window.mmg?.tasks?.bulkPatch?.([toTaskId], { dependsOn: added.dependsOn });
      const result = Array.isArray(results) ? results[0] : undefined;
      if (!result?.ok) {
        flashStatus(`Could not add dependency: ${result?.message ?? 'unknown error'}`, 'warning');
        return;
      }
      flashStatus(`Linked "${taskTitle(fromTaskId)}" → "${taskTitle(toTaskId)}".`);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveDependency = async (fromTaskId: string, toTaskId: string) => {
    const targetTask = tasks.find((t) => t.id === toTaskId);
    const currentDeps = Array.isArray(targetTask?.record.dependsOn)
      ? (targetTask.record.dependsOn as unknown[]).map((v) => str(v)).filter(Boolean)
      : [];
    const nextDeps = removeTaskDependency(currentDeps, fromTaskId);
    setBusy(true);
    try {
      const results = await window.mmg?.tasks?.bulkPatch?.([toTaskId], { dependsOn: nextDeps });
      const result = Array.isArray(results) ? results[0] : undefined;
      if (!result?.ok) {
        flashStatus(`Could not remove dependency: ${result?.message ?? 'unknown error'}`, 'warning');
        return;
      }
      flashStatus(`Removed dependency.`);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleReorderBars = async (fromIndex: number, toIndex: number) => {
    const patches = computeGanttRowReorderPatches(
      model.bars.map((b) => b.taskId),
      fromIndex,
      toIndex,
    );
    if (patches.length === 0) return;
    setBusy(true);
    try {
      await Promise.all(
        patches.map(({ taskId, rank }) => window.mmg?.tasks?.bulkPatch?.([taskId], { rank })),
      );
      flashStatus('Row order saved.');
      await load();
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async () => {
    if (!dateForm) return;
    const start = dateForm.startDay.trim();
    const end = dateForm.isMilestone ? start : dateForm.endDay.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) {
      flashStatus('Start and end dates are required.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const patch: Record<string, unknown> = {
        ...buildTaskDatePatch(dateForm.source, start, end),
        dependsOn: dateForm.dependsOn,
        isMilestone: dateForm.isMilestone,
      };
      const results = await window.mmg?.tasks?.bulkPatch?.([dateForm.taskId], patch);
      const result = Array.isArray(results) ? results[0] : undefined;
      if (!result?.ok) {
        flashStatus(`Could not save dates: ${result?.message ?? 'unknown error'}`, 'warning');
        return;
      }
      const currentSprint = str(tasks.find((t) => t.id === dateForm.taskId)?.record.sprintId);
      const nextSprint = dateForm.sprintId.trim();
      if (nextSprint !== currentSprint) {
        await window.mmg?.sprints?.setTaskSprint?.(dateForm.taskId, nextSprint || null);
      }
      flashStatus('Gantt dates updated.');
      closeEdit();
      await load();
    } finally {
      setBusy(false);
    }
  };

  const taskTitle = (id: string) =>
    str(tasks.find((t) => t.id === id)?.record.title) || id;

  return (
    <div className="phone-screen phone-gantt" data-testid="phone-gantt">
      {/* Row 1: Slim action bar (zoom segmented toggle + compact icon actions) */}
      <div className="phone-gantt-toolbar" data-testid="phone-gantt-toolbar">
        <div
          className="phone-gantt-segmented"
          role="group"
          aria-label="Gantt zoom level"
          data-testid="phone-gantt-zoom-group"
        >
          {ZOOM_LEVELS.map((z) => (
            <button
              key={z.id}
              type="button"
              className={`phone-gantt-seg-btn${zoom === z.id ? ' is-active' : ''}`}
              aria-pressed={zoom === z.id}
              onClick={() => setZoom(z.id)}
            >
              {z.label}
            </button>
          ))}
        </div>

        <div className="phone-gantt-toolbar-actions">
          <button
            type="button"
            className="kf-icon-btn is-accent"
            title="Add or schedule task on Gantt"
            aria-label="Add task to Gantt"
            data-testid="gantt-add-task-btn"
            disabled={busy}
            onClick={() => setAddModalOpen(true)}
          >
            <Plus size={15} />
          </button>

          <button
            type="button"
            className={`kf-icon-btn phone-gantt-unscheduled-btn${unscheduledOpen ? ' is-accent' : ''}`}
            data-testid="gantt-unscheduled-toggle"
            aria-expanded={unscheduledOpen}
            title={`Unscheduled tasks (${scopedUnscheduled.length})`}
            aria-label={`Unscheduled tasks (${scopedUnscheduled.length})`}
            onClick={() => setUnscheduledOpen((v) => !v)}
          >
            <Inbox size={15} aria-hidden />
            {scopedUnscheduled.length > 0 ? (
              <span className="phone-gantt-badge-count" data-testid="gantt-unscheduled-count">
                {scopedUnscheduled.length}
              </span>
            ) : null}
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
            <GitBranch size={15} />
          </button>

          {!model.historicalSprint ? (
            <button
              type="button"
              className={`kf-icon-btn${includeCompleted ? ' is-ok' : ''}`}
              data-testid="phone-gantt-toggle-completed"
              title={
                includeCompleted
                  ? 'Hide completed tasks'
                  : `Show completed tasks${model.hiddenCompletedCount > 0 ? ` (${model.hiddenCompletedCount})` : ''}`
              }
              aria-label={includeCompleted ? 'Hide completed tasks' : 'Show completed tasks'}
              aria-pressed={includeCompleted}
              onClick={() => setIncludeCompleted((v) => !v)}
            >
              {includeCompleted ? <Eye size={15} /> : <EyeOff size={15} />}
            </button>
          ) : null}

          <button
            type="button"
            className="kf-icon-btn"
            title="Refresh Gantt"
            aria-label="Refresh Gantt"
            disabled={busy || loading}
            onClick={() => void load()}
          >
            <RefreshCw size={15} className={busy || loading ? 'spin' : undefined} />
          </button>

          <div className="phone-gantt-links-wrap" ref={linksWrapRef}>
            <button
              type="button"
              className={`kf-icon-btn${linksOpen ? ' is-accent' : ''}`}
              data-testid="phone-gantt-links-toggle"
              title="Related views (Board, Sprints, Agenda)"
              aria-label="Related views"
              aria-expanded={linksOpen}
              onClick={() => setLinksOpen((v) => !v)}
            >
              <MoreHorizontal size={15} />
            </button>
            {linksOpen ? (
              <div
                className="phone-gantt-links-menu"
                data-testid="phone-gantt-links-menu"
                role="menu"
                aria-label="Related work views"
              >
                <button
                  type="button"
                  role="menuitem"
                  className="phone-gantt-links-item"
                  onClick={() => {
                    setLinksOpen(false);
                    navigate(
                      phoneBoardDeepLink({
                        projectId: projectId || undefined,
                        sprintId: sprintId || undefined,
                      }),
                    );
                  }}
                >
                  <Briefcase size={14} aria-hidden />
                  <span>Board</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="phone-gantt-links-item"
                  onClick={() => {
                    setLinksOpen(false);
                    navigate(
                      sprintId
                        ? `/phone/sprints?sprintId=${encodeURIComponent(sprintId)}`
                        : '/phone/sprints',
                    );
                  }}
                >
                  <Timer size={14} aria-hidden />
                  <span>Sprints</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="phone-gantt-links-item"
                  onClick={() => {
                    setLinksOpen(false);
                    navigate(
                      phoneCalendarDeepLink({
                        day: model.historicalSprint?.startDay ?? timeline.anchorDay,
                        sprintId: sprintId || undefined,
                        projectId: projectId || undefined,
                      }),
                    );
                  }}
                >
                  <CalendarClock size={14} aria-hidden />
                  <span>Agenda</span>
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Row 2: Slim unboxed 2-column filters (Project + Sprint) */}
      <div className="phone-gantt-filters" data-testid="phone-gantt-filters">
        <label className="phone-gantt-filter-field">
          <span className="sr-only">Project filter</span>
          <select
            className="kf-select"
            value={projectId}
            aria-label="Filter Gantt by project"
            data-testid="phone-gantt-project-filter"
            onChange={(e) => {
              applyScopeParams(syncGanttScopeForProject(ganttSprints, e.target.value, sprintId));
            }}
          >
            <option value="">All Projects</option>
            {projectOptions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </label>
        <label className="phone-gantt-filter-field">
          <span className="sr-only">Sprint filter</span>
          <select
            className="kf-select"
            value={sprintId}
            aria-label="Filter Gantt by sprint"
            data-testid="phone-gantt-sprint-filter"
            onChange={(e) => {
              applyScopeParams(syncGanttScopeForSprint(ganttSprints, e.target.value, projectId));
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
      </div>

      {/* Row 3: Single-line date navigation + Timeline/List view toggle */}
      <div className="phone-gantt-nav-row" data-testid="phone-gantt-nav-row">
        <GanttTimelineControls
          anchorDay={timeline.anchorDay}
          todayDay={timeline.todayDay}
          onStep={timeline.handleStep}
          onJumpToday={timeline.handleJumpToday}
          onJumpToDate={timeline.handleJumpToDate}
          compact
        />
        <div
          className="phone-gantt-segmented phone-gantt-view-toggle"
          role="group"
          aria-label="Gantt view mode"
          data-testid="phone-gantt-view-toggle"
        >
          <button
            type="button"
            className={`phone-gantt-seg-btn${viewMode === 'timeline' ? ' is-active' : ''}`}
            data-testid="phone-gantt-view-timeline"
            aria-pressed={viewMode === 'timeline'}
            title="Timeline Gantt view"
            onClick={() => setViewMode('timeline')}
          >
            <CalendarRange size={13} aria-hidden />
            <span>Timeline</span>
          </button>
          <button
            type="button"
            className={`phone-gantt-seg-btn${viewMode === 'list' ? ' is-active' : ''}`}
            data-testid="phone-gantt-view-list"
            aria-pressed={viewMode === 'list'}
            title="Chronological Schedule list view"
            onClick={() => setViewMode('list')}
          >
            <List size={13} aria-hidden />
            <span>List</span>
          </button>
        </div>
      </div>

      {model.historicalSprint ? (
        <div
          className="gantt-historical-banner phone-gantt-historical-banner"
          data-testid="phone-gantt-historical-banner"
          role="status"
        >
          <div className="gantt-historical-banner-left">
            <span className="kf-badge is-warn">
              <History size={12} aria-hidden />
              <span>Historical</span>
            </span>
            <strong>{model.historicalSprint.title}</strong>
            <span className="kf-badge">
              {model.historicalSprint.startDay} → {model.historicalSprint.endDay}
            </span>
            <span className="kf-badge is-ok">
              <CheckCircle2 size={12} aria-hidden />
              <span>
                {model.historicalSprint.completedCount}/{model.historicalSprint.totalCount}
              </span>
            </span>
          </div>
          <button
            type="button"
            className="btn gantt-return-active-btn"
            data-testid="phone-gantt-return-active"
            onClick={returnToActive}
          >
            <RotateCcw size={13} aria-hidden />
            <span>Active</span>
          </button>
        </div>
      ) : null}

      {loading ? (
        <p className="topbar-meta">Loading…</p>
      ) : viewMode === 'timeline' ? (
        <SharedGanttChart
          model={model}
          zoom={zoom}
          todayDay={timeline.todayDay}
          dense
          mobile
          assigneeLabel={assignees.label}
          scrollToDay={timeline.scrollToDay}
          showDependencies={showDependencies}
          onExtendRange={timeline.handleExtendRange}
          onVisibleDayChange={timeline.handleVisibleDayChange}
          onEditBar={openEdit}
          onChangeBarDates={handleChangeBarDates}
          onRemoveFromChart={handleRemoveFromChart}
          onReorderBars={handleReorderBars}
          onAddDependency={handleAddDependency}
          onRemoveDependency={handleRemoveDependency}
          onOpenTask={(taskId) => navigate(phoneTaskDeepLink(taskId))}
        />
      ) : (
        <div className="phone-gantt-list" data-testid="phone-gantt-list">
          {scheduleGroups.length === 0 ? (
            <div className="phone-gantt-list-empty" data-testid="phone-gantt-list-empty">
              <p className="topbar-meta" style={{ margin: 0 }}>
                No scheduled tasks match these filters.
                {scopedUnscheduled.length > 0
                  ? ` ${scopedUnscheduled.length} unscheduled ${scopedUnscheduled.length === 1 ? 'task is' : 'tasks are'} waiting in Unscheduled.`
                  : ' Tap + to schedule or create a task.'}
              </p>
            </div>
          ) : (
            scheduleGroups.map((group) => {
              const totalGroupDays = Math.max(1, spanDayDiff(group.spanStart, group.spanEnd) + 1);
              return (
                <section
                  key={group.key}
                  className="phone-gantt-list-group"
                  data-testid={`phone-gantt-list-group-${group.key}`}
                >
                  <div className="phone-gantt-list-group-head">
                    <strong>{group.title}</strong>
                    <span className="phone-gantt-list-group-meta">
                      {group.rangeLabel} · {group.bars.length}
                    </span>
                  </div>
                  <div className="phone-gantt-list-cards">
                    {group.bars.map((bar) => {
                      const color = scheduleBarColor(bar);
                      const startOffset = Math.max(0, spanDayDiff(group.spanStart, bar.startDay));
                      const leftPct = Math.min(92, (startOffset / totalGroupDays) * 100);
                      const widthPct = bar.isMilestone
                        ? 0
                        : Math.max(8, Math.min(100 - leftPct, (bar.durationDays / totalGroupDays) * 100));
                      const assigneeName = bar.assignee ? assignees.label(bar.assignee) || bar.assignee : '';
                      return (
                        <article
                          key={bar.taskId}
                          className={`phone-gantt-list-card${bar.status === 'completed' ? ' is-completed' : ''}`}
                          data-testid={`phone-gantt-list-card-${bar.taskId}`}
                          onClick={() => openEdit(bar)}
                        >
                          <div className="phone-gantt-list-card-top">
                            <span className="phone-gantt-list-card-title">
                              {bar.isMilestone ? (
                                <Diamond size={12} className="phone-gantt-list-milestone-icon" aria-hidden />
                              ) : null}
                              <span>{bar.title}</span>
                            </span>
                            <span
                              className={`kf-badge ${bar.status === 'completed' ? 'is-ok' : 'is-muted'}`}
                            >
                              {formatLabel(bar.status)}
                            </span>
                          </div>

                          <div className="phone-gantt-list-bar-track" aria-hidden>
                            {bar.isMilestone ? (
                              <span
                                className="phone-gantt-list-bar-diamond"
                                style={{ left: `${leftPct}%`, background: color }}
                              />
                            ) : (
                              <span
                                className="phone-gantt-list-bar-fill"
                                style={{
                                  left: `${leftPct}%`,
                                  width: `${widthPct}%`,
                                  background: color,
                                }}
                              />
                            )}
                          </div>

                          <div className="phone-gantt-list-card-meta">
                            <span className="phone-gantt-list-dates">
                              {bar.isMilestone
                                ? `◆ ${bar.startDay}`
                                : `${bar.startDay} → ${bar.endDay} · ${bar.durationDays}d`}
                            </span>
                            <div className="phone-gantt-list-card-badges">
                              {assigneeName ? (
                                <span className="kf-badge">
                                  <User size={10} aria-hidden />
                                  <span>{assigneeName}</span>
                                </span>
                              ) : null}
                              {bar.dependsOn.length > 0 ? (
                                <span
                                  className="kf-badge-icon"
                                  data-testid={`phone-gantt-list-deps-${bar.taskId}`}
                                  title={`Depends on ${bar.dependsOn.length} task${bar.dependsOn.length === 1 ? '' : 's'}`}
                                >
                                  ←{bar.dependsOn.length}
                                </span>
                              ) : null}
                              <button
                                type="button"
                                className="kf-icon-btn phone-gantt-list-open-btn"
                                title={`Open task ${bar.title}`}
                                aria-label={`Open task ${bar.title}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigate(phoneTaskDeepLink(bar.taskId));
                                }}
                              >
                                <ClipboardList size={13} />
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              );
            })
          )}
        </div>
      )}

      {unscheduledOpen ? (
        <ModalBackdrop onClose={() => setUnscheduledOpen(false)}>
          <div
            className="modal-dialog phone-sheet gantt-unscheduled-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Unscheduled tasks"
            onClick={(e) => e.stopPropagation()}
          >
            <GanttUnscheduledPanel
              tasks={scopedUnscheduled}
              projects={projectId ? [] : projectOptions}
              sprints={sprintId ? [] : ganttSprints}
              assigneeLabel={assignees.label}
              busy={busy}
              draggable={false}
              onScheduleTask={handleScheduleQuick}
              onOpenTask={(taskId) => {
                setUnscheduledOpen(false);
                navigate(phoneTaskDeepLink(taskId));
              }}
              onClose={() => setUnscheduledOpen(false)}
            />
          </div>
        </ModalBackdrop>
      ) : null}

      <GanttAddTaskModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        unscheduledTasks={allUnscheduledTasks}
        projects={projectOptions}
        sprints={ganttSprints}
        defaultProjectId={projectId}
        defaultSprintId={sprintId}
        defaultStartDay={timeline.anchorDay || timeline.todayDay}
        busy={busy}
        isPhone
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
            className="modal-dialog phone-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="phone-gantt-date-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="kf-viewer-head">
              <h2 id="phone-gantt-date-title" style={{ margin: 0, fontSize: 16 }}>
                Edit Gantt bar
              </h2>
              <button type="button" className="kf-icon-btn" title="Close" aria-label="Close" onClick={closeEdit}>
                <X size={16} />
              </button>
            </div>
            <p className="topbar-meta">{dateForm.title}</p>
            <label className="form-field reminder-preset-option">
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
            <label className="form-field">
              <span>{dateForm.isMilestone ? 'Milestone date' : 'Start'}</span>
              <input
                className="kf-input"
                type="date"
                value={dateForm.startDay}
                aria-label="Gantt bar start date"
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
                  onChange={(e) => setDateForm({ ...dateForm, endDay: e.target.value })}
                />
              </label>
            ) : null}
            <label className="form-field">
              <span>Sprint</span>
              <select
                className="kf-select"
                value={dateForm.sprintId}
                aria-label="Assign sprint"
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
            <div className="gantt-dep-editor" style={{ marginTop: 8 }}>
              <span className="topbar-meta">Predecessors</span>
              <div className="kf-rel-chips" style={{ marginTop: 4 }}>
                {dateForm.dependsOn.length === 0 ? (
                  <span className="topbar-meta">None</span>
                ) : (
                  dateForm.dependsOn.map((depId) => (
                    <button
                      key={depId}
                      type="button"
                      className="kf-rel-chip"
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
              <div className="phone-toolbar-row" style={{ marginTop: 6, gap: 6 }}>
                <select
                  className="kf-select"
                  style={{ flex: 1 }}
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
            <div className="kf-card-action-bar" style={{ marginTop: 12 }}>
              <div className="kf-card-actions-left">
                <button
                  type="button"
                  className="kf-icon-btn is-accent"
                  title="Save dates"
                  aria-label="Save dates"
                  disabled={busy}
                  onClick={() => void saveEdit()}
                >
                  <Pencil size={16} />
                </button>
              </div>
              <div className="kf-card-actions-right">
                {!model.historicalSprint ? (
                  <button
                    type="button"
                    className="kf-icon-btn is-danger"
                    title="Remove from chart"
                    aria-label="Remove from chart"
                    disabled={busy}
                    onClick={() => {
                      const target = { taskId: dateForm.taskId, title: dateForm.title };
                      closeEdit();
                      void handleRemoveFromChart(target);
                    }}
                  >
                    <CalendarOff size={16} />
                  </button>
                ) : null}
                <button
                  type="button"
                  className="kf-icon-btn"
                  title="Open task detail"
                  aria-label="Open task detail"
                  onClick={() => navigate(phoneTaskDeepLink(dateForm.taskId))}
                >
                  <ClipboardList size={16} />
                </button>
                {dateForm.startDay ? (
                  <button
                    type="button"
                    className="kf-icon-btn"
                    title="Open calendar day"
                    aria-label="Open calendar day"
                    onClick={() =>
                      navigate(
                        phoneCalendarDeepLink({
                          day: dateForm.startDay,
                          sprintId: dateForm.sprintId || undefined,
                          projectId: projectId || undefined,
                        }),
                      )
                    }
                  >
                    <CalendarClock size={16} />
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </ModalBackdrop>
      ) : null}
    </div>
  );
}
