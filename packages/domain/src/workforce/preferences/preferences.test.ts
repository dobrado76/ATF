import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  authorizePreference,
  buildPreferenceBrief,
  confirmPreference,
  derivePreferenceCandidates,
  emptyPreferenceStore,
  explainPreferenceFit,
  expireStaleInferences,
  formatPreferenceBrief,
  latentNeedsFromSignals,
  overridePreference,
  preferenceVisibleToEmployee,
  proposeLatentNeeds,
  readPreferenceStore,
  resolveLatentNeed,
  setPreferenceStatus,
  upsertPreference,
  writePreferenceStore,
} from './index.js';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

const NOW = '2026-11-14T15:00:00.000Z';
let seq = 0;
const newId = () => `PREF-${++seq}`;

describe('User Intent & Preference Intelligence', () => {
  it('gives explicit preferences priority over inferred duplicates and never reintroduces rejections', () => {
    let store = emptyPreferenceStore(NOW);
    const explicit = upsertPreference(store, {
      statement: 'Prefer local-first library JSON over hosted databases.',
      classification: 'explicit',
      category: 'architecture',
      sourceKind: 'explicit_instruction',
      strength: 'binding',
    }, { id: newId(), now: NOW, actor: 'owner' });
    store = explicit.store;
    expect(explicit.record.status).toBe('confirmed');

    const inferred = upsertPreference(store, {
      statement: 'Prefer local-first library JSON over hosted databases.',
      classification: 'inferred',
      sourceKind: 'decision',
      evidence: [{ kind: 'decision', ref: 'dec-1', at: NOW }],
    }, { id: newId(), now: NOW, actor: 'derive' });
    expect(inferred.created).toBe(false);
    expect(inferred.record.classification).toBe('explicit');

    const rejected = setPreferenceStatus(store, {
      preferenceId: explicit.record.id,
      status: 'rejected',
      actor: 'owner',
      now: NOW,
      note: 'No longer want this as a hard rule.',
    });
    expect(rejected.ok).toBe(true);
    if (!rejected.ok) return;
    store = rejected.store;

    const again = upsertPreference(store, {
      statement: 'Prefer local-first library JSON over hosted databases.',
      classification: 'inferred',
      sourceKind: 'decision',
    }, { id: newId(), now: NOW, actor: 'derive' });
    expect(again.created).toBe(false);
    expect(again.record.status).toBe('rejected');
  });

  it('derives recurring criteria and rejection negatives without personal noise or one-off choices', () => {
    const derived = derivePreferenceCandidates({
      now: NOW,
      decisions: [
        { id: 'd1', problem: 'Storage', options: ['SQLite', 'JSON'], criteria: ['Keep the library human-readable on disk'], recommendation: 'JSON', createdAt: NOW },
        { id: 'd2', problem: 'Cache', options: ['Redis', 'files'], criteria: ['Keep the library human-readable on disk'], recommendation: 'files', createdAt: NOW },
        { id: 'd3', problem: 'Just this week use cloud', options: ['a'], criteria: ['temporarily use cloud'], recommendation: 'cloud this week', createdAt: NOW },
      ],
      planningRejections: [
        { id: 'p1', state: 'rejected', rejectionReason: 'Do not add a separate task database.', title: 'SQLite tasks', fingerprint: 'abc', updatedAt: NOW },
      ],
      memories: [
        { id: 'm1', text: 'My wife prefers blue curtains', status: 'validated' },
        { id: 'm2', text: 'We prefer deterministic verification before model calls', status: 'promoted', sourceRef: 'mem-2' },
      ],
    });
    expect(derived.some((item) => /human-readable/i.test(item.statement))).toBe(true);
    expect(derived.some((item) => item.category === 'negative')).toBe(true);
    expect(derived.every((item) => !/wife|curtains/i.test(item.statement))).toBe(true);
    expect(derived.every((item) => item.classification === 'inferred')).toBe(true);
  });

  it('supports confirm, override, scope privacy, expiration, and advisor vs employee briefs', () => {
    let store = emptyPreferenceStore(NOW);
    const created = upsertPreference(store, {
      statement: 'Inferred: avoid paid cloud embeddings when local retrieval works.',
      classification: 'inferred',
      category: 'cost',
      sourceKind: 'workflow_pattern',
      scope: { kind: 'project', id: 'proj-a' },
      shareWithEmployees: true,
      confidence: { level: 'low', provenance: 'pattern', note: 'Hypothesis only.' },
    }, { id: newId(), now: NOW, actor: 'derive' });
    store = created.store;
    const confirmed = confirmPreference(store, { preferenceId: created.record.id, actor: 'owner', now: NOW });
    expect(confirmed.ok).toBe(true);
    if (!confirmed.ok) return;
    store = confirmed.store;
    expect(confirmed.record.classification).toBe('explicit');

    expect(authorizePreference({ kind: 'employee', employeeId: 'e1' }, 'mutate').ok).toBe(false);
    expect(authorizePreference({ kind: 'owner' }, 'mutate').ok).toBe(true);

    expect(preferenceVisibleToEmployee(true, { kind: 'project', id: 'proj-a' }, { allowedProjectIds: ['proj-a'] })).toBe(true);
    expect(preferenceVisibleToEmployee(true, { kind: 'project', id: 'proj-a' }, { allowedProjectIds: ['proj-b'] })).toBe(false);
    expect(preferenceVisibleToEmployee(false, { kind: 'organisation' }, {})).toBe(false);

    const advisor = buildPreferenceBrief(store, { audience: 'advisor' });
    expect(advisor.confirmed.length).toBeGreaterThan(0);
    expect(formatPreferenceBrief(advisor)).toMatch(/hypothes/i);

    const employee = buildPreferenceBrief(store, { audience: 'employee', allowedProjectIds: ['proj-b'] });
    expect(employee.confirmed.length).toBe(0);

    const overridden = overridePreference(store, {
      preferenceId: created.record.id,
      actor: 'owner',
      now: NOW,
      statement: 'Allow paid embeddings only when offline retrieval demonstrably fails.',
      newId: newId(),
    });
    expect(overridden.ok).toBe(true);
    if (!overridden.ok) return;
    expect(overridden.previous.status).toBe('overridden');
    expect(overridden.replacement.classification).toBe('explicit');

    let stale = emptyPreferenceStore('2026-01-01T00:00:00.000Z');
    const old = upsertPreference(stale, {
      statement: 'Old inferred preference about a forgotten vendor.',
      classification: 'inferred',
      sourceKind: 'decision',
    }, { id: newId(), now: '2026-01-01T00:00:00.000Z', actor: 'derive' });
    stale = expireStaleInferences(old.store, NOW, 30);
    expect(stale.preferences[0]!.status).toBe('expired');
  });

  it('proposes evidence-backed latent needs and respects rejection memory', () => {
    let store = emptyPreferenceStore(NOW);
    const seeds = latentNeedsFromSignals({
      now: NOW,
      repeatedManualTitles: ['Tidy inbox', 'Tidy inbox again', 'Tidy inbox copy'],
      unresolvedLimitations: ['Engineer queue cannot run without the GitHub Copilot CLI installed.'],
    });
    const proposed = proposeLatentNeeds(store, seeds, { id: (i) => `NEED-${i}`, now: NOW });
    store = proposed.store;
    expect(proposed.created.length).toBeGreaterThan(0);
    expect(proposed.created.every((item) => item.kind === 'observed' || item.kind === 'inferred')).toBe(true);

    const rejected = resolveLatentNeed(store, {
      needId: proposed.created[0]!.id,
      status: 'rejected',
      actor: 'owner',
      now: NOW,
      rejectionReason: 'Already handled offline.',
    });
    expect(rejected.ok).toBe(true);
    if (!rejected.ok) return;
    store = rejected.store;
    const again = proposeLatentNeeds(store, seeds, { id: (i) => `NEED-b-${i}`, now: NOW });
    expect(again.created).toHaveLength(0);
  });

  it('keeps contradictory preferences scoped instead of collapsing them into one policy', () => {
    let store = emptyPreferenceStore(NOW);
    const local = upsertPreference(store, {
      statement: 'Prefer local-first storage for personal libraries.',
      classification: 'explicit',
      category: 'architecture',
      sourceKind: 'explicit_instruction',
      scope: { kind: 'project', id: 'proj-personal' },
    }, { id: newId(), now: NOW, actor: 'owner' });
    store = local.store;
    const cloud = upsertPreference(store, {
      statement: 'Prefer managed cloud hosting for the public marketing site.',
      classification: 'explicit',
      category: 'architecture',
      sourceKind: 'explicit_instruction',
      scope: { kind: 'project', id: 'proj-marketing' },
      exceptions: ['Does not override personal-library local-first rule.'],
    }, { id: newId(), now: NOW, actor: 'owner' });
    store = cloud.store;
    expect(store.preferences).toHaveLength(2);
    expect(store.preferences[0]!.scope.id).not.toBe(store.preferences[1]!.scope.id);

    const fitLocal = explainPreferenceFit({
      proposal: 'Use managed cloud hosting for the public marketing site CDN.',
      preferences: store.preferences,
    });
    expect(fitLocal.fits.some((line) => /marketing|cloud/i.test(line))).toBe(true);
  });

  it('explains recommendation fit and persists history on disk', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-pref-'));
    roots.push(root);
    let store = emptyPreferenceStore(NOW);
    const created = upsertPreference(store, {
      statement: 'Prefer deterministic verification before calling paid models.',
      classification: 'explicit',
      category: 'technical',
      sourceKind: 'manual',
    }, { id: newId(), now: NOW, actor: 'owner' });
    store = created.store;
    writePreferenceStore(root, store);
    const reloaded = readPreferenceStore(root);
    expect(reloaded.preferences).toHaveLength(1);

    const fit = explainPreferenceFit({
      proposal: 'Run deterministic schema checks before any paid model evaluation.',
      preferences: reloaded.preferences,
    });
    expect(fit.fits.length).toBeGreaterThan(0);
    expect(fit.note).toMatch(/challenge|circumstances/i);
  });
});
