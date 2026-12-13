/** Cosner operational diagnostics — read-only preparation verbs. */

export const OBSERVABILITY_READ_TOOLS = [
  'listOperationalTraces',
  'getExecutionTrace',
  'analyseWorkflowFailure',
  'getOrganisationHealth',
  'listOperationalBottlenecks',
] as const;

export const OBSERVABILITY_TOOL_NAMES = [...OBSERVABILITY_READ_TOOLS] as const;

export const OBSERVABILITY_TOOL_GUIDANCE = [
  'Mission Control / observability tools (read-only): listOperationalTraces, getExecutionTrace, analyseWorkflowFailure, getOrganisationHealth, listOperationalBottlenecks.',
  'Ground answers in projected Work Engine traces. Do not invent root causes or production metrics.',
  'Step done ≠ verified outcome. Hypotheses in diagnostics are labelled — not established facts.',
].join(' ');

export type ObservabilityToolView = {
  listOperationalTraces?: () => Array<Record<string, unknown>>;
  getExecutionTrace?: (id: string) => Record<string, unknown> | null;
  analyseWorkflowFailure?: (id: string) => Record<string, unknown> | null;
  getOrganisationHealth?: () => Record<string, unknown>;
  listOperationalBottlenecks?: (limit?: number) => Array<Record<string, unknown>>;
};

export function executeObservabilityTool(input: {
  tool: string;
  args?: Record<string, unknown>;
  view: ObservabilityToolView;
}): { ok: boolean; output: Record<string, unknown> } {
  const args = input.args ?? {};
  switch (input.tool) {
    case 'listOperationalTraces': {
      if (!input.view.listOperationalTraces) {
        return { ok: false, output: { message: 'Traces unavailable.' } };
      }
      return { ok: true, output: { traces: input.view.listOperationalTraces() } };
    }
    case 'getExecutionTrace': {
      if (!input.view.getExecutionTrace) {
        return { ok: false, output: { message: 'Trace get unavailable.' } };
      }
      const id = String(args.id ?? args.traceId ?? args.specId ?? '');
      if (!id) return { ok: false, output: { message: 'id required' } };
      const trace = input.view.getExecutionTrace(id);
      if (!trace) return { ok: false, output: { message: 'Not found' } };
      return { ok: true, output: { trace } };
    }
    case 'analyseWorkflowFailure': {
      if (!input.view.analyseWorkflowFailure) {
        return { ok: false, output: { message: 'Analyse unavailable.' } };
      }
      const id = String(args.id ?? args.traceId ?? args.specId ?? '');
      if (!id) return { ok: false, output: { message: 'id required' } };
      const diagnostics = input.view.analyseWorkflowFailure(id);
      if (!diagnostics) return { ok: false, output: { message: 'Not found' } };
      return {
        ok: true,
        output: {
          diagnostics,
          caution: 'Findings include labelled hypotheses; do not present them as proven root causes.',
        },
      };
    }
    case 'getOrganisationHealth': {
      if (!input.view.getOrganisationHealth) {
        return { ok: false, output: { message: 'Health unavailable.' } };
      }
      return { ok: true, output: { health: input.view.getOrganisationHealth() } };
    }
    case 'listOperationalBottlenecks': {
      if (!input.view.listOperationalBottlenecks) {
        return { ok: false, output: { message: 'Bottlenecks unavailable.' } };
      }
      const limit = typeof args.limit === 'number' ? args.limit : 20;
      return { ok: true, output: { bottlenecks: input.view.listOperationalBottlenecks(limit) } };
    }
    default:
      return { ok: false, output: { message: 'Unknown observability tool.' } };
  }
}
