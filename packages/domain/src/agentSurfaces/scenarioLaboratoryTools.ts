/**
 * Scenario Laboratory tools — same ScenarioProject schema as the UI.
 * Preparation verbs only; LLM must not invent numerical results.
 */

export const SCENARIO_LAB_READ_TOOLS = [
  'listScenarioProjects',
  'getScenarioProject',
] as const;

export const SCENARIO_LAB_WRITE_TOOLS = [
  'prepareScenarioProject',
  'updateScenarioAssumptions',
  'submitScenarioRun',
  'submitScenarioSweep',
  'submitScenarioSensitivity',
  'prepareScenarioComparison',
  'prepareScenarioDecisionReport',
] as const;

export const SCENARIO_LAB_TOOL_NAMES = [
  ...SCENARIO_LAB_READ_TOOLS,
  ...SCENARIO_LAB_WRITE_TOOLS,
] as const;

export const SCENARIO_LAB_LOOP_SYSTEM = [
  'Scenario Lab tools: listScenarioProjects, getScenarioProject, prepareScenarioProject, updateScenarioAssumptions, submitScenarioRun, submitScenarioSweep, submitScenarioSensitivity, prepareScenarioComparison, prepareScenarioDecisionReport.',
  'Numerical conclusions must come from submitScenarioRun / sweep / sensitivity — never invent figures in prose.',
  'Monte Carlo requires declared distributions on parameters; otherwise the engine refuses.',
  'prepareScenarioComparison does not produce an undocumented composite score.',
  'Strategic Twin schedule simulation remains separate (Workforce Strategic Scenarios). Scenario Lab is parametric models.',
  'Decision reports recommend with requiredAuthority human_principal — never claim approval.',
].join(' ');

export type ScenarioLabToolResult = { ok: boolean; output: unknown };

export type ScenarioLabToolView = {
  listProjects: (input: { limit?: number }) => Array<Record<string, unknown>>;
  getProject: (projectId: string) => Record<string, unknown> | null;
  prepareProject: (input: Record<string, unknown>, actor: { employeeId: string }) => Record<string, unknown> | Promise<Record<string, unknown>>;
  updateAssumptions: (input: Record<string, unknown>) => Record<string, unknown>;
  submitRun: (input: Record<string, unknown>) => Record<string, unknown>;
  submitSweep: (input: Record<string, unknown>) => Record<string, unknown>;
  submitSensitivity: (input: Record<string, unknown>) => Record<string, unknown>;
  prepareComparison: (input: Record<string, unknown>) => Record<string, unknown>;
  prepareDecisionReport: (input: Record<string, unknown>) => Record<string, unknown>;
};

const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export async function executeScenarioLabTool(
  view: ScenarioLabToolView,
  request: Record<string, unknown>,
  options: { actorEmployeeId: string; allowWrites?: boolean },
): Promise<ScenarioLabToolResult> {
  const tool = str(request.tool);
  if ((SCENARIO_LAB_WRITE_TOOLS as readonly string[]).includes(tool) && options.allowWrites === false) {
    return { ok: false, output: { message: 'Write tools are not available for this actor.' } };
  }
  const actor = { employeeId: options.actorEmployeeId };

  switch (tool) {
    case 'listScenarioProjects':
      return { ok: true, output: { projects: view.listProjects({ limit: Number(request.limit) || 20 }) } };
    case 'getScenarioProject': {
      const projectId = str(request.projectId);
      if (!projectId) return { ok: false, output: { message: 'getScenarioProject needs projectId.' } };
      const project = view.getProject(projectId);
      return project ? { ok: true, output: { project } } : { ok: false, output: { message: `Not found: ${projectId}` } };
    }
    case 'prepareScenarioProject': {
      const output = await Promise.resolve(view.prepareProject(request, actor));
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'updateScenarioAssumptions':
      return { ok: true, output: view.updateAssumptions(request) };
    case 'submitScenarioRun': {
      const output = view.submitRun(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'submitScenarioSweep': {
      const output = view.submitSweep(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'submitScenarioSensitivity': {
      const output = view.submitSensitivity(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'prepareScenarioComparison': {
      const output = view.prepareComparison(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'prepareScenarioDecisionReport': {
      const output = view.prepareDecisionReport(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    default:
      return { ok: false, output: { message: `Unknown Scenario Lab tool: ${tool}` } };
  }
}
