/**
 * External Collaboration tools — same schema as `/external-portal`.
 * Preparation verbs only. Real invite send / remote gateway not ready.
 */

export const EXTERNAL_COLLAB_READ_TOOLS = [
  'listExternalCollaborations',
  'getExternalReviewPackage',
] as const;

export const EXTERNAL_COLLAB_WRITE_TOOLS = [
  'prepareExternalInvitation',
  'prepareExternalReviewPackage',
  'submitExternalComment',
  'submitExternalFeedback',
  'prepareExternalFeedbackHandoff',
  'updateExternalAccess',
] as const;

export const EXTERNAL_COLLAB_TOOL_NAMES = [
  ...EXTERNAL_COLLAB_READ_TOOLS,
  ...EXTERNAL_COLLAB_WRITE_TOOLS,
] as const;

export const EXTERNAL_COLLAB_LOOP_SYSTEM = [
  'External Portal tools: listExternalCollaborations, getExternalReviewPackage, prepareExternalInvitation, prepareExternalReviewPackage, submitExternalComment, submitExternalFeedback, prepareExternalFeedbackHandoff, updateExternalAccess.',
  'Scoped grants only — never grant whole-library access. Comments do not mutate authoritative documents.',
  'External approval does not replace HITL publication or financial approval.',
  'Real invitation email send and public gateway are not ready — tokens are for local portal sessions. Demo mode never sends.',
  'prepareExternalFeedbackHandoff preserves original feedback and dissenting views; suggestions are not approved requirements.',
  'Distinct from Audience Review Board simulated personas.',
].join(' ');

export type ExternalCollabToolResult = { ok: boolean; output: unknown };

export type ExternalCollabToolView = {
  list: () => Record<string, unknown>;
  getPackage: (packageId: string) => Record<string, unknown> | null;
  prepareInvitation: (input: Record<string, unknown>) => Record<string, unknown>;
  preparePackage: (input: Record<string, unknown>) => Record<string, unknown>;
  submitComment: (input: Record<string, unknown>) => Record<string, unknown>;
  submitFeedback: (input: Record<string, unknown>) => Record<string, unknown>;
  prepareHandoff: (input: Record<string, unknown>) => Record<string, unknown>;
  updateAccess: (input: Record<string, unknown>) => Record<string, unknown>;
};

const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export async function executeExternalCollabTool(
  view: ExternalCollabToolView,
  request: Record<string, unknown>,
  options: { actorEmployeeId: string; allowWrites?: boolean },
): Promise<ExternalCollabToolResult> {
  const tool = str(request.tool);
  if ((EXTERNAL_COLLAB_WRITE_TOOLS as readonly string[]).includes(tool) && options.allowWrites === false) {
    return { ok: false, output: { message: 'Write tools are not available for this actor.' } };
  }
  void options.actorEmployeeId;

  switch (tool) {
    case 'listExternalCollaborations':
      return { ok: true, output: view.list() };
    case 'getExternalReviewPackage': {
      const packageId = str(request.packageId);
      if (!packageId) return { ok: false, output: { message: 'getExternalReviewPackage needs packageId.' } };
      const pkg = view.getPackage(packageId);
      return pkg ? { ok: true, output: { package: pkg } } : { ok: false, output: { message: `Not found: ${packageId}` } };
    }
    case 'prepareExternalInvitation': {
      const output = view.prepareInvitation(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'prepareExternalReviewPackage': {
      const output = view.preparePackage(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'submitExternalComment': {
      const output = view.submitComment(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'submitExternalFeedback': {
      const output = view.submitFeedback(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'prepareExternalFeedbackHandoff': {
      const output = view.prepareHandoff(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    case 'updateExternalAccess': {
      const output = view.updateAccess(request);
      return { ok: (output as { ok?: boolean }).ok !== false, output };
    }
    default:
      return { ok: false, output: { message: `Unknown External Portal tool: ${tool}` } };
  }
}
