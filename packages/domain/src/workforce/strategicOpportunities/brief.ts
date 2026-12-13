import type { StrategicOpportunityStore } from './types.js';

export function formatOpportunityBrief(store: StrategicOpportunityStore): string {
  const open = store.opportunities.filter((item) => !['rejected', 'converted'].includes(item.stage));
  const lines = [
    'Strategic opportunity discovery (selective — not brainstorm spam):',
    `${open.length} open candidate(s); last scan kept ${store.scans[0]?.kept ?? 0}/${store.scans[0]?.generated ?? 0}.`,
  ];
  for (const item of open.slice(0, 4)) {
    lines.push(`- [${item.horizon}] ${item.title} (${item.stage}, rank ${item.rankScore})`);
  }
  lines.push('Advisor may challenge; cannot authorise. Promote into planning/PE/Work Engine only after human approval.');
  return lines.join('\n');
}
