/**
 * Application Studio tools — same ApplicationProject schema as the UI.
 * Preparation verbs only; preview ≠ publication.
 */

export const APPLICATION_STUDIO_READ_TOOLS = [
  'listApplicationProjects',
  'getApplicationProject',
] as const;

export const APPLICATION_STUDIO_WRITE_TOOLS = [
  'prepareApplicationProject',
  'updateApplicationSpec',
  'submitApplicationPreview',
  'prepareApplicationDeliverable',
] as const;

export const APPLICATION_STUDIO_TOOL_NAMES = [
  ...APPLICATION_STUDIO_READ_TOOLS,
  ...APPLICATION_STUDIO_WRITE_TOOLS,
] as const;

export const APPLICATION_STUDIO_LOOP_SYSTEM = [
  'Application Studio tools: listApplicationProjects, getApplicationProject, prepareApplicationProject, updateApplicationSpec, submitApplicationPreview, prepareApplicationDeliverable.',
  'prepareApplicationProject scaffolds a real interactive app under the open library from a trusted template (dashboard, analytical tool, financial planner, org demos).',
  'submitApplicationPreview starts or stops the loopback-only preview (action: start|stop). Preview is never public deployment.',
  'Do not claim the app is published externally. Do not invent unrestricted filesystem or database access.',
  'Free-form source rewriting beyond templates is not ready in Milestone 1 — update the specification and use templates.',
].join(' ');

export type ApplicationStudioToolResult = { ok: boolean; output: unknown };

export type ApplicationStudioToolView = {
  listProjects: (input: { limit?: number }) => Array<Record<string, unknown>>;
  getProject: (projectId: string) => Record<string, unknown> | null;
  prepareProject: (input: Record<string, unknown>, actor: { employeeId: string }) => Record<string, unknown> | Promise<Record<string, unknown>>;
  updateSpec: (input: Record<string, unknown>) => Record<string, unknown>;
  submitPreview: (input: Record<string, unknown>) => Promise<Record<string, unknown>>;
  prepareDeliverable: (input: Record<string, unknown>) => Record<string, unknown>;
};

const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export async function executeApplicationStudioTool(
  view: ApplicationStudioToolView,
  request: Record<string, unknown>,
  options: { actorEmployeeId: string; allowWrites?: boolean },
): Promise<ApplicationStudioToolResult> {
  const tool = str(request.tool);
  if ((APPLICATION_STUDIO_WRITE_TOOLS as readonly string[]).includes(tool) && options.allowWrites === false) {
    return { ok: false, output: { message: 'Write tools are not available for this actor.' } };
  }
  const actor = { employeeId: options.actorEmployeeId };

  switch (tool) {
    case 'listApplicationProjects':
      return { ok: true, output: { projects: view.listProjects({ limit: Number(request.limit) || 20 }) } };
    case 'getApplicationProject': {
      const projectId = str(request.projectId);
      if (!projectId) return { ok: false, output: { message: 'getApplicationProject needs projectId.' } };
      const project = view.getProject(projectId);
      return project
        ? { ok: true, output: { project } }
        : { ok: false, output: { message: `Not found: ${projectId}` } };
    }
    case 'prepareApplicationProject': {
      const output = await Promise.resolve(view.prepareProject(request, actor));
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'updateApplicationSpec': {
      const projectId = str(request.projectId);
      if (!projectId) return { ok: false, output: { message: 'updateApplicationSpec needs projectId.' } };
      return { ok: true, output: view.updateSpec(request) };
    }
    case 'submitApplicationPreview': {
      const result = await view.submitPreview(request);
      return { ok: result.ok !== false, output: result };
    }
    case 'prepareApplicationDeliverable': {
      const projectId = str(request.projectId);
      if (!projectId) return { ok: false, output: { message: 'prepareApplicationDeliverable needs projectId.' } };
      const output = view.prepareDeliverable(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    default:
      return { ok: false, output: { message: `Unknown Application Studio tool: ${tool}` } };
  }
}
