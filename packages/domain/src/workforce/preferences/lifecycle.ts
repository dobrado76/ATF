import { preferenceFingerprint } from './fingerprint.js';
import type {
  PreferenceCandidate,
  PreferenceRecord,
  PreferenceStatus,
  PreferenceStore,
} from './types.js';
import { PREFERENCE_SCHEMA, PREFERENCE_SCHEMA_VERSION } from './types.js';

export function emptyPreferenceStore(now: string): PreferenceStore {
  return {
    schema: PREFERENCE_SCHEMA,
    schemaVersion: PREFERENCE_SCHEMA_VERSION,
    updatedAt: now,
    preferences: [],
    latentNeeds: [],
  };
}

const CLOSED: ReadonlySet<PreferenceStatus> = new Set(['rejected', 'superseded', 'expired']);

export function upsertPreference(
  store: PreferenceStore,
  candidate: PreferenceCandidate,
  input: { id: string; now: string; actor: string },
): { store: PreferenceStore; record: PreferenceRecord; created: boolean } {
  const fingerprint = preferenceFingerprint(candidate.statement);
  const existing = store.preferences.find((item) =>
    item.fingerprint === fingerprint && !CLOSED.has(item.status) && item.status !== 'disabled');

  // Never quietly reintroduce a rejected preference from old evidence.
  const rejected = store.preferences.find((item) =>
    item.fingerprint === fingerprint && (item.status === 'rejected' || item.status === 'overridden'));
  if (rejected && candidate.classification === 'inferred') {
    return {
      store,
      record: rejected,
      created: false,
    };
  }

  if (existing) {
    const evidence = mergeEvidence(existing.evidence, candidate.evidence ?? []);
    const record: PreferenceRecord = {
      ...existing,
      evidence,
      strength: stronger(existing.strength, candidate.strength ?? existing.strength),
      classification: existing.classification === 'explicit' ? 'explicit' : candidate.classification,
      status: existing.status === 'confirmed' || existing.classification === 'explicit'
        ? existing.status
        : existing.status === 'proposed' ? 'proposed' : existing.status,
      updatedAt: input.now,
      history: [...existing.history, {
        at: input.now,
        actor: input.actor,
        event: 'deduplicated',
        note: 'Matched an existing preference; evidence merged. Explicit remains authoritative.',
      }],
    };
    return { store: replace(store, record, input.now), record, created: false };
  }

  const explicit = candidate.classification === 'explicit';
  const record: PreferenceRecord = {
    schema: PREFERENCE_SCHEMA,
    schemaVersion: PREFERENCE_SCHEMA_VERSION,
    id: input.id,
    fingerprint,
    statement: candidate.statement.trim(),
    category: candidate.category ?? 'other',
    classification: candidate.classification,
    status: explicit ? 'confirmed' : 'proposed',
    strength: candidate.strength ?? (explicit ? 'strong' : 'weak'),
    scope: candidate.scope ?? { kind: 'organisation' },
    sourceKind: candidate.sourceKind,
    evidence: candidate.evidence ?? [],
    ...(candidate.confidence ? { confidence: candidate.confidence } : explicit ? {} : {
      confidence: { level: 'low', provenance: 'unknown', note: 'Inferred hypothesis — not an instruction.' },
    }),
    exceptions: candidate.exceptions ?? [],
    shareWithEmployees: candidate.shareWithEmployees === true,
    ...(explicit ? { lastConfirmedAt: input.now } : {}),
    ...(candidate.expiresAt ? { expiresAt: candidate.expiresAt } : {}),
    history: [{ at: input.now, actor: input.actor, event: 'created', note: `${candidate.classification} via ${candidate.sourceKind}` }],
    createdAt: input.now,
    updatedAt: input.now,
  };
  return {
    store: { ...store, updatedAt: input.now, preferences: [...store.preferences, record] },
    record,
    created: true,
  };
}

export function confirmPreference(
  store: PreferenceStore,
  input: { preferenceId: string; actor: string; now: string; note?: string; shareWithEmployees?: boolean },
): { ok: true; store: PreferenceStore; record: PreferenceRecord } | { ok: false; message: string } {
  const current = store.preferences.find((item) => item.id === input.preferenceId);
  if (!current) return { ok: false, message: 'Preference not found.' };
  if (current.status === 'rejected') return { ok: false, message: 'Rejected preferences stay rejected until explicitly recreated.' };
  const record: PreferenceRecord = {
    ...current,
    status: 'confirmed',
    classification: 'explicit',
    strength: current.strength === 'weak' ? 'moderate' : current.strength,
    lastConfirmedAt: input.now,
    updatedAt: input.now,
    ...(input.shareWithEmployees != null ? { shareWithEmployees: input.shareWithEmployees } : {}),
    confidence: { level: 'high', provenance: 'author', note: 'Confirmed by the principal — authoritative within scope.' },
    history: [...current.history, { at: input.now, actor: input.actor, event: 'confirmed', note: input.note }],
  };
  return { ok: true, store: replace(store, record, input.now), record };
}

export function overridePreference(
  store: PreferenceStore,
  input: { preferenceId: string; actor: string; now: string; statement: string; note?: string; newId: string },
): { ok: true; store: PreferenceStore; previous: PreferenceRecord; replacement: PreferenceRecord } | { ok: false; message: string } {
  const current = store.preferences.find((item) => item.id === input.preferenceId);
  if (!current) return { ok: false, message: 'Preference not found.' };
  const previous: PreferenceRecord = {
    ...current,
    status: 'overridden',
    updatedAt: input.now,
    supersededById: input.newId,
    userOverride: input.statement.trim(),
    history: [...current.history, { at: input.now, actor: input.actor, event: 'overridden', note: input.note ?? 'Principal correction is authoritative.' }],
  };
  const replacement: PreferenceRecord = {
    schema: PREFERENCE_SCHEMA,
    schemaVersion: PREFERENCE_SCHEMA_VERSION,
    id: input.newId,
    fingerprint: preferenceFingerprint(input.statement),
    statement: input.statement.trim(),
    category: current.category,
    classification: 'explicit',
    status: 'confirmed',
    strength: 'binding',
    scope: current.scope,
    sourceKind: 'correction',
    evidence: [{ kind: 'override', ref: current.id, note: 'Corrects prior preference', at: input.now }, ...current.evidence.slice(0, 4)],
    confidence: { level: 'high', provenance: 'author', note: 'User override — authoritative within stated scope.' },
    exceptions: current.exceptions,
    shareWithEmployees: current.shareWithEmployees,
    lastConfirmedAt: input.now,
    supersedesId: current.id,
    history: [{ at: input.now, actor: input.actor, event: 'created', note: `Overrides ${current.id}` }],
    createdAt: input.now,
    updatedAt: input.now,
  };
  const without = store.preferences.map((item) => (item.id === previous.id ? previous : item));
  return {
    ok: true,
    store: { ...store, updatedAt: input.now, preferences: [...without, replacement] },
    previous,
    replacement,
  };
}

export function setPreferenceStatus(
  store: PreferenceStore,
  input: { preferenceId: string; status: PreferenceStatus; actor: string; now: string; note?: string },
): { ok: true; store: PreferenceStore; record: PreferenceRecord } | { ok: false; message: string } {
  const current = store.preferences.find((item) => item.id === input.preferenceId);
  if (!current) return { ok: false, message: 'Preference not found.' };
  const record: PreferenceRecord = {
    ...current,
    status: input.status,
    updatedAt: input.now,
    ...(input.status === 'rejected' || input.status === 'disabled' ? { userOverride: input.note ?? current.userOverride } : {}),
    history: [...current.history, { at: input.now, actor: input.actor, event: `status_${input.status}`, note: input.note }],
  };
  return { ok: true, store: replace(store, record, input.now), record };
}

export function limitPreferenceScope(
  store: PreferenceStore,
  input: { preferenceId: string; scope: PreferenceRecord['scope']; actor: string; now: string },
): { ok: true; store: PreferenceStore; record: PreferenceRecord } | { ok: false; message: string } {
  const current = store.preferences.find((item) => item.id === input.preferenceId);
  if (!current) return { ok: false, message: 'Preference not found.' };
  const record: PreferenceRecord = {
    ...current,
    scope: input.scope,
    updatedAt: input.now,
    history: [...current.history, { at: input.now, actor: input.actor, event: 'scope_limited', note: `${input.scope.kind}${input.scope.id ? `:${input.scope.id}` : ''}` }],
  };
  return { ok: true, store: replace(store, record, input.now), record };
}

export function expireStaleInferences(store: PreferenceStore, now: string, maxAgeDays = 180): PreferenceStore {
  const cutoff = Date.parse(now) - maxAgeDays * 86_400_000;
  let changed = false;
  const preferences = store.preferences.map((item) => {
    if (item.classification !== 'inferred') return item;
    if (item.status === 'confirmed' || CLOSED.has(item.status) || item.status === 'disabled') return item;
    const stamp = Date.parse(item.lastConfirmedAt ?? item.updatedAt);
    if (Number.isFinite(stamp) && stamp < cutoff) {
      changed = true;
      return {
        ...item,
        status: 'expired' as const,
        updatedAt: now,
        history: [...item.history, { at: now, actor: 'preference-intelligence', event: 'expired', note: 'Inferred preference expired pending revalidation.' }],
      };
    }
    if (item.expiresAt && Date.parse(item.expiresAt) <= Date.parse(now)) {
      changed = true;
      return {
        ...item,
        status: 'expired' as const,
        updatedAt: now,
        history: [...item.history, { at: now, actor: 'preference-intelligence', event: 'expired', note: 'Past stated expiry.' }],
      };
    }
    return item;
  });
  return changed ? { ...store, updatedAt: now, preferences } : store;
}

export function rankPreferences(rows: readonly PreferenceRecord[]): PreferenceRecord[] {
  const rank: Record<PreferenceStatus, number> = {
    confirmed: 0, active: 1, proposed: 2, overridden: 5, disabled: 6, rejected: 7, expired: 8, superseded: 9,
  };
  const strength: Record<string, number> = { binding: 0, strong: 1, moderate: 2, weak: 3 };
  return [...rows].sort((a, b) =>
    (rank[a.status] - rank[b.status])
    || (a.classification === 'explicit' && b.classification !== 'explicit' ? -1 : b.classification === 'explicit' && a.classification !== 'explicit' ? 1 : 0)
    || ((strength[a.strength] ?? 9) - (strength[b.strength] ?? 9))
    || b.updatedAt.localeCompare(a.updatedAt));
}

function replace(store: PreferenceStore, record: PreferenceRecord, now: string): PreferenceStore {
  return {
    ...store,
    updatedAt: now,
    preferences: store.preferences.map((item) => (item.id === record.id ? record : item)),
  };
}

function mergeEvidence(a: PreferenceRecord['evidence'], b: PreferenceRecord['evidence']): PreferenceRecord['evidence'] {
  const map = new Map(a.map((item) => [`${item.kind}:${item.ref}`, item]));
  for (const item of b) map.set(`${item.kind}:${item.ref}`, item);
  return [...map.values()].slice(0, 24);
}

function stronger(a: PreferenceRecord['strength'], b: PreferenceRecord['strength']): PreferenceRecord['strength'] {
  const order = ['weak', 'moderate', 'strong', 'binding'] as const;
  return order[Math.max(order.indexOf(a), order.indexOf(b))]!;
}
