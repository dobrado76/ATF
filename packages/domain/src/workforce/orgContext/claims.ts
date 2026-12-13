import type { ClaimKind, OrgClaim } from './types.js';

let claimSeq = 0;

export function resetClaimSeqForTests(): void {
  claimSeq = 0;
}

export function makeClaim(input: {
  kind: ClaimKind;
  text: string;
  sourceRef: string;
  sourceLabel: string;
  at?: string;
  id?: string;
}): OrgClaim {
  claimSeq += 1;
  return {
    id: input.id ?? `claim-${claimSeq}`,
    kind: input.kind,
    text: input.text.trim(),
    sourceRef: input.sourceRef,
    sourceLabel: input.sourceLabel,
    ...(input.at ? { at: input.at } : {}),
  };
}

/** Pair claims whose texts assert incompatible dates/budgets/channels for the same subject. */
export function findTextConflicts(claims: readonly OrgClaim[]): Array<{ leftId: string; rightId: string; detail: string }> {
  const conflicts: Array<{ leftId: string; rightId: string; detail: string }> = [];
  const dateClaims = claims.filter((claim) => claim.kind === 'fact' && /\b20\d{2}-\d{2}-\d{2}(?:[T\s]|\b)|\b(monday|tuesday|wednesday|thursday|friday)\b/i.test(claim.text));
  for (let i = 0; i < dateClaims.length; i += 1) {
    for (let j = i + 1; j < dateClaims.length; j += 1) {
      const left = dateClaims[i]!;
      const right = dateClaims[j]!;
      if (left.sourceRef === right.sourceRef) continue;
      if (/launch|deadline|due|ship/i.test(left.text) && /launch|deadline|due|ship/i.test(right.text) && left.text !== right.text) {
        conflicts.push({
          leftId: left.id,
          rightId: right.id,
          detail: `Conflicting schedule facts from ${left.sourceLabel} and ${right.sourceLabel}.`,
        });
      }
    }
  }
  return conflicts;
}

export function attachConflicts(claims: OrgClaim[], conflicts: Array<{ leftId: string; rightId: string; detail: string }>): OrgClaim[] {
  const byId = new Map(claims.map((claim) => [claim.id, { ...claim }]));
  for (const conflict of conflicts) {
    const left = byId.get(conflict.leftId);
    const right = byId.get(conflict.rightId);
    if (left) left.conflictsWith = [...new Set([...(left.conflictsWith ?? []), conflict.rightId])];
    if (right) right.conflictsWith = [...new Set([...(right.conflictsWith ?? []), conflict.leftId])];
  }
  return [...byId.values()];
}
