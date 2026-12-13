import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import {
  GANTT_ZOOM_PX_PER_DAY,
  buildGanttModel,
  buildTaskClearDatesPatch,
  buildTaskDatePatch,
  extendGanttRange,
  filterTasksByWorkScope,
  jumpGanttRangeToDate,
  type GanttZoomLevel,
} from '@mmg/domain/gantt';
import {
  GanttAddTaskModal,
  resolveSelectedTaskSprintId,
  shouldResetAddTaskModal,
} from './GanttAddTaskModal';
import { GanttPage, applyGanttDatePatchForTest } from './GanttPage';
import { GanttTimelineControls } from './GanttTimelineControls';
import { GanttUnscheduledPanel } from './GanttUnscheduledPanel';
import {
  SharedGanttChart,
  computeGanttScrollLeftForDay,
  computeGanttVisibleDayIndex,
} from './SharedGanttChart';
import {
  createInitialGanttTimelineState,
  ganttTimelineWindowReducer,
} from './useGanttTimelineWindow';
import { PhoneGantt } from '../../phone/PhoneGantt';

const fixtureTasks = [
  {
    id: 't-rope',
    record: {
      title: 'Rope sim',
      status: 'in_progress',
      projectId: 'p-tether',
      sprintId: 'sp-alpha',
      startAt: '2026-12-01',
      dueAt: '2026-12-10',
    },
  },
  {
    id: 't-perf',
    record: {
      title: 'Perf budget',
      status: 'in_progress',
      projectId: 'p-tether',
      sprintId: 'sp-alpha',
      startAt: '2026-12-05',
      dueAt: '2026-12-14',
      dependsOn: ['t-rope'],
    },
  },
  {
    id: 't-other',
    record: {
      title: 'Other project',
      status: 'planned',
      projectId: 'p-other',
      sprintId: 'sp-other',
      startAt: '2026-12-01',
      dueAt: '2026-12-02',
    },
  },
  {
    id: 't-undated',
    record: {
      title: 'No dates yet',
      status: 'backlog',
      projectId: 'p-tether',
      sprintId: 'sp-alpha',
    },
  },
];

const fixtureSprints = [
  {
    id: 'sp-alpha',
    title: 'Alpha run-in',
    status: 'active',
    projectId: 'p-tether',
    startAt: '2026-11-28',
    endAt: '2026-12-18',
  },
];

describe('Gantt UI', () => {
  it('renders horizontal bars, sprint band, and axis days', () => {
    const model = buildGanttModel({
      tasks: fixtureTasks,
      sprints: fixtureSprints,
      projectId: 'p-tether',
      sprintId: 'sp-alpha',
    });
    const html = renderToStaticMarkup(
      createElement(MemoryRouter, null, createElement(SharedGanttChart, { model })),
    );
    expect(html).toContain('data-testid="gantt-chart"');
    expect(html).toContain('data-testid="gantt-bar-t-rope"');
    expect(html).toContain('data-testid="gantt-bar-t-perf"');
    expect(html).toContain('data-testid="gantt-sprint-band-sp-alpha"');
    expect(html).toContain('data-testid="gantt-axis"');
    expect(html).toContain('class="gantt-day-cell"');
  });

  it('filters by projectId/sprintId like Board', () => {
    const scoped = filterTasksByWorkScope(fixtureTasks, {
      projectId: 'p-tether',
      sprintId: 'sp-alpha',
    });
    expect(scoped.map((t) => t.id).sort()).toEqual(['t-perf', 't-rope', 't-undated']);
    const model = buildGanttModel({
      tasks: fixtureTasks,
      sprints: fixtureSprints,
      projectId: 'p-tether',
      sprintId: 'sp-alpha',
    });
    const html = renderToStaticMarkup(
      createElement(MemoryRouter, null, createElement(SharedGanttChart, { model })),
    );
    expect(html).toContain('data-testid="gantt-bar-t-rope"');
    expect(html).not.toContain('data-testid="gantt-bar-t-other"');
    // Unscheduled tasks must NOT clutter main Gantt rows — they belong in the collapsible sidebar
    expect(html).not.toContain('data-testid="gantt-undated-t-undated"');
    expect(html).not.toContain('No dates yet');
    expect(model.undated.map((u) => u.taskId)).toEqual(['t-undated']);
  });

  it('shows dependency predecessor markers', () => {
    const model = buildGanttModel({
      tasks: fixtureTasks,
      sprints: fixtureSprints,
      projectId: 'p-tether',
    });
    const html = renderToStaticMarkup(
      createElement(MemoryRouter, null, createElement(SharedGanttChart, { model })),
    );
    expect(html).toContain('data-testid="gantt-dep-t-perf"');
    expect(html).toContain('Depends on: t-rope');
  });

  it('round-trips a date patch onto the same planned fields without touching status', () => {
    const original = { ...fixtureTasks[0]!.record };
    const patched = applyGanttDatePatchForTest(original, '2026-12-02', '2026-12-08');
    expect(patched.status).toBe('in_progress');
    expect(patched.startAt).toBe('2026-12-02T00:00:00.000Z');
    expect(patched.dueAt).toBe('2026-12-08T23:59:59.999Z');
    expect(patched).not.toHaveProperty('scheduledStart');

    const scheduledOriginal = {
      title: 'Timed',
      status: 'scheduled',
      scheduledStart: '2026-12-01T09:00:00.000Z',
      scheduledEnd: '2026-12-01T11:00:00.000Z',
    };
    const scheduledPatched = applyGanttDatePatchForTest(scheduledOriginal, '2026-12-03', '2026-12-04');
    expect(scheduledPatched.status).toBe('scheduled');
    expect(buildTaskDatePatch('scheduled', '2026-12-03', '2026-12-04')).toEqual({
      scheduledStart: '2026-12-03T00:00:00.000Z',
      scheduledEnd: '2026-12-04T23:59:59.999Z',
    });
    expect(scheduledPatched.scheduledStart).toBe('2026-12-03T00:00:00.000Z');
  });

  it('renders SVG dependency connectors, resize handles, row grips, and zoom attribute', () => {
    const model = buildGanttModel({
      tasks: fixtureTasks,
      sprints: fixtureSprints,
      projectId: 'p-tether',
      sprintId: 'sp-alpha',
    });
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(SharedGanttChart, {
          model,
          zoom: 'week',
          onChangeBarDates: () => undefined,
          onReorderBars: () => undefined,
        }),
      ),
    );
    expect(html).toContain('data-zoom="week"');
    expect(html).toContain('data-testid="gantt-deps-svg"');
    expect(html).toContain('id="gantt-dep-arrow-highlighted"');
    expect(html).toContain('data-testid="gantt-edge-t-rope-t-perf"');
    expect(html).toContain('data-testid="gantt-resize-start-t-rope"');
    expect(html).toContain('data-testid="gantt-resize-end-t-rope"');
    expect(html).toContain('data-testid="gantt-drag-row-t-rope"');
  });

  it('reconstructs historical per-sprint Gantt view 6 months ago with completed tasks, assignee, and timing while active view hides completed tasks', () => {
    const historicalTasks = [
      ...fixtureTasks,
      {
        id: 't-past-1',
        record: {
          title: 'M3 QA signoff',
          status: 'completed',
          projectId: 'p-tether',
          sprintId: 'sp-m3-past',
          assignee: 'emp-qa',
          rank: 1,
          createdAt: '2026-06-02T00:00:00.000Z',
          completedAt: '2026-06-10T16:00:00.000Z',
        },
      },
      {
        id: 't-active-completed',
        record: {
          title: 'Finished active task',
          status: 'completed',
          projectId: 'p-tether',
          sprintId: 'sp-alpha',
          startAt: '2026-12-01',
          dueAt: '2026-12-02',
          completedAt: '2026-12-02T12:00:00.000Z',
        },
      },
    ];
    const sprints = [
      ...fixtureSprints,
      {
        id: 'sp-m3-past',
        title: 'M3 Polish Sprint',
        status: 'completed',
        projectId: 'p-tether',
        startAt: '2026-06-01',
        endAt: '2026-06-14',
      },
    ];

    // Active view still hides completed tasks
    const activeModel = buildGanttModel({
      tasks: historicalTasks,
      sprints,
      projectId: 'p-tether',
      sprintId: 'sp-alpha',
      todayDay: '2026-12-09',
    });
    expect(activeModel.bars.map((b) => b.taskId)).not.toContain('t-active-completed');
    expect(activeModel.hiddenCompletedCount).toBe(1);

    // Historical sprint view auto-frames June window and shows completed tasks with assignee & timing
    const retroModel = buildGanttModel({
      tasks: historicalTasks,
      sprints,
      sprintId: 'sp-m3-past',
      todayDay: '2026-12-09',
    });
    expect(retroModel.historicalSprint?.sprintId).toBe('sp-m3-past');
    expect(retroModel.rangeStart).toBe('2026-05-31');
    expect(retroModel.rangeEnd).toBe('2026-06-15');
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(SharedGanttChart, {
          model: retroModel,
          assigneeLabel: (id) => (id === 'emp-qa' ? 'Samira QA' : id),
        }),
      ),
    );
    expect(html).toContain('data-testid="gantt-bar-t-past-1"');
    expect(html).toContain('data-testid="gantt-assignee-t-past-1"');
    expect(html).toContain('Samira QA');
    expect(html).toContain('2026-06-02 → 2026-06-10');
    expect(html).toContain('Completed');
  });

  it('renders per-row Remove from chart button, collapsible Unscheduled sidebar, and + Add Task modal', () => {
    const model = buildGanttModel({
      tasks: fixtureTasks,
      sprints: fixtureSprints,
      projectId: 'p-tether',
      sprintId: 'sp-alpha',
      todayDay: '2026-12-09',
    });

    // Per-row remove from chart icon button
    const chartHtml = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(SharedGanttChart, {
          model,
          onRemoveFromChart: () => undefined,
        }),
      ),
    );
    expect(chartHtml).toContain('data-testid="gantt-remove-bar-t-rope"');
    expect(chartHtml).toContain('Remove from chart');

    // Unscheduled sidebar renders searchable, filterable unscheduled tasks with one-click Schedule
    const sidebarHtml = renderToStaticMarkup(
      createElement(GanttUnscheduledPanel, {
        tasks: model.undated,
        projects: [{ id: 'p-tether', title: 'Aether Tether' }],
        sprints: fixtureSprints,
        onScheduleTask: () => undefined,
      }),
    );
    expect(sidebarHtml).toContain('data-testid="gantt-unscheduled-sidebar"');
    expect(sidebarHtml).toContain('data-testid="gantt-unscheduled-search"');
    expect(sidebarHtml).toContain('data-testid="gantt-unscheduled-item-t-undated"');
    expect(sidebarHtml).toContain('data-testid="gantt-schedule-task-t-undated"');
    expect(sidebarHtml).toContain('No dates yet');

    // + Add Task modal renders Schedule Existing & Create New tabs
    const modalHtml = renderToStaticMarkup(
      createElement(GanttAddTaskModal, {
        open: true,
        onClose: () => undefined,
        unscheduledTasks: model.undated,
        projects: [{ id: 'p-tether', title: 'Aether Tether' }],
        sprints: fixtureSprints,
        defaultStartDay: '2026-12-09',
        onScheduleExisting: async () => true,
        onCreateNew: async () => true,
      }),
    );
    expect(modalHtml).toContain('data-testid="gantt-add-task-modal"');
    expect(modalHtml).toContain('data-testid="gantt-add-tab-existing"');
    expect(modalHtml).toContain('data-testid="gantt-add-tab-new"');
    expect(modalHtml).toContain('data-testid="gantt-add-existing-item-t-undated"');
    expect(modalHtml).toContain('data-testid="gantt-add-submit-existing"');

    // Scheduling an unscheduled task via buildTaskDatePatch moves it immediately into model.bars
    const scheduledTasks = fixtureTasks.map((t) =>
      t.id === 't-undated'
        ? { ...t, record: { ...t.record, ...buildTaskDatePatch('planned', '2026-12-12', '2026-12-15') } }
        : t,
    );
    const afterSchedule = buildGanttModel({
      tasks: scheduledTasks,
      sprints: fixtureSprints,
      projectId: 'p-tether',
      sprintId: 'sp-alpha',
      todayDay: '2026-12-09',
    });
    expect(afterSchedule.bars.map((b) => b.taskId)).toContain('t-undated');
    expect(afterSchedule.undated).toHaveLength(0);

    // Removing from chart clears dates without deleting the task or changing status
    const afterRemove = buildGanttModel({
      tasks: scheduledTasks.map((t) =>
        t.id === 't-undated' ? { ...t, record: { ...t.record, ...buildTaskClearDatesPatch() } } : t,
      ),
      sprints: fixtureSprints,
      projectId: 'p-tether',
      sprintId: 'sp-alpha',
      todayDay: '2026-12-09',
    });
    expect(afterRemove.bars.map((b) => b.taskId)).not.toContain('t-undated');
    expect(afterRemove.undated.map((u) => u.taskId)).toEqual(['t-undated']);
    expect(afterRemove.undated[0]?.status).toBe('backlog');
  });

  it('renders global Month/Year/date jump controls, infinite range extension past 2026 into 2027+, and Desktop + Phone parity', () => {
    const controlsHtml = renderToStaticMarkup(
      createElement(GanttTimelineControls, {
        anchorDay: '2027-03-15',
        todayDay: '2026-12-09',
        onStep: () => undefined,
        onJumpToday: () => undefined,
        onJumpToDate: () => undefined,
      }),
    );
    expect(controlsHtml).toContain('data-testid="gantt-nav-prev"');
    expect(controlsHtml).toContain('data-testid="gantt-nav-today"');
    expect(controlsHtml).toContain('data-testid="gantt-nav-next"');
    expect(controlsHtml).toContain('data-testid="gantt-jump-month"');
    expect(controlsHtml).toContain('data-testid="gantt-jump-year"');
    expect(controlsHtml).toContain('data-testid="gantt-jump-date"');
    expect(controlsHtml).toContain('value="2027"');

    // Infinite scroll extension & 2027 jump render cleanly on SharedGanttChart
    const jumped = jumpGanttRangeToDate('2027-06-01', 'week');
    const extended = extendGanttRange(jumped, 'right', 90, 'week');
    const futureModel = buildGanttModel({
      tasks: fixtureTasks,
      sprints: fixtureSprints,
      todayDay: '2026-12-09',
      zoom: 'week',
      windowStart: extended.rangeStart,
      windowEnd: extended.rangeEnd,
    });
    const futureHtml = renderToStaticMarkup(
      createElement(MemoryRouter, null, createElement(SharedGanttChart, { model: futureModel, zoom: 'week' })),
    );
    expect(futureHtml).toContain(`data-range-start="${extended.rangeStart}"`);
    expect(futureHtml).toContain(`data-range-end="${extended.rangeEnd}"`);
    expect(extended.rangeEnd > '2027-12-31').toBe(true);

    // Desktop GanttPage & PhoneGantt parity: both expose + Add Task, Unscheduled (N) collapsed by default, and global timeline controls
    const desktopHtml = renderToStaticMarkup(
      createElement(MemoryRouter, null, createElement(GanttPage)),
    );
    expect(desktopHtml).toContain('data-testid="gantt-add-task-btn"');
    expect(desktopHtml).toContain('data-testid="gantt-unscheduled-toggle"');
    expect(desktopHtml).toContain('data-testid="gantt-timeline-controls"');
    expect(desktopHtml).not.toContain('data-testid="gantt-unscheduled-sidebar"');

    const phoneHtml = renderToStaticMarkup(
      createElement(MemoryRouter, null, createElement(PhoneGantt)),
    );
    expect(phoneHtml).toContain('data-testid="gantt-add-task-btn"');
    expect(phoneHtml).toContain('data-testid="gantt-unscheduled-toggle"');
    expect(phoneHtml).toContain('data-testid="gantt-timeline-controls"');
    expect(phoneHtml).not.toContain('data-testid="gantt-unscheduled-sidebar"');
  });

  it('preserves exact scroll-anchor round-trip across day/week/month zoom without snapping backward into prior month/year', () => {
    const zooms: GanttZoomLevel[] = ['day', 'week', 'month'];
    const targetDays = ['2027-01-01', '2026-12-01', '2027-08-15', '2025-06-01'];

    for (const zoom of zooms) {
      const dayWidth = GANTT_ZOOM_PX_PER_DAY[zoom];
      let state = createInitialGanttTimelineState({
        todayDay: '2026-12-09',
        zoom,
      });

      for (const targetDay of targetDays) {
        state = ganttTimelineWindowReducer(state, { type: 'jump', targetDay, zoom });
        expect(state.anchorDay).toBe(targetDay);
        expect(state.scrollToDay.day).toBe(targetDay);

        const model = buildGanttModel({
          tasks: fixtureTasks,
          sprints: fixtureSprints,
          todayDay: '2026-12-09',
          zoom,
          windowStart: state.windowRange?.rangeStart,
          windowEnd: state.windowRange?.rangeEnd,
        });
        const targetIdx = model.days.indexOf(targetDay);
        expect(targetIdx).toBeGreaterThan(0);

        const scrollLeft = computeGanttScrollLeftForDay({
          dayOffsetDays: targetIdx,
          dayWidth,
          clientWidth: 1100,
          labelWidth: 290,
        });
        const resolvedIdx = computeGanttVisibleDayIndex({
          scrollLeft,
          dayWidth,
          clientWidth: 1100,
          labelWidth: 290,
          totalDays: model.days.length,
        });
        const resolvedDay = model.days[resolvedIdx]!;
        expect(resolvedDay).toBe(targetDay);

        // Feeding resolvedDay back into visible_day keeps anchorDay aligned to the exact month & year
        const afterScroll = ganttTimelineWindowReducer(state, {
          type: 'visible_day',
          day: resolvedDay,
        });
        expect(afterScroll.anchorDay.slice(0, 7)).toBe(targetDay.slice(0, 7));
        expect(afterScroll.anchorDay).toBe(targetDay);
      }

      // Prev / Next step + left/right range extension + historical sprint framing transitions
      const stepped = ganttTimelineWindowReducer(state, { type: 'step', direction: 1, zoom });
      expect(stepped.anchorDay > state.anchorDay).toBe(true);
      expect(stepped.scrollToDay.seq).toBe(state.scrollToDay.seq + 1);

      const extendedRight = ganttTimelineWindowReducer(stepped, {
        type: 'extend',
        direction: 'right',
        currentRange: stepped.windowRange!,
        zoom,
      });
      expect(extendedRight.windowRange!.rangeEnd > stepped.windowRange!.rangeEnd).toBe(true);

      const extendedLeft = ganttTimelineWindowReducer(extendedRight, {
        type: 'extend',
        direction: 'left',
        currentRange: extendedRight.windowRange!,
        zoom,
      });
      expect(extendedLeft.windowRange!.rangeStart < extendedRight.windowRange!.rangeStart).toBe(true);

      const enteredHistorical = ganttTimelineWindowReducer(extendedLeft, {
        type: 'historical_change',
        historicalSprintId: 'sp-m3-past',
        historicalStartDay: '2026-06-01',
        todayDay: '2026-12-09',
        zoom,
      });
      expect(enteredHistorical.windowRange).toBeNull();
      expect(enteredHistorical.anchorDay).toBe('2026-06-01');

      const returnedActive = ganttTimelineWindowReducer(enteredHistorical, {
        type: 'historical_change',
        historicalSprintId: null,
        historicalStartDay: null,
        todayDay: '2026-12-09',
        zoom,
      });
      expect(returnedActive.windowRange).not.toBeNull();
      expect(returnedActive.anchorDay).toBe('2026-12-09');
    }
  });

  it('guards GanttAddTaskModal against background reset wipes and clears sprint when switching to a sprintless task', () => {
    // Only reset on false -> true open transition, never while already open
    expect(shouldResetAddTaskModal(false, true)).toBe(true);
    expect(shouldResetAddTaskModal(true, true)).toBe(false);
    expect(shouldResetAddTaskModal(true, false)).toBe(false);
    expect(shouldResetAddTaskModal(false, false)).toBe(false);

    // Switching from a task with sprintId to a task without sprintId resets to defaultSprintId
    expect(resolveSelectedTaskSprintId('sp-alpha', '')).toBe('sp-alpha');
    expect(resolveSelectedTaskSprintId('', '')).toBe('');
    expect(resolveSelectedTaskSprintId('', 'sp-default')).toBe('sp-default');
    expect(resolveSelectedTaskSprintId('sp-other', 'sp-default')).toBe('sp-other');
  });

  it('renders Gantt v2.2 resize grips, dependency violation connectors, link handles, deps toggle, and milestone diamonds with Desktop + Phone parity', () => {
    const v22Tasks = [
      ...fixtureTasks,
      {
        id: 'm-alpha-lock',
        record: {
          title: 'Alpha Lock',
          status: 'planned',
          projectId: 'p-tether',
          sprintId: 'sp-alpha',
          startAt: '2026-12-16',
          dueAt: '2026-12-16',
          isMilestone: true,
          dependsOn: ['t-perf'],
        },
      },
    ];
    const model = buildGanttModel({
      tasks: v22Tasks,
      sprints: fixtureSprints,
      projectId: 'p-tether',
      sprintId: 'sp-alpha',
      todayDay: '2026-12-09',
    });

    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(SharedGanttChart, {
          model,
          showDependencies: true,
          onChangeBarDates: () => undefined,
          onAddDependency: () => undefined,
          onRemoveDependency: () => undefined,
        }),
      ),
    );

    // Upgraded resize handles with grip indicators on duration bars, NOT on milestones
    expect(html).toContain('class="gantt-resize-grip"');
    expect(html).toContain('data-testid="gantt-resize-start-t-rope"');
    expect(html).not.toContain('data-testid="gantt-resize-start-m-alpha-lock"');

    // Dependency violation on t-rope (ends Dec 10) -> t-perf (starts Dec 5) + hit target + tooltip
    expect(html).toContain('data-testid="gantt-edge-t-rope-t-perf"');
    expect(html).toContain('data-violation="true"');
    expect(html).toContain('data-testid="gantt-edge-hit-t-rope-t-perf"');
    expect(html).toContain('Dependency violation');

    // Valid dependency into milestone
    expect(html).toContain('data-testid="gantt-edge-t-perf-m-alpha-lock"');

    // Interactive link handles on both bars and milestones
    expect(html).toContain('data-testid="gantt-link-handle-t-rope"');
    expect(html).toContain('data-testid="gantt-link-handle-m-alpha-lock"');

    // Milestone diamond marker & row badge
    expect(html).toContain('data-testid="gantt-milestone-m-alpha-lock"');
    expect(html).toContain('data-testid="gantt-milestone-badge-m-alpha-lock"');
    expect(html).toContain('data-milestone="true"');

    // showDependencies=false hides SVG dependency connectors
    const hiddenDepsHtml = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(SharedGanttChart, {
          model,
          showDependencies: false,
        }),
      ),
    );
    expect(hiddenDepsHtml).toContain('data-show-deps="false"');
    expect(hiddenDepsHtml).not.toContain('data-testid="gantt-deps-svg"');

    // + Add Task modal exposes Milestone checkbox
    const modalHtml = renderToStaticMarkup(
      createElement(GanttAddTaskModal, {
        open: true,
        onClose: () => undefined,
        unscheduledTasks: model.undated,
        projects: [{ id: 'p-tether', title: 'Aether Tether' }],
        sprints: fixtureSprints,
        defaultStartDay: '2026-12-09',
        onScheduleExisting: async () => true,
        onCreateNew: async () => true,
      }),
    );
    expect(modalHtml).toContain('data-testid="gantt-add-milestone"');

    // Desktop & Phone parity: both expose the dependency visibility toggle
    const desktopHtml = renderToStaticMarkup(
      createElement(MemoryRouter, null, createElement(GanttPage)),
    );
    const phoneHtml = renderToStaticMarkup(
      createElement(MemoryRouter, null, createElement(PhoneGantt)),
    );
    expect(desktopHtml).toContain('data-testid="gantt-toggle-deps"');
    expect(phoneHtml).toContain('data-testid="gantt-toggle-deps"');
  });
});
