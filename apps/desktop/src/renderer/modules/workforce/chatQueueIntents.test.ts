import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { pendingIntentsForQueue, type QueueIntent } from './chatQueueIntents';

function intent(partial: Partial<QueueIntent> & Pick<QueueIntent, 'id' | 'state' | 'sortOrder' | 'text'>): QueueIntent {
  return {
    employeeId: 'emp-eng',
    kind: 'follow_up',
    ...partial,
  };
}

describe('chatQueueIntents', () => {
  it('lists only pending intents for the employee, sorted by sortOrder', () => {
    const rows = [
      intent({ id: 'd1', state: 'delivered', sortOrder: 1, text: 'Already answered Phone mic question', providerReceivedAt: '2026-03-05T12:00:00.000Z' }),
      intent({ id: 'p2', state: 'pending', sortOrder: 3, text: 'Second pending' }),
      intent({ id: 'p1', state: 'pending', sortOrder: 2, text: 'First pending' }),
      intent({ id: 'w1', state: 'withdrawn', sortOrder: 0, text: 'Withdrawn' }),
      intent({ id: 'other', employeeId: 'emp-other', state: 'pending', sortOrder: 1, text: 'Other desk' }),
    ];
    expect(pendingIntentsForQueue(rows, 'emp-eng').map((row) => row.id)).toEqual(['p1', 'p2']);
  });

  it('returns empty when only delivered follow-ups remain (Queue must hide)', () => {
    const rows = [
      intent({ id: 'd1', state: 'delivered', sortOrder: 1, text: 'Owner answer about Phone Jarvis mic' }),
    ];
    expect(pendingIntentsForQueue(rows, 'emp-eng')).toEqual([]);
  });

  it('wires AgentWorkbench Queue to pending-only (no settled / delivered history under Queue)', () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const workbench = readFileSync(path.join(dir, 'AgentWorkbench.tsx'), 'utf8');
    expect(workbench).toMatch(/pendingIntentsForQueue/);
    expect(workbench).toMatch(/pending\.length \? \(/);
    expect(workbench).toMatch(/data-testid="workforce-chat-queue"/);
    expect(workbench).not.toMatch(/settled\.slice/);
    expect(workbench).not.toMatch(/agent-settled/);
    expect(workbench).not.toMatch(/const settled =/);
  });
});
