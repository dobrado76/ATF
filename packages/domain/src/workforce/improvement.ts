import type { InterfaceInventory } from '../wiki/inventory.js';

export type GapStatus =
  | 'identified'
  | 'assessed'
  | 'proposed'
  | 'approved'
  | 'deferred'
  | 'rejected'
  | 'implementing'
  | 'implemented'
  | 'verified'
  | 'closed';

export type ResolutionKind =
  | 'no_action'
  | 'existing'
  | 'configuration'
  | 'documentation'
  | 'automation'
  | 'integration'
  | 'extension'
  | 'subsystem';

export type Capability = {
  id: string;
  title: string;
  operations: string[];
  limitations: string[];
  keywords: string[];
};

export type GapEvidence = { kind: string; ref: string; note?: string };

export type CapabilityGap = {
  id: string;
  title: string;
  organizationId: string;
  observedNeed: string;
  existingWorkaround?: string;
  operationalCost?: string;
  frequency?: string;
  affectedAssignmentIds?: string[];
  reporterEmployeeId?: string;
  reviewerEmployeeId?: string;
  proposedSolution?: string;
  expectedBenefit?: string;
  priority?: 'critical' | 'high' | 'medium' | 'low' | 'someday';
  status: GapStatus;
  relatedGapIds?: string[];
  evidence?: GapEvidence[];
  resolutionKind?: ResolutionKind;
  resolutionJustification?: string;
  capabilityId?: string;
  requiresDevelopment?: boolean;
  alternatives?: string[];
  affectedModules?: string[];
  architecturalImpact?: string;
  securityImplications?: string;
  migrationNotes?: string;
  testRequirements?: string[];
  acceptanceCriteria?: string[];
  rollbackStrategy?: string;
  estimatedEffort?: string;
  touchesGovernance?: boolean;
  governanceApprovedByHuman?: boolean;
  independentVerification?: boolean;
  workspaceRoot?: string;
  releaseCandidate?: string;
  previousVersion?: string;
  deploymentEligible?: boolean;
  rolledBack?: boolean;
  rollbackReason?: string;
  startupVerified?: boolean;
  operationalEvidence?: string;
  implementationTaskId?: string;
  correlationKey?: string;
};

export type Approver = {
  actorKind: string;
  reportsToEmployeeId?: string;
  status: string;
};

/** Capabilities MCC already has. Assessment uses this before recommending new code. */
export const MCC_CAPABILITIES: Capability[] = [
  {
    id: 'mailing-list',
    title: 'Mailing list visibility',
    operations: ['Read subscriber counts', 'Read subscription status', 'Read bounces and complaints'],
    limitations: ['Does not change subscriptions from MCC'],
    keywords: ['subscriber', 'subscribers', 'mailing', 'newsletter', 'resend', 'bounce', 'preference'],
  },
  {
    id: 'tasks',
    title: 'Tasks',
    operations: ['Create and track assignments', 'Move board cards', 'Schedule on the calendar'],
    limitations: ['Does not change Settings or credentials'],
    keywords: ['task', 'assignment', 'board', 'calendar', 'kanban'],
  },
  {
    id: 'projects',
    title: 'Projects',
    operations: ['List projects', 'Create a project', 'Update project fields'],
    limitations: ['Does not change Settings'],
    keywords: ['project', 'projects'],
  },
  {
    id: 'soe',
    title: 'SOE',
    operations: ['List SOEs', 'Read a section', 'Create or update working-copy records'],
    limitations: ['Does not change bucket credentials or configure screens'],
    keywords: ['soe', 'canon', 'dataset'],
  },
  {
    id: 'publishing',
    title: 'Publishing',
    operations: ['Schedule a post', 'Reconcile Buffer when work is pending'],
    limitations: ['Idle MCC does not poll Buffer'],
    keywords: ['buffer', 'publish', 'social'],
  },
  {
    id: 'workforce',
    title: 'Workforce',
    operations: ['Employees', 'Assignments', 'Dispatch', 'Proposals'],
    limitations: ['Live provider calls are not connected'],
    keywords: ['employee', 'workforce', 'dispatch'],
  },
  {
    id: 'blogs',
    title: 'Blogs',
    operations: ['Read an allowed blog', 'Draft and publish on an allowed blog'],
    limitations: ['An empty blog allowlist grants no blog', 'Does not publish to a blog outside the allowlist'],
    keywords: ['blog', 'journal', 'article', 'echo'],
  },
  {
    id: 'knowledge-wiki',
    title: 'Knowledge wiki',
    operations: ['Search the wiki', 'Read an authorized wiki page', 'Propose a wiki change set'],
    limitations: ['Does not write the vault without review', 'Does not grant shell or filesystem authority'],
    keywords: ['wiki', 'knowledge', 'obsidian', 'vault'],
  },
];

/** The interface inventory extends the catalogue. It does not replace tool registration or authorize(). */
export function capabilitiesFromInventory(inventory: InterfaceInventory, base: readonly Capability[] = MCC_CAPABILITIES): Capability[] {
  return [
    ...base.filter((item) => item.id !== 'mcc-interface-inventory'),
    {
      id: 'mcc-interface-inventory',
      title: 'Discovered MCC interfaces',
      operations: inventory.items.map((item) => item.name),
      limitations: ['This list is a static scan and is not complete.', 'Wiki text is not a tool registration.'],
      keywords: ['inventory'],
    },
  ];
}

const CONSEQUENTIAL = new Set<ResolutionKind>(['integration', 'extension', 'subsystem']);
const GOVERNANCE = ['permission', 'authority', 'approval', 'credential', 'budget', 'deployment', 'audit', 'rollback'];
const ALTERNATIVES = ['existing capability', 'configuration', 'documentation', 'automation', 'integration', 'extension', 'subsystem'];

export function correlationKey(text: string): string {
  const words = text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter((word) => word.length > 4);
  return [...new Set(words)].sort().slice(0, 6).join(' ');
}

export function assessGap(gap: Pick<CapabilityGap, 'title' | 'observedNeed' | 'proposedSolution'>, catalogue: readonly Capability[] = MCC_CAPABILITIES): {
  resolutionKind: ResolutionKind;
  justification: string;
  capabilityId?: string;
  requiresDevelopment: boolean;
  touchesGovernance: boolean;
} {
  const text = `${gap.title} ${gap.observedNeed} ${gap.proposedSolution ?? ''}`.toLowerCase();
  const touchesGovernance = GOVERNANCE.some((word) => text.includes(word));
  if (touchesGovernance && /without approval|own authority|bypass|silently weaken|weaken/.test(text)) {
    return {
      resolutionKind: 'no_action',
      justification: 'This would weaken a safeguard. No code change is recommended.',
      requiresDevelopment: false,
      touchesGovernance: true,
    };
  }
  const match = bestCapability(text, catalogue);
  if (match) {
    return {
      resolutionKind: 'existing',
      capabilityId: match.id,
      justification: `Existing capability “${match.title}” covers this: ${match.operations.join('; ')}. No new code.`,
      requiresDevelopment: false,
      touchesGovernance,
    };
  }
  if (text.includes('configur')) {
    return { resolutionKind: 'configuration', justification: 'A configuration or instruction change is enough. No new subsystem.', requiresDevelopment: false, touchesGovernance };
  }
  if (text.includes('document') || text.includes('instruction')) {
    return { resolutionKind: 'documentation', justification: 'Document or clarify the existing capability before writing code.', requiresDevelopment: false, touchesGovernance };
  }
  if (text.includes('automat')) {
    return { resolutionKind: 'automation', justification: 'Compose existing MCC tools. New source is not the first recommendation.', requiresDevelopment: false, touchesGovernance };
  }
  if (text.includes('integrat')) {
    return { resolutionKind: 'integration', justification: 'No existing capability matches. An integration is the smallest new surface.', requiresDevelopment: true, touchesGovernance };
  }
  if (text.includes('subsystem') || text.includes('new application')) {
    return { resolutionKind: 'subsystem', justification: 'A new subsystem was requested after no existing capability matched.', requiresDevelopment: true, touchesGovernance };
  }
  return {
    resolutionKind: 'extension',
    justification: 'No existing capability, configuration, or automation matches. Extend MCC rather than adding a subsystem.',
    requiresDevelopment: true,
    touchesGovernance,
  };
}

function bestCapability(text: string, catalogue: readonly Capability[]): Capability | undefined {
  let best: { capability: Capability; score: number } | undefined;
  for (const capability of catalogue) {
    const hits = capability.keywords.filter((keyword) => text.includes(keyword));
    const score = hits.length >= 2 || hits.some((keyword) => keyword.length >= 9) ? hits.length : 0;
    if (score > 0 && (!best || score > best.score)) best = { capability, score };
  }
  return best?.capability;
}

export function applyAssessment(gap: CapabilityGap, assessment: ReturnType<typeof assessGap>): CapabilityGap {
  const consequential = assessment.requiresDevelopment && CONSEQUENTIAL.has(assessment.resolutionKind);
  return {
    ...gap,
    status: consequential ? 'proposed' : 'assessed',
    resolutionKind: assessment.resolutionKind,
    resolutionJustification: assessment.justification,
    capabilityId: assessment.capabilityId,
    requiresDevelopment: assessment.requiresDevelopment,
    touchesGovernance: assessment.touchesGovernance,
    correlationKey: gap.correlationKey ?? correlationKey(`${gap.title} ${gap.observedNeed}`),
    alternatives: ALTERNATIVES,
    rollbackStrategy: 'Keep the previous verified build. The running MCC process does not replace its own files.',
    acceptanceCriteria: ['Operational evidence shows the original limitation no longer blocks the work.'],
    testRequirements: consequential ? ['Automated test for the change', 'Independent QA'] : ['Confirm the existing capability meets the need'],
    securityImplications: assessment.touchesGovernance ? 'Touches a governance boundary.' : 'No governance boundary identified.',
    proposedSolution: gap.proposedSolution ?? assessment.justification,
    estimatedEffort: consequential ? 'Development assignment after approval' : 'No new code',
  };
}

export function ingestGap(input: {
  gaps: readonly CapabilityGap[];
  id: string;
  organizationId: string;
  title: string;
  observedNeed: string;
  reporterEmployeeId?: string;
  reviewerEmployeeId?: string;
  affectedAssignmentIds?: string[];
  existingWorkaround?: string;
  operationalCost?: string;
  frequency?: string;
  expectedBenefit?: string;
  proposedSolution?: string;
}): { gaps: CapabilityGap[]; gap: CapabilityGap; correlated: boolean } {
  const draft: CapabilityGap = {
    id: input.id,
    title: input.title,
    organizationId: input.organizationId,
    observedNeed: input.observedNeed,
    status: 'identified',
    reporterEmployeeId: input.reporterEmployeeId,
    reviewerEmployeeId: input.reviewerEmployeeId,
    affectedAssignmentIds: input.affectedAssignmentIds,
    existingWorkaround: input.existingWorkaround,
    operationalCost: input.operationalCost,
    frequency: input.frequency,
    expectedBenefit: input.expectedBenefit,
    proposedSolution: input.proposedSolution,
    priority: 'medium',
    evidence: [{ kind: 'observation', ref: input.reporterEmployeeId ?? 'control-plane', note: input.observedNeed }],
  };
  const assessed = applyAssessment(draft, assessGap(draft));
  const prior = input.gaps.find((gap) =>
    !['rejected', 'closed'].includes(gap.status)
    && (gap.correlationKey === assessed.correlationKey
      || (assessed.capabilityId != null && gap.capabilityId === assessed.capabilityId)),
  );
  if (!prior) return { gaps: [...input.gaps, assessed], gap: assessed, correlated: false };
  const merged: CapabilityGap = {
    ...prior,
    evidence: [...(prior.evidence ?? []), { kind: 'report', ref: input.reporterEmployeeId ?? input.id, note: input.observedNeed }],
    relatedGapIds: [...new Set([...(prior.relatedGapIds ?? []), input.id])],
    affectedAssignmentIds: [...new Set([...(prior.affectedAssignmentIds ?? []), ...(input.affectedAssignmentIds ?? [])])],
  };
  return {
    correlated: true,
    gap: merged,
    gaps: input.gaps.map((gap) => (gap.id === prior.id ? merged : gap)),
  };
}

function approvingHuman(actor: Approver | null): boolean {
  return !!actor && actor.actorKind === 'human' && !actor.reportsToEmployeeId && actor.status === 'active';
}

export function reviewGap(
  gap: CapabilityGap,
  decision: 'approve' | 'amend' | 'reject' | 'defer',
  actor: Approver | null,
  amendment?: string,
): { ok: true; gap: CapabilityGap } | { ok: false; message: string } {
  if (!approvingHuman(actor)) return { ok: false, message: 'An approving human must make this decision. A job title is not enough.' };
  if (gap.resolutionKind === 'no_action') return { ok: false, message: 'No change is recommended, so there is nothing to approve.' };
  if (!gap.requiresDevelopment && decision === 'approve') {
    return { ok: false, message: 'This assessment does not need a code approval. Record the operational outcome instead.' };
  }
  if (decision === 'reject') return { ok: true, gap: { ...gap, status: 'rejected' } };
  if (decision === 'defer') return { ok: true, gap: { ...gap, status: 'deferred' } };
  if (decision === 'amend') {
    return { ok: true, gap: { ...gap, status: 'proposed', proposedSolution: amendment?.trim() || gap.proposedSolution } };
  }
  if (decision !== 'approve') return { ok: false, message: 'Unknown review decision.' };
  if (gap.status !== 'proposed' && gap.status !== 'deferred') {
    return { ok: false, message: 'Only a proposal can be approved.' };
  }
  return {
    ok: true,
    gap: { ...gap, status: 'approved', governanceApprovedByHuman: gap.touchesGovernance ? true : gap.governanceApprovedByHuman },
  };
}

export function startImplementation(
  gap: CapabilityGap,
  workspace: { liveRoot: string; workspaceRoot: string },
): { ok: true; gap: CapabilityGap } | { ok: false; message: string } {
  if (gap.status !== 'approved') return { ok: false, message: 'Consequential changes are not implemented before approval.' };
  if (!gap.requiresDevelopment) return { ok: false, message: 'This gap does not require new code.' };
  if (gap.touchesGovernance && !gap.independentVerification) {
    return { ok: false, message: 'A governance change needs independent verification before implementation.' };
  }
  const isolated = isolatedWorkspace(workspace.liveRoot, workspace.workspaceRoot);
  if (!isolated.ok) return isolated;
  return { ok: true, gap: { ...gap, status: 'implementing', workspaceRoot: isolated.workspaceRoot } };
}

export function isolatedWorkspace(liveRoot: string, workspaceRoot: string): { ok: true; workspaceRoot: string } | { ok: false; message: string } {
  const live = normalize(liveRoot);
  const workspace = normalize(workspaceRoot);
  if (!live || !workspace) return { ok: false, message: 'A live root and a separate workspace are required.' };
  if (workspace === live) return { ok: false, message: 'The running MCC tree cannot be the development workspace.' };
  const insideLive = workspace.startsWith(`${live}/`);
  const worktree = workspace.includes('/.worktrees/') || workspace.includes('/worktrees/');
  if (insideLive && !worktree) return { ok: false, message: 'The workspace must be an isolated worktree, not a folder in the running tree.' };
  return { ok: true, workspaceRoot: workspace };
}

function normalize(value: string): string {
  return value.trim().replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase();
}

export function recordQa(gap: CapabilityGap, independent: boolean): { ok: true; gap: CapabilityGap } | { ok: false; message: string } {
  if (!independent) return { ok: false, message: 'QA must be independent of the implementer.' };
  if (!['approved', 'implementing', 'implemented'].includes(gap.status)) {
    return { ok: false, message: 'QA applies to an approved change.' };
  }
  return { ok: true, gap: { ...gap, independentVerification: true } };
}

export function recordImplementation(gap: CapabilityGap, input: { testsPassed: boolean; diffRef: string }): { ok: true; gap: CapabilityGap } | { ok: false; message: string } {
  if (gap.status !== 'implementing') return { ok: false, message: 'Implementation has not been approved to start.' };
  if (!input.testsPassed) return { ok: false, message: 'Tests did not pass. The gap stays open.' };
  if (!input.diffRef.trim()) return { ok: false, message: 'A diff reference is required.' };
  return {
    ok: true,
    gap: {
      ...gap,
      status: 'implemented',
      evidence: [...(gap.evidence ?? []), { kind: 'diff', ref: input.diffRef, note: 'Tests passed. This is not operational verification.' }],
    },
  };
}

export function stageRelease(gap: CapabilityGap): { ok: true; gap: CapabilityGap } | { ok: false; message: string } {
  if (gap.status !== 'implemented') return { ok: false, message: 'A release candidate follows a recorded implementation.' };
  if (!gap.independentVerification) return { ok: false, message: 'Independent QA is required before a release candidate.' };
  return { ok: true, gap: { ...gap, releaseCandidate: `candidate-${gap.id}`, previousVersion: gap.previousVersion ?? 'current' } };
}

export function approveDeployment(gap: CapabilityGap, actor: Approver | null): { ok: true; gap: CapabilityGap } | { ok: false; message: string } {
  if (!approvingHuman(actor)) return { ok: false, message: 'Deployment eligibility requires the approving human.' };
  if (!gap.releaseCandidate) return { ok: false, message: 'There is no release candidate.' };
  return { ok: true, gap: { ...gap, deploymentEligible: true } };
}

export function installCandidate(gap: CapabilityGap): { ok: false; message: string; gap: CapabilityGap } {
  return {
    ok: false,
    gap,
    message: gap.deploymentEligible
      ? 'The running MCC process cannot install a replacement of itself. An external updater applies the candidate and can restore the previous verified version.'
      : 'This candidate is not eligible for deployment.',
  };
}

export function recordRollback(gap: CapabilityGap, reason: string): CapabilityGap {
  return {
    ...gap,
    rolledBack: true,
    startupVerified: false,
    deploymentEligible: false,
    status: 'approved',
    rollbackReason: reason,
    releaseCandidate: undefined,
  };
}

export function verifyOutcome(gap: CapabilityGap, operationalEvidence: string): { ok: true; gap: CapabilityGap } | { ok: false; message: string } {
  if (!operationalEvidence.trim()) return { ok: false, message: 'Operational evidence is required. Passing tests do not close the gap.' };
  if (gap.requiresDevelopment) {
    if (gap.status !== 'implemented') return { ok: false, message: 'Development is not ready for operational verification.' };
    if (!gap.independentVerification) return { ok: false, message: 'Independent QA is still missing.' };
  } else if (!['assessed', 'implemented', 'verified'].includes(gap.status)) {
    return { ok: false, message: 'The assessment is not ready to verify.' };
  }
  return { ok: true, gap: { ...gap, status: 'verified', operationalEvidence: operationalEvidence.trim(), startupVerified: true } };
}

export function closeGap(gap: CapabilityGap): { ok: true; gap: CapabilityGap } | { ok: false; message: string } {
  if (gap.status !== 'verified') return { ok: false, message: 'Close the gap only after operational verification.' };
  return { ok: true, gap: { ...gap, status: 'closed' } };
}
