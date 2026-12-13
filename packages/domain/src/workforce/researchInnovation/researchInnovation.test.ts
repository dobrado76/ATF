import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { researchFixtureScenarios } from './fixtures.js';
import {
  addHypothesis,
  addResearchEvidence,
  completeExperiment,
  concludeCampaign,
  markEvidenceConflict,
  recordFinding,
  retrieveInstitutionalKnowledge,
  runNoveltyGate,
} from './lifecycle.js';
import { assessNovelty } from './novelty.js';
import { attachResearchProposals } from './promote.js';
import { materialisePrototypeWorkRequest, planBoundedPrototype } from './prototype.js';
import { readResearchStore, upsertCampaign, writeResearchStore } from './records.js';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('research & innovation engine', () => {
  const fx = researchFixtureScenarios();

  it('retrieves institutional knowledge then gathers cited evidence for a new technology', () => {
    let campaign = retrieveInstitutionalKnowledge(fx.newTechnology, ['context-seeds:local-tfidf-v1'], fx.now);
    expect(campaign.stage).toBe('knowledge_retrieved');
    const added = addResearchEvidence(campaign, {
      id: 'REVID_paper',
      title: 'Local ANN survey',
      source: 'fixture://papers/ann-survey',
      sourceKind: 'test_fixture',
      publishedOrObservedAt: '2025-01-01',
      collectedAt: fx.now,
      quality: 'secondary',
      summary: 'Reports recall improvements under constrained corpora.',
      citation: 'Fixture ANN survey (2025)',
    }, fx.now);
    expect('ok' in added && added.ok === false).toBe(false);
    campaign = added as typeof campaign;
    expect(campaign.evidence).toHaveLength(1);
    expect(campaign.evidence[0]!.publishedOrObservedAt).toBe('2025-01-01');
  });

  it('flags existing equivalent capability via novelty assessment', () => {
    const novelty = assessNovelty({
      campaign: fx.existingEquivalent,
      context: fx.noveltyContext,
    });
    expect(novelty.alreadyInMcc || novelty.recommendation === 'refine').toBe(true);
    expect(novelty.rationale).toMatch(/overlapping capability|existing/i);
  });

  it('records contradictory evidence without inventing a winner', () => {
    let campaign = fx.contradictoryEvidence.campaign;
    campaign = addResearchEvidence(campaign, {
      id: fx.contradictoryEvidence.evidenceAId,
      title: 'Source A claims higher precision',
      source: 'fixture://a',
      sourceKind: 'test_fixture',
      collectedAt: fx.now,
      quality: 'secondary',
      summary: 'Precision 0.8 on corpus C',
      citation: 'Fixture A',
    }, fx.now) as typeof campaign;
    campaign = addResearchEvidence(campaign, {
      id: fx.contradictoryEvidence.evidenceBId,
      title: 'Source B claims lower precision for same method',
      source: 'fixture://b',
      sourceKind: 'test_fixture',
      collectedAt: fx.now,
      quality: 'secondary',
      summary: 'Precision 0.4 on corpus C',
      citation: 'Fixture B',
    }, fx.now) as typeof campaign;
    campaign = markEvidenceConflict(
      campaign,
      fx.contradictoryEvidence.evidenceAId,
      fx.contradictoryEvidence.evidenceBId,
      fx.now,
    );
    expect(campaign.stage).toBe('comparing');
    expect(campaign.evidence[0]!.conflictsWithEvidenceIds).toContain(fx.contradictoryEvidence.evidenceBId);
  });

  it('rejects established findings that rely only on vendor marketing', () => {
    let campaign = fx.unsupportedClaim;
    campaign = addResearchEvidence(campaign, {
      id: 'REVID_vendor',
      title: 'Vendor brochure',
      source: 'https://vendor.example/y',
      sourceKind: 'vendor',
      collectedAt: fx.now,
      quality: 'vendor_marketing',
      summary: 'Claims 10x improvement for all workloads',
      citation: 'VendorY homepage',
    }, fx.now) as typeof campaign;
    const refused = recordFinding(campaign, {
      id: 'RFIND_bad',
      title: 'VendorY is universally superior',
      claimStatus: 'established_finding',
      summary: '10x everywhere',
      evidenceIds: ['REVID_vendor'],
      uncertainties: [],
      missingEvidence: [],
      businessRelevance: 'Replace all models',
      businessBenefitProven: true,
      createdAt: fx.now,
    }, fx.now);
    expect('ok' in refused && refused.ok === false).toBe(true);
  });

  it('detects duplicate research fingerprints', () => {
    expect(fx.duplicateProposal.first.fingerprint).toBe(fx.duplicateProposal.second.fingerprint);
    const novelty = assessNovelty({
      campaign: fx.duplicateProposal.second,
      context: {
        ...fx.noveltyContext,
        priorCampaigns: [{
          id: fx.duplicateProposal.first.id,
          fingerprint: fx.duplicateProposal.first.fingerprint,
          stage: 'abandoned',
          title: fx.duplicateProposal.first.title,
        }],
      },
    });
    expect(novelty.recommendation).toBe('reject_duplicate');
    expect(attachResearchProposals(fx.duplicateProposal.second, {
      ...fx.noveltyContext,
      priorCampaigns: [{
        id: fx.duplicateProposal.first.id,
        fingerprint: fx.duplicateProposal.first.fingerprint,
        stage: 'abandoned',
        title: fx.duplicateProposal.first.title,
      }],
    }, fx.now).proposals).toHaveLength(0);
  });

  it('plans a bounded prototype with isolation constraints', () => {
    let campaign = addHypothesis(fx.boundedPrototype, {
      id: 'RHYP_1',
      statement: 'Checkpoint restore recovers session state after crash',
      status: 'hypothesis',
      evidenceIds: [],
      uncertainty: 'No production proof yet',
      createdAt: fx.now,
    }, fx.now);
    const planned = planBoundedPrototype(campaign, {
      id: 'REXP_1',
      title: 'Isolated checkpoint spike',
      hypothesisId: 'RHYP_1',
      design: 'Implement helper in isolated worktree; run fixture restore test.',
      acceptanceCriteria: ['Restore test passes', 'No production path modified'],
      costLimitUsd: 5,
      status: 'planned',
    }, fx.now);
    expect('ok' in planned && planned.ok === false).toBe(false);
    campaign = planned as typeof campaign;
    const materialised = materialisePrototypeWorkRequest({
      campaign,
      experiment: campaign.experiments[0]!,
    });
    expect(materialised.policy).toBe('supervised');
    expect(materialised.request).toMatch(/Isolated supervisor workspace/i);
    expect(materialised.request).toMatch(/not proof of business benefit/i);
  });

  it('marks inconclusive experiments and distinguishes research completion from benefit', () => {
    let campaign = addHypothesis(fx.inconclusiveExperiment, {
      id: 'RHYP_z',
      statement: 'Reranker Z beats baseline',
      status: 'hypothesis',
      evidenceIds: [],
      uncertainty: 'n too small',
      createdAt: fx.now,
    }, fx.now);
    campaign = planBoundedPrototype(campaign, {
      id: 'REXP_z',
      title: 'n=3 comparison',
      hypothesisId: 'RHYP_z',
      design: 'Compare three fixture queries',
      acceptanceCriteria: ['Report delta with CI note'],
      costLimitUsd: 2,
      status: 'planned',
    }, fx.now) as typeof campaign;
    campaign = completeExperiment(campaign, 'REXP_z', {
      status: 'inconclusive',
      resultSummary: 'Sample too small; no significant delta',
      spentUsd: 1.5,
      cleanupNotes: 'Deleted temp ranking artefacts',
    }, fx.now) as typeof campaign;
    expect(campaign.experiments[0]!.status).toBe('inconclusive');
    campaign = recordFinding(campaign, {
      id: 'RFIND_z',
      title: 'Reranker Z unproven on fixture',
      claimStatus: 'hypothesis',
      summary: 'Inconclusive experiment; missing larger labelled set',
      evidenceIds: [],
      uncertainties: ['n=3'],
      missingEvidence: ['Labelled corpus >= 50'],
      businessRelevance: 'Possible retrieval quality',
      businessBenefitProven: false,
      createdAt: fx.now,
    }, fx.now) as typeof campaign;
    expect(campaign.findings[0]!.businessBenefitProven).toBe(false);
    campaign = runNoveltyGate(campaign, fx.noveltyContext, fx.now);
    campaign = concludeCampaign(campaign, 'inconclusive', fx.now);
    expect(campaign.stage).toBe('inconclusive');

    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-research-'));
    roots.push(root);
    writeResearchStore(root, upsertCampaign(readResearchStore(root, fx.now), campaign, fx.now));
    expect(readResearchStore(root, fx.now).campaigns).toHaveLength(1);
  });
});
