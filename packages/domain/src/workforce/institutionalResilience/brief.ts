import type { InstitutionalResilienceStore } from './types.js';

export function formatResilienceBrief(store: InstitutionalResilienceStore): string {
  const open = store.incidents.filter((i) => !['recovered', 'dismissed'].includes(i.status));
  const jobs = store.jobs.filter((j) => ['pending', 'in_progress', 'awaiting_review'].includes(j.status));
  const findings = store.integrityFindings.filter((f) => !f.resolvedAt);
  const lines = [
    'Institutional resilience:',
    `${open.length} open incident(s); ${jobs.length} recoverable job(s); ${findings.length} integrity finding(s).`,
    'Restart does not repair corrupted state. Disposable caches are not authoritative. Silent deletes forbidden.',
  ];
  if (store.supervisorSnapshot) {
    lines.push(`Supervisor: ${store.supervisorSnapshot.message} (running=${store.supervisorSnapshot.running}).`);
  }
  for (const item of open.slice(0, 4)) {
    lines.push(`- [${item.domain}] ${item.title} (${item.retryClass})`);
  }
  return lines.join('\n');
}
