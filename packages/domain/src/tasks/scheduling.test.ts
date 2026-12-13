import { describe, expect, it } from 'vitest';
import { detectConflicts, flowAnalytics, tasksOnDay } from './scheduling.js';

describe('scheduling', () => {
  it('detects overlapping work blocks', () => {
    const conflicts = detectConflicts([
      {
        id: 'A',
        allDay: false,
        scheduledStart: '2026-01-01T09:00:00Z',
        scheduledEnd: '2026-01-01T11:00:00Z',
      },
      {
        id: 'B',
        allDay: false,
        scheduledStart: '2026-01-01T10:00:00Z',
        scheduledEnd: '2026-01-01T12:00:00Z',
      },
      {
        id: 'C',
        allDay: false,
        scheduledStart: '2026-01-01T13:00:00Z',
        scheduledEnd: '2026-01-01T14:00:00Z',
      },
    ]);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]!.a).toBe('A');
    expect(conflicts[0]!.b).toBe('B');
  });

  it('ignores all-day and legacy 09–17 calendar drops', () => {
    expect(
      detectConflicts([
        {
          id: 'A',
          allDay: true,
          scheduledStart: '2026-07-15T00:00:00.000Z',
          scheduledEnd: '2026-07-15T23:59:59.999Z',
        },
        {
          id: 'B',
          allDay: true,
          scheduledStart: '2026-07-15T00:00:00.000Z',
          scheduledEnd: '2026-07-15T23:59:59.999Z',
        },
        {
          id: 'C',
          scheduledStart: '2026-07-15T09:00:00.000Z',
          scheduledEnd: '2026-07-15T17:00:00.000Z',
        },
        {
          id: 'D',
          scheduledStart: '2026-07-15T09:00:00.000Z',
          scheduledEnd: '2026-07-15T17:00:00.000Z',
        },
      ]),
    ).toHaveLength(0);
  });

  it('only conflicts timed blocks for the same assignee when both set', () => {
    expect(
      detectConflicts([
        {
          id: 'A',
          allDay: false,
          assignee: 'dom',
          scheduledStart: '2026-07-15T10:00:00.000Z',
          scheduledEnd: '2026-07-15T11:00:00.000Z',
        },
        {
          id: 'B',
          allDay: false,
          assignee: 'other',
          scheduledStart: '2026-07-15T10:30:00.000Z',
          scheduledEnd: '2026-07-15T11:30:00.000Z',
        },
      ]),
    ).toHaveLength(0);
    expect(
      detectConflicts([
        {
          id: 'A',
          allDay: false,
          assignee: 'dom',
          scheduledStart: '2026-07-15T10:00:00.000Z',
          scheduledEnd: '2026-07-15T11:00:00.000Z',
        },
        {
          id: 'B',
          allDay: false,
          assignee: 'dom',
          scheduledStart: '2026-07-15T10:30:00.000Z',
          scheduledEnd: '2026-07-15T11:30:00.000Z',
        },
      ]),
    ).toHaveLength(1);
  });

  it('ignores non-overlapping and malformed blocks', () => {
    expect(
      detectConflicts([
        { id: 'A', scheduledStart: '2026-01-01T09:00:00Z', scheduledEnd: '2026-01-01T10:00:00Z' },
        { id: 'B', scheduledStart: 'nope', scheduledEnd: 'nope' },
      ]),
    ).toHaveLength(0);
  });

  it('computes throughput, cycle time, and WIP', () => {
    const recent = new Date().toISOString();
    const started = new Date(Date.now() - 2 * 86_400_000).toISOString();
    const result = flowAnalytics([
      { id: 'A', status: 'completed', startAt: started, completedAt: recent },
      { id: 'B', status: 'in_progress' },
      { id: 'C', status: 'blocked' },
    ]);
    expect(result.throughput).toBe(1);
    expect(result.avgCycleTimeDays).toBeGreaterThanOrEqual(1);
    expect(result.wipByStatus.in_progress).toBe(1);
    expect(result.wipByStatus.blocked).toBe(1);
  });

  it('separates due vs scheduled tasks on a day', () => {
    const day = tasksOnDay(
      [
        { id: 'A', dueAt: '2026-02-10T12:00:00Z' },
        { id: 'B', scheduledStart: '2026-02-10T09:00:00Z', scheduledEnd: '2026-02-10T17:00:00Z' },
      ],
      '2026-02-10',
    );
    expect(day.due.map((t) => t.id)).toEqual(['A']);
    expect(day.scheduled.map((t) => t.id)).toEqual(['B']);
  });
});
