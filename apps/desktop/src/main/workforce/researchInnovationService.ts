import { generateEntityId } from '@mmg/schemas';
import {
  addHypothesis,
  addResearchEvidence,
  attachResearchAdvisorChallenge,
  attachResearchProposals,
  attachPrototypeWorkSpec,
  completeExperiment,
  concludeCampaign,
  createProductProposal,
  createResearchCampaign,
  formatCampaignSummary,
  formatResearchBrief,
  getCampaign,
  linkWorkSpec,
  listProductProposals,
  materialiseInvestigationRequest,
  materialisePrototypeWorkRequest,
  markEvidenceConflict,
  planBoundedPrototype,
  readResearchStore,
  retrieveInstitutionalKnowledge,
  recordFinding,
  runNoveltyGate,
  upsertCampaign,
  writeProductProposal,
  writeResearchStore,
  type ClaimStatus,
  type CreateCampaignInput,
  type EvidenceQuality,
  type NoveltyContext,
  type ProductDiscoverySeed,
  type ResearchCampaign,
  type ResearchTrigger,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';
import { capabilityGraphService } from './capabilityGraphService.js';
import { skillsBankService } from './skillsBankService.js';
import { workEngineService } from './workEngineService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function organizationId(): string | undefined {
  return libraryService.query({ entityType: 'company' })[0]?.id;
}

function newId(prefix: 'RCAMP' | 'REVID' | 'RFIND' | 'REXP' | 'RPROP' | 'WFPROP'): string {
  try {
    return generateEntityId(prefix);
  } catch {
    return `${prefix}_${Date.now().toString(36)}`;
  }
}

function noveltyContext(root: string): NoveltyContext {
  const capabilityTitles: string[] = [];
  try {
    const inventory = capabilityGraphService.inventory();
    if (inventory.ok) {
      for (const item of inventory.graph.inventory) capabilityTitles.push(item.title);
    }
  } catch {
    // optional
  }
  const skillTitles: string[] = [];
  try {
    const skills = skillsBankService.list();
    if (skills.ok) {
      for (const skill of skills.skills as Array<{ title?: string; id?: string }>) {
        if (skill.title) skillTitles.push(skill.title);
        else if (skill.id) skillTitles.push(skill.id);
      }
    }
  } catch {
    // optional
  }
  const store = readResearchStore(root);
  const pe = listProductProposals(root);
  return {
    existingCapabilityTitles: capabilityTitles.length ? capabilityTitles : ['Web research', 'Work Engine research briefs'],
    existingSkillTitles: skillTitles.length ? skillTitles : ['Work Execution'],
    priorCampaigns: store.campaigns.map((item) => ({
      id: item.id,
      fingerprint: item.fingerprint,
      stage: item.stage,
      title: item.title,
    })),
    openOrRejectedProductFingerprints: pe
      .filter((item) => item.stage !== 'rolled_back')
      .map((item) => item.fingerprint)
      .filter(Boolean),
  };
}

function save(root: string, campaign: ResearchCampaign, now: string): ResearchCampaign {
  writeResearchStore(root, upsertCampaign(readResearchStore(root, now), campaign, now));
  return campaign;
}

export const researchInnovationService = {
  list(): Result<{ campaigns: ResearchCampaign[]; brief: string; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const store = readResearchStore(root);
    return {
      ok: true,
      campaigns: store.campaigns,
      brief: formatResearchBrief(store),
      message: `${store.campaigns.length} research campaign(s).`,
    };
  },

  get(campaignId: string): Result<{ campaign: ResearchCampaign; summary: string; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const campaign = getCampaign(readResearchStore(root), campaignId);
    if (!campaign) return { ok: false, message: 'Campaign not found.' };
    return { ok: true, campaign, summary: formatCampaignSummary(campaign), message: campaign.title };
  },

  create(input: {
    title: string;
    researchQuestion: string;
    businessRelevance: string;
    scope: string;
    trigger?: ResearchTrigger;
    exclusions?: string[];
    evidenceRequirements?: string[];
    budgetUsd?: number;
    timeLimitHours?: number;
    toolLimits?: string[];
    expectedDeliverable?: string;
    completionCriteria?: string[];
    institutionalKnowledgeRefs?: string[];
  }): Result<{ campaign: ResearchCampaign; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const orgId = organizationId();
    if (!orgId) return { ok: false, message: 'Open a library with an organisation first.' };
    const now = new Date().toISOString();
    const seed: CreateCampaignInput = {
      id: newId('RCAMP'),
      organizationId: orgId,
      now,
      title: input.title,
      trigger: input.trigger ?? 'user_request',
      researchQuestion: input.researchQuestion,
      businessRelevance: input.businessRelevance,
      scope: input.scope,
      budgetUsd: input.budgetUsd ?? 20,
      timeLimitHours: input.timeLimitHours ?? 4,
      expectedDeliverable: input.expectedDeliverable ?? 'Evidence-backed recommendation with citations',
      ...(input.exclusions ? { exclusions: input.exclusions } : {}),
      ...(input.evidenceRequirements ? { evidenceRequirements: input.evidenceRequirements } : {}),
      ...(input.toolLimits ? { toolLimits: input.toolLimits } : {}),
      ...(input.completionCriteria ? { completionCriteria: input.completionCriteria } : {}),
      ...(input.institutionalKnowledgeRefs ? { institutionalKnowledgeRefs: input.institutionalKnowledgeRefs } : {}),
    };
    let campaign = createResearchCampaign(seed);
    if (input.institutionalKnowledgeRefs?.length) {
      campaign = retrieveInstitutionalKnowledge(campaign, input.institutionalKnowledgeRefs, now);
    }
    campaign = runNoveltyGate(campaign, noveltyContext(root), now);
    save(root, campaign, now);
    return {
      ok: true,
      campaign,
      message: `Campaign created (${campaign.stage}). Novelty: ${campaign.novelty?.recommendation ?? 'pending'}. Not an open-ended browse session.`,
    };
  },

  retrieveKnowledge(input: { campaignId: string; refs: string[] }): Result<{ campaign: ResearchCampaign; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const current = getCampaign(readResearchStore(root, now), input.campaignId);
    if (!current) return { ok: false, message: 'Campaign not found.' };
    const campaign = save(root, retrieveInstitutionalKnowledge(current, input.refs, now), now);
    return { ok: true, campaign, message: `Attached ${input.refs.length} institutional knowledge ref(s).` };
  },

  addEvidence(input: {
    campaignId: string;
    title: string;
    source: string;
    sourceKind?: ResearchCampaign['evidence'][number]['sourceKind'];
    publishedOrObservedAt?: string;
    quality: EvidenceQuality;
    summary: string;
    citation: string;
  }): Result<{ campaign: ResearchCampaign; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const current = getCampaign(readResearchStore(root, now), input.campaignId);
    if (!current) return { ok: false, message: 'Campaign not found.' };
    const result = addResearchEvidence(current, {
      id: newId('REVID'),
      title: input.title,
      source: input.source,
      sourceKind: input.sourceKind ?? 'external',
      ...(input.publishedOrObservedAt ? { publishedOrObservedAt: input.publishedOrObservedAt } : {}),
      collectedAt: now,
      quality: input.quality,
      summary: input.summary,
      citation: input.citation,
    }, now);
    if ('ok' in result && result.ok === false) return result;
    const campaign = save(root, result as ResearchCampaign, now);
    return { ok: true, campaign, message: 'Evidence recorded with citation.' };
  },

  markConflict(input: { campaignId: string; evidenceId: string; conflictsWithId: string }): Result<{ campaign: ResearchCampaign; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const current = getCampaign(readResearchStore(root, now), input.campaignId);
    if (!current) return { ok: false, message: 'Campaign not found.' };
    const campaign = save(root, markEvidenceConflict(current, input.evidenceId, input.conflictsWithId, now), now);
    return { ok: true, campaign, message: 'Conflict recorded — no automatic winner.' };
  },

  addHypothesis(input: {
    campaignId: string;
    statement: string;
    status?: ClaimStatus;
    evidenceIds?: string[];
    uncertainty?: string;
  }): Result<{ campaign: ResearchCampaign; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const current = getCampaign(readResearchStore(root, now), input.campaignId);
    if (!current) return { ok: false, message: 'Campaign not found.' };
    const campaign = save(root, addHypothesis(current, {
      id: `RHYP_${Date.now().toString(36)}`,
      statement: input.statement,
      status: input.status ?? 'hypothesis',
      evidenceIds: input.evidenceIds ?? [],
      uncertainty: input.uncertainty ?? 'Not yet tested',
      createdAt: now,
    }, now), now);
    return { ok: true, campaign, message: 'Hypothesis recorded (not an established finding).' };
  },

  recordFinding(input: {
    campaignId: string;
    title: string;
    claimStatus: ClaimStatus;
    summary: string;
    evidenceIds?: string[];
    uncertainties?: string[];
    missingEvidence?: string[];
    businessRelevance?: string;
    businessBenefitProven?: boolean;
  }): Result<{ campaign: ResearchCampaign; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const current = getCampaign(readResearchStore(root, now), input.campaignId);
    if (!current) return { ok: false, message: 'Campaign not found.' };
    const result = recordFinding(current, {
      id: newId('RFIND'),
      title: input.title,
      claimStatus: input.claimStatus,
      summary: input.summary,
      evidenceIds: input.evidenceIds ?? [],
      uncertainties: input.uncertainties ?? [],
      missingEvidence: input.missingEvidence ?? [],
      businessRelevance: input.businessRelevance ?? current.businessRelevance,
      businessBenefitProven: input.businessBenefitProven === true,
      createdAt: now,
    }, now);
    if ('ok' in result && result.ok === false) return result;
    let campaign = result as ResearchCampaign;
    campaign = runNoveltyGate(campaign, noveltyContext(root), now);
    campaign = attachResearchProposals(campaign, noveltyContext(root), now);
    campaign = attachResearchAdvisorChallenge(
      campaign,
      'Advisor: challenge material conclusions — prefer established findings over speculation; research completion is not business benefit.',
      now,
    );
    campaign = save(root, campaign, now);
    return {
      ok: true,
      campaign,
      message: `Finding recorded (${input.claimStatus}). ${campaign.proposals.length} draft proposal(s) — none authorised for implementation.`,
    };
  },

  planExperiment(input: {
    campaignId: string;
    title: string;
    hypothesisId: string;
    design: string;
    acceptanceCriteria: string[];
    costLimitUsd: number;
  }): Result<{ campaign: ResearchCampaign; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const current = getCampaign(readResearchStore(root, now), input.campaignId);
    if (!current) return { ok: false, message: 'Campaign not found.' };
    const result = planBoundedPrototype(current, {
      id: newId('REXP'),
      title: input.title,
      hypothesisId: input.hypothesisId,
      design: input.design,
      acceptanceCriteria: input.acceptanceCriteria,
      costLimitUsd: input.costLimitUsd,
      status: 'planned',
    }, now);
    if ('ok' in result && result.ok === false) return result;
    const campaign = save(root, result as ResearchCampaign, now);
    return { ok: true, campaign, message: 'Bounded experiment planned. Prototype still requires Work Engine submit.' };
  },

  completeExperiment(input: {
    campaignId: string;
    experimentId: string;
    status: 'completed' | 'inconclusive' | 'failed';
    resultSummary: string;
    spentUsd?: number;
    artefacts?: string[];
    cleanupNotes?: string;
  }): Result<{ campaign: ResearchCampaign; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const current = getCampaign(readResearchStore(root, now), input.campaignId);
    if (!current) return { ok: false, message: 'Campaign not found.' };
    const result = completeExperiment(current, input.experimentId, {
      status: input.status,
      resultSummary: input.resultSummary,
      ...(input.spentUsd != null ? { spentUsd: input.spentUsd } : {}),
      ...(input.artefacts ? { artefacts: input.artefacts } : {}),
      ...(input.cleanupNotes ? { cleanupNotes: input.cleanupNotes } : {}),
    }, now);
    if ('ok' in result && result.ok === false) return result;
    const campaign = save(root, result as ResearchCampaign, now);
    return { ok: true, campaign, message: `Experiment ${input.status}. Cleanup: ${input.cleanupNotes ?? 'confirm artefacts removed'}.` };
  },

  previewInvestigation(input: { campaignId: string }): Result<{ request: string; notes: string[]; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const campaign = getCampaign(readResearchStore(root), input.campaignId);
    if (!campaign) return { ok: false, message: 'Campaign not found.' };
    const materialised = materialiseInvestigationRequest(campaign);
    return {
      ok: true,
      request: materialised.request,
      notes: materialised.notes,
      message: 'Investigation request ready for Work Engine preview — specialised research workflow, not a separate orchestrator.',
    };
  },

  async submitInvestigation(input: { campaignId: string; start?: boolean }): Promise<Result<{
    campaign: ResearchCampaign;
    workSpecId?: string;
    message: string;
  }>> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const current = getCampaign(readResearchStore(root, now), input.campaignId);
    if (!current) return { ok: false, message: 'Campaign not found.' };
    const materialised = materialiseInvestigationRequest(current);
    const submitted = await workEngineService.submit({
      request: materialised.request,
      policy: materialised.policy,
      start: input.start !== false,
    });
    if (!submitted.ok) return submitted;
    const workSpecId = submitted.spec.id;
    const campaign = save(root, linkWorkSpec(current, workSpecId, now), now);
    return {
      ok: true,
      campaign,
      workSpecId,
      message: `Investigation Work Spec ${workSpecId} submitted via Work Engine.`,
    };
  },

  previewPrototype(input: { campaignId: string; experimentId: string }): Result<{
    request: string;
    notes: string[];
    message: string;
  }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const campaign = getCampaign(readResearchStore(root), input.campaignId);
    if (!campaign) return { ok: false, message: 'Campaign not found.' };
    const experiment = campaign.experiments.find((item) => item.id === input.experimentId);
    if (!experiment) return { ok: false, message: 'Experiment not found.' };
    const materialised = materialisePrototypeWorkRequest({ campaign, experiment });
    return {
      ok: true,
      request: materialised.request,
      notes: materialised.notes,
      message: 'Bounded prototype request ready. Isolated workspace required; production MCC stays untouched.',
    };
  },

  async submitPrototype(input: { campaignId: string; experimentId: string; start?: boolean }): Promise<Result<{
    campaign: ResearchCampaign;
    workSpecId?: string;
    message: string;
  }>> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const current = getCampaign(readResearchStore(root, now), input.campaignId);
    if (!current) return { ok: false, message: 'Campaign not found.' };
    const experiment = current.experiments.find((item) => item.id === input.experimentId);
    if (!experiment) return { ok: false, message: 'Experiment not found.' };
    const materialised = materialisePrototypeWorkRequest({ campaign: current, experiment });
    const submitted = await workEngineService.submit({
      request: materialised.request,
      policy: 'supervised',
      start: input.start === true,
    });
    if (!submitted.ok) return submitted;
    const workSpecId = submitted.spec.id;
    const linked = attachPrototypeWorkSpec(current, input.experimentId, workSpecId, now);
    if ('ok' in linked && linked.ok === false) return linked;
    const campaign = save(root, linked as ResearchCampaign, now);
    return {
      ok: true,
      campaign,
      workSpecId,
      message: 'Prototype Work Spec created under supervised policy — not applied to production MCC.',
    };
  },

  promoteProposal(input: { campaignId: string; proposalId: string }): Result<{
    productProposalId?: string;
    message: string;
  }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const store = readResearchStore(root, now);
    const campaign = getCampaign(store, input.campaignId);
    if (!campaign) return { ok: false, message: 'Campaign not found.' };
    const draft = campaign.proposals.find((item) => item.id === input.proposalId);
    if (!draft) return { ok: false, message: 'Proposal draft not found.' };
    if (campaign.novelty?.recommendation === 'reject_duplicate') {
      return { ok: false, message: 'Novelty gate rejected duplicate — not promoting.' };
    }
    if (draft.productSeed) {
      const seed: ProductDiscoverySeed = {
        title: draft.productSeed.title,
        scope: 'feature_module',
        discoverySource: 'external_research',
        evidenceKind: 'evidence_backed',
        unmetOrAnticipatedNeed: draft.productSeed.unmetOrAnticipatedNeed,
        evidence: draft.productSeed.evidence,
        expectedBenefits: draft.productSeed.expectedBenefits,
        proposedUxAndFunctionality: draft.rationale,
        architecturalImplications: 'Research-driven PE proposal; uses existing supervisor path. No parallel research orchestrator.',
        estimatedEffort: 'bounded',
        risks: ['Misread evidence', 'Duplicate of existing capability', 'Unproven business benefit'],
        alternatives: ['Reuse existing Work Engine research workflow', 'Skill-only change'],
        acceptanceCriteria: draft.productSeed.acceptanceCriteria,
        designGate: {
          whyExistInMcc: 'Addresses an evidence-backed research finding from a bounded campaign.',
          existingFeatureAlternative: campaign.novelty?.suitableExistingToolOrSkill
            ?? campaign.novelty?.existingCapabilityNotes[0]
            ?? 'Manual research via Work Engine without PE change.',
          addedComplexity: campaign.novelty?.newComplexity ?? 'Review before adding surface area.',
          simplifiesOrConsolidates: Boolean(campaign.novelty?.alreadyInMcc),
        },
        fingerprintSeed: draft.productSeed.fingerprintSeed,
      };
      const created = createProductProposal({
        id: newId('WFPROP'),
        organizationId: campaign.organizationId,
        seed,
      });
      if (!created.ok) return created;
      writeProductProposal(root, created.proposal);
      const next: ResearchCampaign = {
        ...campaign,
        linkedProductProposalIds: [...campaign.linkedProductProposalIds, created.proposal.id],
        updatedAt: now,
        history: [...campaign.history, { at: now, event: 'promoted_to_pe', note: created.proposal.id }],
      };
      save(root, next, now);
      return {
        ok: true,
        productProposalId: created.proposal.id,
        message: 'Promoted into Product Evolution for governed review. Research finding does not authorise implementation.',
      };
    }
    return {
      ok: true,
      message: `Draft retained as ${draft.kind} recommendation — apply via Skills, Capability Graph or planning; not auto-executed.`,
    };
  },

  conclude(input: {
    campaignId: string;
    outcome: 'completed' | 'inconclusive' | 'abandoned';
    note?: string;
  }): Result<{ campaign: ResearchCampaign; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const current = getCampaign(readResearchStore(root, now), input.campaignId);
    if (!current) return { ok: false, message: 'Campaign not found.' };
    const campaign = save(root, concludeCampaign(current, input.outcome, now, input.note), now);
    return {
      ok: true,
      campaign,
      message: `Campaign ${input.outcome}. Research completion is not the same as proven business benefit.`,
    };
  },

  /** Deterministic fixture campaign suite for E2E / live hooks. */
  runFixtureDemo(): Result<{ campaignIds: string[]; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const orgId = organizationId();
    if (!orgId) return { ok: false, message: 'Open a library with an organisation first.' };
    const now = new Date().toISOString();
    const created = this.create({
      title: 'Fixture: local retrieval comparison',
      researchQuestion: 'Does fixture retriever A beat baseline TF-IDF on the sample corpus?',
      businessRelevance: 'Context Seed quality',
      scope: 'Retrieval fixtures only',
      trigger: 'approved_proactive',
      budgetUsd: 12,
      timeLimitHours: 2,
      institutionalKnowledgeRefs: ['context-seeds:local-tfidf-v1'],
    });
    if (!created.ok) return created;
    let campaign = created.campaign;
    const evidence = this.addEvidence({
      campaignId: campaign.id,
      title: 'Fixture corpus baseline',
      source: 'fixture://retrieval/baseline',
      sourceKind: 'test_fixture',
      publishedOrObservedAt: '2026-01-01',
      quality: 'primary',
      summary: 'Baseline precision recorded in fixture.',
      citation: 'MCC retrieval fixture baseline (2026)',
    });
    if (evidence.ok) campaign = evidence.campaign;
    const finding = this.recordFinding({
      campaignId: campaign.id,
      title: 'Baseline documented; challenger not proven',
      claimStatus: 'hypothesis',
      summary: 'Fixture demo stops at a cited baseline — challenger needs a bounded experiment.',
      evidenceIds: campaign.evidence.map((item) => item.id),
      uncertainties: ['Challenger not run'],
      missingEvidence: ['Side-by-side experiment'],
      businessBenefitProven: false,
    });
    if (finding.ok) campaign = finding.campaign;
    return {
      ok: true,
      campaignIds: [campaign.id],
      message: `Fixture campaign ${campaign.id} ready. Open Research & Innovation to continue.`,
    };
  },

  brief(): Result<{ context: string; message: string }> {
    const listed = this.list();
    if (!listed.ok) return listed;
    return { ok: true, context: listed.brief, message: listed.message };
  },
};
