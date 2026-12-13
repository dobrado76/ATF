/**
 * Universal Capability Discovery tools (I43).
 * Discovery ≠ authority. Allowed verbs only.
 */

export const CAPABILITY_DISCOVERY_READ_TOOLS = [
  'listOrganisationalCapabilities',
  'getOrganisationalCapability',
  'searchOrganisationalCapabilities',
  'analyseCapabilityReadiness',
  'listCapabilityAffordances',
] as const;

export const CAPABILITY_DISCOVERY_WRITE_TOOLS = [
  'prepareCapabilityComposition',
  'prepareCapabilityGapReport',
] as const;

export const CAPABILITY_DISCOVERY_TOOL_NAMES = [
  ...CAPABILITY_DISCOVERY_READ_TOOLS,
  ...CAPABILITY_DISCOVERY_WRITE_TOOLS,
] as const;

export const CAPABILITY_DISCOVERY_LOOP_SYSTEM = [
  'Capability Discovery tools: listOrganisationalCapabilities, getOrganisationalCapability, searchOrganisationalCapabilities, analyseCapabilityReadiness, listCapabilityAffordances, prepareCapabilityComposition, prepareCapabilityGapReport.',
  'Use searchOrganisationalCapabilities when objectives arrive without naming modules. Attention tiers: execute | prepare_for_approval | keep_under_consideration.',
  'Discovery does not grant authority. Planned capabilities are visible but not executable. Do not inject the full catalogue into prompts — retrieve on demand. Prefer composition before proposing new systems.',
].join(' ');

export type CapabilityDiscoveryToolResult = { ok: boolean; output: unknown };

export type CapabilityDiscoveryToolView = {
  list: () => Record<string, unknown>;
  get: (id: string) => Record<string, unknown>;
  search: (objective: string) => Record<string, unknown>;
  analyseReadiness: (capabilityId: string) => Record<string, unknown>;
  listAffordances: (eventText: string) => Record<string, unknown>;
  prepareComposition: (objective: string) => Record<string, unknown>;
  prepareGap: (objective: string) => Record<string, unknown>;
};

const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export async function executeCapabilityDiscoveryTool(
  view: CapabilityDiscoveryToolView,
  request: Record<string, unknown>,
  options: { actorEmployeeId: string; allowWrites?: boolean },
): Promise<CapabilityDiscoveryToolResult> {
  const tool = str(request.tool);
  if ((CAPABILITY_DISCOVERY_WRITE_TOOLS as readonly string[]).includes(tool) && options.allowWrites === false) {
    return { ok: false, output: { message: 'Write tools are not available for this actor.' } };
  }
  void options.actorEmployeeId;

  switch (tool) {
    case 'listOrganisationalCapabilities':
      return { ok: true, output: view.list() };
    case 'getOrganisationalCapability': {
      const id = str(request.capabilityId ?? request.id);
      if (!id) return { ok: false, output: { message: 'getOrganisationalCapability needs capabilityId.' } };
      const output = view.get(id);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'searchOrganisationalCapabilities': {
      const objective = str(request.objective ?? request.query ?? request.prompt);
      if (!objective) return { ok: false, output: { message: 'searchOrganisationalCapabilities needs objective.' } };
      return { ok: true, output: view.search(objective) };
    }
    case 'analyseCapabilityReadiness': {
      const id = str(request.capabilityId ?? request.id);
      if (!id) return { ok: false, output: { message: 'analyseCapabilityReadiness needs capabilityId.' } };
      const output = view.analyseReadiness(id);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'listCapabilityAffordances': {
      const eventText = str(request.eventText ?? request.query ?? request.prompt);
      if (!eventText) return { ok: false, output: { message: 'listCapabilityAffordances needs eventText.' } };
      return { ok: true, output: view.listAffordances(eventText) };
    }
    case 'prepareCapabilityComposition': {
      const objective = str(request.objective ?? request.query ?? request.prompt);
      if (!objective) return { ok: false, output: { message: 'prepareCapabilityComposition needs objective.' } };
      return { ok: true, output: view.prepareComposition(objective) };
    }
    case 'prepareCapabilityGapReport': {
      const objective = str(request.objective ?? request.query ?? request.prompt);
      if (!objective) return { ok: false, output: { message: 'prepareCapabilityGapReport needs objective.' } };
      return { ok: true, output: view.prepareGap(objective) };
    }
    default:
      return { ok: false, output: { message: `Unknown Capability Discovery tool: ${tool}` } };
  }
}
