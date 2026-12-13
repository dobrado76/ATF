import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';

export type ModelUsageConfidence = 'measured' | 'estimated' | 'unknown';

export type ModelUsageEvent = {
  id: string;
  recordedAt: string;
  employeeId?: string;
  taskId?: string;
  executionId?: string;
  decisionId?: string;
  providerId: string;
  modelId: string;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  /** Omit or null when price is unknown — never invent $0 for unknown pricing. */
  estimatedCostUsd?: number | null;
  confidence: ModelUsageConfidence;
  workKind?: string;
  runCount?: number;
};

export type ModelUsageBudgetPeriod = 'day' | 'week' | 'month';

export type ModelUsageBudgetScope = {
  /** When true, applies org-wide (still combinable with provider/model filters). */
  organization?: boolean;
  employeeId?: string;
  providerId?: string;
  modelId?: string;
};

export type ModelUsageBudget = {
  id: string;
  title: string;
  scope: ModelUsageBudgetScope;
  period: ModelUsageBudgetPeriod;
  limitUsd?: number;
  limitRuns?: number;
  limitTokens?: number;
  /** Soft warn threshold as fraction of limit (default 0.8). */
  softWarnRatio: number;
  /** When true, dispatch is blocked at 100% of the configured limit. */
  hardLimit: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ModelUsagePeriodTotal = {
  budgetId: string;
  periodKey: string;
  costUsd: number;
  runs: number;
  tokens: number;
  updatedAt: string;
};

export type ModelUsageBudgetsStore = {
  version: '1.0.0';
  budgets: ModelUsageBudget[];
  periodTotals: ModelUsagePeriodTotal[];
};

export type BudgetCheckResult =
  | { ok: true; warnings: string[] }
  | {
    ok: false;
    blocked: true;
    message: string;
    budgetId: string;
    warnings: string[];
  };

export function modelUsageDir(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'model-usage');
}

export function modelUsageEventsPath(libraryRoot: string): string {
  return path.join(modelUsageDir(libraryRoot), 'events.jsonl');
}

export function modelUsageBudgetsPath(libraryRoot: string): string {
  return path.join(modelUsageDir(libraryRoot), 'budgets.json');
}

export function emptyModelUsageBudgetsStore(): ModelUsageBudgetsStore {
  return { version: '1.0.0', budgets: [], periodTotals: [] };
}

export function readModelUsageBudgetsStore(libraryRoot: string): ModelUsageBudgetsStore {
  const file = modelUsageBudgetsPath(libraryRoot);
  if (!fs.existsSync(file)) return emptyModelUsageBudgetsStore();
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<ModelUsageBudgetsStore>;
    return {
      version: '1.0.0',
      budgets: Array.isArray(raw.budgets) ? raw.budgets : [],
      periodTotals: Array.isArray(raw.periodTotals) ? raw.periodTotals : [],
    };
  } catch {
    return emptyModelUsageBudgetsStore();
  }
}

export function writeModelUsageBudgetsStore(libraryRoot: string, store: ModelUsageBudgetsStore): ModelUsageBudgetsStore {
  const dir = modelUsageDir(libraryRoot);
  fs.mkdirSync(dir, { recursive: true });
  const trimmed: ModelUsageBudgetsStore = {
    version: '1.0.0',
    budgets: store.budgets,
    periodTotals: store.periodTotals.slice(0, 500),
  };
  writeAtomic(modelUsageBudgetsPath(libraryRoot), Buffer.from(`${JSON.stringify(trimmed, null, 2)}\n`, 'utf8'));
  return trimmed;
}

/** ISO week key YYYY-Www (UTC). */
export function periodKeyFor(dateIso: string, period: ModelUsageBudgetPeriod): string {
  const d = new Date(dateIso);
  if (Number.isNaN(d.getTime())) {
    return periodKeyFor(new Date().toISOString(), period);
  }
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  if (period === 'day') {
    return `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  if (period === 'month') {
    return `${y}-${String(m).padStart(2, '0')}`;
  }
  // ISO week
  const tmp = new Date(Date.UTC(y, m - 1, day));
  const dayNum = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((tmp.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${tmp.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export function eventMatchesBudgetScope(event: Pick<ModelUsageEvent, 'employeeId' | 'providerId' | 'modelId'>, scope: ModelUsageBudgetScope): boolean {
  if (scope.employeeId && scope.employeeId !== event.employeeId) return false;
  if (scope.providerId && scope.providerId !== event.providerId) return false;
  // Exact match on catalog or provider model id string stored on the event.
  if (scope.modelId && scope.modelId !== event.modelId) return false;
  return true;
}

function normalizeUsageEvent(input: Omit<ModelUsageEvent, 'id' | 'recordedAt'> & { id?: string; recordedAt?: string }): ModelUsageEvent {
  const confidence = input.confidence;
  let estimatedCostUsd = input.estimatedCostUsd;
  // Unknown price must never be stored as $0.
  if (confidence === 'unknown' && (estimatedCostUsd === 0 || estimatedCostUsd === undefined)) {
    estimatedCostUsd = null;
  }
  if (estimatedCostUsd === undefined) estimatedCostUsd = null;

  const promptTokens = input.promptTokens;
  const completionTokens = input.completionTokens;
  const totalTokens = input.totalTokens
    ?? ((typeof promptTokens === 'number' || typeof completionTokens === 'number')
      ? (promptTokens ?? 0) + (completionTokens ?? 0)
      : undefined);

  return {
    id: input.id ?? `usage-${Date.now().toString(36)}`,
    recordedAt: input.recordedAt ?? new Date().toISOString(),
    providerId: input.providerId,
    modelId: input.modelId,
    confidence,
    estimatedCostUsd,
    ...(input.employeeId ? { employeeId: input.employeeId } : {}),
    ...(input.taskId ? { taskId: input.taskId } : {}),
    ...(input.executionId ? { executionId: input.executionId } : {}),
    ...(input.decisionId ? { decisionId: input.decisionId } : {}),
    ...(typeof promptTokens === 'number' ? { promptTokens } : {}),
    ...(typeof completionTokens === 'number' ? { completionTokens } : {}),
    ...(typeof totalTokens === 'number' ? { totalTokens } : {}),
    ...(input.workKind ? { workKind: input.workKind } : {}),
    runCount: input.runCount ?? 1,
  };
}

export function appendModelUsageEvent(
  libraryRoot: string,
  raw: Omit<ModelUsageEvent, 'id' | 'recordedAt'> & { id?: string; recordedAt?: string },
): ModelUsageEvent {
  const event = normalizeUsageEvent(raw);
  const dir = modelUsageDir(libraryRoot);
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(modelUsageEventsPath(libraryRoot), `${JSON.stringify(event)}\n`, 'utf8');

  // Roll period totals for matching budgets.
  const store = readModelUsageBudgetsStore(libraryRoot);
  let changed = false;
  for (const budget of store.budgets) {
    if (!eventMatchesBudgetScope(event, budget.scope)) continue;
    const key = periodKeyFor(event.recordedAt, budget.period);
    const existing = store.periodTotals.find((row) => row.budgetId === budget.id && row.periodKey === key);
    const costAdd = typeof event.estimatedCostUsd === 'number' ? event.estimatedCostUsd : 0;
    const tokenAdd = event.totalTokens ?? 0;
    const runAdd = event.runCount ?? 1;
    if (existing) {
      existing.costUsd += costAdd;
      existing.runs += runAdd;
      existing.tokens += tokenAdd;
      existing.updatedAt = event.recordedAt;
    } else {
      store.periodTotals.unshift({
        budgetId: budget.id,
        periodKey: key,
        costUsd: costAdd,
        runs: runAdd,
        tokens: tokenAdd,
        updatedAt: event.recordedAt,
      });
    }
    changed = true;
  }
  if (changed) writeModelUsageBudgetsStore(libraryRoot, store);
  return event;
}

export function listModelUsageEvents(libraryRoot: string, opts?: { limit?: number }): ModelUsageEvent[] {
  const file = modelUsageEventsPath(libraryRoot);
  if (!fs.existsSync(file)) return [];
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean);
  const limit = opts?.limit ?? 200;
  const sliced = lines.slice(-limit);
  const events: ModelUsageEvent[] = [];
  for (const line of sliced.reverse()) {
    try {
      events.push(JSON.parse(line) as ModelUsageEvent);
    } catch {
      // skip corrupt lines
    }
  }
  return events;
}

export function upsertModelUsageBudget(
  libraryRoot: string,
  budget: Omit<ModelUsageBudget, 'createdAt' | 'updatedAt' | 'softWarnRatio'> & {
    softWarnRatio?: number;
    createdAt?: string;
    updatedAt?: string;
  },
): ModelUsageBudgetsStore {
  const store = readModelUsageBudgetsStore(libraryRoot);
  const now = new Date().toISOString();
  const next: ModelUsageBudget = {
    id: budget.id,
    title: budget.title,
    scope: budget.scope,
    period: budget.period,
    softWarnRatio: budget.softWarnRatio ?? 0.8,
    hardLimit: budget.hardLimit,
    createdAt: budget.createdAt ?? now,
    updatedAt: now,
    ...(budget.limitUsd !== undefined ? { limitUsd: budget.limitUsd } : {}),
    ...(budget.limitRuns !== undefined ? { limitRuns: budget.limitRuns } : {}),
    ...(budget.limitTokens !== undefined ? { limitTokens: budget.limitTokens } : {}),
  };
  const idx = store.budgets.findIndex((row) => row.id === next.id);
  if (idx >= 0) {
    next.createdAt = store.budgets[idx]!.createdAt;
    store.budgets[idx] = next;
  } else {
    store.budgets.push(next);
  }
  return writeModelUsageBudgetsStore(libraryRoot, store);
}

export function getPeriodTotal(
  store: ModelUsageBudgetsStore,
  budgetId: string,
  periodKey: string,
): ModelUsagePeriodTotal {
  return store.periodTotals.find((row) => row.budgetId === budgetId && row.periodKey === periodKey)
    ?? { budgetId, periodKey, costUsd: 0, runs: 0, tokens: 0, updatedAt: '' };
}

/**
 * Check whether a prospective dispatch would exceed owner budgets.
 * Soft warn at softWarnRatio (default 80%); hard-block at 100% when hardLimit.
 * Unknown cost under a hard USD cap → refuse (never treat unknown as $0).
 */
export function checkModelUsageBudget(input: {
  store: ModelUsageBudgetsStore;
  now?: string;
  employeeId?: string;
  providerId?: string;
  modelId?: string;
  /** Expected incremental cost for this dispatch; null = unknown. */
  expectedCostUsd?: number | null;
  expectedTokens?: number;
  expectedRuns?: number;
}): BudgetCheckResult {
  const now = input.now ?? new Date().toISOString();
  const warnings: string[] = [];
  const probe = {
    employeeId: input.employeeId,
    providerId: input.providerId ?? '',
    modelId: input.modelId ?? '',
  };
  const expectedRuns = input.expectedRuns ?? 1;
  const expectedTokens = input.expectedTokens ?? 0;

  for (const budget of input.store.budgets) {
    if (!eventMatchesBudgetScope(probe, budget.scope)) continue;
    const key = periodKeyFor(now, budget.period);
    const totals = getPeriodTotal(input.store, budget.id, key);

    if (budget.limitUsd !== undefined) {
      if (input.expectedCostUsd === null || input.expectedCostUsd === undefined) {
        if (budget.hardLimit) {
          return {
            ok: false,
            blocked: true,
            budgetId: budget.id,
            message: `Budget “${budget.title}” has a hard USD cap but this route’s cost is unknown (unknown is never treated as $0).`,
            warnings,
          };
        }
        warnings.push(`Budget “${budget.title}”: cost unknown under soft USD limit — proceeding with warning.`);
      } else {
        const next = totals.costUsd + input.expectedCostUsd;
        const ratio = budget.limitUsd > 0 ? next / budget.limitUsd : 1;
        if (budget.hardLimit && next > budget.limitUsd) {
          return {
            ok: false,
            blocked: true,
            budgetId: budget.id,
            message: `Hard budget “${budget.title}” would be exceeded ($${next.toFixed(4)} / $${budget.limitUsd.toFixed(4)} ${budget.period}).`,
            warnings,
          };
        }
        if (ratio >= budget.softWarnRatio) {
          warnings.push(`Soft budget “${budget.title}” at ${Math.round(ratio * 100)}% of $${budget.limitUsd.toFixed(2)} ${budget.period} limit.`);
        }
      }
    }

    if (budget.limitRuns !== undefined) {
      const next = totals.runs + expectedRuns;
      const ratio = budget.limitRuns > 0 ? next / budget.limitRuns : 1;
      if (budget.hardLimit && next > budget.limitRuns) {
        return {
          ok: false,
          blocked: true,
          budgetId: budget.id,
          message: `Hard run budget “${budget.title}” would be exceeded (${next} / ${budget.limitRuns} ${budget.period}).`,
          warnings,
        };
      }
      if (ratio >= budget.softWarnRatio) {
        warnings.push(`Soft run budget “${budget.title}” at ${Math.round(ratio * 100)}% of ${budget.limitRuns} ${budget.period} runs.`);
      }
    }

    if (budget.limitTokens !== undefined && expectedTokens > 0) {
      const next = totals.tokens + expectedTokens;
      const ratio = budget.limitTokens > 0 ? next / budget.limitTokens : 1;
      if (budget.hardLimit && next > budget.limitTokens) {
        return {
          ok: false,
          blocked: true,
          budgetId: budget.id,
          message: `Hard token budget “${budget.title}” would be exceeded (${next} / ${budget.limitTokens} ${budget.period}).`,
          warnings,
        };
      }
      if (ratio >= budget.softWarnRatio) {
        warnings.push(`Soft token budget “${budget.title}” at ${Math.round(ratio * 100)}% of ${budget.limitTokens} ${budget.period} tokens.`);
      }
    }
  }

  return { ok: true, warnings };
}

export type UsageOverviewCard = {
  key: string;
  title: string;
  scopeLabel: string;
  period: ModelUsageBudgetPeriod;
  periodKey: string;
  costUsd: number;
  runs: number;
  tokens: number;
  limitUsd?: number;
  limitRuns?: number;
  limitTokens?: number;
  hardLimit: boolean;
  usedRatio: number | null;
  remainingUsd?: number | null;
  remainingRuns?: number | null;
};

export function buildUsageOverviewCards(input: {
  store: ModelUsageBudgetsStore;
  now?: string;
}): UsageOverviewCard[] {
  const now = input.now ?? new Date().toISOString();
  return input.store.budgets.map((budget) => {
    const periodKey = periodKeyFor(now, budget.period);
    const totals = getPeriodTotal(input.store, budget.id, periodKey);
    const parts: string[] = [];
    if (budget.scope.organization) parts.push('org');
    if (budget.scope.employeeId) parts.push(`employee:${budget.scope.employeeId}`);
    if (budget.scope.providerId) parts.push(`provider:${budget.scope.providerId}`);
    if (budget.scope.modelId) parts.push(`model:${budget.scope.modelId}`);
    const scopeLabel = parts.length ? parts.join(' · ') : 'unscoped';

    let usedRatio: number | null = null;
    if (budget.limitUsd !== undefined && budget.limitUsd > 0) {
      usedRatio = totals.costUsd / budget.limitUsd;
    } else if (budget.limitRuns !== undefined && budget.limitRuns > 0) {
      usedRatio = totals.runs / budget.limitRuns;
    } else if (budget.limitTokens !== undefined && budget.limitTokens > 0) {
      usedRatio = totals.tokens / budget.limitTokens;
    }

    return {
      key: budget.id,
      title: budget.title,
      scopeLabel,
      period: budget.period,
      periodKey,
      costUsd: totals.costUsd,
      runs: totals.runs,
      tokens: totals.tokens,
      hardLimit: budget.hardLimit,
      usedRatio,
      ...(budget.limitUsd !== undefined
        ? { limitUsd: budget.limitUsd, remainingUsd: Math.max(0, budget.limitUsd - totals.costUsd) }
        : {}),
      ...(budget.limitRuns !== undefined
        ? { limitRuns: budget.limitRuns, remainingRuns: Math.max(0, budget.limitRuns - totals.runs) }
        : {}),
      ...(budget.limitTokens !== undefined ? { limitTokens: budget.limitTokens } : {}),
    };
  });
}
