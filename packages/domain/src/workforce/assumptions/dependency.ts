import type { AssumptionImpactReport, AssumptionRecord, AssumptionStore, AssumptionSubjectRef } from './types.js';

export type AssumptionLinkIndex = {
  /** subjectKey → assumption ids that list it as subject or dependent */
  bySubject: Map<string, string[]>;
  /** assumption id → outbound dependent keys */
  byAssumption: Map<string, string[]>;
};

export function subjectKey(ref: AssumptionSubjectRef): string {
  return `${ref.kind}:${ref.id}`;
}

export function buildAssumptionLinkIndex(store: AssumptionStore): AssumptionLinkIndex {
  const bySubject = new Map<string, string[]>();
  const byAssumption = new Map<string, string[]>();
  for (const item of store.assumptions) {
    const keys = [...item.subjects, ...item.dependents].map(subjectKey);
    byAssumption.set(item.id, [...new Set(keys)]);
    for (const key of keys) {
      const list = bySubject.get(key) ?? [];
      list.push(item.id);
      bySubject.set(key, list);
    }
  }
  return { bySubject, byAssumption };
}

/** Direct + transitive dependents via shared subjects (work → decision → project). Caps depth to avoid cycles. */
export function traverseAssumptionImpact(
  store: AssumptionStore,
  assumptionId: string,
  opts: { maxDepth?: number } = {},
): AssumptionImpactReport | undefined {
  const assumption = store.assumptions.find((item) => item.id === assumptionId);
  if (!assumption) return undefined;
  const index = buildAssumptionLinkIndex(store);
  const direct = uniqueRefs(assumption.dependents.length ? assumption.dependents : assumption.subjects);
  const transitive: AssumptionSubjectRef[] = [];
  const seen = new Set(direct.map(subjectKey));
  const queue = direct.map((ref) => ({ ref, depth: 0 }));
  const maxDepth = opts.maxDepth ?? 4;

  while (queue.length) {
    const { ref, depth } = queue.shift()!;
    if (depth >= maxDepth) continue;
    const relatedAssumptionIds = index.bySubject.get(subjectKey(ref)) ?? [];
    for (const otherId of relatedAssumptionIds) {
      if (otherId === assumptionId) continue;
      const other = store.assumptions.find((item) => item.id === otherId);
      if (!other || other.status === 'superseded' || other.status === 'resolved') continue;
      for (const candidate of [...other.dependents, ...other.subjects]) {
        const key = subjectKey(candidate);
        if (seen.has(key)) continue;
        seen.add(key);
        transitive.push(candidate);
        queue.push({ ref: candidate, depth: depth + 1 });
      }
    }
  }

  const attentionSuggested = assumption.status === 'contradicted'
    && (assumption.impactIfIncorrect === 'high' || assumption.impactIfIncorrect === 'critical')
    && direct.length > 0;

  const recommendedActions: string[] = [];
  if (assumption.status === 'contradicted') {
    recommendedActions.push('Review dependent work and decisions before continuing.');
    recommendedActions.push('Propose a corrective task or planning proposal; do not silently rewrite approvals.');
    if (assumption.reviewTriggers.includes('on_evidence_change')) recommendedActions.push('Record the contradicting evidence on the assumption.');
  } else if (assumption.status === 'unverified' || assumption.status === 'plausible') {
    recommendedActions.push(assumption.validationMethod);
  } else if (assumption.status === 'under_investigation') {
    recommendedActions.push('Continue evidence gathering before consequential action.');
  }

  const explanation = [
    `Assumption (${assumption.status}): ${assumption.statement}`,
    `Impact if incorrect: ${assumption.impactIfIncorrect}. Confidence is qualitative (${assumption.confidence.level} via ${assumption.confidence.provenance}) — not a probability.`,
    direct.length ? `Direct dependents: ${direct.map((item) => `${item.kind}:${item.id}`).join(', ')}.` : 'No direct dependents linked yet.',
    transitive.length ? `Transitive impact: ${transitive.slice(0, 8).map((item) => `${item.kind}:${item.id}`).join(', ')}${transitive.length > 8 ? '…' : ''}.` : 'No further transitive dependents found.',
  ];

  return {
    assumptionId,
    statement: assumption.statement,
    status: assumption.status,
    direct,
    transitive,
    attentionSuggested,
    recommendedActions,
    explanation,
  };
}

export function assumptionsForSubject(store: AssumptionStore, ref: AssumptionSubjectRef): AssumptionRecord[] {
  const key = subjectKey(ref);
  return store.assumptions.filter((item) => item.status !== 'superseded' && [...item.subjects, ...item.dependents].some((entry) => subjectKey(entry) === key));
}

function uniqueRefs(refs: readonly AssumptionSubjectRef[]): AssumptionSubjectRef[] {
  const map = new Map(refs.map((item) => [subjectKey(item), item]));
  return [...map.values()];
}
