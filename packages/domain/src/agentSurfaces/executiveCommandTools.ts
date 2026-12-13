/**
 * Executive Command tools — same schema as `/executive-command`.
 * Uses Attention Engine rankings; never invents a second prioritisation engine.
 */

export const EXECUTIVE_COMMAND_READ_TOOLS = [
  'getExecutiveCommandHome',
  'listExecutiveBriefings',
  'getExecutiveBriefing',
  'searchExecutiveFocus',
] as const;

export const EXECUTIVE_COMMAND_WRITE_TOOLS = [
  'prepareExecutiveBriefing',
  'prepareExecutiveItemAck',
] as const;

export const EXECUTIVE_COMMAND_TOOL_NAMES = [
  ...EXECUTIVE_COMMAND_READ_TOOLS,
  ...EXECUTIVE_COMMAND_WRITE_TOOLS,
] as const;

export const EXECUTIVE_COMMAND_LOOP_SYSTEM = [
  'Executive Command tools: getExecutiveCommandHome, prepareExecutiveBriefing, listExecutiveBriefings, getExecutiveBriefing, prepareExecutiveItemAck, searchExecutiveFocus.',
  'Projection over Attention Engine, HITL and Deliverables — not a second ranking engine or approval registry.',
  'Cite source kind:id and routes. Do not invent progress when emptyActivity is true.',
  'Recommendations are not authorised decisions. Silence is never approval.',
  'prepareExecutiveItemAck acknowledges/defers/resolves briefing fingerprints only — it does not approve HITL actions.',
].join(' ');

export type ExecutiveCommandToolResult = { ok: boolean; output: unknown };

export type ExecutiveCommandToolView = {
  home: () => Record<string, unknown>;
  prepareBriefing: (input: Record<string, unknown>) => Record<string, unknown>;
  listBriefings: () => Record<string, unknown>;
  getBriefing: (briefingId: string) => Record<string, unknown>;
  ack: (input: Record<string, unknown>) => Record<string, unknown>;
  searchFocus: (query: string) => Record<string, unknown>;
};

const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export async function executeExecutiveCommandTool(
  view: ExecutiveCommandToolView,
  request: Record<string, unknown>,
  options: { actorEmployeeId: string; allowWrites?: boolean },
): Promise<ExecutiveCommandToolResult> {
  const tool = str(request.tool);
  if ((EXECUTIVE_COMMAND_WRITE_TOOLS as readonly string[]).includes(tool) && options.allowWrites === false) {
    return { ok: false, output: { message: 'Write tools are not available for this actor.' } };
  }
  void options.actorEmployeeId;

  switch (tool) {
    case 'getExecutiveCommandHome':
      return { ok: true, output: view.home() };
    case 'prepareExecutiveBriefing': {
      const output = view.prepareBriefing(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'listExecutiveBriefings':
      return { ok: true, output: view.listBriefings() };
    case 'getExecutiveBriefing': {
      const briefingId = str(request.briefingId);
      if (!briefingId) return { ok: false, output: { message: 'getExecutiveBriefing needs briefingId.' } };
      const output = view.getBriefing(briefingId);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'prepareExecutiveItemAck': {
      const output = view.ack(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'searchExecutiveFocus': {
      const query = str(request.query ?? request.prompt ?? 'What should I focus on today?');
      return { ok: true, output: view.searchFocus(query) };
    }
    default:
      return { ok: false, output: { message: `Unknown Executive Command tool: ${tool}` } };
  }
}
