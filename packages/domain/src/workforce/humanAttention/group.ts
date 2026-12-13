import type { ApprovalBundle, ApprovalScopeCard } from './types.js';

/**
 * Group related low-risk proposals for review while preserving individual scope and auditability.
 * Silence is never approval. Similar prior acceptances do not auto-approve unless policy says so.
 */
export function buildApprovalBundle(input: {
  id: string;
  title: string;
  now: string;
  scopes: ApprovalScopeCard[];
  groupLowRisk: boolean;
}): ApprovalBundle | { ok: false; message: string } {
  if (!input.scopes.length) return { ok: false, message: 'Nothing to group.' };
  const eligible = input.groupLowRisk
    ? input.scopes.filter((item) => item.risk === 'low' && !item.mandatory && !item.expired)
    : [];
  if (eligible.length < 2) {
    return { ok: false, message: 'Need at least two low-risk, non-mandatory, non-expired scopes to group.' };
  }
  return {
    id: input.id,
    title: input.title.trim() || 'Grouped low-risk approvals',
    memberIds: eligible.map((item) => item.id),
    scopes: eligible,
    createdAt: input.now,
    status: 'open',
  };
}

export function makeApprovalScope(input: {
  id: string;
  sourceKind: ApprovalScopeCard['sourceKind'];
  sourceId: string;
  requestedAction: string;
  expectedConsequence: string;
  relevantRisk: string;
  resourcesAuthorised?: string[];
  boundaries?: string[];
  expiresAt?: string;
  now: string;
  risk: ApprovalScopeCard['risk'];
  mandatory: boolean;
  category: ApprovalScopeCard['category'];
}): ApprovalScopeCard {
  const expired = Boolean(input.expiresAt && Date.parse(input.expiresAt) <= Date.parse(input.now));
  return {
    id: input.id,
    sourceKind: input.sourceKind,
    sourceId: input.sourceId,
    requestedAction: input.requestedAction,
    expectedConsequence: input.expectedConsequence,
    relevantRisk: input.relevantRisk,
    resourcesAuthorised: input.resourcesAuthorised ?? [],
    boundaries: input.boundaries ?? ['No silent approval', 'Scope limited to requested action'],
    ...(input.expiresAt ? { expiresAt: input.expiresAt } : {}),
    expired,
    risk: input.risk,
    mandatory: input.mandatory,
    category: input.category,
  };
}

/** Deciding a bundle still requires an explicit decision per scope (or explicit batch with listed ids). */
export function assertExplicitApproval(input: {
  scopeIds: string[];
  decidedIds: string[];
  silenceIsNotApproval: true;
}): { ok: true } | { ok: false; message: string } {
  const decided = new Set(input.decidedIds);
  const missing = input.scopeIds.filter((id) => !decided.has(id));
  if (missing.length) {
    return { ok: false, message: `Silence is not approval. Missing explicit decisions for: ${missing.join(', ')}.` };
  }
  return { ok: true };
}

export function similarAutoApproveAllowed(allowSimilarAutoApprove: boolean): boolean {
  return allowSimilarAutoApprove === true;
}
