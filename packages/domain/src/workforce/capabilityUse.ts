import type { Capability, CapabilityGap, ResolutionKind } from './improvement.js';
import { assessGap } from './improvement.js';
import type { TaskAssignment, WorkforceTask } from './engine.js';

export type CapabilityBlock =
  | { kind: 'missing_information'; message: string }
  | { kind: 'missing_authorization'; message: string }
  | { kind: 'missing_configuration'; message: string }
  | { kind: 'provider_unavailable'; message: string }
  | { kind: 'capability_gap'; resolutionKind: ResolutionKind; capabilityId?: string; message: string };

/** Classify a block before any coding assignment. Missing permission is not a development gap. */
export function classifyCapabilityBlock(input: {
  observedNeed: string;
  catalogue: readonly Capability[];
  authorizationDenied?: boolean;
  configurationMissing?: boolean;
  providerUnavailable?: boolean;
  informationMissing?: boolean;
}): CapabilityBlock {
  if (input.informationMissing) {
    return { kind: 'missing_information', message: 'The assignment needs information that is not in the records. No coding assignment was opened.' };
  }
  if (input.authorizationDenied) {
    return { kind: 'missing_authorization', message: 'The employee is not authorized for this. No coding assignment was opened.' };
  }
  if (input.configurationMissing) {
    return { kind: 'missing_configuration', message: 'This is a configuration gap. No coding assignment was opened.' };
  }
  if (input.providerUnavailable) {
    return { kind: 'provider_unavailable', message: 'The selected provider is unavailable. No coding assignment was opened.' };
  }
  const assessment = assessGap({ title: input.observedNeed, observedNeed: input.observedNeed }, input.catalogue);
  if (assessment.resolutionKind === 'existing' || assessment.resolutionKind === 'configuration' || assessment.resolutionKind === 'documentation' || assessment.resolutionKind === 'automation' || assessment.resolutionKind === 'no_action') {
    return { kind: 'capability_gap', resolutionKind: assessment.resolutionKind, capabilityId: assessment.capabilityId, message: assessment.justification };
  }
  return {
    kind: 'capability_gap',
    resolutionKind: assessment.resolutionKind,
    message: assessment.justification,
  };
}

/**
 * Compare a requested operation with the wiki and the live registry before acting.
 * A wiki sentence is not a tool. Missing permission or configuration does not open development work.
 */
export function consultBeforeAction(input: {
  operation: string;
  wikiClaims: readonly string[];
  registryOperations: readonly string[];
  authorized: boolean;
  configured: boolean;
}): { proceed: boolean; block?: CapabilityBlock; note: string } {
  const operation = input.operation.trim();
  const same = (value: string) => value.toLowerCase() === operation.toLowerCase();
  const claimed = input.wikiClaims.some(same);
  const registered = input.registryOperations.some(same);
  if (!input.configured) {
    const block = classifyCapabilityBlock({ observedNeed: operation, catalogue: [], configurationMissing: true });
    return { proceed: false, block, note: block.message };
  }
  if (!input.authorized) {
    const block = classifyCapabilityBlock({ observedNeed: operation, catalogue: [], authorizationDenied: true });
    return { proceed: false, block, note: block.message };
  }
  if (claimed && !registered) {
    return {
      proceed: false,
      note: `${operation} is described in the wiki but is not in the live registry. That is a finding. No tool was invented.`,
    };
  }
  if (!claimed && !registered) {
    const block: CapabilityBlock = {
      kind: 'capability_gap',
      resolutionKind: 'subsystem',
      message: `${operation} is absent from the wiki and the live registry.`,
    };
    return { proceed: false, block, note: block.message };
  }
  return { proceed: true, note: `${operation} is in the live registry.` };
}

export function blockAssignment(task: WorkforceTask, input: { capabilityId?: string; gapId?: string; implementationTaskId?: string; reason: string }): WorkforceTask {
  const assignment: TaskAssignment = {
    ...task.assignment,
    lifecycle: 'blocked',
    capabilityId: input.capabilityId,
    capabilityGapId: input.gapId,
    implementationTaskId: input.implementationTaskId,
    blockedReason: input.reason.startsWith('Blocked awaiting') ? input.reason : `Blocked awaiting ${input.capabilityId ?? 'the capability'}. ${input.reason}`,
    resumePolicy: 'after_verification',
  };
  return { ...task, assignment, status: 'blocked' };
}

export function resumeAssignment(task: WorkforceTask, gap: Pick<CapabilityGap, 'status' | 'governanceApprovedByHuman' | 'requiresDevelopment'>): { task: WorkforceTask; resumed: boolean; message: string } {
  if (gap.status !== 'verified') {
    return { task, resumed: false, message: 'The capability is not verified yet. The assignment stays blocked.' };
  }
  if (gap.requiresDevelopment && gap.governanceApprovedByHuman !== true) {
    return { task, resumed: false, message: 'Verification is recorded, but the new authorization is still required. The assignment was not resumed.' };
  }
  return {
    task: {
      ...task,
      status: 'accepted',
      assignment: { ...task.assignment, lifecycle: 'accepted' },
    },
    resumed: true,
    message: 'The blocked assignment can continue. It was not restarted automatically.',
  };
}
