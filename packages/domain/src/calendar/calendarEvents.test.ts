import { describe, expect, it } from 'vitest';
import {
  CALENDAR_EVENT_KINDS,
  buildCalendarEvents,
  calendarBarsForWeek,
  calendarTimestampOnDay,
  filterCalendarEvents,
  queryCalendarEvents,
  taskCalendarRange,
} from './calendarEvents.js';

describe('shared calendar event projection', () => {
  it('preserves the existing Task Start-to-Due range precedence', () => {
    expect(
      taskCalendarRange({
        scheduledStart: '2026-09-15T09:00:00.000Z',
        scheduledEnd: '2026-09-16T17:00:00.000Z',
        dueAt: '2026-09-18T23:59:59.999Z',
      }),
    ).toEqual({ startDay: '2026-09-15', endDay: '2026-09-18' });
    expect(taskCalendarRange({ dueAt: '2026-09-20' })).toEqual({
      startDay: '2026-09-20',
      endDay: '2026-09-20',
    });
    expect(taskCalendarRange({ status: 'completed', completedAt: '2026-06-12T15:00:00.000Z' })).toEqual({
      startDay: '2026-06-12',
      endDay: '2026-06-12',
    });
  });

  it('projects historical completed tasks with assignee and status for calendar audit', () => {
    const events = buildCalendarEvents({
      tasks: [
        {
          id: 'task-hist-1',
          record: {
            title: 'June audit sign-off',
            status: 'completed',
            assignee: 'emp-qa',
            completedAt: '2026-06-12T17:00:00.000Z',
          },
        },
        {
          id: 'task-hist-2',
          record: {
            title: 'Delegated delivery',
            status: 'completed',
            assignment: { assigneeEmployeeId: 'emp-producer' },
            dueAt: '2026-06-14T12:00:00.000Z',
          },
        },
      ],
    });
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      entityId: 'task-hist-1',
      startDay: '2026-06-12',
      endDay: '2026-06-12',
      status: 'completed',
      assignee: 'emp-qa',
    });
    expect(events[1]).toMatchObject({
      entityId: 'task-hist-2',
      startDay: '2026-06-14',
      status: 'completed',
      assignee: 'emp-producer',
    });
  });

  it('projects Tasks, Campaign ranges, Promotion schedules, publication events, and sprint windows', () => {
    const events = buildCalendarEvents({
      tasks: [
        {
          id: 'task-1',
          record: {
            title: 'Prepare copy',
            projectId: 'project-1',
            dueAt: '2026-09-18',
          },
        },
      ],
      campaigns: [
        {
          id: 'campaign-1',
          title: 'Launch',
          projectId: 'project-1',
          startsAt: '2026-09-15',
          endsAt: '2026-09-30',
        },
      ],
      promotions: [
        {
          id: 'promotion-1',
          title: 'Launch post',
          campaignId: 'campaign-1',
          scheduledAt: '2026-09-18T09:30:00.000Z',
          publishedAt: '2026-09-19T09:32:00.000Z',
        },
      ],
      sprints: [
        {
          id: 'sprint-1',
          title: 'Sprint 14',
          projectId: 'project-1',
          startAt: '2026-09-15',
          endAt: '2026-09-28',
          status: 'active',
        },
      ],
    });

    expect(events.map((event) => event.kind)).toEqual(CALENDAR_EVENT_KINDS);
    expect(events.find((event) => event.kind === 'campaign_range')).toMatchObject({
      startDay: '2026-09-15',
      endDay: '2026-09-30',
    });
    expect(events.find((event) => event.kind === 'promotion_schedule')).toMatchObject({
      startDay: '2026-09-18',
      reschedule: 'promotion_schedule',
    });
  });

  it('filters a Studio calendar through the Campaign and its linked Project', () => {
    const events = buildCalendarEvents({
      tasks: [
        { id: 'linked-task', record: { projectId: 'project-1', dueAt: '2026-09-18' } },
        { id: 'other-task', record: { projectId: 'project-2', dueAt: '2026-09-18' } },
      ],
      campaigns: [
        { id: 'campaign-1', projectId: 'project-1', startsAt: '2026-09-01' },
        { id: 'campaign-2', projectId: 'project-2', startsAt: '2026-09-01' },
      ],
      promotions: [
        { id: 'linked-post', campaignId: 'campaign-1', scheduledAt: '2026-09-18T09:00:00Z' },
        { id: 'other-post', campaignId: 'campaign-2', scheduledAt: '2026-09-18T09:00:00Z' },
      ],
    });

    expect(
      filterCalendarEvents(events, CALENDAR_EVENT_KINDS, {
        campaignId: 'campaign-1',
        projectId: 'project-1',
      }).map((event) => event.entityId),
    ).toEqual(['linked-task', 'campaign-1', 'linked-post']);
  });

  it('packs overlapping mixed event ranges into separate lanes and clips week edges', () => {
    const events = buildCalendarEvents({
      campaigns: [
        {
          id: 'campaign-1',
          title: 'Campaign',
          startsAt: '2026-09-01',
          endsAt: '2026-09-30',
        },
      ],
      promotions: [
        {
          id: 'promotion-1',
          title: 'Post',
          scheduledAt: '2026-09-16T10:00:00Z',
        },
      ],
    });
    const bars = calendarBarsForWeek(
      [
        '2026-09-13',
        '2026-09-14',
        '2026-09-15',
        '2026-09-16',
        '2026-09-17',
        '2026-09-18',
        '2026-09-19',
      ],
      events,
    );

    expect(bars.filter((bar) => bar.event.kind === 'campaign_range')).toHaveLength(7);
    expect(bars.find((bar) => bar.event.kind === 'promotion_schedule')).toMatchObject({
      col: 3,
      lane: 1,
      isStart: true,
      isEnd: true,
    });
  });

  it('moves a schedule to a new day without changing its time or offset', () => {
    expect(calendarTimestampOnDay('2026-09-18T09:30:00+10:00', '2026-09-22')).toBe(
      '2026-09-22T09:30:00+10:00',
    );
    expect(calendarTimestampOnDay(undefined, '2026-09-22')).toBe(
      '2026-09-22T09:00:00.000Z',
    );
  });
});

describe('queryCalendarEvents', () => {
  const sampleEvents = buildCalendarEvents({
    tasks: [
      {
        id: 'task-all-day',
        record: {
          title: 'Board deck deadline',
          dueAt: '2026-12-07',
          status: 'todo',
          notes: 'Finalize Q4 metrics slide',
        },
      },
      {
        id: 'task-timed-morning',
        record: {
          title: 'Architecture sync',
          scheduledStart: '2026-12-07T09:00:00.000Z',
          scheduledEnd: '2026-12-07T10:00:00.000Z',
          allDay: false,
          status: 'in_progress',
        },
      },
      {
        id: 'task-timed-afternoon',
        record: {
          title: 'Release rehearsal',
          scheduledStart: '2026-12-07T15:00:00.000Z',
          scheduledEnd: '2026-12-07T16:30:00.000Z',
          allDay: false,
          status: 'todo',
        },
      },
      {
        id: 'task-later-week',
        record: {
          title: 'Friday retrospective',
          scheduledStart: '2026-12-11T14:00:00.000Z',
          scheduledEnd: '2026-12-11T15:00:00.000Z',
          allDay: false,
          status: 'todo',
        },
      },
    ],
    campaigns: [
      {
        id: 'camp-dec',
        title: 'December Launch Campaign',
        status: 'active',
        startsAt: '2026-12-06',
        endsAt: '2026-12-10',
      },
    ],
    promotions: [
      {
        id: 'promo-1',
        title: 'LinkedIn teaser post',
        status: 'scheduled',
        channel: 'linkedin',
        scheduledAt: '2026-12-08T11:30:00.000Z',
      },
    ],
  });

  it('filters by single-day date and sorts all-day before timed chronologically', () => {
    const res = queryCalendarEvents(sampleEvents, { date: '2026-12-07' });
    expect(res.totalMatches).toBe(4);
    expect(res.truncated).toBe(false);
    expect(res.range).toEqual({ from: '2026-12-07', to: '2026-12-07' });
    expect(res.items.map((item) => item.id)).toEqual([
      'campaign_range:camp-dec',
      'task:task-all-day',
      'task:task-timed-morning',
      'task:task-timed-afternoon',
    ]);
    expect(res.items[1]).toMatchObject({
      allDay: true,
      notes: 'Finalize Q4 metrics slide',
    });
    expect(res.items[2]).toMatchObject({
      allDay: false,
      start: '2026-12-07T09:00:00.000Z',
      end: '2026-12-07T10:00:00.000Z',
    });
  });

  it('filters by multi-day [from, to] range and respects ISO timestamp bounds for timed events', () => {
    const week = queryCalendarEvents(sampleEvents, { from: '2026-12-07', to: '2026-12-11' });
    expect(week.totalMatches).toBe(6);
    expect(week.items.map((item) => item.id)).toContain('promotion_schedule:promo-1');
    expect(week.items.map((item) => item.id)).toContain('task:task-later-week');

    const morningOnly = queryCalendarEvents(sampleEvents, {
      from: '2026-12-07T08:00:00.000Z',
      to: '2026-12-07T12:00:00.000Z',
    });
    expect(morningOnly.items.map((item) => item.id)).toContain('task:task-timed-morning');
    expect(morningOnly.items.map((item) => item.id)).not.toContain('task:task-timed-afternoon');
    expect(morningOnly.items.map((item) => item.id)).toContain('task:task-all-day');
  });

  it('filters by case-insensitive keyword query and caps results by limit', () => {
    const byKeyword = queryCalendarEvents(sampleEvents, { query: 'linkedin' });
    expect(byKeyword.totalMatches).toBe(1);
    expect(byKeyword.items[0]?.id).toBe('promotion_schedule:promo-1');

    const capped = queryCalendarEvents(sampleEvents, { from: '2026-12-07', to: '2026-12-11', limit: 2 });
    expect(capped.totalMatches).toBe(6);
    expect(capped.returned).toBe(2);
    expect(capped.truncated).toBe(true);
  });

  it('returns an empty list for days with nothing scheduled or malformed date input, and normalizes reversed same-day ISO timestamps', () => {
    const empty = queryCalendarEvents(sampleEvents, { date: '2026-12-25' });
    expect(empty.totalMatches).toBe(0);
    expect(empty.returned).toBe(0);
    expect(empty.truncated).toBe(false);
    expect(empty.items).toEqual([]);

    const malformed = queryCalendarEvents(sampleEvents, { date: 'tomorrow' });
    expect(malformed.totalMatches).toBe(0);
    expect(malformed.items).toEqual([]);

    const reversedSameDay = queryCalendarEvents(sampleEvents, {
      from: '2026-12-07T12:00:00.000Z',
      to: '2026-12-07T08:00:00.000Z',
    });
    expect(reversedSameDay.items.map((item) => item.id)).toContain('task:task-timed-morning');
    expect(reversedSameDay.items.map((item) => item.id)).not.toContain('task:task-timed-afternoon');
  });
});
