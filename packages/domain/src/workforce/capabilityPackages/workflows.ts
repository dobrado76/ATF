import type { CapabilityPackageManifest, PackageWorkflowTemplate, RoleMapping } from './types.js';

/**
 * Materialise a package workflow template into a Work Engine preview payload.
 * Does not execute work — callers pass this into existing Work Engine preview/submit.
 */
export function materialiseWorkflowTemplate(input: {
  manifest: CapabilityPackageManifest;
  workflowId: string;
  roleMappings?: RoleMapping[];
  requestOverride?: string;
}): {
  ok: true;
  template: PackageWorkflowTemplate;
  request: string;
  policy: PackageWorkflowTemplate['policy'];
  workKind: string;
  acceptanceCriteria: string[];
  notes: string[];
} | { ok: false; message: string } {
  const template = input.manifest.workflows.find((item) => item.id === input.workflowId);
  if (!template) return { ok: false, message: 'Workflow template not found in package.' };

  const mapped = (input.roleMappings ?? [])
    .filter((item) => template.roleKeys.includes(item.roleKey) && item.employeeId)
    .map((item) => `${item.roleKey}→${item.employeeId}`)
    .join(', ');

  const request = input.requestOverride?.trim() || [
    template.objective,
    template.inputs.length ? `Inputs: ${template.inputs.join('; ')}.` : null,
    template.expectedOutputs.length ? `Expected outputs: ${template.expectedOutputs.join('; ')}.` : null,
    mapped ? `Mapped roles: ${mapped}.` : null,
    template.approach ?? null,
  ].filter(Boolean).join(' ');

  return {
    ok: true,
    template,
    request,
    policy: template.policy,
    workKind: template.workKind,
    acceptanceCriteria: template.acceptanceCriteria,
    notes: [
      'Uses the existing Work Engine — not a parallel executor.',
      'Provider-agnostic: model routing stays with Model Intelligence.',
      ...(template.verificationMethods.length
        ? [`Verification methods: ${template.verificationMethods.join(', ')}.`]
        : []),
    ],
  };
}
