import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { SprintRecordDto, TaskRecordDto } from '../../shared/contracts';
import { GanttTimelineControls } from '../modules/gantt/GanttTimelineControls';
import { GANTT_MOBILE_LABEL_WIDTH } from '../modules/gantt/SharedGanttChart';
import {
  createInitialGanttTimelineState,
  ganttTimelineWindowReducer,
} from '../modules/gantt/useGanttTimelineWindow';
import { PhoneGantt, type PhoneGanttViewMode } from './PhoneGantt';

function makeTask(id: string, record: Record<string, unknown>): TaskRecordDto {
  return {
    id,
    path: `tasks/${id}.json`,
    revision: 'rev-1',
    record: {
      id,
      entityType: 'task',
      ...record,
    },
  };
}

function makeSprint(id: string, record: Record<string, unknown>): SprintRecordDto {
  return {
    id,
    path: `sprints/${id}.json`,
    revision: 'rev-1',
    record: {
      id,
      entityType: 'sprint',
      ...record,
    },
  };
}

const SAMPLE_SPRINTS: SprintRecordDto[] = [
  makeSprint('sp-alpha', {
    title: 'Alpha Sprint',
    status: 'active',
    projectId: 'p-tether',
    startAt: '2026-12-01',
    endAt: '2026-12-20',
  }),
  makeSprint('sp-past', {
    title: 'Past Sprint',
    status: 'completed',
    projectId: 'p-tether',
    startAt: '2026-06-01',
    endAt: '2026-06-14',
  }),
];

const SAMPLE_TASKS: TaskRecordDto[] = [
  makeTask('t-rope', {
    title: 'Rope physics pass',
    status: 'in_progress',
    projectId: 'p-tether',
    sprintId: 'sp-alpha',
    startAt: '2026-12-02',
    dueAt: '2026-12-10',
  }),
  makeTask('t-perf', {
    title: 'Performance budget',
    status: 'planned',
    projectId: 'p-tether',
    sprintId: 'sp-alpha',
    startAt: '2026-12-08',
    dueAt: '2026-12-16',
    dependsOn: ['t-rope'],
  }),
  makeTask('m-lock', {
    title: 'Alpha Lock',
    status: 'planned',
    projectId: 'p-tether',
    sprintId: 'sp-alpha',
    startAt: '2026-12-18',
    dueAt: '2026-12-18',
    isMilestone: true,
  }),
  makeTask('t-undated', {
    title: 'Unscheduled backlog item',
    status: 'backlog',
    projectId: 'p-tether',
    sprintId: 'sp-alpha',
  }),
];

function renderPhoneGantt(options?: {
  route?: string;
  viewMode?: PhoneGanttViewMode;
  tasks?: TaskRecordDto[];
  sprints?: SprintRecordDto[];
  todayDay?: string;
}) {
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: [options?.route ?? '/phone/gantt'] },
      createElement(PhoneGantt, {
        initialTasks: options?.tasks ?? SAMPLE_TASKS,
        initialSprints: options?.sprints ?? SAMPLE_SPRINTS,
        initialViewMode: options?.viewMode,
        todayDay: options?.todayDay ?? '2026-12-10',
      }),
    ),
  );
}

describe('PhoneGantt — Compact mobile layout & sticky rail', () => {
  it('renders compact 3-row header without redundant Gantt heading or kf-toolbar wrapper', () => {
    const html = renderPhoneGantt();

    expect(html).toContain('class="phone-screen phone-gantt" data-testid="phone-gantt"');
    expect(html).not.toContain('phone-page-head');
    expect(html).not.toContain('<h1>Gantt</h1>');
    expect(html).not.toContain('class="kf-toolbar"');

    // Row 1: Zoom segmented control + compact icon actions + Unscheduled count pill
    expect(html).toContain('data-testid="phone-gantt-toolbar"');
    expect(html).toContain('data-testid="phone-gantt-zoom-group"');
    expect(html).toContain('data-testid="gantt-add-task-btn"');
    expect(html).toContain('data-testid="gantt-unscheduled-toggle"');
    expect(html).toContain('data-testid="gantt-unscheduled-count">1</span>');
    expect(html).not.toContain('<span>Unscheduled (');
    expect(html).toContain('data-testid="gantt-toggle-deps"');
    expect(html).toContain('data-testid="phone-gantt-links-toggle"');

    // Row 2: Unboxed 2-col Project + Sprint filters
    expect(html).toContain('data-testid="phone-gantt-filters"');
    expect(html).toContain('data-testid="phone-gantt-project-filter"');
    expect(html).toContain('data-testid="phone-gantt-sprint-filter"');

    // Row 3: Single-line date nav + Timeline/List toggle
    expect(html).toContain('data-testid="phone-gantt-nav-row"');
    expect(html).toContain('data-testid="gantt-timeline-controls"');
    expect(html).toContain('data-testid="phone-gantt-view-toggle"');
    expect(html).toContain('data-testid="phone-gantt-view-timeline"');
    expect(html).toContain('data-testid="phone-gantt-view-list"');
  });

  it('renders single-row compact GanttTimelineControls without redundant Month/Year selects', () => {
    const compactHtml = renderToStaticMarkup(
      createElement(GanttTimelineControls, {
        anchorDay: '2026-12-10',
        todayDay: '2026-12-10',
        onStep: () => undefined,
        onJumpToday: () => undefined,
        onJumpToDate: () => undefined,
        compact: true,
      }),
    );
    expect(compactHtml).toContain('class="gantt-timeline-nav is-compact"');
    expect(compactHtml).toContain('data-testid="gantt-nav-prev"');
    expect(compactHtml).toContain('data-testid="gantt-nav-today"');
    expect(compactHtml).toContain('data-testid="gantt-nav-next"');
    expect(compactHtml).toContain('data-testid="gantt-jump-date"');
    expect(compactHtml).toContain('value="2026-12-10"');
    expect(compactHtml).not.toContain('data-testid="gantt-jump-month"');
    expect(compactHtml).not.toContain('data-testid="gantt-jump-year"');
  });

  it('uses a narrow sticky label rail (~115-125px) and flex viewport height in Timeline view', () => {
    expect(GANTT_MOBILE_LABEL_WIDTH).toBeGreaterThanOrEqual(110);
    expect(GANTT_MOBILE_LABEL_WIDTH).toBeLessThanOrEqual(125);

    const html = renderPhoneGantt({ viewMode: 'timeline' });
    expect(html).toContain('data-testid="gantt-chart"');
    expect(html).toContain('data-mobile="true"');
    expect(html).toContain(`data-label-width="${GANTT_MOBILE_LABEL_WIDTH}"`);
    expect(html).toContain('data-testid="gantt-bar-t-rope"');
    expect(html).toContain('data-testid="gantt-bar-t-perf"');
    expect(html).toContain('data-testid="gantt-today-line"');

    const css = fs.readFileSync(
      path.resolve(process.cwd(), 'apps/desktop/src/renderer/styles/app.css'),
      'utf8',
    );
    expect(css).toContain('.phone-main:has(.phone-gantt)');
    expect(css).toMatch(/\.phone-gantt \.gantt-scroll-viewport\s*\{[^}]*flex:\s*1 1 auto[^}]*touch-action:\s*pan-x pan-y/s);
    expect(css).toMatch(/\.gantt-timeline-nav\.is-compact\s*\{[^}]*flex-wrap:\s*nowrap/s);
    expect(css).toMatch(/\.gantt-label-col\s*\{[^}]*position:\s*sticky[^}]*left:\s*0/s);
  });

  it('renders portrait-native chronological Schedule cards grouped by sprint in List view', () => {
    const html = renderPhoneGantt({ viewMode: 'list' });

    expect(html).not.toContain('data-testid="gantt-chart"');
    expect(html).toContain('data-testid="phone-gantt-list"');
    expect(html).toContain('data-testid="phone-gantt-list-group-sp-alpha"');
    expect(html).toContain('Alpha Sprint');

    expect(html).toContain('data-testid="phone-gantt-list-card-t-rope"');
    expect(html).toContain('2026-12-02 → 2026-12-10 · 9d');
    expect(html).toContain('data-testid="phone-gantt-list-card-t-perf"');
    expect(html).toContain('data-testid="phone-gantt-list-deps-t-perf"');
    expect(html).toContain('←1');
    expect(html).toContain('data-testid="phone-gantt-list-card-m-lock"');
    expect(html).toContain('◆ 2026-12-18');
    expect(html).toContain('class="phone-gantt-list-bar-fill"');
  });

  it('preserves historical sprint banner when viewing a completed sprint', () => {
    const html = renderPhoneGantt({
      route: '/phone/gantt?sprintId=sp-past',
      tasks: [
        ...SAMPLE_TASKS,
        makeTask('t-past', {
          title: 'Archived work',
          status: 'completed',
          projectId: 'p-tether',
          sprintId: 'sp-past',
          createdAt: '2026-06-02T00:00:00.000Z',
          completedAt: '2026-06-08T12:00:00.000Z',
        }),
      ],
    });
    expect(html).toContain('data-testid="phone-gantt-historical-banner"');
    expect(html).toContain('data-testid="phone-gantt-return-active"');
    expect(html).toContain('Past Sprint');
  });

  it('keeps anchorDay and scrollToDay accurately synced across zoom changes and recenter', () => {
    let state = createInitialGanttTimelineState({
      todayDay: '2026-12-10',
      zoom: 'week',
    });
    expect(state.anchorDay).toBe('2026-12-10');
    expect(state.scrollToDay.day).toBe('2026-12-10');

    // Switching zoom to month and day must keep anchorDay locked and bump scrollToDay.seq
    const monthState = ganttTimelineWindowReducer(state, {
      type: 'zoom_change',
      zoom: 'month',
      historicalSprintId: null,
    });
    expect(monthState.anchorDay).toBe('2026-12-10');
    expect(monthState.scrollToDay.day).toBe('2026-12-10');
    expect(monthState.scrollToDay.seq).toBe(state.scrollToDay.seq + 1);
    expect(monthState.windowRange).not.toBeNull();
    expect(monthState.windowRange!.rangeStart <= '2026-12-10').toBe(true);
    expect(monthState.windowRange!.rangeEnd >= '2026-12-10').toBe(true);

    // Recenter after switching back from List to Timeline keeps exact anchor
    state = ganttTimelineWindowReducer(monthState, { type: 'visible_day', day: '2026-12-14' });
    const recentered = ganttTimelineWindowReducer(state, { type: 'recenter' });
    expect(recentered.anchorDay).toBe('2026-12-14');
    expect(recentered.scrollToDay.day).toBe('2026-12-14');
    expect(recentered.scrollToDay.seq).toBe(state.scrollToDay.seq + 1);
  });
});
