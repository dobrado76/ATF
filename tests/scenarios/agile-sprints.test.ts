import { describe, expect, it } from 'vitest';
import {
  assertSprintActivate,
  canAssignTaskToSprint,
  mapSprintToMilestoneInput,
  sprintCommitment,
} from '@mmg/domain';
import { buildCalendarEvents } from '@mmg/domain/calendar';
import { collectProjectMilestones } from '@mmg/domain/workforce/workLogMilestones';

/**
 * Cross-system path (deterministic, no paid inference):
 * create/activate invariants → task membership → calendar window → Work Log milestone.
 */
describe('agile sprints cross-system path', () => {
  it('enforces one active sprint per project scope and allows backlog membership', () => {
    const planned = {
      id: 'sp-new',
      title: 'Alpha run-in',
      status: 'planned',
      projectId: 'p-tether',
    };
    expect(
      assertSprintActivate(
        [{ id: 'sp-live', title: 'Live', status: 'active', projectId: 'p-tether' }],
        planned,
      ).ok,
    ).toBe(false);
    expect(assertSprintActivate([], planned).ok).toBe(true);
    expect(canAssignTaskToSprint({ ...planned, status: 'active' }).ok).toBe(true);
    expect(canAssignTaskToSprint({ ...planned, status: 'completed' }).ok).toBe(false);
  });

  it('projects sprint windows on the calendar and commitment from member tasks', () => {
    const events = buildCalendarEvents({
      sprints: [
        {
          id: 'sp-1',
          title: 'Alpha run-in',
          status: 'active',
          projectId: 'p-tether',
          startAt: '2026-12-01T00:00:00.000Z',
          endAt: '2026-12-14T17:00:00.000Z',
        },
      ],
      tasks: [
        {
          id: 't-1',
          record: {
            title: 'Rope budget',
            sprintId: 'sp-1',
            dueAt: '2026-12-10',
            estimateHours: 8,
          },
        },
      ],
    });
    expect(events.some((event) => event.kind === 'sprint_range' && event.entityId === 'sp-1')).toBe(true);
    expect(events.some((event) => event.kind === 'task' && event.sprintId === 'sp-1')).toBe(true);
    expect(sprintCommitment([{ id: 't-1', estimateHours: 8 }, { id: 't-2', estimateHours: 4 }])).toEqual({
      taskCount: 2,
      estimateHours: 12,
    });
  });

  it('emits Work Log Projects & Sprints milestones from completed sprint records', () => {
    const mapped = mapSprintToMilestoneInput({
      id: 'sp-m3',
      title: 'M3 Polish Sprint',
      projectId: 'p-vs',
      status: 'completed',
      completedAt: '2026-07-15T16:00:00.000Z',
      summary: 'Slice accepted',
    });
    const milestones = collectProjectMilestones({
      projects: [],
      sprints: [mapped, { id: 'sp-open', title: 'Open', status: 'active', updatedAt: '2026-12-01T00:00:00.000Z' }],
    });
    expect(milestones.map((item) => item.title)).toEqual(['Sprint milestone completed: M3 Polish Sprint']);
    expect(milestones[0]?.entityRef).toBe('sp-m3');
  });
});
