import { campaignFingerprintSeed, researchFingerprint } from './fingerprint.js';
import { assessNovelty } from './novelty.js';
import type {
  CreateCampaignInput,
  NoveltyContext,
  ResearchCampaign,
  ResearchEvidence,
  ResearchExperiment,
  ResearchFinding,
  ResearchHypothesis,
  ResearchStage,
} from './types.js';

const STAGE_ORDER: ResearchStage[] = [
  'identified',
  'knowledge_retrieved',
  'questions_formed',
  'sources_identified',
  'gathering',
  'comparing',
  'hypotheses',
  'experimenting',
  'findings',
  'recommending',
  'completed',
];

export function createResearchCampaign(input: CreateCampaignInput): ResearchCampaign {
  const fingerprint = researchFingerprint(campaignFingerprintSeed({
    title: input.title,
    researchQuestion: input.researchQuestion,
    scope: input.scope,
  }));
  return {
    id: input.id,
    organizationId: input.organizationId,
    title: input.title.trim(),
    trigger: input.trigger,
    researchQuestion: input.researchQuestion.trim(),
    businessRelevance: input.businessRelevance.trim(),
    scope: input.scope.trim(),
    exclusions: input.exclusions ?? ['Endless web browsing without citation', 'Vendor marketing treated as experimental proof'],
    evidenceRequirements: input.evidenceRequirements ?? ['At least one non-vendor source', 'Publication or observation date when available'],
    budgetUsd: Math.max(0, input.budgetUsd),
    spentUsd: 0,
    timeLimitHours: Math.max(0.25, input.timeLimitHours),
    toolLimits: input.toolLimits ?? ['No silent production MCC modification', 'Prototypes only in isolated supervisor workspaces'],
    expectedDeliverable: input.expectedDeliverable.trim(),
    completionCriteria: input.completionCriteria ?? [
      'Findings distinguish established claims from hypotheses',
      'Sources cited with dates where known',
      'Recommendation does not authorise implementation',
    ],
    stage: 'identified',
    fingerprint,
    institutionalKnowledgeRefs: input.institutionalKnowledgeRefs ?? [],
    evidence: [],
    hypotheses: [],
    experiments: [],
    findings: [],
    proposals: [],
    advisorNotes: [],
    linkedWorkSpecIds: [],
    linkedProductProposalIds: [],
    history: [{ at: input.now, event: 'created', note: `Trigger: ${input.trigger}` }],
    createdAt: input.now,
    updatedAt: input.now,
  };
}

export function advanceResearchStage(
  campaign: ResearchCampaign,
  stage: ResearchStage,
  now: string,
  note?: string,
): ResearchCampaign {
  if (campaign.stage === 'completed' || campaign.stage === 'abandoned') return campaign;
  return {
    ...campaign,
    stage,
    updatedAt: now,
    ...(stage === 'completed' || stage === 'inconclusive' || stage === 'abandoned'
      ? { completedAt: now }
      : {}),
    history: [...campaign.history, { at: now, event: `stage:${stage}`, ...(note ? { note } : {}) }],
  };
}

export function retrieveInstitutionalKnowledge(
  campaign: ResearchCampaign,
  refs: string[],
  now: string,
): ResearchCampaign {
  const next = {
    ...campaign,
    institutionalKnowledgeRefs: [...new Set([...campaign.institutionalKnowledgeRefs, ...refs])],
    updatedAt: now,
    history: [...campaign.history, { at: now, event: 'knowledge_retrieved', note: `${refs.length} ref(s)` }],
  };
  return advanceResearchStage(next, 'knowledge_retrieved', now, 'Institutional knowledge attached');
}

export function addResearchEvidence(
  campaign: ResearchCampaign,
  evidence: ResearchEvidence,
  now: string,
): ResearchCampaign | { ok: false; message: string } {
  if (campaign.spentUsd >= campaign.budgetUsd && campaign.budgetUsd > 0) {
    return { ok: false, message: 'Research budget exhausted — cannot gather more evidence without raising the budget.' };
  }
  if (evidence.quality === 'vendor_marketing' && !evidence.citation.trim()) {
    return { ok: false, message: 'Vendor marketing requires an explicit citation; it cannot stand as experimental proof.' };
  }
  const next: ResearchCampaign = {
    ...campaign,
    evidence: [...campaign.evidence, evidence],
    stage: campaign.stage === 'identified' || campaign.stage === 'knowledge_retrieved' || campaign.stage === 'questions_formed' || campaign.stage === 'sources_identified'
      ? 'gathering'
      : campaign.stage,
    updatedAt: now,
    history: [...campaign.history, { at: now, event: 'evidence_added', note: evidence.id }],
  };
  return next;
}

export function addHypothesis(
  campaign: ResearchCampaign,
  hypothesis: ResearchHypothesis,
  now: string,
): ResearchCampaign {
  return advanceResearchStage({
    ...campaign,
    hypotheses: [...campaign.hypotheses, hypothesis],
    updatedAt: now,
    history: [...campaign.history, { at: now, event: 'hypothesis_added', note: hypothesis.id }],
  }, 'hypotheses', now);
}

export function addExperiment(
  campaign: ResearchCampaign,
  experiment: ResearchExperiment,
  now: string,
): ResearchCampaign | { ok: false; message: string } {
  if (experiment.costLimitUsd <= 0) {
    return { ok: false, message: 'Experiments require an explicit cost limit.' };
  }
  if (!experiment.acceptanceCriteria.length) {
    return { ok: false, message: 'Experiments require acceptance criteria and a testable hypothesis.' };
  }
  if (campaign.spentUsd + experiment.costLimitUsd > campaign.budgetUsd && campaign.budgetUsd > 0) {
    return { ok: false, message: 'Experiment cost limit would exceed campaign budget.' };
  }
  return advanceResearchStage({
    ...campaign,
    experiments: [...campaign.experiments, experiment],
    updatedAt: now,
    history: [...campaign.history, { at: now, event: 'experiment_planned', note: experiment.id }],
  }, 'experimenting', now);
}

export function completeExperiment(
  campaign: ResearchCampaign,
  experimentId: string,
  result: {
    status: Extract<ResearchExperiment['status'], 'completed' | 'inconclusive' | 'failed'>;
    resultSummary: string;
    spentUsd?: number;
    artefacts?: string[];
    cleanupNotes?: string;
  },
  now: string,
): ResearchCampaign | { ok: false; message: string } {
  const experiment = campaign.experiments.find((item) => item.id === experimentId);
  if (!experiment) return { ok: false, message: 'Experiment not found.' };
  const spent = Math.max(0, result.spentUsd ?? 0);
  const experiments = campaign.experiments.map((item) => item.id === experimentId
    ? {
      ...item,
      status: result.status,
      resultSummary: result.resultSummary,
      ...(result.artefacts ? { artefacts: result.artefacts } : {}),
      ...(result.cleanupNotes ? { cleanupNotes: result.cleanupNotes } : {}),
      completedAt: now,
    }
    : item);
  return {
    ...campaign,
    experiments,
    spentUsd: Number((campaign.spentUsd + spent).toFixed(4)),
    updatedAt: now,
    history: [...campaign.history, { at: now, event: `experiment_${result.status}`, note: experimentId }],
  };
}

export function recordFinding(
  campaign: ResearchCampaign,
  finding: ResearchFinding,
  now: string,
): ResearchCampaign | { ok: false; message: string } {
  if (finding.claimStatus === 'established_finding' && !finding.evidenceIds.length) {
    return { ok: false, message: 'Established findings require evidence ids.' };
  }
  if (finding.claimStatus === 'established_finding') {
    const linked = campaign.evidence.filter((item) => finding.evidenceIds.includes(item.id));
    if (linked.every((item) => item.quality === 'vendor_marketing')) {
      return { ok: false, message: 'Cannot mark a finding established from vendor marketing alone.' };
    }
  }
  // Research completion never silently claims proven business benefit without explicit flag — default false.
  const normalised: ResearchFinding = {
    ...finding,
    businessBenefitProven: finding.businessBenefitProven === true && finding.claimStatus === 'established_finding'
      ? true
      : false,
  };
  return advanceResearchStage({
    ...campaign,
    findings: [...campaign.findings, normalised],
    updatedAt: now,
    history: [...campaign.history, { at: now, event: 'finding_recorded', note: finding.id }],
  }, 'findings', now);
}

export function runNoveltyGate(
  campaign: ResearchCampaign,
  context: NoveltyContext,
  now: string,
): ResearchCampaign {
  const novelty = assessNovelty({ campaign, context });
  return {
    ...campaign,
    novelty,
    updatedAt: now,
    history: [...campaign.history, { at: now, event: 'novelty_assessed', note: novelty.recommendation }],
  };
}

export function attachResearchAdvisorChallenge(
  campaign: ResearchCampaign,
  note: string,
  now: string,
): ResearchCampaign {
  return {
    ...campaign,
    advisorNotes: [...campaign.advisorNotes, note.trim()],
    updatedAt: now,
    history: [...campaign.history, { at: now, event: 'advisor_challenge' }],
  };
}

export function linkWorkSpec(
  campaign: ResearchCampaign,
  workSpecId: string,
  now: string,
): ResearchCampaign {
  if (campaign.linkedWorkSpecIds.includes(workSpecId)) return campaign;
  return {
    ...campaign,
    linkedWorkSpecIds: [...campaign.linkedWorkSpecIds, workSpecId],
    updatedAt: now,
    history: [...campaign.history, { at: now, event: 'work_spec_linked', note: workSpecId }],
  };
}

export function concludeCampaign(
  campaign: ResearchCampaign,
  outcome: 'completed' | 'inconclusive' | 'abandoned',
  now: string,
  note?: string,
): ResearchCampaign {
  return advanceResearchStage(campaign, outcome, now, note ?? `Concluded as ${outcome}`);
}

export function nextSuggestedStage(stage: ResearchStage): ResearchStage | null {
  const idx = STAGE_ORDER.indexOf(stage);
  if (idx < 0 || idx >= STAGE_ORDER.length - 1) return null;
  return STAGE_ORDER[idx + 1] ?? null;
}

/** Deterministic compare step: mark conflicting evidence pairs. */
export function markEvidenceConflict(
  campaign: ResearchCampaign,
  evidenceId: string,
  conflictsWithId: string,
  now: string,
): ResearchCampaign {
  const evidence = campaign.evidence.map((item) => {
    if (item.id !== evidenceId && item.id !== conflictsWithId) return item;
    const other = item.id === evidenceId ? conflictsWithId : evidenceId;
    const conflicts = [...new Set([...(item.conflictsWithEvidenceIds ?? []), other])];
    return { ...item, conflictsWithEvidenceIds: conflicts };
  });
  return advanceResearchStage({
    ...campaign,
    evidence,
    updatedAt: now,
    history: [...campaign.history, { at: now, event: 'evidence_conflict', note: `${evidenceId}↔${conflictsWithId}` }],
  }, 'comparing', now);
}
