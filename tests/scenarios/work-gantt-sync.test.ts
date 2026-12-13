import { describe, expect, it } from 'vitest';
import {
  buildCalendarEvents,
  buildGanttModel,
  buildTaskClearDatesPatch,
  buildTaskDatePatch,
  canLinkDependency,
  capBoardColumnTasks,
  detectDependencyViolations,
  extendGanttRange,
  filterTasksByWorkScope,
  ganttBoardDeepLink,
  ganttCalendarDeepLink,
  ganttSprintDeepLink,
  jumpGanttRangeToDate,
  resolveTaskGanttSpan,
} from '@mmg/domain';

/**
 * Cross-system path (deterministic, no paid inference):
 * same fixture tasks stay consistent across Board filter membership,
 * Sprint backlog id, Calendar events, and Gantt bars/deps/date patches.
 */
describe('work gantt cross-surface sync', () => {
  const tasks = [
    {
      id: 't-rope',
      record: {
        title: 'Rope sim',
        status: 'in_progress',
        projectId: 'p-tether',
        sprintId: 'sp-alpha',
        startAt: '2026-12-01T00:00:00.000Z',
        dueAt: '2026-12-10T23:59:59.999Z',
      },
    },
    {
      id: 't-perf',
      record: {
        title: 'Perf budget',
        status: 'blocked',
        projectId: 'p-tether',
        sprintId: 'sp-alpha',
        startAt: '2026-12-05T00:00:00.000Z',
        dueAt: '2026-12-14T23:59:59.999Z',
        dependsOn: ['t-rope'],
      },
    },
    {
      id: 't-other',
      record: {
        title: 'Other lane',
        status: 'planned',
        projectId: 'p-other',
        sprintId: 'sp-other',
        startAt: '2026-12-01T00:00:00.000Z',
        dueAt: '2026-12-02T23:59:59.999Z',
      },
    },
  ];

  const sprints = [
    {
      id: 'sp-alpha',
      title: 'Alpha run-in',
      status: 'active',
      projectId: 'p-tether',
      startAt: '2026-11-28T00:00:00.000Z',
      endAt: '2026-12-18T23:59:59.999Z',
    },
  ];

  it('keeps Board ↔ Sprint ↔ Calendar ↔ Gantt membership aligned on filters', () => {
    const scope = { projectId: 'p-tether', sprintId: 'sp-alpha' };
    const boardMembership = filterTasksByWorkScope(tasks, scope).map((t) => t.id);
    expect(boardMembership).toEqual(['t-rope', 't-perf']);

    const sprintBacklog = tasks
      .filter((t) => t.record.sprintId === 'sp-alpha')
      .map((t) => t.id);
    expect(sprintBacklog).toEqual(boardMembership);

    const calendar = buildCalendarEvents({
      tasks: boardMembership.map((id) => tasks.find((t) => t.id === id)!),
      sprints,
    });
    expect(calendar.some((e) => e.kind === 'sprint_range' && e.entityId === 'sp-alpha')).toBe(true);
    expect(calendar.filter((e) => e.kind === 'task').map((e) => e.entityId).sort()).toEqual([
      't-perf',
      't-rope',
    ]);

    const gantt = buildGanttModel({ tasks, sprints, ...scope });
    expect(gantt.bars.map((b) => b.taskId).sort()).toEqual(['t-perf', 't-rope']);
    expect(gantt.sprintBands.map((b) => b.sprintId)).toEqual(['sp-alpha']);
    expect(gantt.edges).toEqual([{ fromTaskId: 't-rope', toTaskId: 't-perf' }]);

    // Board column/status is orthogonal to Gantt dates
    expect(gantt.bars.find((b) => b.taskId === 't-perf')?.status).toBe('blocked');
  });

  it('patches Gantt dates without changing Board status and keeps deep-link filters coherent', () => {
    const original = tasks[0]!.record;
    expect(resolveTaskGanttSpan(original)?.source).toBe('planned');
    const patch = buildTaskDatePatch('planned', '2026-12-02', '2026-12-08');
    const next = { ...original, ...patch };
    expect(next.status).toBe('in_progress');
    expect(resolveTaskGanttSpan(next)).toEqual({
      startDay: '2026-12-02',
      endDay: '2026-12-08',
      source: 'planned',
    });

    expect(ganttBoardDeepLink({ projectId: 'p-tether', sprintId: 'sp-alpha' })).toBe(
      '/boards?projectId=p-tether&sprintId=sp-alpha',
    );
    expect(ganttSprintDeepLink('sp-alpha', 'p-tether')).toBe(
      '/sprints?sprintId=sp-alpha&projectId=p-tether',
    );
    expect(ganttCalendarDeepLink({ day: '2026-12-02', sprintId: 'sp-alpha' })).toBe(
      '/calendar?date=2026-12-02&sprintId=sp-alpha',
    );
  });

  it('keeps historical sprint retrospective aligned across Gantt, Calendar, and Board Completed cap', () => {
    const pastSprint = {
      id: 'sp-m3',
      title: 'M3 Polish',
      status: 'completed',
      projectId: 'p-tether',
      startAt: '2026-06-01T00:00:00.000Z',
      endAt: '2026-06-14T23:59:59.999Z',
    };
    const pastTasks = Array.from({ length: 18 }, (_, i) => ({
      id: `t-m3-${String(i + 1).padStart(2, '0')}`,
      record: {
        title: `M3 task ${i + 1}`,
        status: 'completed',
        projectId: 'p-tether',
        sprintId: 'sp-m3',
        assignee: 'emp-qa',
        rank: 18 - i,
        completedAt: `2026-06-${String((i % 12) + 2).padStart(2, '0')}T16:00:00.000Z`,
      },
    }));

    // Board caps Completed column at 15 by default
    const boardCapped = capBoardColumnTasks(pastTasks, 'completed');
    expect(boardCapped.visible).toHaveLength(15);
    expect(boardCapped.hiddenCount).toBe(3);

    // Historical Gantt reconstructs all 18 completed tasks in canonical rank order within June window
    const retroGantt = buildGanttModel({
      tasks: pastTasks,
      sprints: [pastSprint],
      sprintId: 'sp-m3',
      todayDay: '2026-12-09',
    });
    expect(retroGantt.historicalSprint?.completedCount).toBe(18);
    expect(retroGantt.bars).toHaveLength(18);
    expect(retroGantt.bars[0]?.taskId).toBe('t-m3-18'); // rank 1

    // Calendar projects the same completed tasks via completedAt with assignee and status
    const calEvents = buildCalendarEvents({ tasks: pastTasks, sprints: [pastSprint] });
    const calTaskEvents = calEvents.filter((e) => e.kind === 'task');
    expect(calTaskEvents).toHaveLength(18);
    expect(calTaskEvents.every((e) => e.assignee === 'emp-qa' && e.status === 'completed')).toBe(true);
  });

  it('supports non-destructive removal from chart and unbounded 2027+ timeline navigation', () => {
    const clearedRecord = { ...tasks[0]!.record, ...buildTaskClearDatesPatch() };
    const updatedTasks = [{ ...tasks[0]!, record: clearedRecord }, tasks[1]!];
    const gantt = buildGanttModel({
      tasks: updatedTasks,
      sprints,
      projectId: 'p-tether',
      sprintId: 'sp-alpha',
      todayDay: '2026-12-09',
    });
    // Removed bar moves to undated without deleting task or altering Board status
    expect(gantt.bars.map((b) => b.taskId)).toEqual(['t-perf']);
    expect(gantt.undated.map((u) => u.taskId)).toEqual(['t-rope']);
    expect(gantt.undated[0]?.status).toBe('in_progress');

    // Timeline extends smoothly into 2027+ without clamping
    const future = jumpGanttRangeToDate('2027-08-01', 'month');
    const extended = extendGanttRange(future, 'right', 180, 'month');
    expect(extended.rangeEnd > '2028-12-31').toBe(true);
  });

  it('projects milestones and detects dependency violations and cycles consistently', () => {
    const withMilestone = [
      ...tasks,
      {
        id: 'm-gate',
        record: {
          title: 'Alpha gate',
          status: 'planned',
          projectId: 'p-tether',
          sprintId: 'sp-alpha',
          startAt: '2026-12-15T00:00:00.000Z',
          dueAt: '2026-12-15T23:59:59.999Z',
          isMilestone: true,
          dependsOn: ['t-perf'],
        },
      },
    ];
    const gantt = buildGanttModel({
      tasks: withMilestone,
      sprints,
      projectId: 'p-tether',
      sprintId: 'sp-alpha',
      todayDay: '2026-12-09',
    });
    const milestoneBar = gantt.bars.find((b) => b.taskId === 'm-gate');
    expect(milestoneBar?.isMilestone).toBe(true);
    expect(milestoneBar?.durationDays).toBe(1);
    expect(detectDependencyViolations(gantt.bars, gantt.edges)).toEqual([
      { fromTaskId: 't-rope', toTaskId: 't-perf' },
    ]);
    expect(canLinkDependency(gantt.edges, 'm-gate', 't-rope')).toEqual({
      ok: false,
      reason: 'cycle',
    });
  });
});
