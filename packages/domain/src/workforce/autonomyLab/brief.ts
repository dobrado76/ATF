import type { AutonomyLabStore } from './types.js';

export function formatAutonomyLabBrief(store: AutonomyLabStore): string {
  const running = store.campaigns.filter((c) => c.status === 'running' || c.status === 'paused');
  const lines = [
    'Autonomy Lab (useful outcomes & independence — not message/task/call counts):',
    `${store.campaigns.length} campaign(s); ${running.length} active; ${store.reports.length} report(s).`,
    'Sim≠live silently. Accelerated days≠real time. Claim duration only if elapsed. No self-authority expansion.',
  ];
  for (const c of running.slice(0, 3)) {
    lines.push(`- [${c.mode}] ${c.spec.title} day=${c.simulatedDay} spent=$${c.spentUsd.toFixed(2)}`);
  }
  return lines.join('\n');
}
