import { describe, expect, it } from 'vitest';
import {
  assertSprintActivate,
  canAssignTaskToSprint,
  mapSprintToMilestoneInput,
  sprintCommitment,
  sprintProjectScope,
} from './lifecycle.js';

describe('sprintProjectScope', () => {
  it('treats missing/blank as library-wide null', () => {
    expect(sprintProjectScope(undefined)).toBeNull();
    expect(sprintProjectScope(null)).toBeNull();
    expect(sprintProjectScope('')).toBeNull();
    expect(sprintProjectScope('  ')).toBeNull();
    expect(sprintProjectScope('MMG-PROJECT-1')).toBe('MMG-PROJECT-1');
  });
});

describe('assertSprintActivate', () => {
  it('allows activate when no other active sprint shares the scope', () => {
    expect(
      assertSprintActivate(
        [{ id: 'sp-other', status: 'active', projectId: 'p-2', title: 'Other' }],
        { id: 'sp-1', status: 'planned', projectId: 'p-1' },
      ),
    ).toEqual({ ok: true });
  });

  it('blocks activate when another active sprint shares project scope', () => {
    const result = assertSprintActivate(
      [{ id: 'sp-live', status: 'active', projectId: 'p-1', title: 'Live Sprint' }],
      { id: 'sp-1', status: 'planned', projectId: 'p-1' },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/Live Sprint/);
  });

  it('blocks activating a completed sprint', () => {
    const result = assertSprintActivate([], { id: 'sp-1', status: 'completed' });
    expect(result.ok).toBe(false);
  });
});

describe('canAssignTaskToSprint', () => {
  it('allows planned and active only', () => {
    expect(canAssignTaskToSprint({ status: 'planned' }).ok).toBe(true);
    expect(canAssignTaskToSprint({ status: 'active' }).ok).toBe(true);
    expect(canAssignTaskToSprint({ status: 'completed' }).ok).toBe(false);
    expect(canAssignTaskToSprint({ status: 'archived' }).ok).toBe(false);
  });
});

describe('sprintCommitment', () => {
  it('sums task count and estimate hours', () => {
    expect(
      sprintCommitment([
        { id: 't1', estimateHours: 4 },
        { id: 't2', estimateHours: 2.5 },
        { id: 't3' },
      ]),
    ).toEqual({ taskCount: 3, estimateHours: 6.5 });
  });
});

describe('mapSprintToMilestoneInput', () => {
  it('maps completed sprint fields for Work Log', () => {
    expect(
      mapSprintToMilestoneInput({
        id: 'sp-1',
        title: 'Alpha Sprint',
        projectId: 'p-1',
        status: 'completed',
        completedAt: '2026-03-10T12:00:00.000Z',
        goal: 'Ship vertical slice',
      }),
    ).toEqual({
      id: 'sp-1',
      title: 'Alpha Sprint',
      projectId: 'p-1',
      status: 'completed',
      completedAt: '2026-03-10T12:00:00.000Z',
      summary: 'Ship vertical slice',
    });
  });
});
