import type { EvolutionChangeKind, EvolutionProposal } from './types.js';

export type EvolutionSignal = {
  kind: EvolutionChangeKind;
  title: string;
  rationale: string;
  evidence: string[];
  capabilityImpact: string[];
  protectAssignmentIds?: string[];
  workforceOps: Array<Record<string, unknown>>;
};

/** Detect reviewable organisational change proposals — never auto-apply. */
export function discoverEvolutionSignals(input: {
  singlePointsOfFailure: Array<{ title: string; onlyProviderId: string; capabilityId?: string }>;
  overloaded: Array<{ employeeId: string; title: string; openAssignments: number }>;
  redundantPairs: Array<{ a: string; b: string; overlap: number }>;
  repeatedFailures: Array<{ employeeId: string; title: string; failureCount: number }>;
  unreliableConfigs: Array<{ employeeId: string; title: string; issue: string }>;
}): EvolutionSignal[] {
  const signals: EvolutionSignal[] = [];

  for (const spof of input.singlePointsOfFailure.slice(0, 4)) {
    signals.push({
      kind: 'introduce_specialist',
      title: `Reduce SPOF: ${spof.title}`,
      rationale: `Capability depends on a single provider (${spof.onlyProviderId}).`,
      evidence: [`spof:${spof.capabilityId ?? spof.title}`],
      capabilityImpact: [spof.title],
      workforceOps: [],
    });
  }

  for (const item of input.overloaded.slice(0, 4)) {
    if (item.openAssignments < 4) continue;
    signals.push({
      kind: 'redistribute_responsibilities',
      title: `Unload ${item.title}`,
      rationale: `${item.openAssignments} open assignments on one employee.`,
      evidence: [`overload:${item.employeeId}:${item.openAssignments}`],
      capabilityImpact: ['capacity'],
      protectAssignmentIds: [],
      workforceOps: [],
    });
  }

  for (const pair of input.redundantPairs.slice(0, 3)) {
    if (pair.overlap < 2) continue;
    signals.push({
      kind: 'merge_functions',
      title: `Consolidate overlapping functions (${pair.a} / ${pair.b})`,
      rationale: `Capability overlap score ${pair.overlap}.`,
      evidence: [`overlap:${pair.a}:${pair.b}:${pair.overlap}`],
      capabilityImpact: ['consolidation'],
      workforceOps: [],
    });
  }

  for (const fail of input.repeatedFailures.slice(0, 3)) {
    if (fail.failureCount < 2) continue;
    signals.push({
      kind: 'replace_unreliable_config',
      title: `Review unreliable configuration: ${fail.title}`,
      rationale: `${fail.failureCount} repeated failures observed.`,
      evidence: [`failures:${fail.employeeId}:${fail.failureCount}`],
      capabilityImpact: ['reliability'],
      workforceOps: [{ op: 'set_provider', employeeId: fail.employeeId }],
    });
  }

  for (const bad of input.unreliableConfigs.slice(0, 3)) {
    signals.push({
      kind: 'model_replacement',
      title: `Replace runtime config for ${bad.title}`,
      rationale: bad.issue,
      evidence: [`config:${bad.employeeId}`],
      capabilityImpact: ['runtime'],
      workforceOps: [{ op: 'set_provider', employeeId: bad.employeeId }],
    });
  }

  return signals;
}

export function signalToProposal(input: {
  id: string;
  signal: EvolutionSignal;
  now: string;
}): EvolutionProposal {
  return {
    id: input.id,
    title: input.signal.title,
    kind: input.signal.kind,
    rationale: input.signal.rationale,
    evidence: input.signal.evidence,
    capabilityImpact: input.signal.capabilityImpact,
    protectAssignmentIds: input.signal.protectAssignmentIds ?? [],
    workforceOps: input.signal.workforceOps,
    status: 'proposed',
    createdAt: input.now,
    updatedAt: input.now,
  };
}

export function decideEvolutionProposal(
  proposal: EvolutionProposal,
  decision: 'approve' | 'reject',
  now: string,
  reason?: string,
): EvolutionProposal | { ok: false; message: string } {
  if (proposal.status !== 'proposed') return { ok: false, message: `Proposal is ${proposal.status}.` };
  if (decision === 'reject') {
    if (!reason?.trim()) return { ok: false, message: 'Rejection requires a reason.' };
    return {
      ...proposal,
      status: 'rejected',
      rejectionReason: reason.trim(),
      updatedAt: now,
    };
  }
  return { ...proposal, status: 'approved', updatedAt: now };
}

export function markEvolutionApplied(
  proposal: EvolutionProposal,
  linkedWorkforceProposalId: string,
  now: string,
): EvolutionProposal {
  return {
    ...proposal,
    status: 'applied',
    linkedWorkforceProposalId,
    updatedAt: now,
  };
}
