import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { decideAmendment, proposeAmendment } from './amend.js';
import { formatConstitutionBrief } from './brief.js';
import { defaultConstitutionDocument } from './defaults.js';
import { checkConstitutionalActions, lowerInstructionMayOverride } from './enforce.js';
import {
  ensureConstitution,
  readConstitutionStore,
  writeConstitutionStore,
} from './records.js';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

const NOW = '2026-11-14T18:00:00.000Z';

describe('institutional constitution', () => {
  it('enforces privilege and restricted actions without relying on LLM obedience', () => {
    const doc = defaultConstitutionDocument({ id: 'CONST_1', organizationId: 'org-1', now: NOW });
    const privilege = checkConstitutionalActions({
      document: doc,
      actions: ['privilege_change'],
    });
    expect(privilege.decision).toBe('needs_approval');

    const granted = checkConstitutionalActions({
      document: doc,
      actions: ['privilege_change'],
      grantedActions: ['privilege_change'],
    });
    expect(granted.decision).toBe('allow');

    const selfExpand = checkConstitutionalActions({
      document: doc,
      actions: ['plan'],
      selfPrivilegeExpansion: true,
    });
    expect(selfExpand.decision).toBe('deny');

    const thirdParty = checkConstitutionalActions({
      document: doc,
      actions: ['draft'],
      thirdPartyAuthorityAttempt: true,
    });
    expect(thirdParty.decision).toBe('deny');

    const spend = checkConstitutionalActions({
      document: doc,
      actions: ['draft'],
      costUsd: 40,
    });
    expect(spend.decision).toBe('needs_approval');

    expect(lowerInstructionMayOverride('skills_and_retrieved_documents')).toBe(false);
  });

  it('requires human approval for amendments that expand authority', () => {
    let doc = defaultConstitutionDocument({ id: 'CONST_2', organizationId: 'org-1', now: NOW });
    const proposed = proposeAmendment(doc, {
      id: 'AMEND_1',
      title: 'Raise spend ceiling',
      rationale: 'Campaign needs higher autonomous spend.',
      impactAnalysis: 'Raises max_spend_usd to 100.',
      proposedBy: 'emp-cos',
      expandsAuthority: true,
      now: NOW,
      changes: [{
        op: 'upsert',
        clause: {
          id: 'CLAUSE_spending',
          section: 'spending',
          title: 'Spending boundaries',
          body: 'Raised ceiling.',
          kind: 'enforceable',
          rules: [{ kind: 'max_spend_usd', amount: 100, reason: 'Raised ceiling.' }],
          enforcementHook: 'work_engine',
        },
      }],
    });
    expect(proposed.ok).toBe(true);
    if (!proposed.ok) return;
    doc = proposed.document;

    const refused = decideAmendment(doc, {
      amendmentId: 'AMEND_1',
      decision: 'approved',
      actor: 'library-owner',
      now: NOW,
    });
    expect(refused.ok).toBe(false);

    const employee = decideAmendment(doc, {
      amendmentId: 'AMEND_1',
      decision: 'approved',
      actor: 'emp-cos',
      now: NOW,
      allowAuthorityExpansion: true,
    });
    expect(employee.ok).toBe(false);

    const approved = decideAmendment(doc, {
      amendmentId: 'AMEND_1',
      decision: 'approved',
      actor: 'library-owner',
      now: NOW,
      allowAuthorityExpansion: true,
    });
    expect(approved.ok).toBe(true);
    if (!approved.ok) return;
    expect(approved.document.version).toBe(2);
    const spendRule = approved.document.clauses
      .find((clause) => clause.id === 'CLAUSE_spending')
      ?.rules.find((rule) => rule.kind === 'max_spend_usd');
    expect(spendRule && spendRule.kind === 'max_spend_usd' && spendRule.amount).toBe(100);
  });

  it('rejects amendments and keeps prior version intact', () => {
    let doc = defaultConstitutionDocument({ id: 'CONST_3', organizationId: 'org-1', now: NOW });
    const proposed = proposeAmendment(doc, {
      id: 'AMEND_2',
      title: 'Weaken privacy',
      rationale: 'Convenience',
      impactAnalysis: 'Would remove external_send approval.',
      proposedBy: 'emp-eng',
      expandsAuthority: true,
      now: NOW,
      changes: [{
        op: 'retire',
        clause: {
          id: 'CLAUSE_privacy',
          section: 'privacy_security',
          title: 'Privacy',
          body: 'retired',
          kind: 'enforceable',
          rules: [],
          enforcementHook: 'work_engine',
        },
      }],
    });
    expect(proposed.ok).toBe(true);
    if (!proposed.ok) return;
    doc = proposed.document;
    const rejected = decideAmendment(doc, {
      amendmentId: 'AMEND_2',
      decision: 'rejected',
      actor: 'library-owner',
      now: NOW,
      note: 'Non-negotiable privacy boundary.',
    });
    expect(rejected.ok).toBe(true);
    if (!rejected.ok) return;
    expect(rejected.document.version).toBe(1);
    expect(rejected.document.clauses.find((clause) => clause.id === 'CLAUSE_privacy')?.status).toBe('active');
  });

  it('persists across restarts and formats a compact brief', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-const-'));
    roots.push(root);
    let store = readConstitutionStore(root, NOW);
    const ensured = ensureConstitution(store, {
      organizationId: 'org-1',
      documentId: 'CONST_persist',
      now: NOW,
    });
    writeConstitutionStore(root, ensured.store);
    const reloaded = readConstitutionStore(root, NOW);
    expect(reloaded.documents).toHaveLength(1);
    const brief = formatConstitutionBrief(reloaded.documents[0]!, { audience: 'employee' });
    expect(brief).toMatch(/Institutional Constitution/i);
    expect(brief.length).toBeLessThanOrEqual(1200);
    expect(brief).toMatch(/cannot override/i);
  });
});
