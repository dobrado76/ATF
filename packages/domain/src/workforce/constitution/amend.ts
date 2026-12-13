import type { ConstitutionAmendment, ConstitutionClause, ConstitutionDocument } from './types.js';

export function proposeAmendment(
  document: ConstitutionDocument,
  input: {
    id: string;
    title: string;
    rationale: string;
    impactAnalysis: string;
    proposedBy: string;
    changes: ConstitutionAmendment['changes'];
    expandsAuthority: boolean;
    advisorNote?: string;
    now: string;
  },
): { ok: true; document: ConstitutionDocument; amendment: ConstitutionAmendment } | { ok: false; message: string } {
  if (!input.title.trim() || !input.rationale.trim()) {
    return { ok: false, message: 'Amendment title and rationale are required.' };
  }
  if (!input.changes.length) {
    return { ok: false, message: 'Amendment must include at least one clause change.' };
  }
  const amendment: ConstitutionAmendment = {
    id: input.id,
    title: input.title.trim(),
    rationale: input.rationale.trim(),
    impactAnalysis: input.impactAnalysis.trim() || 'Impact analysis not supplied.',
    proposedBy: input.proposedBy,
    status: 'proposed',
    changes: input.changes,
    expandsAuthority: input.expandsAuthority,
    createdAt: input.now,
    ...(input.advisorNote ? { advisorNote: input.advisorNote } : {}),
  };
  return {
    ok: true,
    amendment,
    document: {
      ...document,
      amendments: [amendment, ...document.amendments].slice(0, 200),
      updatedAt: input.now,
    },
  };
}

function applyChanges(
  clauses: ConstitutionClause[],
  changes: ConstitutionAmendment['changes'],
  now: string,
): ConstitutionClause[] {
  let next = [...clauses];
  for (const change of changes) {
    if (change.op === 'retire') {
      next = next.map((clause) => (clause.id === change.clause.id
        ? { ...clause, status: 'retired', updatedAt: now }
        : clause));
      continue;
    }
    const existing = next.find((clause) => clause.id === change.clause.id);
    const upserted: ConstitutionClause = {
      ...change.clause,
      status: 'active',
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      rules: change.clause.rules ?? [],
      enforcementHook: change.clause.enforcementHook ?? (change.clause.kind === 'enforceable' ? 'work_engine' : 'none'),
    };
    next = existing
      ? next.map((clause) => (clause.id === upserted.id ? upserted : clause))
      : [...next, upserted];
  }
  return next;
}

export function decideAmendment(
  document: ConstitutionDocument,
  input: {
    amendmentId: string;
    decision: 'approved' | 'rejected';
    actor: string;
    now: string;
    note?: string;
    /** Required when the amendment expands authority. */
    allowAuthorityExpansion?: boolean;
  },
): { ok: true; document: ConstitutionDocument; amendment: ConstitutionAmendment } | { ok: false; message: string } {
  const amendment = document.amendments.find((item) => item.id === input.amendmentId);
  if (!amendment) return { ok: false, message: 'Amendment not found.' };
  if (amendment.status !== 'proposed') return { ok: false, message: 'Amendment is not open for decision.' };

  const allowedApprovers = new Set(document.approverPrincipalIds.length ? document.approverPrincipalIds : ['library-owner']);
  if (!allowedApprovers.has(input.actor) && input.actor !== 'library-owner') {
    return { ok: false, message: 'Only authorised humans may decide constitutional amendments.' };
  }

  if (input.decision === 'rejected') {
    const rejected: ConstitutionAmendment = {
      ...amendment,
      status: 'rejected',
      decidedAt: input.now,
      decidedBy: input.actor,
      ...(input.note ? { decisionNote: input.note } : {}),
    };
    return {
      ok: true,
      amendment: rejected,
      document: {
        ...document,
        amendments: document.amendments.map((item) => (item.id === rejected.id ? rejected : item)),
        updatedAt: input.now,
      },
    };
  }

  if (amendment.expandsAuthority && !input.allowAuthorityExpansion) {
    return {
      ok: false,
      message: 'This amendment expands institutional authority. Explicit human confirmation (allowAuthorityExpansion) is required.',
    };
  }

  // Self-amendment by workforce actor is already blocked by approver check; still refuse expansions without flag.
  const approved: ConstitutionAmendment = {
    ...amendment,
    status: 'approved',
    decidedAt: input.now,
    decidedBy: input.actor,
    ...(input.note ? { decisionNote: input.note } : {}),
  };

  return {
    ok: true,
    amendment: approved,
    document: {
      ...document,
      version: document.version + 1,
      clauses: applyChanges(document.clauses, amendment.changes, input.now),
      amendments: document.amendments.map((item) => (item.id === approved.id ? approved : item)),
      updatedAt: input.now,
    },
  };
}
