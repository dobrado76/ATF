import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  phonePrimarySurfaces,
  phoneShowMoreSurfaces,
} from '@mmg/domain/libraryProfile';
import { BOARD_COLUMNS, groupTasksByBoardColumn } from '@mmg/domain/boards';

const root = path.dirname(fileURLToPath(import.meta.url));

function read(name: string): string {
  return readFileSync(path.join(root, name), 'utf8');
}

describe('Phone More drawer — Board + Gantt + compact footer + Show more', () => {
  it('drawer has Board + Gantt tiles and Work peer order in the shared catalog', () => {
    const frame = read('PhoneFrame.tsx');
    expect(frame).toContain('phonePrimarySurfaces');
    expect(frame).toContain('phone-more-tile-');
    expect(frame).toContain('/phone/boards');
    expect(frame).toContain('/phone/gantt');
    expect(frame).toContain('data-testid="phone-more-show-more"');
    expect(frame).toContain('data-testid="phone-more-extra-sections"');

    const primaryIds = phonePrimarySurfaces().map((t) => t.moduleId);
    expect(primaryIds.slice(0, 4)).toEqual(['sprints', 'boards', 'gantt', 'calendar']);
    expect(primaryIds).toContain('gantt');
    expect(primaryIds).toContain('boards');
  });

  it('Restart and Disconnect share one footer row', () => {
    const frame = read('PhoneFrame.tsx');
    const css = readFileSync(path.resolve(root, '../styles/app.css'), 'utf8');
    expect(frame).toContain('data-testid="phone-more-footer-actions"');
    expect(frame).toContain('data-testid="phone-more-restart-home"');
    expect(frame).toContain('data-testid="phone-more-disconnect"');
    expect(frame).toContain('phone-drawer-footer-actions');
    expect(frame).toContain('requestHomeBccRestart');
    expect(frame).not.toMatch(/phone-full-btn[\s\S]*Restart home BCC[\s\S]*phone-full-btn[\s\S]*Disconnect phone/);
    expect(css).toMatch(/\.phone-drawer-footer-actions\s*\{[^}]*grid-template-columns:\s*1fr 1fr/s);
    expect(css).toContain('.phone-drawer-action.is-danger');
  });

  it('Show more reveals extra sections from the shared catalog', () => {
    const frame = read('PhoneFrame.tsx');
    expect(frame).toContain('showMoreSections');
    expect(frame).toContain('phoneShowMoreSurfaces');
    const moreIds = phoneShowMoreSurfaces().map((t) => t.moduleId);
    expect(moreIds).toEqual(
      expect.arrayContaining([
        'daily-checks',
        'jobs',
        'review-board',
        'campaigns',
        'coverage',
        'metrics',
        'reports',
        'video-studio',
      ]),
    );
  });

  it('Board route renders columns from fixture tasks', () => {
    const boards = read('PhoneBoards.tsx');
    expect(boards).toContain('data-testid="phone-boards"');
    expect(boards).toContain('data-testid="phone-board-columns"');
    expect(boards).toContain('groupTasksByBoardColumn');
    expect(boards).toContain('BOARD_COLUMNS');
    expect(boards).toContain('tasks?.transition');

    const groups = groupTasksByBoardColumn(
      [
        { id: 't1', record: { status: 'inbox', title: 'A', projectId: 'p1' } },
        { id: 't2', record: { status: 'in_progress', title: 'B', projectId: 'p1' } },
        { id: 't3', record: { status: 'completed', title: 'C', projectId: 'p2' } },
      ],
      { projectId: 'p1' },
    );
    expect(BOARD_COLUMNS[0]).toBe('inbox');
    expect(groups.inbox.map((t) => t.id)).toEqual(['t1']);
    expect(groups.in_progress.map((t) => t.id)).toEqual(['t2']);
    expect(groups.completed).toEqual([]);
  });

  it('phone bridge exposes sprints and Board-related ops namespaces', () => {
    const bridge = read('phoneBridge.ts');
    expect(bridge).toContain('sprints:');
    expect(bridge).toContain('IPC.sprintsList');
    expect(bridge).toContain('dailyChecks:');
    expect(bridge).toContain('channelsOverview');
    const policy = read('phoneBridgePolicy.ts');
    expect(policy).toContain('IPC.dailyChecksSnapshot');
    expect(policy).toContain('IPC.jobsList');
    expect(policy).toContain('IPC.channelsOverview');
  });
});
