import type { ExternalWorldStore } from './types.js';

export function formatExternalWorldBrief(store: ExternalWorldStore): string {
  const open = store.developments.filter((d) => !['dismissed', 'stale'].includes(d.status));
  const enabled = store.interests.filter((i) => i.enabled).length;
  const lines = [
    'External world awareness (selective — not news aggregation):',
    `${enabled} active watch(es); ${open.length} open development(s); scheduled=${store.policy.scheduledMonitoringEnabled}.`,
    'No external change auto-authorises software or organisational modification.',
  ];
  for (const item of open.slice(0, 4)) {
    lines.push(`- [${item.changeKind}] ${item.title} (score ${item.relevanceScore}, action ${item.recommendedAction})`);
  }
  return lines.join('\n');
}
