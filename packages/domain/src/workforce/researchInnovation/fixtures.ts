import { createResearchCampaign } from './lifecycle.js';
import type { CreateCampaignInput, NoveltyContext, ResearchCampaign } from './types.js';

const NOW = '2026-11-14T20:00:00.000Z';

function base(partial: Partial<CreateCampaignInput> & Pick<CreateCampaignInput, 'id' | 'title' | 'researchQuestion'>): CreateCampaignInput {
  return {
    organizationId: 'org-fixture',
    now: NOW,
    trigger: 'user_request',
    businessRelevance: 'Improve operational reliability',
    scope: 'MCC workforce tooling',
    budgetUsd: 25,
    timeLimitHours: 4,
    expectedDeliverable: 'Evidence-backed recommendation with citations',
    ...partial,
  };
}

/** Deterministic scenarios for unit/E2E — controlled weaknesses, not generic prose. */
export function researchFixtureScenarios(): {
  now: string;
  noveltyContext: NoveltyContext;
  newTechnology: ResearchCampaign;
  existingEquivalent: ResearchCampaign;
  contradictoryEvidence: { campaign: ResearchCampaign; evidenceAId: string; evidenceBId: string };
  unsupportedClaim: ResearchCampaign;
  duplicateProposal: { first: ResearchCampaign; second: ResearchCampaign };
  boundedPrototype: ResearchCampaign;
  inconclusiveExperiment: ResearchCampaign;
} {
  const noveltyContext: NoveltyContext = {
    existingCapabilityTitles: ['Web research', 'Work Engine research briefs', 'Knowledge Integrity'],
    existingSkillTitles: ['Work Execution'],
    priorCampaigns: [],
    openOrRejectedProductFingerprints: [],
  };

  const newTechnology = createResearchCampaign(base({
    id: 'RCAMP_new_tech',
    title: 'Evaluate local vector DB X',
    trigger: 'new_technology',
    researchQuestion: 'Does local vector DB X improve Context Seed retrieval vs current TF-IDF?',
    scope: 'Retrieval quality for Context Seeds only',
    exclusions: ['Cloud embedding subscriptions', 'Rewriting the entire RAG stack'],
  }));

  const existingEquivalent = createResearchCampaign(base({
    id: 'RCAMP_existing',
    title: 'Replace Work Engine research briefs with a parallel agent',
    trigger: 'operational_limitation',
    researchQuestion: 'Should we build a parallel web research agent instead of Work Engine research briefs?',
    scope: 'Web research orchestration inside MCC',
    businessRelevance: 'Faster research without using existing Work Engine research briefs',
  }));

  const contradictory = createResearchCampaign(base({
    id: 'RCAMP_conflict',
    title: 'Compare two retrieval approaches',
    researchQuestion: 'Which retrieval approach has better precision on fixture corpus?',
  }));

  const unsupported = createResearchCampaign(base({
    id: 'RCAMP_vendor',
    title: 'Vendor claims absolute superiority',
    researchQuestion: 'Is VendorY 10x better for all MCC workloads?',
    trigger: 'new_technology',
  }));

  const first = createResearchCampaign(base({
    id: 'RCAMP_dup_a',
    title: 'Investigate widget caching',
    researchQuestion: 'Should MCC add widget response caching?',
    scope: 'renderer caching',
  }));
  const second = createResearchCampaign(base({
    id: 'RCAMP_dup_b',
    title: 'Investigate widget caching again',
    researchQuestion: 'Should MCC add widget response caching?',
    scope: 'renderer caching',
  }));

  const boundedPrototype = createResearchCampaign(base({
    id: 'RCAMP_proto',
    title: 'Spike isolated checkpoint helper',
    researchQuestion: 'Can a bounded prototype prove session checkpoint restore works?',
    trigger: 'operational_limitation',
    budgetUsd: 15,
  }));

  const inconclusiveExperiment = createResearchCampaign(base({
    id: 'RCAMP_inconclusive',
    title: 'Inconclusive ranking experiment',
    researchQuestion: 'Does reranker Z beat baseline on n=3 queries?',
    budgetUsd: 10,
  }));

  return {
    now: NOW,
    noveltyContext,
    newTechnology,
    existingEquivalent,
    contradictoryEvidence: {
      campaign: contradictory,
      evidenceAId: 'REVID_a',
      evidenceBId: 'REVID_b',
    },
    unsupportedClaim: unsupported,
    duplicateProposal: { first, second },
    boundedPrototype,
    inconclusiveExperiment,
  };
}
