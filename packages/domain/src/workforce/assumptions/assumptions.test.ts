import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  attachAssumptionEvidence,
  authorizeAssumption,
  buildAssumptionAdvisorBrief,
  extractAssumptionsFromDecision,
  extractAssumptionsFromText,
  extractAssumptionsFromWork,
  emptyAssumptionStore,
  linkAssumptionDependent,
  readAssumptionStore,
  reevaluateAssumptionsFromIntegrity,
  supersedeAssumption,
  traverseAssumptionImpact,
  upsertAssumption,
  writeAssumptionStore,
} from './index.js';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

const NOW = '2026-11-14T15:00:00.000Z';
let seq = 0;
const newId = () => `ASSUM-${++seq}`;

describe('Assumptions & Uncertainty Registry', () => {
  it('extracts material source and inferred assumptions without flooding trivial ones', () => {
    const text = [
      'The API documentation assumes pagination returns at most 100 items.',
      'We believe the GitHub Copilot CLI remains installed on build agents.',
      'Ok.',
      'Yes.',
      'If the printer quote stays under budget then we can print all four volumes.',
      'Uncertain whether Acme still offers the March rate.',
    ].join('\n');
    const found = extractAssumptionsFromText(text, { domain: 'technical' });
    expect(found.length).toBeGreaterThanOrEqual(3);
    expect(found.length).toBeLessThanOrEqual(8);
    expect(found.some((item) => item.origin === 'source')).toBe(true);
    expect(found.some((item) => item.origin === 'inferred')).toBe(true);
    expect(found.every((item) => item.statement.length >= 24)).toBe(true);
    expect(found.every((item) => item.confidence.provenance !== 'jev')).toBe(true);
  });

  it('deduplicates on upsert and merges subjects/evidence', () => {
    let store = emptyAssumptionStore(NOW);
    const first = upsertAssumption(store, {
      statement: 'The payment API supports idempotent retries.',
      origin: 'inferred',
      subjects: [{ kind: 'work_spec', id: 'W1' }],
      evidence: [{ kind: 'doc', ref: 'docs/api.md', polarity: 'supporting', at: NOW }],
    }, { id: newId(), now: NOW, actor: 'eng' });
    store = first.store;
    expect(first.created).toBe(true);
    const second = upsertAssumption(store, {
      statement: 'The payment API supports idempotent retries.',
      origin: 'source',
      subjects: [{ kind: 'decision', id: 'D1' }],
      evidence: [{ kind: 'doc', ref: 'docs/api.md#retries', polarity: 'supporting', at: NOW }],
    }, { id: newId(), now: NOW, actor: 'eng' });
    expect(second.created).toBe(false);
    expect(second.record.id).toBe(first.record.id);
    expect(second.record.subjects.map((item) => item.id).sort()).toEqual(['D1', 'W1']);
    expect(second.record.evidence).toHaveLength(2);
  });

  it('attaches contradicting evidence and walks dependents without rewriting decisions', () => {
    let store = emptyAssumptionStore(NOW);
    const created = upsertAssumption(store, {
      statement: 'Acme remains the cheapest printer for the quartet.',
      origin: 'source',
      impactIfIncorrect: 'critical',
      subjects: [{ kind: 'decision', id: 'dec-print', title: 'Choose printer' }],
      dependents: [{ kind: 'decision', id: 'dec-print' }, { kind: 'work_spec', id: 'WSPEC-print' }],
      evidence: [{ kind: 'source', ref: 'wiki/printers.md', polarity: 'supporting', at: NOW }],
      reviewTriggers: ['on_evidence_change'],
    }, { id: newId(), now: NOW, actor: 'cos' });
    store = created.store;
    store = linkAssumptionDependent(store, {
      assumptionId: created.record.id,
      dependent: { kind: 'project', id: 'proj-a', title: 'Quartet' },
      actor: 'cos',
      now: NOW,
    }).ok ? linkAssumptionDependent(store, {
      assumptionId: created.record.id,
      dependent: { kind: 'project', id: 'proj-a', title: 'Quartet' },
      actor: 'cos',
      now: NOW,
    }).store : store;

    const attached = attachAssumptionEvidence(store, {
      assumptionId: created.record.id,
      actor: 'curator',
      now: NOW,
      evidence: { kind: 'quote', ref: 'quotes/beta.md', note: 'Beta is 40% cheaper', polarity: 'contradicting', at: NOW },
    });
    expect(attached.ok).toBe(true);
    if (!attached.ok) return;
    expect(attached.record.status).toBe('contradicted');
    const impact = traverseAssumptionImpact(attached.store, created.record.id)!;
    expect(impact.direct.some((item) => item.id === 'dec-print')).toBe(true);
    expect(impact.attentionSuggested).toBe(true);
    expect(impact.recommendedActions.some((item) => /not silently rewrite/i.test(item))).toBe(true);
  });

  it('reevaluates from integrity findings and ignores unrelated findings (false-positive prevention)', () => {
    let store = emptyAssumptionStore(NOW);
    const created = upsertAssumption(store, {
      statement: 'Pricing page rates are current.',
      origin: 'source',
      impactIfIncorrect: 'high',
      subjects: [{ kind: 'seed', id: 'wiki/pricing.md' }],
      dependents: [{ kind: 'decision', id: 'dec-price' }],
      evidence: [{ kind: 'source', ref: 'wiki/pricing.md', polarity: 'supporting', at: NOW }],
    }, { id: newId(), now: NOW, actor: 'curator' });
    store = created.store;

    const sweep = reevaluateAssumptionsFromIntegrity(store, [
      { id: 'kf-1', kind: 'invalidated_assumption', sourceRef: 'wiki/pricing.md', summary: 'Rates superseded by March memo.', status: 'open', severity: 'warning' },
      { id: 'kf-noise', kind: 'contradiction', sourceRef: 'wiki/unrelated.md', summary: 'Unrelated conflict.', status: 'open', severity: 'warning' },
    ], { now: NOW });
    expect(sweep.changed).toHaveLength(1);
    expect(sweep.changed[0]!.status).toBe('contradicted');
    expect(sweep.attentionSeeds).toHaveLength(1);
    expect(sweep.store.assumptions[0]!.evidence.some((item) => item.ref === 'kf-noise')).toBe(false);
  });

  it('supports supersession, permissions, advisor brief, and historical reproducibility on disk', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-assum-'));
    roots.push(root);
    let store = emptyAssumptionStore(NOW);
    const created = upsertAssumption(store, {
      statement: 'We can ship without an offline mode.',
      origin: 'inferred',
      impactIfIncorrect: 'high',
      subjects: [{ kind: 'work_spec', id: 'W-ship' }],
    }, { id: newId(), now: NOW, actor: 'pm' });
    store = created.store;
    const denied = authorizeAssumption({ kind: 'employee', employeeId: 'e1', standingAuthority: [] }, 'status');
    expect(denied.ok).toBe(false);
    expect(authorizeAssumption({ kind: 'employee', employeeId: 'e1', standingAuthority: ['prepare_draft'] }, 'status').ok).toBe(true);

    const replaced = supersedeAssumption(store, {
      assumptionId: created.record.id,
      newId: newId(),
      actor: 'pm',
      now: NOW,
      replacement: {
        statement: 'Offline mode is required for the first release.',
        origin: 'manual',
        impactIfIncorrect: 'critical',
        subjects: [{ kind: 'work_spec', id: 'W-ship' }],
      },
    });
    expect(replaced.ok).toBe(true);
    if (!replaced.ok) return;
    expect(replaced.previous.status).toBe('superseded');
    expect(replaced.replacement.supersedesId).toBe(created.record.id);
    writeAssumptionStore(root, replaced.store);
    const reloaded = readAssumptionStore(root);
    expect(reloaded.assumptions).toHaveLength(2);
    expect(reloaded.assumptions.find((item) => item.id === created.record.id)?.status).toBe('superseded');

    const brief = buildAssumptionAdvisorBrief(replaced.store, {
      subject: { kind: 'work_spec', id: 'W-ship' },
      decisionHasOptions: true,
    });
    expect(brief.summary.length).toBeGreaterThan(20);
    expect(brief.jevEligible).toBe(true);
    expect(brief.criticalUnknowns.concat(brief.contradicted).length).toBeGreaterThan(0);
  });

  it('extracts decision uncertainties and work-spec critical assumptions', () => {
    const fromDecision = extractAssumptionsFromDecision({
      decisionId: 'dec-1',
      problem: 'Choose a printer',
      uncertainties: ['Whether Acme’s March rate still holds', 'Lead time for Beta Print'],
      evidence: ['wiki/printers.md'],
      now: NOW,
    });
    expect(fromDecision.length).toBeGreaterThanOrEqual(2);
    expect(fromDecision.every((item) => item.subjects?.some((ref) => ref.kind === 'decision'))).toBe(true);

    const fromWork = extractAssumptionsFromWork({
      workSpecId: 'WSPEC-1',
      title: 'Add retries',
      request: 'Implement idempotent API retries using the payment SDK.',
      objective: 'Reliable payments',
      workKind: 'software',
      now: NOW,
    });
    expect(fromWork.some((item) => /api|sdk|tool/i.test(item.statement))).toBe(true);
  });
});
