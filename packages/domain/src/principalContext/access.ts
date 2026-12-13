/**
 * Backend pre-retrieval privacy & authorisation engine for Principal Context Vaults.
 * Enforces owner-private defaults, business-library isolation, sensitive-note gating,
 * and instant revocation via policyEpoch.
 */

import { newId } from '../wiki/paths.js';
import type {
  AccessAuditEntry,
  AccessDecision,
  PrincipalAccessPolicy,
  PrincipalCallerContext,
  PrincipalNote,
  SensitivityLevel,
  VaultAccessGrant,
} from './types.js';

const HIGHLY_SENSITIVE_PATH_PATTERNS = [
  /(^|\/)08-personal-experience\//i,
  /(^|\/)it-is-hard-to-be-me\.md$/i,
  /(^|\/)personal-experience\//i,
];

const ELEVATED_CATEGORY_PATTERNS = [
  /^personal-experience$/i,
  /^tensions/i,
  /^values/i,
  /^review$/i,
];

export function classifyNoteSensitivity(
  relativePath: string,
  category: string,
  tags: readonly string[],
  policy?: Pick<PrincipalAccessPolicy, 'highlySensitivePaths'>,
): SensitivityLevel {
  const norm = relativePath.replaceAll('\\', '/').toLowerCase();
  if (
    policy?.highlySensitivePaths.some((p) => p.replaceAll('\\', '/').toLowerCase() === norm) ||
    HIGHLY_SENSITIVE_PATH_PATTERNS.some((re) => re.test(norm)) ||
    category.toLowerCase() === 'personal-experience' ||
    tags.some((t) => /^(lived-experience|highly-sensitive|intimate|personal-experience)$/i.test(t.trim()))
  ) {
    return 'highly-sensitive';
  }
  if (ELEVATED_CATEGORY_PATTERNS.some((re) => re.test(category.trim()))) {
    return 'elevated';
  }
  return 'standard';
}

export function createDefaultAccessPolicy(input: {
  vaultId: string;
  businessLibraryId: string;
  ownerPrincipalId: string;
  now?: string;
}): PrincipalAccessPolicy {
  return {
    vaultId: input.vaultId,
    businessLibraryId: input.businessLibraryId,
    ownerPrincipalId: input.ownerPrincipalId,
    defaultAccess: 'owner-private',
    restrictedPaths: [],
    highlySensitivePaths: ['08-Personal-Experience/It-Is-Hard-to-Be-Me.md'],
    grants: [],
    policyEpoch: 1,
    updatedAt: input.now ?? new Date().toISOString(),
  };
}

export function grantAdviserAccess(
  policy: PrincipalAccessPolicy,
  input: {
    granteeType: 'employee' | 'role';
    granteeId: string;
    granteeLabel: string;
    allowedCategories?: string[];
    allowHighlySensitive?: boolean;
    deniedPaths?: string[];
    grantedBy: string;
    now?: string;
  },
): PrincipalAccessPolicy {
  const now = input.now ?? new Date().toISOString();
  const existing = policy.grants.filter(
    (g) => !(g.granteeType === input.granteeType && g.granteeId === input.granteeId && !g.revokedAt),
  );
  const grant: VaultAccessGrant = {
    grantId: newId('pcgrant'),
    granteeType: input.granteeType,
    granteeId: input.granteeId,
    granteeLabel: input.granteeLabel,
    allowedCategories: [...(input.allowedCategories ?? [])],
    allowHighlySensitive: Boolean(input.allowHighlySensitive),
    deniedPaths: [...(input.deniedPaths ?? [])],
    grantedAt: now,
    grantedBy: input.grantedBy,
  };
  return {
    ...policy,
    grants: [...existing, grant],
    policyEpoch: policy.policyEpoch + 1,
    updatedAt: now,
  };
}

export function revokeAdviserAccess(
  policy: PrincipalAccessPolicy,
  granteeId: string,
  reason = 'Owner revoked access',
  now = new Date().toISOString(),
): PrincipalAccessPolicy {
  let changed = false;
  const grants = policy.grants.map((g) => {
    if (g.granteeId === granteeId && !g.revokedAt) {
      changed = true;
      return { ...g, revokedAt: now, revocationReason: reason };
    }
    return g;
  });
  if (!changed) return policy;
  return {
    ...policy,
    grants,
    policyEpoch: policy.policyEpoch + 1,
    updatedAt: now,
  };
}

export function restrictNotePath(
  policy: PrincipalAccessPolicy,
  relativePath: string,
  restricted: boolean,
  now = new Date().toISOString(),
): PrincipalAccessPolicy {
  const norm = relativePath.replaceAll('\\', '/');
  const set = new Set(policy.restrictedPaths.map((p) => p.replaceAll('\\', '/')));
  if (restricted) set.add(norm);
  else set.delete(norm);
  return {
    ...policy,
    restrictedPaths: [...set].sort(),
    policyEpoch: policy.policyEpoch + 1,
    updatedAt: now,
  };
}

/**
 * Evaluate whether `caller` is permitted to read/retrieve `note` BEFORE any text
 * is returned to search, preview, summary, export, or an AI model.
 */
export function evaluateNoteAccess(
  policy: PrincipalAccessPolicy,
  note: Pick<PrincipalNote, 'relativePath' | 'frontmatter' | 'sensitivity'>,
  caller: PrincipalCallerContext,
  options?: { allowHighlySensitiveForTask?: boolean },
): AccessDecision {
  const sensitivity = classifyNoteSensitivity(
    note.relativePath,
    note.frontmatter.category,
    note.frontmatter.tags,
    policy,
  );

  // 1. Strict business-library isolation: personal context NEVER leaks across businesses.
  if (caller.businessLibraryId !== policy.businessLibraryId) {
    return {
      allowed: false,
      reason: `Business-library isolation denied access: caller library "${caller.businessLibraryId}" does not match vault library "${policy.businessLibraryId}".`,
      policyEpoch: policy.policyEpoch,
      sensitivity,
    };
  }

  // 2. External callers are never permitted access to owner-private personal context.
  if (caller.callerKind === 'external') {
    return {
      allowed: false,
      reason: 'External callers cannot access principal personal context.',
      policyEpoch: policy.policyEpoch,
      sensitivity,
    };
  }

  // 3. The owning principal always has full access within their own business library.
  if (caller.callerKind === 'owner' && caller.callerId === policy.ownerPrincipalId) {
    return {
      allowed: true,
      reason: 'Owning principal access granted.',
      policyEpoch: policy.policyEpoch,
      sensitivity,
    };
  }

  // 4. Revoked or explicitly restricted notes are blocked for non-owners.
  const normPath = note.relativePath.replaceAll('\\', '/').toLowerCase();
  if (note.frontmatter.access === 'revoked') {
    return {
      allowed: false,
      reason: 'Note access has been revoked.',
      policyEpoch: policy.policyEpoch,
      sensitivity,
    };
  }
  if (policy.restrictedPaths.some((p) => p.replaceAll('\\', '/').toLowerCase() === normPath)) {
    return {
      allowed: false,
      reason: `Note "${note.relativePath}" is restricted to the owning principal only.`,
      policyEpoch: policy.policyEpoch,
      sensitivity,
    };
  }

  // 5. Non-owner agents/employees require an active, non-revoked grant.
  const activeGrants = policy.grants.filter((g) => {
    if (g.revokedAt) return false;
    if (g.granteeType === 'employee' && g.granteeId === caller.callerId) return true;
    if (g.granteeType === 'role' && caller.callerRole && g.granteeId.toLowerCase() === caller.callerRole.toLowerCase()) {
      return true;
    }
    return false;
  });

  if (activeGrants.length === 0) {
    return {
      allowed: false,
      reason: `No active principal-context grant for caller "${caller.callerId}" (role: ${caller.callerRole ?? 'none'}). Vault defaults to owner-private.`,
      policyEpoch: policy.policyEpoch,
      sensitivity,
    };
  }

  // Check if any active grant permits this note's path, category, and sensitivity.
  for (const grant of activeGrants) {
    if (grant.deniedPaths.some((p) => p.replaceAll('\\', '/').toLowerCase() === normPath)) {
      continue;
    }
    if (
      grant.allowedCategories.length > 0 &&
      !grant.allowedCategories.some((c) => c.toLowerCase() === note.frontmatter.category.toLowerCase())
    ) {
      continue;
    }
    if (sensitivity === 'highly-sensitive') {
      if (!grant.allowHighlySensitive) {
        return {
          allowed: false,
          reason: `Note "${note.relativePath}" is highly sensitive and grantee "${grant.granteeLabel}" does not have sensitive-context authorisation.`,
          policyEpoch: policy.policyEpoch,
          sensitivity,
        };
      }
      if (!caller.explicitSensitiveConsent && !options?.allowHighlySensitiveForTask) {
        return {
          allowed: false,
          reason: `Note "${note.relativePath}" is highly sensitive and requires task-appropriate relevance or explicit sensitive consent.`,
          policyEpoch: policy.policyEpoch,
          sensitivity,
        };
      }
    }
    return {
      allowed: true,
      reason: `Authorised via ${grant.granteeType} grant "${grant.granteeLabel}".`,
      policyEpoch: policy.policyEpoch,
      sensitivity,
    };
  }

  return {
    allowed: false,
    reason: `Caller "${caller.callerId}" does not have category/path permission for "${note.relativePath}".`,
    policyEpoch: policy.policyEpoch,
    sensitivity,
  };
}

export function filterAuthorisedNotes(
  policy: PrincipalAccessPolicy,
  notes: readonly PrincipalNote[],
  caller: PrincipalCallerContext,
  options?: { allowHighlySensitiveForTask?: boolean },
): { permitted: PrincipalNote[]; denied: Array<{ note: PrincipalNote; reason: string }> } {
  const permitted: PrincipalNote[] = [];
  const denied: Array<{ note: PrincipalNote; reason: string }> = [];
  for (const note of notes) {
    const decision = evaluateNoteAccess(policy, note, caller, options);
    if (decision.allowed) permitted.push(note);
    else denied.push({ note, reason: decision.reason });
  }
  return { permitted, denied };
}

export function createAuditEntry(input: {
  vaultId: string;
  businessLibraryId: string;
  action: AccessAuditEntry['action'];
  caller: PrincipalCallerContext;
  allowed: boolean;
  paths: string[];
  reason: string;
  now?: string;
}): AccessAuditEntry {
  return {
    auditId: newId('pcaudit'),
    at: input.now ?? new Date().toISOString(),
    vaultId: input.vaultId,
    businessLibraryId: input.businessLibraryId,
    action: input.action,
    callerId: input.caller.callerId,
    callerKind: input.caller.callerKind,
    allowed: input.allowed,
    noteCount: input.paths.length,
    paths: input.paths.slice(0, 50),
    reason: input.reason,
  };
}
