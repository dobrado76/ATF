import { AUTHORITATIVE_BACKUP_COMPONENTS, DISPOSABLE_CACHES } from './policy.js';
import type { BackupStatusEntry } from './types.js';

/**
 * Consistent institutional backup inventory. Indexes/caches are reproducible —
 * never treat disposable caches as the only copy of knowledge.
 */
export function recordBackupInventory(input: {
  id: string;
  label: string;
  now: string;
  pathHint?: string;
  presentComponents: Array<BackupStatusEntry['components'][number]>;
}): BackupStatusEntry {
  const missing = AUTHORITATIVE_BACKUP_COMPONENTS.filter((c) => !input.presentComponents.includes(c));
  return {
    id: input.id,
    label: input.label,
    createdAt: input.now,
    components: [...input.presentComponents],
    disposableExcluded: [...DISPOSABLE_CACHES],
    ...(input.pathHint ? { pathHint: input.pathHint } : {}),
    consistent: missing.length === 0,
    notes: missing.length
      ? [`Missing authoritative components: ${missing.join(', ')}`]
      : ['Authoritative components present; disposable caches excluded/rebuildable.'],
  };
}
