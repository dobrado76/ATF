import { describe, expect, it } from 'vitest';
import { BUFFER_FREE_QUEUE_LIMIT } from '@mmg/domain/marketing/bufferRollingQueue';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const TICK_MS = 30_000;
const CHANNELS = 3;
const LIST_POSTS_PER_READ = CHANNELS;
const PAGES_PER_CHANNEL = 1;

type BudgetEvent =
  | { kind: 'listPosts'; pages: number }
  | { kind: 'createPost' }
  | { kind: 'getChannels'; organizations: number }
  | { kind: 'getAccount' }
  | { kind: 'getPost' };

function simulateThirtyDayBudget(input: {
  ticks: number;
  idle: boolean;
  weeklyApprovals: number;
  queueFullAfterFirst?: boolean;
}): { events: BudgetEvent[]; listPosts: number; total: number } {
  const events: BudgetEvent[] = [];
  let listPosts = 0;
  let pendingApprovals = 0;
  let lastSignature = '';
  let lastReadAt = -Infinity;
  let nextCheckAt: number | null = null;
  let remotesQueued = 0;

  const signature = () => (pendingApprovals > 0 ? `pending:${pendingApprovals}` : '');

  for (let tick = 0; tick < input.ticks; tick += 1) {
    const nowMs = tick * TICK_MS;
    if (!input.idle && input.weeklyApprovals > 0 && tick > 0 && tick % Math.floor((7 * 24 * 60 * 60 * 1000) / TICK_MS) === 0) {
      pendingApprovals += 1;
    }
    const current = signature();
    if (!current) continue;

    const signatureChanged = current !== lastSignature;
    const dueCheck = nextCheckAt != null && nowMs >= nextCheckAt;
    const needsRead = signatureChanged || lastReadAt < 0 || dueCheck;
    if (!needsRead) continue;

    for (let channel = 0; channel < CHANNELS; channel += 1) {
      for (let page = 0; page < PAGES_PER_CHANNEL; page += 1) {
        events.push({ kind: 'listPosts', pages: 1 });
        listPosts += 1;
      }
    }
    lastReadAt = nowMs;
    lastSignature = current;

    const queueHasRoom = remotesQueued < BUFFER_FREE_QUEUE_LIMIT;
    if (queueHasRoom) {
      events.push({ kind: 'createPost' });
      pendingApprovals = Math.max(0, pendingApprovals - 1);
      remotesQueued += 1;
      if (input.queueFullAfterFirst && remotesQueued >= BUFFER_FREE_QUEUE_LIMIT) {
        nextCheckAt = nowMs + 6 * 60 * 60 * 1000;
      } else {
        nextCheckAt = null;
      }
    } else {
      nextCheckAt = nowMs + 6 * 60 * 60 * 1000;
    }
  }

  const connectOnce: BudgetEvent[] = [
    { kind: 'getAccount', organizations: 1 },
    { kind: 'getChannels', organizations: 1 },
  ];

  return {
    events: [...connectOnce, ...events],
    listPosts,
    total: connectOnce.length + events.length,
  };
}

describe('Buffer Free 30-day request budget (simulation)', () => {
  it('uses zero automatic queue reads for thirty idle days at the tray tick rate', () => {
    const ticks = Math.floor(THIRTY_DAYS_MS / TICK_MS);
    const budget = simulateThirtyDayBudget({ ticks, idle: true, weeklyApprovals: 0 });
    expect(budget.listPosts).toBe(0);
    expect(budget.total).toBe(2);
  });

  it('stays within Buffer Free monthly allowance for one approval per week across three channels', () => {
    const ticks = Math.floor(THIRTY_DAYS_MS / TICK_MS);
    const budget = simulateThirtyDayBudget({ ticks, idle: false, weeklyApprovals: 1 });
    expect(budget.listPosts).toBeLessThanOrEqual(4 * LIST_POSTS_PER_READ * PAGES_PER_CHANNEL);
    expect(budget.total).toBeLessThanOrEqual(2 + 4 * (LIST_POSTS_PER_READ + 1));
    expect(budget.total).toBeLessThan(3_000);
  });

  it('does not grow queue reads linearly with idle tray time when the queue stays full', () => {
    const ticks = Math.floor(THIRTY_DAYS_MS / TICK_MS);
    const budget = simulateThirtyDayBudget({
      ticks,
      idle: false,
      weeklyApprovals: 1,
      queueFullAfterFirst: true,
    });
    expect(budget.listPosts).toBeLessThan(40);
    expect(budget.total).toBeLessThan(120);
  });
});
