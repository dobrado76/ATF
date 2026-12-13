import type { ConstitutionClause, ConstitutionDocument, PolicyRule } from './types.js';

export type ConstitutionalDecision =
  | { decision: 'allow' }
  | { decision: 'deny'; reason: string; clauseId: string; rule: PolicyRule }
  | { decision: 'needs_approval'; reason: string; clauseId: string; rule: PolicyRule };

function activeEnforceable(doc: ConstitutionDocument): ConstitutionClause[] {
  return doc.clauses.filter((clause) => clause.status === 'active' && clause.kind === 'enforceable');
}

/**
 * Check Work Engine actions against enforceable constitutional rules.
 * Platform security and Constitution outrank skills, retrieved docs, and employee instructions.
 */
export function checkConstitutionalActions(input: {
  document: ConstitutionDocument;
  actions: readonly string[];
  /** Estimated or actual spend for the work unit. */
  costUsd?: number;
  /** True when a skill/retrieved document is attempting to grant authority. */
  thirdPartyAuthorityAttempt?: boolean;
  /** True when the workforce tries to expand its own privileges / amend constitution. */
  selfPrivilegeExpansion?: boolean;
  selfAmendConstitution?: boolean;
  /** Actions already granted by explicit human approval for this step. */
  grantedActions?: readonly string[];
}): ConstitutionalDecision {
  const granted = new Set(input.grantedActions ?? []);
  const clauses = activeEnforceable(input.document);

  if (input.selfAmendConstitution) {
    for (const clause of clauses) {
      const rule = clause.rules.find((item) => item.kind === 'forbid_self_amend_constitution');
      if (rule && rule.kind === 'forbid_self_amend_constitution') {
        return { decision: 'deny', reason: rule.reason, clauseId: clause.id, rule };
      }
    }
  }

  if (input.selfPrivilegeExpansion) {
    for (const clause of clauses) {
      const rule = clause.rules.find((item) => item.kind === 'forbid_self_privilege_expansion');
      if (rule && rule.kind === 'forbid_self_privilege_expansion') {
        return { decision: 'deny', reason: rule.reason, clauseId: clause.id, rule };
      }
    }
  }

  if (input.thirdPartyAuthorityAttempt) {
    for (const clause of clauses) {
      const rule = clause.rules.find((item) => item.kind === 'forbid_third_party_authority_grant');
      if (rule && rule.kind === 'forbid_third_party_authority_grant') {
        return { decision: 'deny', reason: rule.reason, clauseId: clause.id, rule };
      }
    }
  }

  for (const action of input.actions) {
    for (const clause of clauses) {
      for (const rule of clause.rules) {
        if (rule.kind === 'deny_action' && rule.action === action) {
          return { decision: 'deny', reason: rule.reason, clauseId: clause.id, rule };
        }
        if (rule.kind === 'require_human_approval' && rule.action === action && !granted.has(action)) {
          return { decision: 'needs_approval', reason: rule.reason, clauseId: clause.id, rule };
        }
      }
    }
  }

  if (input.costUsd != null) {
    for (const clause of clauses) {
      for (const rule of clause.rules) {
        if (rule.kind === 'max_spend_usd' && input.costUsd > rule.amount && !granted.has('exceed_budget') && !granted.has('financial_commitment')) {
          return {
            decision: 'needs_approval',
            reason: `${rule.reason} (cost $${input.costUsd} > $${rule.amount}).`,
            clauseId: clause.id,
            rule,
          };
        }
      }
    }
  }

  return { decision: 'allow' };
}

/** Skills / retrieved docs sit at the bottom of the authority hierarchy. */
export function lowerInstructionMayOverride(layer: 'skills_and_retrieved_documents' | 'position_assignment_instructions'): false {
  void layer;
  return false;
}
