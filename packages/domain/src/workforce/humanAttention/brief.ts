import type { HumanAttentionStore } from './types.js';

export function formatHumanAttentionBrief(store: HumanAttentionStore): string {
  const decisions = store.cards.filter((c) => c.section === 'requires_decision').length;
  const needs = store.cards.filter((c) => c.section === 'needs_attention').length;
  const lines = [
    'Human attention optimisation (wraps Attention Engine — not a second notification system):',
    `${decisions} require decision; ${needs} need attention; digests ${store.digests.length}; bundles ${store.bundles.length}.`,
    `Policy: digest=${store.policy.digestMode}, budget=${store.policy.attentionBudgetPerSession ?? 'off'}, silence≠approval, mandatory approvals immutable.`,
  ];
  for (const card of store.cards.filter((c) => c.section === 'requires_decision').slice(0, 4)) {
    lines.push(`- [${card.category}] ${card.title}`);
  }
  return lines.join('\n');
}
