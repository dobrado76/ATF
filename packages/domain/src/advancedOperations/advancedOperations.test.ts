import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  getLiteraryManuscript,
  listAdvancedOperations,
  prepareContinuityScan,
  prepareLiteraryRevision,
  searchAdvancedOperations,
} from './actions.js';
import { buildDemoAdvancedOpsStore } from './fixtures.js';
import { writeAdvancedOpsStore } from './records.js';

const NOW = '2026-11-15T13:00:00.000Z';

describe('advancedOperations literary M1', () => {
  it('detects crystal-outside-Veil continuity conflict with passage evidence', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'adv-'));
    writeAdvancedOpsStore(root, buildDemoAdvancedOpsStore({ libraryId: 'ember', now: NOW, flavour: 'emberforge' }));
    const scan = prepareContinuityScan(root, 'ms-sunken-choir');
    expect(scan.ok).toBe(true);
    if (!scan.ok) return;
    expect(scan.created).toBeGreaterThan(0);
    expect(scan.findings.some((f) => /inert|Veil|crystal/i.test(f.title + f.detail))).toBe(true);
    expect(scan.findings[0]?.passage.toLowerCase()).toContain('detonates');
    expect(scan.findings[0]?.evidence.some((e) => e.startsWith('doc:') || e.startsWith('soe:'))).toBe(true);
  });

  it('proposes revision without applying manuscript edits', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'adv-'));
    writeAdvancedOpsStore(root, buildDemoAdvancedOpsStore({ libraryId: 'ember', now: NOW, flavour: 'emberforge' }));
    const scan = prepareContinuityScan(root, 'ms-sunken-choir');
    if (!scan.ok) throw new Error('scan failed');
    const findingId = scan.findings[0]!.id;
    const before = getLiteraryManuscript(root, 'ms-sunken-choir');
    if (!before.ok) throw new Error('missing ms');
    const bodyBefore = before.manuscript.body;
    const rev = prepareLiteraryRevision(root, { findingId });
    expect(rev.ok && rev.revision.applied).toBe(false);
    const after = getLiteraryManuscript(root, 'ms-sunken-choir');
    expect(after.ok && after.manuscript.body).toBe(bodyBefore);
  });

  it('lists scaffolds for non-literary domains as not ready', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'adv-'));
    const listed = listAdvancedOperations(root, 'watershed');
    expect(listed.phasesReady.literary).toBe(true);
    expect(listed.scaffolds.length).toBe(11);
    expect(listed.scaffolds.every((s) => s.phaseReady === false)).toBe(true);
    expect(searchAdvancedOperations(root, 'continuity').ok).toBe(true);
  });
});
