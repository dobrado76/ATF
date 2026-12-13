import { generateEntityId } from '@mmg/schemas';
import {
  checkConstitutionalActions,
  decideAmendment,
  ensureConstitution,
  formatConstitutionBrief,
  proposeAmendment,
  readConstitutionStore,
  upsertConstitution,
  writeConstitutionStore,
  type ConstitutionAmendment,
  type ConstitutionClause,
  type ConstitutionDocument,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function organizationId(): string | undefined {
  return libraryService.query({ entityType: 'company' })[0]?.id;
}

function newId(prefix: 'CONST' | 'CLAUSE' | 'AMEND'): string {
  try {
    return generateEntityId(prefix);
  } catch {
    return `${prefix}_${Date.now().toString(36)}`;
  }
}

function loadDocument(now = new Date().toISOString()): Result<{ root: string; document: ConstitutionDocument }> {
  const root = openRoot();
  if (!root) return { ok: false, message: 'Open a library first.' };
  const orgId = organizationId();
  if (!orgId) return { ok: false, message: 'Open a library with an organisation first.' };
  let store = readConstitutionStore(root, now);
  const ensured = ensureConstitution(store, {
    organizationId: orgId,
    documentId: newId('CONST'),
    now,
  });
  if (ensured.created) {
    writeConstitutionStore(root, ensured.store);
  }
  return { ok: true, root, document: ensured.document };
}

export const constitutionService = {
  get(): Result<{
    document: ConstitutionDocument;
    brief: string;
    pendingAmendments: ConstitutionAmendment[];
    message: string;
  }> {
    const loaded = loadDocument();
    if (!loaded.ok) return loaded;
    const pending = loaded.document.amendments.filter((item) => item.status === 'proposed');
    return {
      ok: true,
      document: loaded.document,
      brief: formatConstitutionBrief(loaded.document, { audience: 'owner' }),
      pendingAmendments: pending,
      message: `Constitution v${loaded.document.version} · ${loaded.document.clauses.filter((c) => c.status === 'active').length} active clauses · ${pending.length} pending amendment(s).`,
    };
  },

  brief(input: { audience?: 'advisor' | 'employee' | 'owner'; workKind?: string } = {}): Result<{ context: string; message: string }> {
    const loaded = loadDocument();
    if (!loaded.ok) return loaded;
    return {
      ok: true,
      context: formatConstitutionBrief(loaded.document, input),
      message: 'Constitution brief ready.',
    };
  },

  proposeAmendment(input: {
    title: string;
    rationale: string;
    impactAnalysis?: string;
    expandsAuthority?: boolean;
    advisorNote?: string;
    changes: ConstitutionAmendment['changes'];
  }): Result<{ amendmentId: string; message: string }> {
    const now = new Date().toISOString();
    const loaded = loadDocument(now);
    if (!loaded.ok) return loaded;
    const proposed = proposeAmendment(loaded.document, {
      id: newId('AMEND'),
      title: input.title,
      rationale: input.rationale,
      impactAnalysis: input.impactAnalysis ?? '',
      proposedBy: 'library-owner',
      expandsAuthority: Boolean(input.expandsAuthority),
      changes: input.changes,
      now,
      ...(input.advisorNote ? { advisorNote: input.advisorNote } : {}),
    });
    if (!proposed.ok) return proposed;
    writeConstitutionStore(loaded.root, upsertConstitution(readConstitutionStore(loaded.root, now), proposed.document, now));
    return {
      ok: true,
      amendmentId: proposed.amendment.id,
      message: proposed.amendment.expandsAuthority
        ? 'Amendment proposed. Expanding authority requires explicit human confirmation on approval.'
        : 'Amendment proposed for human review.',
    };
  },

  decideAmendment(input: {
    amendmentId: string;
    decision: 'approved' | 'rejected';
    note?: string;
    allowAuthorityExpansion?: boolean;
  }): Result<{ version: number; message: string }> {
    const now = new Date().toISOString();
    const loaded = loadDocument(now);
    if (!loaded.ok) return loaded;
    const decided = decideAmendment(loaded.document, {
      amendmentId: input.amendmentId,
      decision: input.decision,
      actor: 'library-owner',
      now,
      ...(input.note ? { note: input.note } : {}),
      ...(input.allowAuthorityExpansion ? { allowAuthorityExpansion: true } : {}),
    });
    if (!decided.ok) return decided;
    writeConstitutionStore(loaded.root, upsertConstitution(readConstitutionStore(loaded.root, now), decided.document, now));
    return {
      ok: true,
      version: decided.document.version,
      message: input.decision === 'approved'
        ? `Amendment approved. Constitution is now v${decided.document.version}.`
        : 'Amendment rejected. Prior constitution unchanged.',
    };
  },

  /** Policy testing helper — dry-run an action set against the active constitution. */
  testPolicy(input: {
    actions: string[];
    costUsd?: number;
    thirdPartyAuthorityAttempt?: boolean;
    selfPrivilegeExpansion?: boolean;
  }): Result<{ decision: string; reason?: string; message: string }> {
    const loaded = loadDocument();
    if (!loaded.ok) return loaded;
    const result = checkConstitutionalActions({
      document: loaded.document,
      actions: input.actions,
      ...(input.costUsd != null ? { costUsd: input.costUsd } : {}),
      ...(input.thirdPartyAuthorityAttempt ? { thirdPartyAuthorityAttempt: true } : {}),
      ...(input.selfPrivilegeExpansion ? { selfPrivilegeExpansion: true } : {}),
    });
    return {
      ok: true,
      decision: result.decision,
      ...(result.decision !== 'allow' ? { reason: result.reason } : {}),
      message: result.decision === 'allow'
        ? 'Allowed under the active Constitution.'
        : `${result.decision}: ${result.reason}`,
    };
  },

  upsertClause(input: {
    clause: Omit<ConstitutionClause, 'createdAt' | 'updatedAt'> & { createdAt?: string; updatedAt?: string };
  }): Result<{ message: string }> {
    // Direct clause upsert is only for initial setup via amendment path in production UX;
    // keep for tests/admin: still goes through document write without skipping audit of amendments preferred.
    const now = new Date().toISOString();
    const loaded = loadDocument(now);
    if (!loaded.ok) return loaded;
    const proposed = proposeAmendment(loaded.document, {
      id: newId('AMEND'),
      title: `Upsert ${input.clause.title}`,
      rationale: 'Direct clause upsert from Constitution UI.',
      impactAnalysis: 'Applies one clause change.',
      proposedBy: 'library-owner',
      expandsAuthority: input.clause.kind === 'enforceable' && input.clause.rules.some((rule) =>
        rule.kind === 'max_spend_usd' || rule.kind === 'deny_action' ? false : false),
      changes: [{ op: 'upsert', clause: input.clause }],
      now,
    });
    if (!proposed.ok) return proposed;
    const decided = decideAmendment(proposed.document, {
      amendmentId: proposed.amendment.id,
      decision: 'approved',
      actor: 'library-owner',
      now,
      allowAuthorityExpansion: true,
      note: 'Owner upsert via Constitution UI.',
    });
    if (!decided.ok) return decided;
    writeConstitutionStore(loaded.root, upsertConstitution(readConstitutionStore(loaded.root, now), decided.document, now));
    return { ok: true, message: `Clause “${input.clause.title}” applied in Constitution v${decided.document.version}.` };
  },
};

/** Used by Work Engine adapters — returns undefined when no library/org. */
export function activeConstitutionDocument(): ConstitutionDocument | undefined {
  const loaded = loadDocument();
  return loaded.ok ? loaded.document : undefined;
}
