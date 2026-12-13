/** Cosner / workforce tools — preparation and inspection only; no accept/publish. */

export const DELIVERABLE_READ_TOOLS = [
  'listDeliverables',
  'getDeliverable',
  'listActivityJournal',
  'getAccomplishmentSummary',
] as const;

export const DELIVERABLE_TOOL_NAMES = [...DELIVERABLE_READ_TOOLS] as const;

export const DELIVERABLE_TOOL_GUIDANCE = [
  'Organisational Deliverables tools (read-only): listDeliverables, getDeliverable, listActivityJournal, getAccomplishmentSummary.',
  'Activity (task done) ≠ Result (criteria verified) ≠ Accomplishment (accepted). Never claim acceptance from chat or step completion.',
  'Acceptance and reject remain human/UI or authorised policy actions — these tools do not accept, publish, or deploy.',
].join(' ');

export type DeliverableToolView = {
  listDeliverables?: (input?: { lifecycle?: string; limit?: number }) => Array<Record<string, unknown>>;
  getDeliverable?: (id: string) => Record<string, unknown> | null;
  listActivityJournal?: (input?: { limit?: number }) => Array<Record<string, unknown>>;
  getAccomplishmentSummary?: (input?: { since?: string }) => Record<string, unknown>;
};

export function executeDeliverableTool(input: {
  tool: string;
  args?: Record<string, unknown>;
  view: DeliverableToolView;
}): { ok: boolean; output: Record<string, unknown> } {
  const args = input.args ?? {};
  switch (input.tool) {
    case 'listDeliverables': {
      if (!input.view.listDeliverables) {
        return { ok: false, output: { message: 'Deliverables list unavailable.' } };
      }
      const rows = input.view.listDeliverables({
        ...(typeof args.lifecycle === 'string' ? { lifecycle: args.lifecycle } : {}),
        ...(typeof args.limit === 'number' ? { limit: args.limit } : {}),
      });
      return { ok: true, output: { deliverables: rows, note: 'Acceptance is separate from verification and task completion.' } };
    }
    case 'getDeliverable': {
      if (!input.view.getDeliverable) {
        return { ok: false, output: { message: 'Deliverable get unavailable.' } };
      }
      const id = String(args.id ?? '');
      if (!id) return { ok: false, output: { message: 'id required' } };
      const row = input.view.getDeliverable(id);
      if (!row) return { ok: false, output: { message: 'Not found' } };
      return { ok: true, output: { deliverable: row } };
    }
    case 'listActivityJournal': {
      if (!input.view.listActivityJournal) {
        return { ok: false, output: { message: 'Activity journal unavailable.' } };
      }
      return {
        ok: true,
        output: {
          entries: input.view.listActivityJournal({
            ...(typeof args.limit === 'number' ? { limit: args.limit } : {}),
          }),
        },
      };
    }
    case 'getAccomplishmentSummary': {
      if (!input.view.getAccomplishmentSummary) {
        return { ok: false, output: { message: 'Summary unavailable.' } };
      }
      return {
        ok: true,
        output: input.view.getAccomplishmentSummary({
          ...(typeof args.since === 'string' ? { since: args.since } : {}),
        }),
      };
    }
    default:
      return { ok: false, output: { message: 'Unknown deliverable tool.' } };
  }
}
