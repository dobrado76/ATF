export const ACTIVITY_JOURNAL_SCHEMA = 'mcc.activity-journal' as const;
export const ACTIVITY_JOURNAL_SCHEMA_VERSION = 1 as const;

export type ActivityCategory =
  | 'work'
  | 'workforce'
  | 'knowledge'
  | 'decision'
  | 'external'
  | 'media'
  | 'product_evolution'
  | 'deliverable'
  | 'other';

export type ActivityJournalEntry = {
  id: string;
  /** Idempotent projection key */
  sourceKey: string;
  category: ActivityCategory;
  type: string;
  at: string;
  libraryId: string;
  actorId?: string;
  sourceSystem: string;
  objective?: string;
  workSpecId?: string;
  deliverableId?: string;
  relatedRefs?: string[];
  title: string;
  description: string;
  outcome?: string;
  evidenceRefs?: string[];
  correlationId?: string;
};

export type ActivityJournalStore = {
  schema: typeof ACTIVITY_JOURNAL_SCHEMA;
  schemaVersion: typeof ACTIVITY_JOURNAL_SCHEMA_VERSION;
  libraryId: string;
  updatedAt: string;
  entries: ActivityJournalEntry[];
};

export type ActivityStory = {
  key: string;
  title: string;
  workSpecId?: string;
  deliverableId?: string;
  startedAt: string;
  endedAt: string;
  entries: ActivityJournalEntry[];
};
