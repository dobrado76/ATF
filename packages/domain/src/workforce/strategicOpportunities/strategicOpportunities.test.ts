import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { defaultOpportunityPolicy, discoverOpportunities } from './discover.js';
import { strategicOpportunityFixtures } from './fixtures.js';
import { opportunityFingerprint } from './fingerprint.js';
import {
  advanceOpportunity,
  attachAdvisorAssessment,
  buildAdvisorChallenge,
  rejectOpportunity,
} from './lifecycle.js';
import { collectFingerprintsFromOpportunities } from './novelty.js';
import { opportunityToPlanningCandidate } from './promote.js';
import { mergeDiscovered, readOpportunityStore, writeOpportunityStore } from './records.js';
import type { OpportunityContext, StrategicOpportunity } from './types.js';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('strategic opportunity discovery', () => {
  const fx = strategicOpportunityFixtures();
  const policy = defaultOpportunityPolicy();

  function context(partial: Partial<OpportunityContext> = {}): OpportunityContext {
    return {
      organizationId: 'org-1',
      now: fx.now,
      openFingerprints: [],
      rejectedFingerprints: [],
      deferredFingerprints: [],
      priorOpportunityFingerprints: [],
      ...partial,
    };
  }

  it('discovers unused capability and latent objective follow-up with observational evidence', () => {
    const result = discoverOpportunities({
      scanId: 'SCAND_1',
      organizationId: 'org-1',
      now: fx.now,
      signals: fx.signals,
      context: context(),
      policy,
      existing: [],
    });
    expect(result.opportunities.some((item) => item.title.includes(fx.unusedCapabilityTitle))).toBe(true);
    expect(result.opportunities.some((item) => item.title.includes('Publish Q4 anthology'))).toBe(true);
    expect(result.opportunities.every((item) => item.evaluation?.monetaryPrecisionForbidden)).toBe(true);
    expect(result.opportunities.some((item) => item.evidence.some((e) => e.claimKind === 'observation'))).toBe(true);
  });

  it('rejects apparently attractive but irrelevant lures', () => {
    const result = discoverOpportunities({
      scanId: 'SCAND_2',
      organizationId: 'org-1',
      now: fx.now,
      signals: fx.signals,
      context: context(),
      policy,
      existing: [],
    });
    expect(result.skippedIrrelevant).toBeGreaterThan(0);
    expect(result.opportunities.some((item) => item.title === fx.irrelevantTitle)).toBe(false);
  });

  it('suppresses duplicates and outdated rejected proposals without new evidence', () => {
    const first = discoverOpportunities({
      scanId: 'SCAND_3a',
      organizationId: 'org-1',
      now: fx.now,
      signals: fx.signals,
      context: context(),
      policy,
      existing: [],
    });
    const fps = collectFingerprintsFromOpportunities(first.opportunities);
    const second = discoverOpportunities({
      scanId: 'SCAND_3b',
      organizationId: 'org-1',
      now: fx.now,
      signals: fx.signals,
      context: context({
        openFingerprints: fps.open,
        priorOpportunityFingerprints: fps.all,
      }),
      policy,
      existing: first.opportunities,
    });
    expect(second.scan.kept).toBe(0);
    expect(second.skippedDuplicates).toBeGreaterThan(0);

    const rejectedFp = opportunityFingerprint(fx.outdatedRejectedSeed);
    const third = discoverOpportunities({
      scanId: 'SCAND_3c',
      organizationId: 'org-1',
      now: fx.now,
      signals: fx.signals.filter((s) => s.fingerprintSeed === fx.outdatedRejectedSeed),
      context: context({
        rejectedFingerprints: [{ fingerprint: rejectedFp, reason: 'Wrong vendor fit' }],
      }),
      policy,
      existing: [],
    });
    expect(third.skippedRejected).toBeGreaterThan(0);
  });

  it('supports advisor challenge without authorising, and promote mapping', () => {
    const result = discoverOpportunities({
      scanId: 'SCAND_4',
      organizationId: 'org-1',
      now: fx.now,
      signals: fx.signals,
      context: context(),
      policy,
      existing: [],
    });
    let top = result.opportunities[0]!;
    top = { ...top, id: 'SOPP_1' };
    const advanced = advanceOpportunity(top, 'candidate', fx.now);
    expect('ok' in advanced && advanced.ok === false).toBe(false);
    top = advanced as StrategicOpportunity;
    top = attachAdvisorAssessment(top, buildAdvisorChallenge(top), fx.now);
    expect(top.advisorAssessment).toMatch(/cannot authorise/i);

    const candidate = opportunityToPlanningCandidate(top);
    expect(candidate.fingerprintSeed).toContain(top.fingerprint);
    expect(candidate.evidence.length).toBeGreaterThan(0);

    const refused = rejectOpportunity(top, '');
    expect('ok' in refused && refused.ok === false).toBe(true);
    const rejected = rejectOpportunity(top, 'Not aligned this quarter') as StrategicOpportunity;
    expect(rejected.stage).toBe('rejected');

    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-opp-'));
    roots.push(root);
    let store = readOpportunityStore(root, fx.now);
    store = mergeDiscovered(store, result.opportunities.map((item, i) => ({ ...item, id: `SOPP_${i}` })), result.scan, fx.now);
    writeOpportunityStore(root, store);
    expect(readOpportunityStore(root, fx.now).opportunities.length).toBeGreaterThan(0);
  });
});
