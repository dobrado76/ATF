import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-pending-cto-'));

vi.mock('electron', () => ({
  app: { getPath: () => stateDir },
}));

const {
  clearAllPendingCtoTurns,
  clearPendingCtoTurn,
  clearPendingCtoTurnsForConversation,
  ctoTurnResumePrompt,
  getPendingCtoTurn,
  listPendingCtoTurns,
  ownerInstructionTurnSettled,
  writePendingCtoTurn,
} = await import('./pendingCtoTurns.js');

beforeEach(() => {
  process.env.MMG_WORKFORCE_STATE_DIR = stateDir;
  clearAllPendingCtoTurns();
});

afterEach(() => {
  clearAllPendingCtoTurns();
});

describe('pendingCtoTurns store', () => {
  it('round-trips a converse pending turn and filters by library root', () => {
    const pending = writePendingCtoTurn({
      kind: 'converse',
      conversationId: 'conv-1',
      employeeId: 'emp-cosner',
      message: 'The owner says:\nShip the resume fix',
      mode: 'agent',
      libraryRoot: 'F:/libs/ember',
      originatingPrompt: {
        text: 'Ship the resume fix',
        sentAt: '2026-12-05T01:00:00.000Z',
        employeeId: 'emp-cosner',
      },
    });

    expect(pending.turnId).toMatch(/^pct_/);
    expect(getPendingCtoTurn('conv-1')?.message).toContain('Ship the resume fix');
    expect(listPendingCtoTurns('F:/libs/ember')).toHaveLength(1);
    expect(listPendingCtoTurns('F:/libs/other')).toHaveLength(0);

    expect(clearPendingCtoTurn('conv-1', 'wrong-id')).toBe(false);
    expect(getPendingCtoTurn('conv-1')).toBeDefined();
    expect(clearPendingCtoTurn('conv-1', pending.turnId)).toBe(true);
    expect(getPendingCtoTurn('conv-1')).toBeUndefined();
  });

  it('conversation clear drops pending without needing turnId', () => {
    writePendingCtoTurn({
      kind: 'dispatch',
      conversationId: 'conv-2',
      employeeId: 'emp-cto',
      message: 'Plan the assignment',
      mode: 'ask',
      libraryRoot: 'F:/libs/ember',
      parentTaskId: 'task-1',
    });
    clearPendingCtoTurnsForConversation('conv-2');
    expect(getPendingCtoTurn('conv-2')).toBeUndefined();
  });

  it('exposes a stable continue prompt for resume', () => {
    expect(ctoTurnResumePrompt()).toMatch(/Business Control Centre restarted/i);
    expect(ctoTurnResumePrompt()).toMatch(/finish your reply/i);
  });

  it('re-attaches the original owner prompt so resume cannot void assignment work', () => {
    const prompt = ctoTurnResumePrompt('The owner says:\nShip the resume fix with Softeng');
    expect(prompt).toMatch(/Business Control Centre restarted/i);
    expect(prompt).toContain('The owner says:\nShip the resume fix with Softeng');
    expect(prompt).toMatch(/assignment fences/i);
  });

  it('treats owner instruction as unsettled until Cosner reply/blocker/cancel lands', () => {
    const instructionAt = '2026-12-09T01:00:00.000Z';
    const base = {
      employeeId: 'emp-cosner',
      conversationId: 'conv-1',
      instructionAt,
    };
    expect(ownerInstructionTurnSettled({
      ...base,
      events: [
        { category: 'instruction', title: 'Let’s do it', at: instructionAt, actorEmployeeId: 'emp-cosner', correlationId: 'conv-1' },
      ],
    })).toBe(false);
    expect(ownerInstructionTurnSettled({
      ...base,
      events: [
        { category: 'instruction', title: 'Let’s do it', at: instructionAt, actorEmployeeId: 'emp-cosner', correlationId: 'conv-1' },
        { category: 'reply', title: 'Handing Softeng the work.', at: '2026-12-09T01:01:00.000Z', actorEmployeeId: 'emp-cosner', correlationId: 'conv-1' },
      ],
    })).toBe(true);
  });
});
