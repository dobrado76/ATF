import { describe, expect, it } from 'vitest';
import { specifyWork } from '../workforce/workEngine/index.js';
import {
  acceptDeliverable,
  rejectDeliverable,
  reviseDeliverable,
} from './acceptance.js';
import { projectDeliverableFromWork, listSubstantiveWorkDeliverableIds } from './fromWork.js';
import { assertNotAutoAccepted, rollupVerification } from './lifecycle.js';
import { computeDeliverableMetrics } from './metrics.js';
import {
  groupActivityStories,
  projectFromDeliverable,
  projectFromWorkSpec,
  upsertJournalEntries,
  emptyActivityJournal,
} from '../activityJournal/index.js';

const roster = [
  { employeeId: 'emp-cos', title: 'Cosner', templateKey: 'chief_of_staff', unitName: 'Office' },
  { employeeId: 'emp-res', title: 'Researcher', templateKey: 'research_analyst', unitName: 'Research' },
];

describe('organisational deliverables — activity ≠ result ≠ accomplishment', () => {
  it('projects from work without accepting when artefacts are produced', () => {
    const spec = specifyWork({
      request: 'Write a technology assessment report with sources.',
      organizationId: 'lib_1',
      requesterId: 'principal',
      policy: 'supervised',
      roster,
      newId: (prefix) => `${prefix}_test`,
      now: '2026-01-01T00:00:00.000Z',
    });
    const ids = listSubstantiveWorkDeliverableIds(spec);
    expect(ids.length).toBeGreaterThan(0);
    const produced = {
      ...spec,
      deliverables: spec.deliverables.map((d, i) =>
        i === 0 ? { ...d, produced: true, ref: 'documents/tech-assessment.md' } : d,
      ),
    };
    const row = projectDeliverableFromWork({
      libraryId: 'lib_1',
      spec: produced,
      workDeliverableId: produced.deliverables[0]!.id,
      newId: () => 'MMG-DELIV-1',
      now: '2026-01-02T00:00:00.000Z',
    });
    expect(row).not.toBeNull();
    expect(row!.acceptanceStatus).toBe('not_requested');
    expect(row!.lifecycle).not.toBe('accepted');
    expect(['ready_for_review', 'in_production', 'verified']).toContain(row!.lifecycle);
  });

  it('refuses accept when criteria unverified', () => {
    const spec = specifyWork({
      request: 'Produce a research report.',
      organizationId: 'lib_1',
      requesterId: 'principal',
      policy: 'supervised',
      roster,
      newId: (prefix) => `${prefix}_a`,
      now: '2026-01-01T00:00:00.000Z',
    });
    const row = projectDeliverableFromWork({
      libraryId: 'lib_1',
      spec,
      workDeliverableId: spec.deliverables[0]!.id,
      newId: () => 'MMG-DELIV-2',
    })!;
    const result = acceptDeliverable({
      deliverable: row,
      actorId: 'principal',
      reason: 'Looks good from chat',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('no_evidence');
  });

  it('accepts only with met criteria and records accomplishment separately from verification', () => {
    const spec = specifyWork({
      request: 'Produce a research report.',
      organizationId: 'lib_1',
      requesterId: 'principal',
      policy: 'supervised',
      roster,
      newId: (prefix) => `${prefix}_b`,
      now: '2026-01-01T00:00:00.000Z',
    });
    const withMet = {
      ...spec,
      acceptanceCriteria: spec.acceptanceCriteria.map((c) => ({
        ...c,
        status: 'met' as const,
        evidenceRefs: ['evidence:doc'],
      })),
    };
    const row = projectDeliverableFromWork({
      libraryId: 'lib_1',
      spec: withMet,
      workDeliverableId: withMet.deliverables[0]!.id,
      newId: () => 'MMG-DELIV-3',
    })!;
    expect(row.verificationStatus).toBe('verified');
    expect(row.acceptanceStatus).toBe('not_requested');
    const accepted = acceptDeliverable({
      deliverable: row,
      actorId: 'principal',
      reason: 'Criteria met; advances objective',
      evidenceRefs: ['evidence:doc'],
    });
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;
    expect(accepted.deliverable.acceptanceStatus).toBe('accepted');
    expect(accepted.deliverable.lifecycle).toBe('accepted');
  });

  it('preserves rejected version history on revise', () => {
    const spec = specifyWork({
      request: 'Draft a proposal.',
      organizationId: 'lib_1',
      requesterId: 'principal',
      policy: 'supervised',
      roster,
      newId: (prefix) => `${prefix}_c`,
      now: '2026-01-01T00:00:00.000Z',
    });
    let row = projectDeliverableFromWork({
      libraryId: 'lib_1',
      spec,
      workDeliverableId: spec.deliverables[0]!.id,
      newId: () => 'MMG-DELIV-4',
    })!;
    row = rejectDeliverable({ deliverable: row, actorId: 'principal', reason: 'Missing sources' });
    const revised = reviseDeliverable({
      deliverable: row,
      actorId: 'emp-res',
      reason: 'Add citations',
    });
    expect(revised.currentVersion).toBe(2);
    expect(revised.acceptanceHistory.some((h) => h.status === 'rejected')).toBe(true);
    expect(revised.acceptanceStatus).toBe('not_requested');
  });

  it('throws if code tries to auto-accept from task completion', () => {
    expect(() => assertNotAutoAccepted(true, 'accepted')).toThrow(/Activity/);
  });

  it('rollups verification without treating empty as verified success vanity', () => {
    expect(rollupVerification([])).toBe('unverified');
    expect(rollupVerification([{ status: 'met' }, { status: 'unmet' }])).toBe('partial');
  });

  it('metrics flag completed-without-verified-output', () => {
    const spec = specifyWork({
      request: 'Write notes.',
      organizationId: 'lib_1',
      requesterId: 'principal',
      policy: 'supervised',
      roster,
      newId: (prefix) => `${prefix}_d`,
      now: '2026-01-01T00:00:00.000Z',
    });
    const produced = {
      ...spec,
      deliverables: spec.deliverables.map((d, i) =>
        i === 0 ? { ...d, produced: true, ref: 'path/a.md' } : d,
      ),
    };
    const row = projectDeliverableFromWork({
      libraryId: 'lib_1',
      spec: produced,
      workDeliverableId: produced.deliverables[0]!.id,
      newId: () => 'MMG-DELIV-5',
    })!;
    const metrics = computeDeliverableMetrics([row]);
    expect(metrics.measured).toBe(true);
    expect(metrics.accepted).toBe(0);
  });
});

describe('activity journal', () => {
  it('deduplicates projections and groups by work', () => {
    const spec = specifyWork({
      request: 'Investigate multimedia capability and document findings.',
      organizationId: 'lib_1',
      requesterId: 'principal',
      policy: 'supervised',
      roster,
      newId: (prefix) => `${prefix}_e`,
      now: '2026-01-01T00:00:00.000Z',
    });
    const entries = projectFromWorkSpec({ libraryId: 'lib_1', spec });
    let store = emptyActivityJournal('lib_1');
    store = upsertJournalEntries(store, entries);
    store = upsertJournalEntries(store, entries);
    expect(store.entries.length).toBe(entries.length);

    const deliv = projectDeliverableFromWork({
      libraryId: 'lib_1',
      spec,
      workDeliverableId: spec.deliverables[0]!.id,
      newId: () => 'MMG-DELIV-6',
    })!;
    const accepted = acceptDeliverable({
      deliverable: {
        ...deliv,
        criteria: deliv.criteria.map((c) => ({ ...c, status: 'met', evidenceRefs: ['e1'] })),
        verificationStatus: 'verified',
      },
      actorId: 'principal',
      reason: 'Ok',
    });
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;
    store = upsertJournalEntries(store, projectFromDeliverable(accepted.deliverable));
    const stories = groupActivityStories(store.entries);
    expect(stories.some((s) => s.workSpecId === spec.id || s.entries.length > 0)).toBe(true);
  });
});
