import { describe, expect, it } from 'vitest';
import { lastSessionActivityLine } from './sessionLine.js';

describe('lastSessionActivityLine', () => {
  it('prefers the newest agent_activity detail for that employee', () => {
    const line = lastSessionActivityLine([
      {
        title: 'old',
        category: 'agent_activity',
        at: '2026-01-01T00:00:00.000Z',
        actorEmployeeId: 'e1',
        detail: JSON.stringify({ kind: 'file', source: 'copilot_cli', path: 'a.ts' }),
      },
      {
        title: 'noise',
        category: 'reply',
        at: '2026-01-01T00:01:00.000Z',
        actorEmployeeId: 'e1',
      },
      {
        title: 'cmd',
        category: 'agent_activity',
        at: '2026-01-01T00:02:00.000Z',
        actorEmployeeId: 'e1',
        detail: JSON.stringify({ kind: 'terminal', source: 'copilot_cli', command: 'npm test' }),
      },
    ], 'e1');
    expect(line).toBe('npm test');
  });

  it('falls back to a recent status line when no activity exists', () => {
    const line = lastSessionActivityLine([
      {
        title: 'Started “Fix phone” on branch eng/fix.',
        category: 'status',
        at: '2026-01-01T00:00:00.000Z',
        actorEmployeeId: 'e1',
      },
    ], 'e1');
    expect(line).toContain('Started');
  });

  it('ignores other employees', () => {
    expect(lastSessionActivityLine([
      {
        title: 'npm test',
        category: 'agent_activity',
        at: '2026-01-01T00:00:00.000Z',
        actorEmployeeId: 'other',
        detail: JSON.stringify({ kind: 'terminal', source: 'copilot_cli', command: 'npm test' }),
      },
    ], 'e1')).toBeNull();
  });
});
