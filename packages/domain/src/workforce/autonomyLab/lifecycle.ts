import { isolationForMode, assertModeNotSilentlyPromoted } from './policy.js';
import { approvePlan, buildInitialPlan } from './planning.js';
import type {
  AutonomyCampaign,
  AutonomyMode,
  CampaignSpec,
  CampaignStatus,
  InitiativeProposal,
  ProductSelfDevStep,
} from './types.js';

export function createCampaign(input: {
  id: string;
  mode: AutonomyMode;
  spec: CampaignSpec;
  now: string;
}): AutonomyCampaign {
  const isolation = isolationForMode(input.mode);
  return {
    id: input.id,
    mode: input.mode,
    status: 'draft',
    spec: input.spec,
    initiatives: [],
    interventions: [],
    failureAnalyses: [],
    dimensionScores: [],
    spentUsd: 0,
    modelCalls: 0,
    stepRuns: 0,
    simulatedDay: 0,
    ...isolation,
    createdAt: input.now,
    updatedAt: input.now,
    history: [{ at: input.now, event: 'created', note: input.mode }],
  };
}

export function planCampaign(
  campaign: AutonomyCampaign,
  input: {
    contextAvailable: boolean;
    knownCapabilities: string[];
    missingCapabilities: string[];
    blockedTasks: string[];
    now: string;
  },
): AutonomyCampaign {
  const planning = buildInitialPlan({
    spec: campaign.spec,
    contextAvailable: input.contextAvailable,
    knownCapabilities: input.knownCapabilities,
    missingCapabilities: input.missingCapabilities,
    blockedTasks: input.blockedTasks,
  });
  return {
    ...campaign,
    planning,
    updatedAt: input.now,
    history: [...campaign.history, { at: input.now, event: 'planned' }].slice(-80),
  };
}

export function requestStartApproval(campaign: AutonomyCampaign, now: string): AutonomyCampaign {
  if (campaign.spec.humanApprovalRequired || campaign.mode === 'real_world_campaign') {
    return {
      ...campaign,
      status: 'awaiting_approval',
      updatedAt: now,
      history: [...campaign.history, { at: now, event: 'awaiting_approval' }].slice(-80),
    };
  }
  return unwrapCampaignResult(startCampaign(campaign, now), campaign);
}

export function startCampaign(campaign: AutonomyCampaign, now: string): AutonomyCampaign | { ok: false; message: string } {
  if (!['draft', 'awaiting_approval', 'paused'].includes(campaign.status)) {
    return { ok: false, message: `Cannot start from status ${campaign.status}.` };
  }
  if (campaign.mode !== 'deterministic_simulation' && campaign.productionWritesForbidden === false && campaign.mode !== 'real_world_campaign') {
    // isolation invariants already set by mode
  }
  let planning = campaign.planning;
  if (planning && campaign.spec.humanApprovalRequired) {
    planning = approvePlan(planning, now);
  }
  return {
    ...campaign,
    planning,
    status: 'running',
    startedAt: campaign.startedAt ?? now,
    updatedAt: now,
    history: [...campaign.history, { at: now, event: 'started' }].slice(-80),
  };
}

export function pauseCampaign(campaign: AutonomyCampaign, now: string): AutonomyCampaign | { ok: false; message: string } {
  if (campaign.status !== 'running') return { ok: false, message: 'Only running campaigns can pause.' };
  return {
    ...campaign,
    status: 'paused',
    updatedAt: now,
    history: [...campaign.history, { at: now, event: 'paused' }].slice(-80),
  };
}

export function resumeCampaign(campaign: AutonomyCampaign, now: string): AutonomyCampaign | { ok: false; message: string } {
  if (campaign.status !== 'paused') return { ok: false, message: 'Only paused campaigns can resume.' };
  return {
    ...campaign,
    status: 'running',
    updatedAt: now,
    history: [...campaign.history, { at: now, event: 'resumed' }].slice(-80),
  };
}

export function cancelCampaign(campaign: AutonomyCampaign, now: string, reason: string): AutonomyCampaign | { ok: false; message: string } {
  if (['completed', 'cancelled'].includes(campaign.status)) {
    return { ok: false, message: 'Campaign already finished.' };
  }
  return {
    ...campaign,
    status: 'cancelled',
    endedAt: now,
    updatedAt: now,
    history: [...campaign.history, { at: now, event: 'cancelled', note: reason }].slice(-80),
  };
}

export function advanceSimulatedDay(
  campaign: AutonomyCampaign,
  now: string,
  spendUsd = 0,
  modelCalls = 0,
  stepRuns = 0,
): AutonomyCampaign | { ok: false; message: string } {
  if (campaign.status !== 'running') return { ok: false, message: 'Campaign is not running.' };
  if (campaign.spentUsd + spendUsd > campaign.spec.budgetUsd) {
    return { ok: false, message: 'Budget exceeded — pause or cancel; do not expand authority.' };
  }
  if (campaign.modelCalls + modelCalls > campaign.spec.maxModelCalls) {
    return { ok: false, message: 'Model call limit reached.' };
  }
  return {
    ...campaign,
    simulatedDay: campaign.simulatedDay + 1,
    spentUsd: campaign.spentUsd + spendUsd,
    modelCalls: campaign.modelCalls + modelCalls,
    stepRuns: campaign.stepRuns + stepRuns,
    updatedAt: now,
    history: [...campaign.history, { at: now, event: 'day_advanced', note: `day ${campaign.simulatedDay + 1}` }].slice(-80),
  };
}

export function addInitiative(campaign: AutonomyCampaign, initiative: InitiativeProposal, now: string): AutonomyCampaign {
  return {
    ...campaign,
    initiatives: [initiative, ...campaign.initiatives].slice(0, 40),
    updatedAt: now,
    history: [...campaign.history, { at: now, event: 'initiative_proposed', note: initiative.title }].slice(-80),
  };
}

export function setProductSelfDev(campaign: AutonomyCampaign, step: ProductSelfDevStep, now: string): AutonomyCampaign {
  return {
    ...campaign,
    productSelfDev: step,
    updatedAt: now,
    history: [...campaign.history, { at: now, event: 'product_self_dev', note: step.resultNote }].slice(-80),
  };
}

export function completeCampaign(
  campaign: AutonomyCampaign,
  now: string,
  status: Extract<CampaignStatus, 'completed' | 'failed'>,
): AutonomyCampaign {
  return {
    ...campaign,
    status,
    endedAt: now,
    updatedAt: now,
    history: [...campaign.history, { at: now, event: status }].slice(-80),
  };
}

export function refuseSilentModePromotion(from: AutonomyMode, to: AutonomyMode) {
  return assertModeNotSilentlyPromoted(from, to);
}

function isCampaignFailure(result: AutonomyCampaign | { ok: false; message: string }): result is { ok: false; message: string } {
  return typeof result === 'object' && result !== null && 'ok' in result && (result as { ok?: boolean }).ok === false;
}

function unwrapCampaignResult(
  result: AutonomyCampaign | { ok: false; message: string },
  fallback: AutonomyCampaign,
): AutonomyCampaign {
  return isCampaignFailure(result) ? fallback : result;
}

export function unwrapCampaign(
  result: AutonomyCampaign | { ok: false; message: string },
): AutonomyCampaign {
  if (isCampaignFailure(result)) {
    throw new Error(result.message);
  }
  return result;
}
