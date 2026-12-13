import { identitySeparationRules } from './identities.js';
import type { InstitutionalEvolutionStore } from './types.js';

export function formatEvolutionBrief(store: InstitutionalEvolutionStore): string {
  const activePlans = store.successionPlans.filter((item) => item.status === 'active');
  const pendingHandoffs = store.handoffs.filter((item) => ['draft', 'ready', 'in_progress', 'interrupted'].includes(item.status));
  const openProposals = store.evolutionProposals.filter((item) => item.status === 'proposed' || item.status === 'approved');
  const lines = [
    'Institutional evolution & succession:',
    `${activePlans.length} succession plan(s); ${pendingHandoffs.length} pending handoff(s); ${openProposals.length} open evolution proposal(s).`,
  ];
  for (const plan of activePlans.slice(0, 4)) {
    const backups = plan.backups.filter((b) => b.role !== 'primary').length;
    lines.push(`- ${plan.title}: primary ${plan.primaryEmployeeId ?? 'unset'}, ${backups} backup(s)`);
  }
  for (const handoff of pendingHandoffs.slice(0, 3)) {
    lines.push(`- Handoff ${handoff.fromEmployeeId} → ${handoff.toEmployeeId} (${handoff.status})`);
  }
  lines.push(identitySeparationRules()[1]!.rule);
  lines.push('Structural changes require approval; history is not rewritten when people or models change.');
  return lines.join('\n');
}
