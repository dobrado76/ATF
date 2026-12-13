import type { OrganisationalDeliverable } from '../deliverables/types.js';
import type { WorkSpecification } from '../workforce/workEngine/types.js';
import type {
  ActivityJournalEntry,
  ActivityJournalStore,
  ActivityStory,
} from './types.js';
import { ACTIVITY_JOURNAL_SCHEMA, ACTIVITY_JOURNAL_SCHEMA_VERSION } from './types.js';

const NOISE_EVENT = /token|poll|heartbeat|fs_read|prompt_chunk|progress_tick|model_delta/i;

export type WorkforceEventLike = {
  id: string;
  title: string;
  at: string;
  category?: string;
  actorEmployeeId?: string;
  correlationId?: string;
  detail?: string;
  projectId?: string;
  severity?: string;
};

export function emptyActivityJournal(libraryId: string, now = new Date().toISOString()): ActivityJournalStore {
  return {
    schema: ACTIVITY_JOURNAL_SCHEMA,
    schemaVersion: ACTIVITY_JOURNAL_SCHEMA_VERSION,
    libraryId,
    updatedAt: now,
    entries: [],
  };
}

export function upsertJournalEntries(
  store: ActivityJournalStore,
  incoming: ActivityJournalEntry[],
  now = new Date().toISOString(),
): ActivityJournalStore {
  const byKey = new Map(store.entries.map((e) => [e.sourceKey, e]));
  for (const entry of incoming) {
    if (NOISE_EVENT.test(entry.type) || NOISE_EVENT.test(entry.title)) continue;
    byKey.set(entry.sourceKey, entry);
  }
  const entries = [...byKey.values()].sort((a, b) => a.at.localeCompare(b.at));
  return { ...store, updatedAt: now, entries };
}

export function projectFromWorkSpec(input: {
  libraryId: string;
  spec: WorkSpecification;
}): ActivityJournalEntry[] {
  const out: ActivityJournalEntry[] = [];
  for (const audit of input.spec.audit) {
    if (NOISE_EVENT.test(audit.event)) continue;
    const sourceKey = `workspec:${input.spec.id}:audit:${audit.at}:${audit.event}:${audit.actor}`;
    out.push({
      id: sourceKey,
      sourceKey,
      category: 'work',
      type: audit.event,
      at: audit.at,
      libraryId: input.libraryId,
      actorId: audit.actor,
      sourceSystem: 'work_engine',
      objective: input.spec.objective,
      workSpecId: input.spec.id,
      title: `${input.spec.title}: ${audit.event}`,
      description: audit.detail ?? audit.event,
      correlationId: input.spec.id,
    });
  }
  if (input.spec.result) {
    const sourceKey = `workspec:${input.spec.id}:result:${input.spec.result.deliveredAt}`;
    out.push({
      id: sourceKey,
      sourceKey,
      category: 'work',
      type: `result_${input.spec.result.outcome}`,
      at: input.spec.result.deliveredAt,
      libraryId: input.libraryId,
      sourceSystem: 'work_engine',
      objective: input.spec.objective,
      workSpecId: input.spec.id,
      title: `Work result: ${input.spec.result.outcome}`,
      description: input.spec.result.summary,
      outcome: input.spec.result.outcome,
      evidenceRefs: input.spec.result.evidence.map((e) => e.ref),
      correlationId: input.spec.id,
    });
  }
  return out;
}

export function projectFromDeliverable(d: OrganisationalDeliverable): ActivityJournalEntry[] {
  const out: ActivityJournalEntry[] = [];
  for (const record of d.acceptanceHistory) {
    const sourceKey = `deliverable:${d.id}:acceptance:${record.at}:${record.status}`;
    out.push({
      id: sourceKey,
      sourceKey,
      category: 'deliverable',
      type: `deliverable_${record.status}`,
      at: record.at,
      libraryId: d.libraryId,
      actorId: record.actorId,
      sourceSystem: 'deliverables',
      objective: d.objectiveRef,
      workSpecId: d.workSpecId,
      deliverableId: d.id,
      title: `${d.title}: ${record.status}`,
      description: record.reason,
      outcome: record.status,
      evidenceRefs: record.evidenceRefs,
      correlationId: d.workSpecId ?? d.id,
    });
  }
  // Lifecycle milestones without acceptance still matter as activity, not accomplishment
  if (d.lifecycle === 'ready_for_review' || d.lifecycle === 'verified') {
    const sourceKey = `deliverable:${d.id}:lifecycle:${d.lifecycle}:${d.updatedAt}`;
    out.push({
      id: sourceKey,
      sourceKey,
      category: 'deliverable',
      type: `lifecycle_${d.lifecycle}`,
      at: d.updatedAt,
      libraryId: d.libraryId,
      sourceSystem: 'deliverables',
      objective: d.objectiveRef,
      workSpecId: d.workSpecId,
      deliverableId: d.id,
      title: `${d.title}: ${d.lifecycle}`,
      description: `Verification ${d.verificationStatus}; acceptance ${d.acceptanceStatus}`,
      correlationId: d.workSpecId ?? d.id,
    });
  }
  return out;
}

export function projectFromWorkforceEvent(
  libraryId: string,
  event: WorkforceEventLike,
): ActivityJournalEntry | null {
  if (!event.title?.trim()) return null;
  if (NOISE_EVENT.test(event.title) || NOISE_EVENT.test(event.category ?? '')) return null;
  const sourceKey = `workforce_event:${event.id}`;
  return {
    id: sourceKey,
    sourceKey,
    category: mapWorkforceCategory(event.category),
    type: event.category ?? 'workforce_event',
    at: event.at,
    libraryId,
    actorId: event.actorEmployeeId,
    sourceSystem: 'workforce_event',
    title: event.title,
    description: event.detail ?? event.title,
    relatedRefs: event.projectId ? [event.projectId] : undefined,
    correlationId: event.correlationId ?? event.id,
  };
}

function mapWorkforceCategory(category?: string): ActivityJournalEntry['category'] {
  const c = (category ?? '').toLowerCase();
  if (c.includes('approval') || c.includes('decision')) return 'decision';
  if (c.includes('assignment') || c.includes('employee')) return 'workforce';
  if (c.includes('evaluation') || c.includes('model')) return 'workforce';
  if (c.includes('media')) return 'media';
  if (c.includes('knowledge') || c.includes('document')) return 'knowledge';
  return 'other';
}

export function groupActivityStories(entries: ActivityJournalEntry[]): ActivityStory[] {
  const groups = new Map<string, ActivityJournalEntry[]>();
  for (const entry of entries) {
    const key =
      entry.deliverableId
        ? `deliverable:${entry.deliverableId}`
        : entry.workSpecId
          ? `workspec:${entry.workSpecId}`
          : entry.correlationId
            ? `corr:${entry.correlationId}`
            : `entry:${entry.sourceKey}`;
    const list = groups.get(key) ?? [];
    list.push(entry);
    groups.set(key, list);
  }
  const stories: ActivityStory[] = [];
  for (const [key, list] of groups) {
    const sorted = [...list].sort((a, b) => a.at.localeCompare(b.at));
    const first = sorted[0]!;
    const last = sorted[sorted.length - 1]!;
    stories.push({
      key,
      title: first.workSpecId
        ? sorted.find((e) => e.workSpecId)?.title.replace(/:.*$/, '') ?? first.title
        : first.title,
      workSpecId: first.workSpecId,
      deliverableId: first.deliverableId,
      startedAt: first.at,
      endedAt: last.at,
      entries: sorted,
    });
  }
  return stories.sort((a, b) => b.endedAt.localeCompare(a.endedAt));
}
