import type { EvolutionProposal } from './types.js';

export type ActiveAssignmentGuard = {
  assignmentId: string;
  employeeId: string;
  title: string;
};

/**
 * Protect active assignments from orphaning when retiring positions or employees.
 * Structural changes remain proposal-gated; this validates before apply.
 */
export function guardAgainstOrphans(input: {
  proposal: EvolutionProposal;
  activeAssignments: ActiveAssignmentGuard[];
}): { ok: true } | { ok: false; message: string; orphaned: ActiveAssignmentGuard[] } {
  const protectedIds = new Set(input.proposal.protectAssignmentIds);
  const retireEmployeeIds = new Set(
    input.proposal.workforceOps
      .filter((op) => op.op === 'deactivate' && typeof op.employeeId === 'string')
      .map((op) => String(op.employeeId)),
  );
  const retirePosition = input.proposal.kind === 'retire_position';

  const orphaned = input.activeAssignments.filter((item) => {
    if (protectedIds.has(item.assignmentId)) return false;
    if (retireEmployeeIds.has(item.employeeId)) return true;
    if (retirePosition && input.proposal.evidence.some((e) => e.includes(item.assignmentId))) return true;
    return false;
  });

  if (orphaned.length) {
    return {
      ok: false,
      message: `Would orphan ${orphaned.length} active assignment(s). Reassign or list them under protectAssignmentIds first.`,
      orphaned,
    };
  }
  return { ok: true };
}

/** Build a workforce change proposal payload for transactional apply via existing engine. */
export function workforceProposalSeedFromEvolution(input: {
  organizationId: string;
  proposal: EvolutionProposal;
  proposerEmployeeId?: string;
}): {
  title: string;
  organizationId: string;
  rationale: string;
  benefit: string;
  risks: string;
  operations: Array<Record<string, unknown>>;
  proposerEmployeeId?: string;
} {
  return {
    title: input.proposal.title,
    organizationId: input.organizationId,
    rationale: input.proposal.rationale,
    benefit: `Institutional evolution: ${input.proposal.kind}`,
    risks: input.proposal.capabilityImpact.join('; ') || 'Capability impact under review',
    operations: input.proposal.workforceOps.length
      ? input.proposal.workforceOps
      : [{ op: 'assign_recurring' }],
    ...(input.proposerEmployeeId ? { proposerEmployeeId: input.proposerEmployeeId } : {}),
  };
}

export function modelReplacementOp(employeeId: string, providerId: string, modelId: string): Record<string, unknown> {
  return { op: 'set_provider', employeeId, providerId, modelId };
}

export function employeeRetirementOp(employeeId: string): Record<string, unknown> {
  return { op: 'deactivate', employeeId };
}

export function reassignReportingOp(employeeId: string, reportsToEmployeeId?: string): Record<string, unknown> {
  return { op: 'reparent', employeeId, ...(reportsToEmployeeId ? { reportsToEmployeeId } : {}) };
}

export function createPositionOp(input: {
  positionId: string;
  unitId: string;
  title: string;
  responsibilities?: string[];
  requiredCapabilities?: string[];
  templateKey?: string;
}): Record<string, unknown> {
  return {
    op: 'create_position',
    positionId: input.positionId,
    unitId: input.unitId,
    title: input.title,
    ...(input.responsibilities ? { responsibilities: input.responsibilities } : {}),
    ...(input.requiredCapabilities ? { requiredCapabilities: input.requiredCapabilities } : {}),
    ...(input.templateKey ? { templateKey: input.templateKey } : {}),
  };
}
