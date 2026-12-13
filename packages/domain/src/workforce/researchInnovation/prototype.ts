import type { ResearchCampaign, ResearchExperiment } from './types.js';
import { addExperiment, linkWorkSpec } from './lifecycle.js';

/**
 * Bound prototype request text for Work Engine preview/submit.
 * Experimental code must not silently modify production MCC.
 */
export function materialisePrototypeWorkRequest(input: {
  campaign: ResearchCampaign;
  experiment: Pick<ResearchExperiment, 'id' | 'title' | 'design' | 'acceptanceCriteria' | 'costLimitUsd' | 'hypothesisId'>;
}): { request: string; policy: 'supervised'; notes: string[] } {
  const notes = [
    'Isolated supervisor workspace required.',
    'Do not modify the running MCC process or production library silently.',
    `Campaign budget remaining: $${Math.max(0, input.campaign.budgetUsd - input.campaign.spentUsd).toFixed(2)}.`,
    `Experiment cost limit: $${input.experiment.costLimitUsd.toFixed(2)}.`,
    'Cleanup artefacts after review.',
  ];
  const criteria = input.experiment.acceptanceCriteria.map((item, index) => `${index + 1}. ${item}`).join('\n');
  const request = [
    `Bounded research prototype for campaign “${input.campaign.title}” (${input.campaign.id}).`,
    `Experiment: ${input.experiment.title} (${input.experiment.id}).`,
    `Hypothesis: ${input.experiment.hypothesisId}.`,
    '',
    'Design:',
    input.experiment.design,
    '',
    'Acceptance criteria:',
    criteria || '1. Produce reviewable artefacts without changing production MCC.',
    '',
    'Constraints:',
    ...notes.map((line) => `- ${line}`),
    '',
    'Deliver: reviewable artefacts, test results, and an explicit cleanup note. Research completion is not proof of business benefit.',
  ].join('\n');
  return { request, policy: 'supervised', notes };
}

export function planBoundedPrototype(
  campaign: ResearchCampaign,
  experiment: ResearchExperiment,
  now: string,
): ResearchCampaign | { ok: false; message: string } {
  return addExperiment(campaign, {
    ...experiment,
    status: experiment.status === 'running' ? 'running' : 'planned',
    cleanupNotes: experiment.cleanupNotes ?? 'Delete isolated worktree and temporary artefacts after review.',
  }, now);
}

export function attachPrototypeWorkSpec(
  campaign: ResearchCampaign,
  experimentId: string,
  workSpecId: string,
  now: string,
): ResearchCampaign | { ok: false; message: string } {
  const experiment = campaign.experiments.find((item) => item.id === experimentId);
  if (!experiment) return { ok: false, message: 'Experiment not found.' };
  const experiments = campaign.experiments.map((item) => item.id === experimentId
    ? { ...item, workSpecId, status: item.status === 'planned' ? 'running' as const : item.status }
    : item);
  return linkWorkSpec({
    ...campaign,
    experiments,
    updatedAt: now,
    history: [...campaign.history, { at: now, event: 'prototype_work_linked', note: workSpecId }],
  }, workSpecId, now);
}

/** Investigation Work Spec request — research workKind via Work Engine. */
export function materialiseInvestigationRequest(campaign: ResearchCampaign): {
  request: string;
  policy: 'plan_only' | 'supervised';
  notes: string[];
} {
  return {
    request: [
      `Research investigation: ${campaign.researchQuestion}`,
      `Business relevance: ${campaign.businessRelevance}`,
      `Scope: ${campaign.scope}`,
      `Exclusions: ${campaign.exclusions.join('; ') || 'none'}`,
      `Evidence requirements: ${campaign.evidenceRequirements.join('; ')}`,
      `Expected deliverable: ${campaign.expectedDeliverable}`,
      `Budget: $${campaign.budgetUsd.toFixed(2)}; time limit: ${campaign.timeLimitHours}h.`,
      'Cite sources with dates. Distinguish established findings from hypotheses. Do not claim vendor marketing as experimental proof.',
    ].join('\n'),
    policy: 'supervised',
    notes: [
      'Uses Universal Work Engine research workflow — not a separate agent runtime.',
      'Completion of research ≠ verified business benefit.',
    ],
  };
}
