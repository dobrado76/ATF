import { latentNeedFingerprint } from './fingerprint.js';
import type { LatentNeed, LatentNeedKind, PreferenceEvidence, PreferenceStore } from './types.js';

export type LatentNeedSeed = {
  statement: string;
  kind: LatentNeedKind;
  evidence: PreferenceEvidence[];
  relatedPreferenceIds?: string[];
};

/**
 * Latent needs are hypotheses about unstated needs — never confirmed preferences.
 * Require concrete friction/evidence; reject generic wish-list wording.
 */
export function proposeLatentNeeds(
  store: PreferenceStore,
  seeds: readonly LatentNeedSeed[],
  input: { id: (index: number) => string; now: string },
): { store: PreferenceStore; created: LatentNeed[] } {
  const created: LatentNeed[] = [];
  let next = store;
  let index = 0;
  for (const seed of seeds) {
    if (!isMaterialNeed(seed.statement, seed.evidence)) continue;
    const fingerprint = latentNeedFingerprint(seed.statement);
    if (next.latentNeeds.some((item) => item.fingerprint === fingerprint && item.status !== 'rejected')) continue;
    if (next.latentNeeds.some((item) => item.fingerprint === fingerprint && item.status === 'rejected')) continue;
    const need: LatentNeed = {
      id: input.id(++index),
      fingerprint,
      statement: seed.statement.trim(),
      kind: seed.kind,
      evidence: seed.evidence.slice(0, 8),
      relatedPreferenceIds: seed.relatedPreferenceIds ?? [],
      status: 'proposed',
      createdAt: input.now,
      updatedAt: input.now,
    };
    created.push(need);
    next = { ...next, updatedAt: input.now, latentNeeds: [...next.latentNeeds, need] };
  }
  return { store: next, created };
}

export function resolveLatentNeed(
  store: PreferenceStore,
  input: { needId: string; status: LatentNeed['status']; actor: string; now: string; rejectionReason?: string },
): { ok: true; store: PreferenceStore; need: LatentNeed } | { ok: false; message: string } {
  const current = store.latentNeeds.find((item) => item.id === input.needId);
  if (!current) return { ok: false, message: 'Latent need not found.' };
  if (input.status === 'rejected' && !input.rejectionReason?.trim()) {
    return { ok: false, message: 'Rejecting a latent need requires a short reason so it is not quietly reintroduced.' };
  }
  const need: LatentNeed = {
    ...current,
    status: input.status,
    updatedAt: input.now,
    ...(input.rejectionReason ? { rejectionReason: input.rejectionReason.trim() } : {}),
  };
  return {
    ok: true,
    store: {
      ...store,
      updatedAt: input.now,
      latentNeeds: store.latentNeeds.map((item) => (item.id === need.id ? need : item)),
    },
    need,
  };
}

export function latentNeedsFromSignals(input: {
  repeatedManualTitles?: readonly string[];
  unresolvedLimitations?: readonly string[];
  strategicGaps?: readonly string[];
  now: string;
}): LatentNeedSeed[] {
  const seeds: LatentNeedSeed[] = [];
  const titles = input.repeatedManualTitles ?? [];
  if (titles.length >= 3) {
    seeds.push({
      statement: `Recurring manual work around “${titles[0]}” appears at least ${titles.length} times — automation or a dedicated workflow may be warranted.`,
      kind: 'observed',
      evidence: titles.slice(0, 5).map((title, index) => ({
        kind: 'repeated_manual_work',
        ref: `attention:repeated:${index}`,
        note: title,
        at: input.now,
      })),
    });
  }
  for (const limitation of (input.unresolvedLimitations ?? []).slice(0, 5)) {
    if (limitation.length < 24) continue;
    seeds.push({
      statement: `Unresolved operational limitation: ${limitation.slice(0, 200)}`,
      kind: 'inferred',
      evidence: [{ kind: 'limitation', ref: 'operations', note: limitation.slice(0, 120), at: input.now }],
    });
  }
  for (const gap of (input.strategicGaps ?? []).slice(0, 5)) {
    if (gap.length < 24) continue;
    seeds.push({
      statement: `Capability implied by strategic goals but missing: ${gap.slice(0, 200)}`,
      kind: 'inferred',
      evidence: [{ kind: 'strategic_gap', ref: 'org-brief/objectives', note: gap.slice(0, 120), at: input.now }],
    });
  }
  return seeds;
}

function isMaterialNeed(statement: string, evidence: readonly PreferenceEvidence[]): boolean {
  if (statement.trim().length < 40) return false;
  if (/\b(ai|llm|chatbot|dashboard|mobile app)\b/i.test(statement) && evidence.length < 2 && /nice to have|would be cool|wishlist/i.test(statement)) {
    return false;
  }
  return evidence.length > 0;
}
