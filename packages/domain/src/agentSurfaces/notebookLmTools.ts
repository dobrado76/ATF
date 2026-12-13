/**
 * NotebookLM Production Studio tools — preparation verbs only.
 * Never publish, send, deploy, delete or approve.
 */

export const NOTEBOOKLM_READ_TOOLS = [
  'listNotebookLmCapabilities',
  'listNotebookLmPresets',
  'listNotebookLmPackages',
  'getNotebookLmPackage',
] as const;

export const NOTEBOOKLM_WRITE_TOOLS = [
  'prepareNotebookLmPrompt',
  'prepareNotebookLmPackage',
  'prepareNotebookLmHandoff',
  'submitNotebookLmImport',
] as const;

export const NOTEBOOKLM_TOOL_NAMES = [...NOTEBOOKLM_READ_TOOLS, ...NOTEBOOKLM_WRITE_TOOLS] as const;

export const NOTEBOOKLM_LOOP_SYSTEM = [
  'NotebookLM Production Studio tools: listNotebookLmCapabilities, listNotebookLmPresets, prepareNotebookLmPrompt, prepareNotebookLmPackage, listNotebookLmPackages, getNotebookLmPackage, prepareNotebookLmHandoff, submitNotebookLmImport.',
  'Use for source-grounded podcast (Audio Overview), video explainer and infographic packages. Consumer NotebookLM is assisted: prepare sources + prompt, hand off to the Google UI, import results — never claim generation finished without import or a documented Enterprise API result.',
  'Research-to-Media: {"tool":"prepareNotebookLmPackage","title":"...","presetId":"research-to-media-package","outputTypes":["audio_overview","video_overview","infographic"],"audience":"educated_non_specialists","depth":"detailed","sources":[{"title":"...","role":"authoritative","documentId":"..."}]}.',
  'After prepare: {"tool":"prepareNotebookLmHandoff","packageId":"..."} marks awaiting_user_action and returns the NotebookLM URL. Import with {"tool":"submitNotebookLmImport","packageId":"...","outputType":"audio_overview","absolutePath":"..."} or relativePath inside the library.',
  'Generation is not publication. HITL still gates public distribution.',
].join(' ');

export type NotebookLmToolResult = { ok: boolean; output: unknown };

export type NotebookLmToolView = {
  capabilities: () => Record<string, unknown>;
  listPresets: () => Array<Record<string, unknown>>;
  compilePrompt: (input: Record<string, unknown>) => Record<string, unknown>;
  preparePackage: (input: Record<string, unknown>, actor: { employeeId: string }) => Record<string, unknown>;
  listPackages: (input: { limit?: number }) => Array<Record<string, unknown>>;
  getPackage: (packageId: string) => Record<string, unknown> | null;
  prepareHandoff: (packageId: string) => Record<string, unknown>;
  importOutput: (input: Record<string, unknown>, actor: { employeeId: string }) => Promise<Record<string, unknown>>;
};

const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export async function executeNotebookLmTool(
  view: NotebookLmToolView,
  request: Record<string, unknown>,
  options: { actorEmployeeId: string; allowWrites?: boolean },
): Promise<NotebookLmToolResult> {
  const tool = str(request.tool);
  if ((NOTEBOOKLM_WRITE_TOOLS as readonly string[]).includes(tool) && options.allowWrites === false) {
    return { ok: false, output: { message: 'Write tools are not available for this actor.' } };
  }
  const actor = { employeeId: options.actorEmployeeId };
  switch (tool) {
    case 'listNotebookLmCapabilities':
      return { ok: true, output: view.capabilities() };
    case 'listNotebookLmPresets':
      return { ok: true, output: { presets: view.listPresets() } };
    case 'prepareNotebookLmPrompt':
      return { ok: true, output: view.compilePrompt(request) };
    case 'prepareNotebookLmPackage':
      return { ok: true, output: view.preparePackage(request, actor) };
    case 'listNotebookLmPackages':
      return { ok: true, output: { packages: view.listPackages({ limit: Number(request.limit) || 20 }) } };
    case 'getNotebookLmPackage': {
      const packageId = str(request.packageId);
      if (!packageId) return { ok: false, output: { message: 'getNotebookLmPackage needs packageId.' } };
      const pkg = view.getPackage(packageId);
      return pkg ? { ok: true, output: { package: pkg } } : { ok: false, output: { message: `Package not found: ${packageId}` } };
    }
    case 'prepareNotebookLmHandoff': {
      const packageId = str(request.packageId);
      if (!packageId) return { ok: false, output: { message: 'prepareNotebookLmHandoff needs packageId.' } };
      return { ok: true, output: view.prepareHandoff(packageId) };
    }
    case 'submitNotebookLmImport': {
      const result = await view.importOutput(request, actor);
      return { ok: result.ok === true, output: result };
    }
    default:
      return { ok: false, output: { message: `Unknown NotebookLM tool: ${tool}` } };
  }
}
