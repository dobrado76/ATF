import fs from 'node:fs';
import path from 'node:path';
import {
  acceptDeliverable,
  computeDeliverableMetrics,
  emptyActivityJournal,
  groupActivityStories,
  listSubstantiveWorkDeliverableIds,
  projectDeliverableFromWork,
  projectFromDeliverable,
  projectFromWorkSpec,
  projectFromWorkforceEvent,
  rejectDeliverable,
  reviseDeliverable,
  upsertJournalEntries,
  type ActivityJournalStore,
  type OrganisationalDeliverable,
  type DeliverableMetrics,
  type ActivityStory,
  DELIVERABLE_SCHEMA,
} from '@mmg/domain';
import crypto from 'node:crypto';
import { listWorkSpecifications } from '@mmg/domain/workforce';
import { serializeCanonicalJson } from '@mmg/schemas';
import { libraryService } from '../libraryService.js';
import { renameSyncWithRetry } from '@mmg/domain';

const DELIVERABLES_DIR = path.join('workforce', 'deliverables');
const JOURNAL_FILE = path.join('workforce', 'activity-journal.json');

let syncTimer: ReturnType<typeof setTimeout> | null = null;

function rootOrThrow(): string {
  return libraryService.assertOpen();
}

function libraryId(): string {
  return libraryService.status().libraryId ?? path.basename(rootOrThrow());
}

function deliverablesDir(root: string): string {
  return path.join(root, DELIVERABLES_DIR);
}

function journalPath(root: string): string {
  return path.join(root, JOURNAL_FILE);
}

function writeJsonAtomic(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, serializeCanonicalJson(value), 'utf8');
  renameSyncWithRetry(tmp, file);
}

function readDeliverableFile(file: string): OrganisationalDeliverable | null {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as OrganisationalDeliverable;
    if (raw?.schema !== DELIVERABLE_SCHEMA) return null;
    return raw;
  } catch {
    return null;
  }
}

function listStored(root: string): OrganisationalDeliverable[] {
  const dir = deliverablesDir(root);
  if (!fs.existsSync(dir)) return [];
  const rows: OrganisationalDeliverable[] = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    const row = readDeliverableFile(path.join(dir, name));
    if (row) rows.push(row);
  }
  return rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function saveDeliverable(root: string, row: OrganisationalDeliverable): void {
  writeJsonAtomic(path.join(deliverablesDir(root), `${row.id}.json`), row);
}

function readJournal(root: string): ActivityJournalStore {
  const file = journalPath(root);
  if (!fs.existsSync(file)) return emptyActivityJournal(libraryId());
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as ActivityJournalStore;
    if (raw?.schema !== 'mcc.activity-journal') return emptyActivityJournal(libraryId());
    return raw;
  } catch {
    return emptyActivityJournal(libraryId());
  }
}

function writeJournal(root: string, store: ActivityJournalStore): void {
  writeJsonAtomic(journalPath(root), store);
}

function readWorkforceEvents(root: string): Array<{
  id: string;
  title: string;
  at: string;
  category?: string;
  actorEmployeeId?: string;
  correlationId?: string;
  detail?: string;
  projectId?: string;
}> {
  const dir = path.join(root, 'workforce', 'events');
  if (!fs.existsSync(dir)) return [];
  const out: Array<{
    id: string;
    title: string;
    at: string;
    category?: string;
    actorEmployeeId?: string;
    correlationId?: string;
    detail?: string;
    projectId?: string;
  }> = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) as Record<string, unknown>;
      if (typeof raw.id !== 'string' || typeof raw.title !== 'string' || typeof raw.at !== 'string') continue;
      out.push({
        id: raw.id,
        title: raw.title,
        at: raw.at,
        ...(typeof raw.category === 'string' ? { category: raw.category } : {}),
        ...(typeof raw.actorEmployeeId === 'string' ? { actorEmployeeId: raw.actorEmployeeId } : {}),
        ...(typeof raw.correlationId === 'string' ? { correlationId: raw.correlationId } : {}),
        ...(typeof raw.detail === 'string' ? { detail: raw.detail } : {}),
        ...(typeof raw.projectId === 'string' ? { projectId: raw.projectId } : {}),
      });
    } catch {
      /* skip */
    }
  }
  return out;
}

function newDeliverableId(): string {
  // Organisational deliverables are not library entities; keep a stable readable id.
  return `MMG-ODELIV-${crypto.randomBytes(10).toString('hex')}`;
}

export const deliverablesService = {
  list(): OrganisationalDeliverable[] {
    return listStored(rootOrThrow());
  },

  get(id: string): OrganisationalDeliverable | null {
    const root = rootOrThrow();
    return readDeliverableFile(path.join(deliverablesDir(root), `${id}.json`));
  },

  metrics(): DeliverableMetrics {
    return computeDeliverableMetrics(this.list());
  },

  journal(): ActivityJournalStore {
    return readJournal(rootOrThrow());
  },

  stories(): ActivityStory[] {
    return groupActivityStories(this.journal().entries);
  },

  scheduleSync(delayMs = 800): void {
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      syncTimer = null;
      try {
        this.syncFromLibrary();
      } catch {
        /* soft-fail */
      }
    }, delayMs);
  },

  syncFromLibrary(): {
    ok: true;
    deliverables: number;
    journalEntries: number;
  } {
    const root = rootOrThrow();
    const libId = libraryId();
    const bySource = new Map(listStored(root).map((d) => [d.sourceKey, d]));
    const specs = listWorkSpecifications(root);

    for (const spec of specs) {
      for (const workDelivId of listSubstantiveWorkDeliverableIds(spec)) {
        const projected = projectDeliverableFromWork({
          libraryId: libId,
          spec,
          workDeliverableId: workDelivId,
          existing: bySource.get(`workspec:${spec.id}:expected:${workDelivId}`) ?? null,
          newId: newDeliverableId,
        });
        if (!projected) continue;
        // Preserve acceptance history from existing
        const existing = bySource.get(projected.sourceKey);
        const merged: OrganisationalDeliverable = existing
          ? {
              ...projected,
              id: existing.id,
              acceptanceStatus: existing.acceptanceStatus,
              acceptanceHistory: existing.acceptanceHistory,
              currentVersion: existing.currentVersion,
              versions: existing.versions,
              completedAt: existing.completedAt,
              outcomeSummary: existing.outcomeSummary,
              followUp: existing.followUp,
              lifecycle:
                existing.acceptanceStatus === 'accepted'
                  ? 'accepted'
                  : existing.acceptanceStatus === 'rejected'
                    ? 'rejected'
                    : projected.lifecycle,
            }
          : projected;
        bySource.set(merged.sourceKey, merged);
        saveDeliverable(root, merged);
      }
    }

    const deliverables = [...bySource.values()];
    let journal = emptyActivityJournal(libId);
    for (const spec of specs) {
      journal = upsertJournalEntries(journal, projectFromWorkSpec({ libraryId: libId, spec }));
    }
    for (const d of deliverables) {
      journal = upsertJournalEntries(journal, projectFromDeliverable(d));
    }
    for (const event of readWorkforceEvents(root)) {
      const entry = projectFromWorkforceEvent(libId, event);
      if (entry) journal = upsertJournalEntries(journal, [entry]);
    }
    writeJournal(root, journal);

    return { ok: true, deliverables: deliverables.length, journalEntries: journal.entries.length };
  },

  registerManual(input: {
    title: string;
    description?: string;
    type?: OrganisationalDeliverable['type'];
    workSpecId?: string;
    components?: OrganisationalDeliverable['components'];
  }): OrganisationalDeliverable {
    const root = rootOrThrow();
    const now = new Date().toISOString();
    const id = newDeliverableId();
    const row: OrganisationalDeliverable = {
      schema: DELIVERABLE_SCHEMA,
      schemaVersion: 1,
      id,
      sourceKey: `manual:${id}`,
      libraryId: libraryId(),
      title: input.title.trim(),
      ...(input.description ? { description: input.description.trim() } : {}),
      type: input.type ?? 'other',
      lifecycle: 'proposed',
      verificationStatus: 'unverified',
      acceptanceStatus: 'not_requested',
      ...(input.workSpecId ? { workSpecId: input.workSpecId } : {}),
      components: input.components ?? [],
      criteria: [],
      currentVersion: 1,
      versions: [
        {
          version: 1,
          at: now,
          reason: 'Manual registration',
          componentRefs: input.components ?? [],
          verificationStatus: 'unverified',
          acceptanceStatus: 'not_requested',
        },
      ],
      acceptanceHistory: [],
      createdAt: now,
      updatedAt: now,
    };
    saveDeliverable(root, row);
    this.scheduleSync();
    return row;
  },

  accept(input: {
    id: string;
    actorId: string;
    reason: string;
    allowPartial?: boolean;
  }): { ok: true; deliverable: OrganisationalDeliverable } | { ok: false; message: string } {
    const root = rootOrThrow();
    const current = this.get(input.id);
    if (!current) return { ok: false, message: 'Deliverable not found' };
    const result = acceptDeliverable({
      deliverable: current,
      actorId: input.actorId,
      reason: input.reason,
      allowPartial: input.allowPartial,
    });
    if (!result.ok) return { ok: false, message: result.message };
    saveDeliverable(root, result.deliverable);
    this.scheduleSync();
    return { ok: true, deliverable: result.deliverable };
  },

  reject(input: {
    id: string;
    actorId: string;
    reason: string;
  }): { ok: true; deliverable: OrganisationalDeliverable } | { ok: false; message: string } {
    const root = rootOrThrow();
    const current = this.get(input.id);
    if (!current) return { ok: false, message: 'Deliverable not found' };
    const next = rejectDeliverable({
      deliverable: current,
      actorId: input.actorId,
      reason: input.reason,
    });
    saveDeliverable(root, next);
    this.scheduleSync();
    return { ok: true, deliverable: next };
  },

  revise(input: {
    id: string;
    actorId: string;
    reason: string;
  }): { ok: true; deliverable: OrganisationalDeliverable } | { ok: false; message: string } {
    const root = rootOrThrow();
    const current = this.get(input.id);
    if (!current) return { ok: false, message: 'Deliverable not found' };
    const next = reviseDeliverable({
      deliverable: current,
      actorId: input.actorId,
      reason: input.reason,
    });
    saveDeliverable(root, next);
    this.scheduleSync();
    return { ok: true, deliverable: next };
  },
};
