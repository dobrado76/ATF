/**
 * Advanced Operations tools — Literary Production (I42 M1).
 * Prepare/list/get only. No silent canon edits or auto-apply revisions.
 */

export const ADVANCED_OPS_READ_TOOLS = [
  'listAdvancedOperations',
  'listLiteraryProjects',
  'getLiteraryManuscript',
  'searchAdvancedOperations',
] as const;

export const ADVANCED_OPS_WRITE_TOOLS = [
  'prepareLiteraryProject',
  'prepareLiteraryManuscript',
  'prepareContinuityScan',
  'prepareLiteraryRevision',
] as const;

export const ADVANCED_OPS_TOOL_NAMES = [
  ...ADVANCED_OPS_READ_TOOLS,
  ...ADVANCED_OPS_WRITE_TOOLS,
] as const;

export const ADVANCED_OPS_LOOP_SYSTEM = [
  'Advanced Operations tools: listAdvancedOperations, listLiteraryProjects, getLiteraryManuscript, prepareLiteraryProject, prepareLiteraryManuscript, prepareContinuityScan, prepareLiteraryRevision, searchAdvancedOperations.',
  'M1 ready: Literary Production & Continuity only. Cite finding/manuscript ids. SOE/lore remain canon authority — do not invent or silently change canon. Revisions are proposals (applied=false). Other eleven domains are not ready.',
].join(' ');

export type AdvancedOpsToolResult = { ok: boolean; output: unknown };

export type AdvancedOpsToolView = {
  list: () => Record<string, unknown>;
  listProjects: () => Record<string, unknown>;
  getManuscript: (manuscriptId: string) => Record<string, unknown>;
  prepareProject: (input: Record<string, unknown>) => Record<string, unknown>;
  prepareManuscript: (input: Record<string, unknown>) => Record<string, unknown>;
  prepareScan: (manuscriptId: string) => Record<string, unknown>;
  prepareRevision: (input: Record<string, unknown>) => Record<string, unknown>;
  search: (query: string) => Record<string, unknown>;
};

const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export async function executeAdvancedOpsTool(
  view: AdvancedOpsToolView,
  request: Record<string, unknown>,
  options: { actorEmployeeId: string; allowWrites?: boolean },
): Promise<AdvancedOpsToolResult> {
  const tool = str(request.tool);
  if ((ADVANCED_OPS_WRITE_TOOLS as readonly string[]).includes(tool) && options.allowWrites === false) {
    return { ok: false, output: { message: 'Write tools are not available for this actor.' } };
  }
  void options.actorEmployeeId;

  switch (tool) {
    case 'listAdvancedOperations':
      return { ok: true, output: view.list() };
    case 'listLiteraryProjects':
      return { ok: true, output: view.listProjects() };
    case 'getLiteraryManuscript': {
      const manuscriptId = str(request.manuscriptId);
      if (!manuscriptId) return { ok: false, output: { message: 'getLiteraryManuscript needs manuscriptId.' } };
      const output = view.getManuscript(manuscriptId);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'prepareLiteraryProject': {
      const output = view.prepareProject(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'prepareLiteraryManuscript': {
      const output = view.prepareManuscript(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'prepareContinuityScan': {
      const manuscriptId = str(request.manuscriptId);
      if (!manuscriptId) return { ok: false, output: { message: 'prepareContinuityScan needs manuscriptId.' } };
      const output = view.prepareScan(manuscriptId);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'prepareLiteraryRevision': {
      const output = view.prepareRevision(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'searchAdvancedOperations': {
      const query = str(request.query ?? request.prompt ?? 'What continuity issues exist?');
      return { ok: true, output: view.search(query) };
    }
    default:
      return { ok: false, output: { message: `Unknown Advanced Operations tool: ${tool}` } };
  }
}
