import { createHash } from 'node:crypto';
import type { StrategicTwin, TwinWorkItem } from './types.js';

export function twinFingerprint(twin: Pick<StrategicTwin, 'items' | 'employees' | 'budgetUsd' | 'horizonWeeks'>): string {
  const payload = JSON.stringify({
    items: twin.items.map((item) => ({
      id: item.id,
      dependsOn: item.dependsOn,
      effort: item.effortHours.value,
      cost: item.costUsd.value,
      assignee: item.assigneeEmployeeId ?? null,
    })),
    employees: twin.employees.map((item) => ({
      id: item.employeeId,
      available: item.availableHours.value,
    })),
    budget: twin.budgetUsd.value,
    horizon: twin.horizonWeeks.value,
  });
  return createHash('sha256').update(payload).digest('hex').slice(0, 24);
}

export function sourceFingerprint(parts: readonly string[]): string {
  return createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 24);
}

export function cloneItems(items: readonly TwinWorkItem[]): TwinWorkItem[] {
  return items.map((item) => ({
    ...item,
    dependsOn: [...item.dependsOn],
    objectiveIds: [...item.objectiveIds],
    constraints: [...item.constraints],
    effortHours: { ...item.effortHours },
    costUsd: { ...item.costUsd },
    ...(item.earliestStartHour ? { earliestStartHour: { ...item.earliestStartHour } } : {}),
  }));
}
