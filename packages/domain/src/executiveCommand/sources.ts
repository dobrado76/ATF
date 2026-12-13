import fs from 'node:fs';
import path from 'node:path';
import { DELIVERABLE_SCHEMA, type OrganisationalDeliverable } from '../deliverables/types.js';
import { emptyActivityJournal } from '../activityJournal/project.js';
import type { ActivityJournalStore } from '../activityJournal/types.js';

export function listDeliverableFiles(libraryRoot: string): OrganisationalDeliverable[] {
  const dir = path.join(libraryRoot, 'workforce', 'deliverables');
  if (!fs.existsSync(dir)) return [];
  const rows: OrganisationalDeliverable[] = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) as OrganisationalDeliverable;
      if (raw?.schema === DELIVERABLE_SCHEMA) rows.push(raw);
    } catch {
      /* skip */
    }
  }
  return rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function readActivityJournalFile(libraryRoot: string, libraryId: string): ActivityJournalStore {
  const file = path.join(libraryRoot, 'workforce', 'activity-journal.json');
  if (!fs.existsSync(file)) return emptyActivityJournal(libraryId);
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as ActivityJournalStore;
    if (raw?.schema !== 'mcc.activity-journal') return emptyActivityJournal(libraryId);
    return raw;
  } catch {
    return emptyActivityJournal(libraryId);
  }
}

export function awaitingDeliverables(rows: readonly OrganisationalDeliverable[]): OrganisationalDeliverable[] {
  return rows.filter(
    (row) =>
      row.lifecycle === 'ready_for_review'
      || row.lifecycle === 'verified'
      || row.acceptanceStatus === 'pending',
  );
}
