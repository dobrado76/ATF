import type { PublicationRecord, PublicationStage } from './types.js';

export const PUBLICATION_STAGES: readonly PublicationStage[] = [
  'draft',
  'editorial_review',
  'revision',
  'formatting',
  'validation',
  'submission',
  'acceptance',
  'published',
  'distributed',
  'withdrawn',
] as const;

const STAGE_ORDER = new Map(PUBLICATION_STAGES.map((s, i) => [s, i]));

export function createPublication(input: {
  id: string;
  now: string;
  title: string;
  kind: PublicationRecord['kind'];
  stage?: PublicationStage;
  partyIds?: string[];
  identifiers?: PublicationRecord['identifiers'];
  channels?: string[];
  documentRefs?: string[];
  submission?: PublicationRecord['submission'];
  evidence?: string[];
  notes?: string;
}): PublicationRecord {
  const identifiers = (input.identifiers ?? []).filter((row) => row.value.trim().length > 0);
  return {
    id: input.id,
    title: input.title.trim(),
    kind: input.kind,
    stage: input.stage ?? 'draft',
    partyIds: input.partyIds ?? [],
    identifiers,
    channels: input.channels ?? [],
    documentRefs: input.documentRefs ?? [],
    submission: input.submission,
    evidence: input.evidence ?? [],
    notes: input.notes,
    createdAt: input.now,
    updatedAt: input.now,
  };
}

export function advancePublicationStage(
  publication: PublicationRecord,
  next: PublicationStage,
  now: string,
): { ok: true; publication: PublicationRecord } | { ok: false; message: string } {
  if (next === 'withdrawn') {
    return { ok: true, publication: { ...publication, stage: next, updatedAt: now } };
  }
  const from = STAGE_ORDER.get(publication.stage) ?? 0;
  const to = STAGE_ORDER.get(next) ?? 0;
  if (to < from && next !== publication.stage) {
    return {
      ok: false,
      message: `Cannot move ${publication.stage} → ${next} (stages advance forward, or withdraw).`,
    };
  }
  return { ok: true, publication: { ...publication, stage: next, updatedAt: now } };
}

/** Public release still requires HITL — this only records readiness. */
export function publicationRequiresHitl(publication: PublicationRecord): boolean {
  return publication.stage === 'submission'
    || publication.stage === 'acceptance'
    || publication.stage === 'published'
    || publication.stage === 'distributed';
}
