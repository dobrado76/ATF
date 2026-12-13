import { describe, expect, it } from 'vitest';
import {
  GANTT_WINDOW_BUFFER_DAYS,
  addGanttDays,
  addTaskDependency,
  buildGanttModel,
  buildTaskClearDatesPatch,
  buildTaskDatePatch,
  canLinkDependency,
  computeGanttRowReorderPatches,
  computeInitialGanttWindow,
  detectDependencyViolations,
  extendGanttRange,
  filterTasksByWorkScope,
  formatGanttDragTooltip,
  ganttBoardDeepLink,
  ganttCalendarDeepLink,
  ganttSprintDeepLink,
  ganttTaskDeepLink,
  isDependencyViolation,
  isHistoricalSprint,
  isTaskMilestone,
  jumpGanttRangeToDate,
  removeTaskDependency,
  resizeGanttSpan,
  resolveTaskGanttSpan,
  returnToActiveGanttScope,
  shiftGanttSpan,
  stepGanttAnchorDay,
  syncGanttScopeForProject,
  syncGanttScopeForSprint,
  toggleTaskDependency,
  wouldCreateDependencyCycle,
} from './ganttModel.js';

describe('resolveTaskGanttSpan', () => {
  it('prefers scheduled dates over startAt/dueAt', () => {
    expect(
      resolveTaskGanttSpan({
        scheduledStart: '2026-12-01T09:00:00.000Z',
        scheduledEnd: '2026-12-03T17:00:00.000Z',
        startAt: '2026-11-01',
        dueAt: '2026-11-10',
      }),
    ).toEqual({
      startDay: '2026-12-01',
      endDay: '2026-12-03',
      source: 'scheduled',
    });
  });

  it('falls back to startAt/dueAt planning window', () => {
    expect(
      resolveTaskGanttSpan({
        startAt: '2026-12-05T00:00:00.000Z',
        dueAt: '2026-12-12T23:59:59.999Z',
      }),
    ).toEqual({
      startDay: '2026-12-05',
      endDay: '2026-12-12',
      source: 'planned',
    });
  });

  it('returns null when dates are missing (no silent bar)', () => {
    expect(resolveTaskGanttSpan({ title: 'Undated' })).toBeNull();
  });
});

describe('filterTasksByWorkScope', () => {
  const tasks = [
    { id: 'a', record: { projectId: 'p1', sprintId: 's1', title: 'A' } },
    { id: 'b', record: { projectId: 'p1', sprintId: 's2', title: 'B' } },
    { id: 'c', record: { projectId: 'p2', sprintId: 's1', title: 'C' } },
  ];

  it('filters by projectId and sprintId like Board', () => {
    expect(filterTasksByWorkScope(tasks, { projectId: 'p1' }).map((t) => t.id)).toEqual(['a', 'b']);
    expect(filterTasksByWorkScope(tasks, { sprintId: 's1' }).map((t) => t.id)).toEqual(['a', 'c']);
    expect(filterTasksByWorkScope(tasks, { projectId: 'p1', sprintId: 's1' }).map((t) => t.id)).toEqual([
      'a',
    ]);
  });
});

describe('buildGanttModel', () => {
  it('builds bars, sprint bands, dependency edges, and undated rows', () => {
    const model = buildGanttModel({
      tasks: [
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
          id: 't-undated',
          record: {
            title: 'Inbox idea',
            status: 'inbox',
            projectId: 'p-tether',
            sprintId: 'sp-alpha',
          },
        },
      ],
      sprints: [
        {
          id: 'sp-alpha',
          title: 'Alpha run-in',
          status: 'active',
          projectId: 'p-tether',
          startAt: '2026-11-28',
          endAt: '2026-12-18',
        },
      ],
      projectId: 'p-tether',
      sprintId: 'sp-alpha',
    });

    expect(model.bars.map((b) => b.taskId)).toEqual(['t-rope', 't-perf']);
    expect(model.undated.map((u) => u.taskId)).toEqual(['t-undated']);
    expect(model.sprintBands).toHaveLength(1);
    expect(model.sprintBands[0]?.sprintId).toBe('sp-alpha');
    expect(model.edges).toEqual([{ fromTaskId: 't-rope', toTaskId: 't-perf' }]);
    expect(model.bars.find((b) => b.taskId === 't-perf')?.dependsOn).toEqual(['t-rope']);
    expect(model.days[0]).toBe(model.rangeStart);
    expect(model.days.at(-1)).toBe(model.rangeEnd);
  });
});

describe('buildTaskDatePatch', () => {
  it('patches scheduled fields without touching status', () => {
    const patch = buildTaskDatePatch('scheduled', '2026-12-02', '2026-12-04');
    expect(patch).toEqual({
      scheduledStart: '2026-12-02T00:00:00.000Z',
      scheduledEnd: '2026-12-04T23:59:59.999Z',
    });
    expect(patch).not.toHaveProperty('status');
  });

  it('patches startAt/dueAt for planned bars', () => {
    expect(buildTaskDatePatch('planned', '2026-12-08', '2026-12-09')).toEqual({
      startAt: '2026-12-08T00:00:00.000Z',
      dueAt: '2026-12-09T23:59:59.999Z',
    });
  });
});

describe('deep links', () => {
  it('builds matching Work surface routes', () => {
    expect(ganttTaskDeepLink('t-1')).toBe('/tasks/t-1');
    expect(ganttBoardDeepLink({ projectId: 'p1', sprintId: 's1' })).toBe(
      '/boards?projectId=p1&sprintId=s1',
    );
    expect(ganttSprintDeepLink('s1', 'p1')).toBe('/sprints?sprintId=s1&projectId=p1');
    expect(ganttCalendarDeepLink({ day: '2026-12-10', sprintId: 's1' })).toBe(
      '/calendar?date=2026-12-10&sprintId=s1',
    );
  });
});

describe('curated active membership & historical per-sprint retrospective', () => {
  const pastSprint = {
    id: 'sp-june-retro',
    title: 'June M3 Polish',
    status: 'completed',
    projectId: 'p-tether',
    startAt: '2026-06-01T00:00:00.000Z',
    endAt: '2026-06-14T23:59:59.999Z',
  };
  const activeSprint = {
    id: 'sp-dec-active',
    title: 'Dec Alpha Run-in',
    status: 'active',
    projectId: 'p-tether',
    startAt: '2026-12-01T00:00:00.000Z',
    endAt: '2026-12-15T23:59:59.999Z',
  };

  const tasks = [
    {
      id: 't-past-scheduled',
      record: {
        title: 'Slice QA pass',
        status: 'completed',
        projectId: 'p-tether',
        sprintId: 'sp-june-retro',
        assignee: 'emp-qa',
        rank: 2,
        startAt: '2026-06-03T00:00:00.000Z',
        dueAt: '2026-06-08T23:59:59.999Z',
        completedAt: '2026-06-08T16:00:00.000Z',
      },
    },
    {
      id: 't-past-unscheduled',
      record: {
        title: 'Greenlight deck',
        status: 'completed',
        projectId: 'p-tether',
        sprintId: 'sp-june-retro',
        assignment: { assigneeEmployeeId: 'emp-producer' },
        rank: 1,
        createdAt: '2026-06-09T09:00:00.000Z',
        completedAt: '2026-06-12T17:00:00.000Z',
      },
    },
    {
      id: 't-active-open',
      record: {
        title: 'Rope sim tuning',
        status: 'in_progress',
        projectId: 'p-tether',
        sprintId: 'sp-dec-active',
        assignee: 'emp-td',
        startAt: '2026-12-02T00:00:00.000Z',
        dueAt: '2026-12-10T23:59:59.999Z',
      },
    },
    {
      id: 't-active-done',
      record: {
        title: 'Camera baseline',
        status: 'completed',
        projectId: 'p-tether',
        sprintId: 'sp-dec-active',
        assignee: 'emp-designer',
        startAt: '2026-12-01T00:00:00.000Z',
        dueAt: '2026-12-03T23:59:59.999Z',
        completedAt: '2026-12-03T15:00:00.000Z',
      },
    },
  ];

  it('hides completed tasks by default in active/unfiltered view and allows opting in', () => {
    const active = buildGanttModel({
      tasks,
      sprints: [pastSprint, activeSprint],
      sprintId: 'sp-dec-active',
      todayDay: '2026-12-09',
    });
    expect(active.historicalSprint).toBeNull();
    expect(active.bars.map((b) => b.taskId)).toEqual(['t-active-open']);
    expect(active.hiddenCompletedCount).toBe(1);

    const withCompleted = buildGanttModel({
      tasks,
      sprints: [pastSprint, activeSprint],
      sprintId: 'sp-dec-active',
      includeCompleted: true,
      todayDay: '2026-12-09',
    });
    expect(withCompleted.bars.map((b) => b.taskId).sort()).toEqual([
      't-active-done',
      't-active-open',
    ]);
    expect(withCompleted.hiddenCompletedCount).toBe(0);
  });

  it('reconstructs a historical sprint 6 months ago with auto-framed window, completed tasks, assignee, fallback span, and preserved rank order', () => {
    expect(isHistoricalSprint(pastSprint, '2026-12-09')).toBe(true);
    expect(isHistoricalSprint(activeSprint, '2026-12-09')).toBe(false);

    const retro = buildGanttModel({
      tasks,
      sprints: [pastSprint, activeSprint],
      sprintId: 'sp-june-retro',
      todayDay: '2026-12-09',
    });

    expect(retro.historicalSprint).toEqual({
      sprintId: 'sp-june-retro',
      title: 'June M3 Polish',
      status: 'completed',
      startDay: '2026-06-01',
      endDay: '2026-06-14',
      completedCount: 2,
      totalCount: 2,
    });
    // Auto-framed around the June window (with 1-day padding)
    expect(retro.rangeStart).toBe('2026-05-31');
    expect(retro.rangeEnd).toBe('2026-06-15');

    // Exact row order preserved via canonical `rank` (1 before 2, even though rank 1 starts later)
    expect(retro.bars.map((b) => b.taskId)).toEqual(['t-past-unscheduled', 't-past-scheduled']);

    const unscheduledBar = retro.bars[0]!;
    expect(unscheduledBar.source).toBe('completed_fallback');
    expect(unscheduledBar.startDay).toBe('2026-06-09');
    expect(unscheduledBar.endDay).toBe('2026-06-12');
    expect(unscheduledBar.assignee).toBe('emp-producer');
    expect(unscheduledBar.status).toBe('completed');

    const scheduledBar = retro.bars[1]!;
    expect(scheduledBar.source).toBe('planned');
    expect(scheduledBar.assignee).toBe('emp-qa');
  });
});

describe('interactive Gantt span, reorder, and dependency helpers', () => {
  it('shifts and resizes bars with minimum 1-day duration clamp', () => {
    expect(shiftGanttSpan({ startDay: '2026-12-05', endDay: '2026-12-08' }, 3)).toEqual({
      startDay: '2026-12-08',
      endDay: '2026-12-11',
    });
    expect(resizeGanttSpan({ startDay: '2026-12-05', endDay: '2026-12-08' }, 'start', 10)).toEqual({
      startDay: '2026-12-08',
      endDay: '2026-12-08',
    });
    expect(resizeGanttSpan({ startDay: '2026-12-05', endDay: '2026-12-08' }, 'end', -10)).toEqual({
      startDay: '2026-12-05',
      endDay: '2026-12-05',
    });
  });

  it('computes dense canonical rank patches on row reorder', () => {
    expect(computeGanttRowReorderPatches(['t1', 't2', 't3'], 2, 0)).toEqual([
      { taskId: 't3', rank: 1 },
      { taskId: 't1', rank: 2 },
      { taskId: 't2', rank: 3 },
    ]);
    expect(computeGanttRowReorderPatches(['t1', 't2'], 0, 0)).toEqual([]);
  });

  it('toggles dependencies while preventing self-dependency', () => {
    expect(toggleTaskDependency([], 't1', 't2')).toEqual(['t1']);
    expect(toggleTaskDependency(['t1'], 't1', 't2')).toEqual([]);
    expect(toggleTaskDependency(['t1'], 't2', 't2')).toEqual(['t1']);
  });
});

describe('cross-project sprint selection and Return to active scope sync', () => {
  const sprints = [
    {
      id: 'sp-m3-polish',
      title: 'M3 Polish Sprint',
      status: 'completed',
      projectId: 'p-vertical-slice',
      startAt: '2026-06-01',
      endAt: '2026-06-14',
    },
    {
      id: 'sp-alpha-run-in',
      title: 'Alpha run-in sprint',
      status: 'active',
      projectId: 'p-aether-tether',
      startAt: '2026-12-01',
      endAt: '2026-12-18',
    },
    {
      id: 'sp-library-wide',
      title: 'Library-wide sprint',
      status: 'completed',
      startAt: '2026-05-01',
      endAt: '2026-05-14',
    },
  ];

  it('syncs projectId to the chosen sprint and clears projectId for library-wide sprints', () => {
    expect(syncGanttScopeForSprint(sprints, 'sp-m3-polish', 'p-aether-tether')).toEqual({
      projectId: 'p-vertical-slice',
      sprintId: 'sp-m3-polish',
    });
    expect(syncGanttScopeForSprint(sprints, 'sp-library-wide', 'p-aether-tether')).toEqual({
      projectId: '',
      sprintId: 'sp-library-wide',
    });
    expect(syncGanttScopeForSprint(sprints, '', 'p-aether-tether')).toEqual({
      projectId: 'p-aether-tether',
      sprintId: '',
    });
  });

  it('clears sprintId when switching to a project that does not own the current sprint', () => {
    expect(syncGanttScopeForProject(sprints, 'p-vertical-slice', 'sp-alpha-run-in')).toEqual({
      projectId: 'p-vertical-slice',
      sprintId: '',
    });
    expect(syncGanttScopeForProject(sprints, 'p-aether-tether', 'sp-alpha-run-in')).toEqual({
      projectId: 'p-aether-tether',
      sprintId: 'sp-alpha-run-in',
    });
  });

  it('syncs projectId on Return to active and clears both when no active sprint exists', () => {
    expect(returnToActiveGanttScope(sprints, 'sp-m3-polish')).toEqual({
      projectId: 'p-aether-tether',
      sprintId: 'sp-alpha-run-in',
    });
    expect(returnToActiveGanttScope([sprints[0]!], 'sp-m3-polish')).toEqual({
      projectId: '',
      sprintId: '',
    });
  });

  it('does not emit a mismatched 0/0 historicalSprint banner when projectId excludes the selected sprint', () => {
    const model = buildGanttModel({
      tasks: [
        {
          id: 't-m3',
          record: {
            title: 'M3 QA',
            status: 'completed',
            projectId: 'p-vertical-slice',
            sprintId: 'sp-m3-polish',
            completedAt: '2026-06-10T12:00:00.000Z',
          },
        },
      ],
      sprints,
      projectId: 'p-aether-tether',
      sprintId: 'sp-m3-polish',
      todayDay: '2026-12-09',
    });
    expect(model.historicalSprint).toBeNull();
  });
});

describe('infinite timeline range extension, global date jump & non-destructive date clear', () => {
  it('never clamps active timeline to max(existing task dates) + 1 (fixes Aug 2026 dead-end)', () => {
    const augTasks = [
      {
        id: 't-aug',
        record: {
          title: 'Aug milestone',
          status: 'in_progress',
          startAt: '2026-08-01',
          dueAt: '2026-08-15',
        },
      },
    ];
    const model = buildGanttModel({
      tasks: augTasks,
      todayDay: '2026-08-10',
      zoom: 'week',
    });
    // Must extend generously past 2026-08-16 into late 2026 / 2027
    expect(model.rangeEnd > '2026-12-31').toBe(true);
    expect(model.rangeStart < '2026-06-01').toBe(true);
    expect(model.rangeEnd).toBe(addGanttDays('2026-08-10', GANTT_WINDOW_BUFFER_DAYS.week.after));
  });

  it('extends range left and right seamlessly without clamping', () => {
    const initial = computeInitialGanttWindow('2026-12-09', 'day');
    const extendedRight = extendGanttRange(initial, 'right', 90);
    expect(extendedRight.rangeStart).toBe(initial.rangeStart);
    expect(extendedRight.rangeEnd).toBe(addGanttDays(initial.rangeEnd, 90));
    expect(extendedRight.addedDays).toBe(90);
    expect(extendedRight.rangeEnd > '2027-06-01').toBe(true);

    const extendedLeft = extendGanttRange(extendedRight, 'left', 60);
    expect(extendedLeft.rangeStart).toBe(addGanttDays(initial.rangeStart, -60));
    expect(extendedLeft.rangeEnd).toBe(extendedRight.rangeEnd);
    expect(extendedLeft.addedDays).toBe(60);
  });

  it('jumps cleanly to future dates in 2027+ and historical dates via explicit windowStart/windowEnd', () => {
    const futureWindow = jumpGanttRangeToDate('2027-09-15', 'month');
    expect(futureWindow.anchorDay).toBe('2027-09-15');
    expect(futureWindow.rangeStart < '2027-04-01').toBe(true);
    expect(futureWindow.rangeEnd > '2028-09-01').toBe(true);

    const model = buildGanttModel({
      tasks: [
        {
          id: 't-2027',
          record: {
            title: '2027 launch',
            status: 'planned',
            startAt: '2027-09-10',
            dueAt: '2027-09-20',
          },
        },
      ],
      todayDay: '2026-12-09',
      zoom: 'month',
      windowStart: futureWindow.rangeStart,
      windowEnd: futureWindow.rangeEnd,
    });
    expect(model.rangeStart).toBe(futureWindow.rangeStart);
    expect(model.rangeEnd).toBe(futureWindow.rangeEnd);
    expect(model.bars[0]?.taskId).toBe('t-2027');
    expect(model.bars[0]!.offsetDays).toBeGreaterThan(0);

    // Step Prev / Next per zoom level
    expect(stepGanttAnchorDay('2027-09-15', 'day', 1)).toBe(addGanttDays('2027-09-15', 14));
    expect(stepGanttAnchorDay('2027-09-15', 'week', -1)).toBe(addGanttDays('2027-09-15', -30));
    expect(stepGanttAnchorDay('2027-09-15', 'month', 1)).toBe(addGanttDays('2027-09-15', 90));
  });

  it('clears all schedule date fields without touching status via buildTaskClearDatesPatch', () => {
    const patch = buildTaskClearDatesPatch();
    expect(patch).toEqual({
      scheduledStart: null,
      scheduledEnd: null,
      startAt: null,
      dueAt: null,
    });
    expect(patch).not.toHaveProperty('status');
    const cleared = {
      title: 'Scheduled task',
      status: 'in_progress',
      startAt: '2026-12-01T00:00:00.000Z',
      dueAt: '2026-12-05T23:59:59.999Z',
      ...patch,
    };
    expect(resolveTaskGanttSpan(cleared)).toBeNull();
    expect(cleared.status).toBe('in_progress');
  });
});

describe('Gantt v2.2: dependency cycle/violation guards, drag tooltips & milestone model', () => {
  it('detects self-links, duplicates, direct cycles, and transitive cycles', () => {
    const edges = [
      { fromTaskId: 'a', toTaskId: 'b' },
      { fromTaskId: 'b', toTaskId: 'c' },
    ];
    expect(wouldCreateDependencyCycle(edges, 'a', 'a')).toBe(true);
    expect(wouldCreateDependencyCycle(edges, 'b', 'a')).toBe(true);
    expect(wouldCreateDependencyCycle(edges, 'c', 'a')).toBe(true);
    expect(wouldCreateDependencyCycle(edges, 'a', 'c')).toBe(false);
    expect(wouldCreateDependencyCycle(edges, 'c', 'd')).toBe(false);

    expect(canLinkDependency(edges, 'a', 'a')).toEqual({ ok: false, reason: 'self' });
    expect(canLinkDependency(edges, 'a', 'b')).toEqual({ ok: false, reason: 'duplicate' });
    expect(canLinkDependency(edges, 'c', 'a')).toEqual({ ok: false, reason: 'cycle' });
    expect(canLinkDependency(edges, 'c', 'd')).toEqual({ ok: true });

    const added = addTaskDependency(['b'], 'a', 'c', edges);
    expect(added).toEqual({ ok: true, dependsOn: ['b', 'a'] });
    const rejected = addTaskDependency([], 'c', 'a', edges);
    expect(rejected).toEqual({ ok: false, reason: 'cycle', dependsOn: [] });
    expect(removeTaskDependency(['a', 'b'], 'a')).toEqual(['b']);
  });

  it('detects Finish-to-Start dependency violations when successor starts before predecessor ends', () => {
    expect(isDependencyViolation({ endDay: '2026-12-10' }, { startDay: '2026-12-05' })).toBe(true);
    expect(isDependencyViolation({ endDay: '2026-12-10' }, { startDay: '2026-12-10' })).toBe(false);
    expect(isDependencyViolation({ endDay: '2026-12-10' }, { startDay: '2026-12-11' })).toBe(false);

    const model = buildGanttModel({
      tasks: [
        { id: 't1', record: { title: 'Spec', status: 'in_progress', startAt: '2026-12-01', dueAt: '2026-12-10' } },
        { id: 't2', record: { title: 'Impl', status: 'planned', startAt: '2026-12-06', dueAt: '2026-12-12', dependsOn: ['t1'] } },
        { id: 't3', record: { title: 'QA', status: 'planned', startAt: '2026-12-12', dueAt: '2026-12-15', dependsOn: ['t2'] } },
      ],
      todayDay: '2026-12-09',
    });
    expect(detectDependencyViolations(model.bars, model.edges)).toEqual([
      { fromTaskId: 't1', toTaskId: 't2' },
    ]);
  });

  it('models milestones as single-date bars, supports horizontal shift, and formats drag tooltips', () => {
    const milestoneRecord = {
      title: 'Alpha Lock',
      status: 'planned',
      isMilestone: true,
      startAt: '2026-12-01',
      dueAt: '2026-12-15',
    };
    expect(isTaskMilestone(milestoneRecord)).toBe(true);
    expect(isTaskMilestone({ title: 'Regular' })).toBe(false);

    // Collapses multi-day range to single endDay for milestones
    expect(resolveTaskGanttSpan(milestoneRecord)).toEqual({
      startDay: '2026-12-15',
      endDay: '2026-12-15',
      source: 'planned',
    });

    const model = buildGanttModel({
      tasks: [
        { id: 'm1', record: milestoneRecord },
        { id: 'm-undated', record: { title: 'TBD Gate', status: 'backlog', isMilestone: true } },
      ],
      todayDay: '2026-12-09',
    });
    const mBar = model.bars.find((b) => b.taskId === 'm1');
    expect(mBar?.isMilestone).toBe(true);
    expect(mBar?.startDay).toBe('2026-12-15');
    expect(mBar?.endDay).toBe('2026-12-15');
    expect(mBar?.durationDays).toBe(1);
    expect(model.undated.find((u) => u.taskId === 'm-undated')?.isMilestone).toBe(true);

    // Horizontal shift preserves single-date milestone
    expect(shiftGanttSpan(mBar!, 3)).toEqual({
      startDay: '2026-12-18',
      endDay: '2026-12-18',
    });

    // Live drag tooltip formatter
    expect(formatGanttDragTooltip('2026-12-02', '2026-12-08', false)).toBe('2026-12-02 → 2026-12-08 (7d)');
    expect(formatGanttDragTooltip('2026-12-15', '2026-12-15', true)).toBe('2026-12-15 · Milestone');
  });
});
