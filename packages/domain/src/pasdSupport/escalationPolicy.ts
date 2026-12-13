import type {
  PasdActorContext,
  PasdEscalationPolicy,
  PasdInstanceContext,
  PasdPrivilegeEvaluation,
  PasdSupportCapability,
} from './escalationTypes.js';
import { PASD_ESCALATION_POLICY_SCHEMA, PASD_ESCALATION_SCHEMA_VERSION } from './escalationTypes.js';

export function defaultPasdEscalationPolicy(now = new Date().toISOString()): PasdEscalationPolicy {
  return {
    schema: PASD_ESCALATION_POLICY_SCHEMA,
    schemaVersion: PASD_ESCALATION_SCHEMA_VERSION,
    developmentEscalationAllowed: true,
    escalationRoleKeys: ['chief_of_staff', 'cto'],
    grantedActorIds: [],
    updatedAt: now,
  };
}

/**
 * Instance eligibility: local supervisor/owner path, or remote with pairing + library policy.
 * Instance id / HASH is identity context only — never sufficient alone.
 */
export function evaluateInstanceEscalationEligibility(instance: PasdInstanceContext): {
  eligible: boolean;
  reasons: string[];
} {
  const reasons: string[] = [];
  if (instance.location === 'none') {
    reasons.push('No library location — open a library first.');
    return { eligible: false, reasons };
  }
  if (instance.location === 'local') {
    reasons.push('Local instance is eligible for organisational escalation when the actor is authorised.');
    return { eligible: true, reasons };
  }
  // remote
  if (!instance.pairedConnected) {
    reasons.push('Remote instance is not paired/connected — escalation denied.');
    return { eligible: false, reasons };
  }
  if (!instance.developmentEscalationAllowed) {
    reasons.push('Library policy developmentEscalationAllowed=false for remote clients.');
    return { eligible: false, reasons };
  }
  reasons.push('Remote trusted pairing + library policy allow escalation eligibility (actor grants still required).');
  return { eligible: true, reasons };
}

export function evaluateActorEscalationEligibility(
  actor: PasdActorContext,
  policy: PasdEscalationPolicy,
): { eligible: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (actor.isLibraryOwner) {
    reasons.push('Library owner may escalate.');
    return { eligible: true, reasons };
  }
  if (policy.grantedActorIds.includes(actor.actorId)) {
    reasons.push('Actor id is on escalation grant list.');
    return { eligible: true, reasons };
  }
  const grants = new Set(actor.grantedCapabilities ?? []);
  if (grants.has('support.escalate_org') || grants.has('product.propose_improvement')) {
    reasons.push('Actor holds explicit escalation / propose-improvement capability.');
    return { eligible: true, reasons };
  }
  reasons.push('Actor lacks owner status, grant list membership, or escalate capability.');
  return { eligible: false, reasons };
}

export function evaluatePasdPrivileges(input: {
  instance: PasdInstanceContext;
  actor: PasdActorContext;
  policy: PasdEscalationPolicy;
}): PasdPrivilegeEvaluation {
  const capabilities = new Set<PasdSupportCapability>([
    'support.use',
    'support.live',
    'support.report_issue',
    'support.view_diagnostics',
  ]);
  const instanceEval = evaluateInstanceEscalationEligibility(input.instance);
  const actorEval = evaluateActorEscalationEligibility(input.actor, input.policy);
  const canEscalate = instanceEval.eligible && actorEval.eligible;
  if (canEscalate) {
    capabilities.add('support.escalate_org');
    capabilities.add('product.propose_improvement');
  }
  return {
    capabilities: [...capabilities],
    canReportIssue: true,
    canEscalateOrg: canEscalate,
    canProposeImprovement: canEscalate,
    instanceEligibleForEscalation: instanceEval.eligible,
    actorEligibleForEscalation: actorEval.eligible,
    reasons: [...instanceEval.reasons, ...actorEval.reasons],
    honesty:
      'Help is universal. Escalation is organisational privilege. Instance identity alone never authorises. Recipient is resolved from library workforce roles — not a hardcoded Cosner.',
  };
}
