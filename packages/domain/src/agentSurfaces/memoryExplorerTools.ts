/**
 * Memory Explorer tools — same schema as `/memory-explorer`.
 * Read / prepare verbs only. Cite authority records; never invent history.
 */

export const MEMORY_EXPLORER_READ_TOOLS = [
  'searchOrganisationalMemory',
  'getMemoryNode',
  'getMemoryNeighbours',
  'getDecisionArchaeology',
  'analyseMemoryImpact',
  'listMemoryContradictions',
  'listMemoryExplorerViews',
] as const;

export const MEMORY_EXPLORER_WRITE_TOOLS = [
  'prepareMemoryExplorerView',
] as const;

export const MEMORY_EXPLORER_TOOL_NAMES = [
  ...MEMORY_EXPLORER_READ_TOOLS,
  ...MEMORY_EXPLORER_WRITE_TOOLS,
] as const;

export const MEMORY_EXPLORER_LOOP_SYSTEM = [
  'Memory Explorer tools: searchOrganisationalMemory, getMemoryNode, getMemoryNeighbours, getDecisionArchaeology, analyseMemoryImpact, listMemoryContradictions, listMemoryExplorerViews, prepareMemoryExplorerView.',
  'Federated view over Decision Journal and Assumptions — not a second knowledge database.',
  'Cite sourceRecordId / authorityStore in answers. Do not invent historical certainty when timestamps were not preserved.',
  'Do not treat unsupported / speculation claims as institutional facts. Do not auto-resolve contradictions.',
  'Inferred associations are labelled; only explicit/extracted edges are organisational authority.',
  'prepareMemoryExplorerView saves a bookmark only — it does not publish or approve.',
].join(' ');

export type MemoryExplorerToolResult = { ok: boolean; output: unknown };

export type MemoryExplorerToolView = {
  query: (input: Record<string, unknown>) => Record<string, unknown>;
  inspect: (nodeId: string) => Record<string, unknown>;
  expand: (input: Record<string, unknown>) => Record<string, unknown>;
  archaeology: (decisionId: string) => Record<string, unknown>;
  impact: (focusNodeId: string) => Record<string, unknown>;
  contradictions: () => Record<string, unknown>;
  listViews: () => Record<string, unknown>;
  prepareView: (input: Record<string, unknown>) => Record<string, unknown>;
};

const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export async function executeMemoryExplorerTool(
  view: MemoryExplorerToolView,
  request: Record<string, unknown>,
  options: { actorEmployeeId: string; allowWrites?: boolean },
): Promise<MemoryExplorerToolResult> {
  const tool = str(request.tool);
  if ((MEMORY_EXPLORER_WRITE_TOOLS as readonly string[]).includes(tool) && options.allowWrites === false) {
    return { ok: false, output: { message: 'Write tools are not available for this actor.' } };
  }
  void options.actorEmployeeId;

  switch (tool) {
    case 'searchOrganisationalMemory':
      return { ok: true, output: view.query(request) };
    case 'getMemoryNode': {
      const nodeId = str(request.nodeId ?? request.focusNodeId);
      if (!nodeId) return { ok: false, output: { message: 'getMemoryNode needs nodeId.' } };
      const output = view.inspect(nodeId);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'getMemoryNeighbours': {
      const focusNodeId = str(request.focusNodeId ?? request.nodeId);
      if (!focusNodeId) return { ok: false, output: { message: 'getMemoryNeighbours needs focusNodeId.' } };
      const output = view.expand({ ...request, focusNodeId });
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'getDecisionArchaeology': {
      const decisionId = str(request.decisionId ?? request.nodeId).replace(/^decision:/, '');
      if (!decisionId) return { ok: false, output: { message: 'getDecisionArchaeology needs decisionId.' } };
      const output = view.archaeology(decisionId);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'analyseMemoryImpact': {
      const focusNodeId = str(request.focusNodeId ?? request.nodeId ?? request.assumptionId);
      if (!focusNodeId) return { ok: false, output: { message: 'analyseMemoryImpact needs focusNodeId.' } };
      const output = view.impact(focusNodeId);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'listMemoryContradictions':
      return { ok: true, output: view.contradictions() };
    case 'listMemoryExplorerViews':
      return { ok: true, output: view.listViews() };
    case 'prepareMemoryExplorerView': {
      const output = view.prepareView(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    default:
      return { ok: false, output: { message: `Unknown Memory Explorer tool: ${tool}` } };
  }
}
