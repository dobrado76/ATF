import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  mapWorkDesktopRouteToPhone,
  phoneBoardDeepLink,
  phoneCalendarDeepLink,
  phoneTaskDeepLink,
} from './phoneWorkDeepLinks';

const root = path.dirname(fileURLToPath(import.meta.url));

describe('phoneWorkDeepLinks', () => {
  it('preserves task id for Phone Tasks detail', () => {
    expect(phoneTaskDeepLink('t-perf')).toBe('/phone/tasks?taskId=t-perf');
    expect(mapWorkDesktopRouteToPhone('/tasks/t-perf')).toBe('/phone/tasks?taskId=t-perf');
  });

  it('preserves calendar day and sprint filters', () => {
    expect(
      phoneCalendarDeepLink({ day: '2026-12-10', sprintId: 'sp-alpha', projectId: 'p-tether' }),
    ).toBe('/phone/calendar?date=2026-12-10&sprintId=sp-alpha&projectId=p-tether');
    expect(mapWorkDesktopRouteToPhone('/calendar?date=2026-12-10&sprintId=sp-alpha')).toBe(
      '/phone/calendar?date=2026-12-10&sprintId=sp-alpha',
    );
  });

  it('maps Board filters onto Phone Board', () => {
    expect(phoneBoardDeepLink({ projectId: 'p-tether', sprintId: 'sp-alpha' })).toBe(
      '/phone/boards?projectId=p-tether&sprintId=sp-alpha',
    );
    expect(mapWorkDesktopRouteToPhone('/boards?projectId=p-tether&sprintId=sp-alpha')).toBe(
      '/phone/boards?projectId=p-tether&sprintId=sp-alpha',
    );
  });
});

describe('Phone Gantt / Tasks / Calendar deep-link wiring', () => {
  it('PhoneGantt navigates with taskId and phone calendar helpers', () => {
    const source = readFileSync(path.join(root, 'PhoneGantt.tsx'), 'utf8');
    expect(source).toContain('phoneTaskDeepLink');
    expect(source).toContain('phoneCalendarDeepLink');
    expect(source).not.toMatch(/navigate\(`\/phone\/tasks`\)/);
    expect(source).not.toContain(".replace('/calendar', '/phone/calendar')");
  });

  it('PhoneTasks consumes taskId search param', () => {
    const source = readFileSync(path.join(root, 'PhoneTasks.tsx'), 'utf8');
    expect(source).toContain("searchParams.get('taskId')");
    expect(source).toContain('syncTaskIdParam');
    expect(source).toContain('closeDetail');
  });

  it('PhoneCalendar consumes date and sprintId search params', () => {
    const source = readFileSync(path.join(root, 'PhoneBlogsCalendarSearch.tsx'), 'utf8');
    expect(source).toContain("searchParams.get('date')");
    expect(source).toContain("searchParams.get('sprintId')");
    expect(source).toContain('phone-calendar-day-section');
    expect(source).toContain('phone-calendar-focus-date');
    expect(source).toContain('phone-calendar-sprint-filter');
  });
});
