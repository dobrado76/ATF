import { assumptionFingerprint } from './fingerprint.js';
import type {
  AssumptionCandidate,
  AssumptionConfidence,
  AssumptionEvidence,
  AssumptionRecord,
  AssumptionStatus,
  AssumptionStore,
  AssumptionSubjectRef,
} from './types.js';
import { ASSUMPTION_SCHEMA, ASSUMPTION_SCHEMA_VERSION } from './types.js';

export function emptyAssumptionStore(now: string): AssumptionStore {
  return { schema: ASSUMPTION_SCHEMA, schemaVersion: ASSUMPTION_SCHEMA_VERSION, updatedAt: now, assumptions: [] };
}

const STATUS_RANK: Record<AssumptionStatus, number> = {
  unverified: 0,
  plausible: 1,
  under_investigation: 2,
  supported: 3,
  contradicted: 4,
  superseded: 5,
  resolved: 6,
};

export function upsertAssumption(
  store: AssumptionStore,
  candidate: AssumptionCandidate,
  input: { id: string; now: string; actor: string },
): { store: AssumptionStore; record: AssumptionRecord; created: boolean } {
  const fingerprint = assumptionFingerprint(candidate.statement);
  const existing = store.assumptions.find((item) => (
    (item.fingerprint === fingerprint || assumptionFingerprint(item.statement) === fingerprint)
    && item.status !== 'superseded'
  ));
  if (existing) {
    const mergedSubjects = mergeRefs(existing.subjects, candidate.subjects ?? []);
    const mergedDependents = mergeRefs(existing.dependents, candidate.dependents ?? []);
    const mergedEvidence = mergeEvidence(existing.evidence, candidate.evidence ?? []);
    const record: AssumptionRecord = {
      ...existing,
      subjects: mergedSubjects,
      dependents: mergedDependents,
      evidence: mergedEvidence,
      updatedAt: input.now,
      history: [...existing.history, { at: input.now, actor: input.actor, event: 'deduplicated', note: 'Matched an existing assumption; subjects and evidence were merged.' }],
    };
    return { store: replace(store, record, input.now), record, created: false };
  }
  const record: AssumptionRecord = {
    schema: ASSUMPTION_SCHEMA,
    schemaVersion: ASSUMPTION_SCHEMA_VERSION,
    id: input.id,
    fingerprint,
    statement: candidate.statement,
    domain: candidate.domain ?? 'other',
    status: 'unverified',
    origin: candidate.origin,
    confidence: candidate.confidence ?? { level: 'unknown', provenance: 'unknown' },
    impactIfIncorrect: candidate.impactIfIncorrect ?? 'medium',
    validationMethod: candidate.validationMethod ?? 'Gather confirming or contradicting evidence.',
    reviewTriggers: candidate.reviewTriggers ?? ['on_evidence_change'],
    ...(candidate.proposingEmployeeId ? { proposingEmployeeId: candidate.proposingEmployeeId } : {}),
    subjects: candidate.subjects ?? [],
    dependents: candidate.dependents ?? [],
    evidence: candidate.evidence ?? [],
    history: [{ at: input.now, actor: input.actor, event: 'created', note: `Origin: ${candidate.origin}.` }],
    createdAt: input.now,
    updatedAt: input.now,
  };
  return {
    store: { ...store, updatedAt: input.now, assumptions: [...store.assumptions, record] },
    record,
    created: true,
  };
}

export function attachAssumptionEvidence(
  store: AssumptionStore,
  input: { assumptionId: string; evidence: AssumptionEvidence; actor: string; now: string },
): { ok: true; store: AssumptionStore; record: AssumptionRecord } | { ok: false; message: string } {
  const current = store.assumptions.find((item) => item.id === input.assumptionId);
  if (!current) return { ok: false, message: 'Assumption not found.' };
  if (current.status === 'superseded' || current.status === 'resolved') {
    return { ok: false, message: `This assumption is ${current.status} and no longer accepts evidence.` };
  }
  const evidence = mergeEvidence(current.evidence, [input.evidence]);
  let status = current.status;
  let confidence: AssumptionConfidence = current.confidence;
  let note = `Attached ${input.evidence.polarity} evidence.`;
  if (input.evidence.polarity === 'contradicting') {
    status = 'contradicted';
    confidence = { level: 'low', provenance: 'evidence', note: 'Contradicting evidence attached — not a probability.' };
    note = 'Contradicting evidence attached; status set to contradicted.';
  } else if (current.status === 'unverified' || current.status === 'plausible' || current.status === 'under_investigation') {
    status = evidence.filter((item) => item.polarity === 'supporting').length >= 2 ? 'supported' : 'plausible';
    confidence = { level: status === 'supported' ? 'medium' : 'low', provenance: 'evidence', note: 'Qualitative only — not calibrated.' };
  }
  const record: AssumptionRecord = {
    ...current,
    evidence,
    status,
    confidence,
    updatedAt: input.now,
    reviewedAt: input.now,
    history: [...current.history, { at: input.now, actor: input.actor, event: 'evidence', note }],
  };
  return { ok: true, store: replace(store, record, input.now), record };
}

export function setAssumptionStatus(
  store: AssumptionStore,
  input: { assumptionId: string; status: AssumptionStatus; actor: string; now: string; note?: string; resolutionNote?: string },
): { ok: true; store: AssumptionStore; record: AssumptionRecord } | { ok: false; message: string } {
  const current = store.assumptions.find((item) => item.id === input.assumptionId);
  if (!current) return { ok: false, message: 'Assumption not found.' };
  if (current.status === 'superseded' && input.status !== 'superseded') {
    return { ok: false, message: 'A superseded assumption cannot be reopened; create a new one.' };
  }
  const record: AssumptionRecord = {
    ...current,
    status: input.status,
    updatedAt: input.now,
    reviewedAt: input.now,
    ...(input.status === 'resolved' ? { resolvedAt: input.now, resolutionNote: input.resolutionNote ?? input.note } : {}),
    history: [...current.history, { at: input.now, actor: input.actor, event: 'status', note: input.note ?? `Status → ${input.status}.` }],
  };
  return { ok: true, store: replace(store, record, input.now), record };
}

export function linkAssumptionDependent(
  store: AssumptionStore,
  input: { assumptionId: string; dependent: AssumptionSubjectRef; actor: string; now: string },
): { ok: true; store: AssumptionStore; record: AssumptionRecord } | { ok: false; message: string } {
  const current = store.assumptions.find((item) => item.id === input.assumptionId);
  if (!current) return { ok: false, message: 'Assumption not found.' };
  const record: AssumptionRecord = {
    ...current,
    dependents: mergeRefs(current.dependents, [input.dependent]),
    subjects: mergeRefs(current.subjects, [input.dependent]),
    updatedAt: input.now,
    history: [...current.history, { at: input.now, actor: input.actor, event: 'linked', note: `Dependent ${input.dependent.kind}:${input.dependent.id}.` }],
  };
  return { ok: true, store: replace(store, record, input.now), record };
}

export function supersedeAssumption(
  store: AssumptionStore,
  input: { assumptionId: string; replacement: AssumptionCandidate; newId: string; actor: string; now: string },
): { ok: true; store: AssumptionStore; previous: AssumptionRecord; replacement: AssumptionRecord } | { ok: false; message: string } {
  const current = store.assumptions.find((item) => item.id === input.assumptionId);
  if (!current) return { ok: false, message: 'Assumption not found.' };
  if (current.status === 'superseded') return { ok: false, message: 'Already superseded.' };
  const created = upsertAssumption(store, {
    ...input.replacement,
    subjects: mergeRefs(input.replacement.subjects ?? [], current.subjects),
    dependents: mergeRefs(input.replacement.dependents ?? [], current.dependents),
  }, { id: input.newId, now: input.now, actor: input.actor });
  const replacement: AssumptionRecord = {
    ...created.record,
    supersedesId: current.id,
    history: [...created.record.history, { at: input.now, actor: input.actor, event: 'supersedes', note: `Replaces ${current.id}.` }],
  };
  const previous: AssumptionRecord = {
    ...current,
    status: 'superseded',
    supersededById: replacement.id,
    updatedAt: input.now,
    history: [...current.history, { at: input.now, actor: input.actor, event: 'superseded', note: `Superseded by ${replacement.id}.` }],
  };
  let next = replace(created.store, previous, input.now);
  next = replace(next, replacement, input.now);
  return { ok: true, store: next, previous, replacement };
}

export function authorizeAssumption(
  principal: { kind: 'owner' } | { kind: 'employee'; employeeId: string; standingAuthority?: string[] },
  operation: 'read' | 'create' | 'evidence' | 'status' | 'link' | 'supersede',
): { ok: true } | { ok: false; message: string } {
  if (principal.kind === 'owner') return { ok: true };
  if (operation === 'read' || operation === 'create' || operation === 'evidence' || operation === 'link') return { ok: true };
  const auth = new Set(principal.standingAuthority ?? []);
  if (auth.has('manage_organization') || auth.has('delegate_task') || auth.has('prepare_draft')) return { ok: true };
  return { ok: false, message: 'Only the owner or a manager may change assumption status or supersede records.' };
}

function mergeRefs(a: readonly AssumptionSubjectRef[], b: readonly AssumptionSubjectRef[]): AssumptionSubjectRef[] {
  const map = new Map(a.map((item) => [`${item.kind}:${item.id}`, item]));
  for (const item of b) map.set(`${item.kind}:${item.id}`, item);
  return [...map.values()];
}

function mergeEvidence(a: readonly AssumptionEvidence[], b: readonly AssumptionEvidence[]): AssumptionEvidence[] {
  const map = new Map(a.map((item) => [`${item.polarity}:${item.kind}:${item.ref}`, item]));
  for (const item of b) map.set(`${item.polarity}:${item.kind}:${item.ref}`, item);
  return [...map.values()].slice(-40);
}

function replace(store: AssumptionStore, record: AssumptionRecord, now: string): AssumptionStore {
  return {
    ...store,
    updatedAt: now,
    assumptions: store.assumptions.map((item) => (item.id === record.id ? record : item)),
  };
}

export function rankAssumptions(items: readonly AssumptionRecord[]): AssumptionRecord[] {
  const impactRank = { critical: 0, high: 1, medium: 2, low: 3 };
  return [...items].sort((a, b) => {
    const open = (status: AssumptionStatus) => (status === 'contradicted' ? 0 : status === 'under_investigation' ? 1 : status === 'unverified' || status === 'plausible' ? 2 : 3);
    return open(a.status) - open(b.status)
      || impactRank[a.impactIfIncorrect] - impactRank[b.impactIfIncorrect]
      || STATUS_RANK[a.status] - STATUS_RANK[b.status]
      || b.updatedAt.localeCompare(a.updatedAt);
  });
}
