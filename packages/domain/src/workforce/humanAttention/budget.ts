import type { ExecutiveCard, HumanAttentionCategory, InterruptionPolicy } from './types.js';

const CATEGORY_VALUE: Record<HumanAttentionCategory, number> = {
  critical_operational_issue: 100,
  urgent_intervention: 90,
  approval_required: 80,
  review_recommended: 50,
  informational: 20,
};

export function isCriticalExempt(category: HumanAttentionCategory, mandatory: boolean): boolean {
  return mandatory
    || category === 'critical_operational_issue'
    || category === 'urgent_intervention'
    || category === 'approval_required';
}

/**
 * Apply optional attention budget. Critical / mandatory items are never suppressed to meet quota.
 */
export function applyAttentionBudget(input: {
  cards: ExecutiveCard[];
  policy: InterruptionPolicy;
  mandatorySourceIds?: Set<string>;
}): { shown: ExecutiveCard[]; heldForDigest: ExecutiveCard[] } {
  const limit = input.policy.attentionBudgetPerSession;
  if (limit == null || limit <= 0) return { shown: input.cards, heldForDigest: [] };

  const ranked = [...input.cards].sort((a, b) => {
    const va = CATEGORY_VALUE[a.category] * 1000 + a.score;
    const vb = CATEGORY_VALUE[b.category] * 1000 + b.score;
    return vb - va;
  });

  const shown: ExecutiveCard[] = [];
  const held: ExecutiveCard[] = [];
  let nonCriticalCount = 0;

  for (const card of ranked) {
    const mandatory = input.mandatorySourceIds?.has(card.sourceId) || isCriticalExempt(card.category, false);
    if (mandatory || card.category === 'approval_required') {
      shown.push(card);
      continue;
    }
    if (nonCriticalCount < limit) {
      shown.push(card);
      nonCriticalCount += 1;
    } else {
      held.push({ ...card, delivery: 'digest', section: card.section === 'requires_decision' ? card.section : 'digest_history' });
    }
  }

  return { shown, heldForDigest: held };
}
