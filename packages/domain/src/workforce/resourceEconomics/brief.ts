import { availableCapacity, planningAmount } from './quantity.js';
import type { AllocationPlan, ResourceEconomicsStore } from './types.js';

export function formatResourceBrief(store: ResourceEconomicsStore): string {
  const lines = [
    'Resource economics (lightweight allocation — not ERP):',
    `Strategy: ${store.policy.strategy}; ${store.demands.length} demand(s); ${store.reservations.filter((r) => r.state === 'reserved').length} reservation(s).`,
  ];
  for (const pool of store.pools.slice(0, 5)) {
    const avail = availableCapacity(pool);
    const cap = planningAmount(pool.capacity);
    lines.push(`- ${pool.title}: available ${avail ?? 'unknown'} / capacity ${cap ?? 'unknown'} ${pool.unit}`);
  }
  const latest = store.plans[0];
  if (latest) {
    const scheduled = latest.decisions.filter((d) => d.status === 'scheduled').length;
    lines.push(`Latest plan ${latest.id}: ${scheduled} scheduled; bottlenecks: ${latest.bottlenecks.join('; ') || 'none'}.`);
  }
  lines.push('Priority cannot bypass security/approval. Speculative benefits are not precise USD.');
  return lines.join('\n');
}

export function formatPlanSummary(plan: AllocationPlan): string {
  return [
    `Plan ${plan.id} (${plan.strategy})`,
    ...plan.decisions.map((d) => {
      const opp = d.opportunityCost ? ` | Trade-off: ${d.opportunityCost}` : '';
      return `- ${d.demandId}: ${d.status} — ${d.reason}${opp}`;
    }),
    plan.monetaryPrecisionNote,
    ...plan.advisorNotes,
  ].join('\n');
}
