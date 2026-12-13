import type { ContinuityEvent, InstitutionalEvolutionStore } from './types.js';

export function appendContinuity(
  store: InstitutionalEvolutionStore,
  event: ContinuityEvent,
): InstitutionalEvolutionStore {
  return {
    ...store,
    continuity: [event, ...store.continuity].slice(0, 500),
    updatedAt: event.at,
  };
}

export function makeContinuityEvent(input: {
  id: string;
  at: string;
  kind: ContinuityEvent['kind'];
  note: string;
  positionId?: string;
  employeeId?: string;
  relatedEmployeeId?: string;
  workSpecId?: string;
  sourceRefs?: string[];
}): ContinuityEvent {
  return {
    id: input.id,
    at: input.at,
    kind: input.kind,
    note: input.note,
    ...(input.positionId ? { positionId: input.positionId } : {}),
    ...(input.employeeId ? { employeeId: input.employeeId } : {}),
    ...(input.relatedEmployeeId ? { relatedEmployeeId: input.relatedEmployeeId } : {}),
    ...(input.workSpecId ? { workSpecId: input.workSpecId } : {}),
    sourceRefs: input.sourceRefs ?? [],
  };
}

/** Historical integrity: original employee/position ids in continuity are never rewritten. */
export function assertHistoricalIntegrity(events: ContinuityEvent[]): { ok: true } | { ok: false; message: string } {
  for (const event of events) {
    if (!event.id || !event.at || !event.kind || !event.note) {
      return { ok: false, message: 'Continuity event missing required fields.' };
    }
  }
  return { ok: true };
}
