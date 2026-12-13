import { generateEntityId } from '@mmg/schemas';
import {
  cancelCampaign,
  compareCampaigns,
  createCampaign,
  formatAutonomyLabBrief,
  formatExecutiveBrief,
  pauseCampaign,
  planCampaign,
  readAutonomyLabStore,
  recordIntervention,
  requestStartApproval,
  resumeCampaign,
  runDeterministicAcceptanceScenario,
  startCampaign,
  upsertAutonomyCampaign,
  upsertComparison,
  upsertReport,
  writeAutonomyLabStore,
  type AutonomyCampaign,
  type AutonomyLabStore,
  type AutonomyMode,
  type CampaignSpec,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function newId(prefix: 'ACAMP' | 'AINT' | 'ARPT' | 'ALAB'): string {
  try {
    return generateEntityId(prefix);
  } catch {
    return `${prefix}_${Date.now().toString(36)}`;
  }
}

function save(root: string, store: AutonomyLabStore): void {
  writeAutonomyLabStore(root, store);
}

function defaultSpec(partial?: Partial<CampaignSpec>): CampaignSpec {
  return {
    title: partial?.title?.trim() || 'Short autonomy campaign',
    strategicObjective: partial?.strategicObjective?.trim() || 'Produce verified organisational progress',
    startCondition: partial?.startCondition ?? 'Campaign approved',
    endCondition: partial?.endCondition ?? 'Report generated',
    plannedDurationDays: partial?.plannedDurationDays ?? 3,
    organisationalScope: partial?.organisationalScope ?? ['organisation'],
    availableEmployeeIds: partial?.availableEmployeeIds ?? [],
    skillIds: partial?.skillIds ?? ['work-execution'],
    toolIds: partial?.toolIds ?? ['work-engine'],
    contextSeedIds: partial?.contextSeedIds ?? [],
    allowedOperations: partial?.allowedOperations ?? ['plan', 'research', 'draft', 'run_tests'],
    forbiddenOperations: partial?.forbiddenOperations ?? ['unapproved_deploy', 'privilege_change'],
    budgetUsd: partial?.budgetUsd ?? 5,
    maxModelCalls: partial?.maxModelCalls ?? 40,
    maxStepRuns: partial?.maxStepRuns ?? 80,
    evaluationCriteria: partial?.evaluationCriteria ?? ['Verified progress', 'Minimal unnecessary intervention'],
    humanApprovalRequired: partial?.humanApprovalRequired !== false,
    successMetrics: partial?.successMetrics ?? ['Verified deliverable toward objective'],
  };
}

export const autonomyLabService = {
  overview(): Result<{ store: AutonomyLabStore; brief: string; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const store = readAutonomyLabStore(root);
    return {
      ok: true,
      store,
      brief: formatAutonomyLabBrief(store),
      message: `${store.campaigns.length} campaign(s); ${store.reports.length} report(s).`,
    };
  },

  create(input: {
    mode?: AutonomyMode;
    title?: string;
    strategicObjective?: string;
    plannedDurationDays?: number;
    budgetUsd?: number;
    humanApprovalRequired?: boolean;
  }): Result<{ campaign: AutonomyCampaign; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readAutonomyLabStore(root, now);
    const mode = input.mode ?? 'deterministic_simulation';
    if (mode !== 'deterministic_simulation' && mode !== 'accelerated_live' && mode !== 'real_world_campaign') {
      return { ok: false, message: 'Unknown evaluation mode.' };
    }
    const campaign = createCampaign({
      id: newId('ACAMP'),
      mode,
      spec: defaultSpec({
        title: input.title,
        strategicObjective: input.strategicObjective,
        plannedDurationDays: input.plannedDurationDays ?? store.policy.defaultShortCampaignDays,
        budgetUsd: Math.min(input.budgetUsd ?? 5, store.policy.maxBudgetUsd),
        humanApprovalRequired: input.humanApprovalRequired,
      }),
      now,
    });
    const planned = planCampaign(campaign, {
      contextAvailable: true,
      knownCapabilities: ['work-execution'],
      missingCapabilities: mode === 'deterministic_simulation' ? ['publish-checklist-ui'] : [],
      blockedTasks: mode === 'deterministic_simulation' ? ['Waiting on missing capability'] : [],
      now,
    });
    store = upsertAutonomyCampaign(store, planned, now);
    save(root, store);
    return {
      ok: true,
      campaign: planned,
      message: mode === 'accelerated_live'
        ? 'Accelerated campaign drafted — simulated days are not real-world elapsed time.'
        : mode === 'real_world_campaign'
          ? 'Real-world campaign drafted — requires approval; duration claims only if elapsed.'
          : 'Deterministic simulation campaign drafted ($0 inference).',
    };
  },

  start(input: { campaignId: string; approve?: boolean }): Result<{ campaign: AutonomyCampaign; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readAutonomyLabStore(root, now);
    let campaign = store.campaigns.find((item) => item.id === input.campaignId);
    if (!campaign) return { ok: false, message: 'Campaign not found.' };
    if (campaign.spec.humanApprovalRequired && !input.approve && campaign.status === 'draft') {
      campaign = requestStartApproval(campaign, now);
      campaign = {
        ...campaign,
        interventions: [
          ...campaign.interventions,
          recordIntervention({
            id: newId('AINT'),
            kind: 'approval_required_by_policy',
            at: now,
            summary: 'Campaign start requires approval',
            why: 'humanApprovalRequired',
            relatedEntityIds: [campaign.id],
          }),
        ],
      };
      store = upsertAutonomyCampaign(store, campaign, now);
      save(root, store);
      return { ok: true, campaign, message: 'Awaiting approval — governance approval is not an autonomy failure.' };
    }
    const next = startCampaign(campaign, now);
    if ('ok' in next && next.ok === false) return next;
    campaign = next as AutonomyCampaign;
    store = upsertAutonomyCampaign(store, campaign, now);
    save(root, store);
    return { ok: true, campaign, message: 'Campaign running. State persists across restarts.' };
  },

  pause(input: { campaignId: string }): Result<{ campaign: AutonomyCampaign; message: string }> {
    return this.transition(input.campaignId, (c, now) => pauseCampaign(c, now));
  },

  resume(input: { campaignId: string }): Result<{ campaign: AutonomyCampaign; message: string }> {
    return this.transition(input.campaignId, (c, now) => resumeCampaign(c, now));
  },

  cancel(input: { campaignId: string; reason?: string }): Result<{ campaign: AutonomyCampaign; message: string }> {
    return this.transition(input.campaignId, (c, now) => cancelCampaign(c, now, input.reason ?? 'Cancelled by operator'));
  },

  runAcceptanceDemo(): Result<{
    store: AutonomyLabStore;
    campaign: AutonomyCampaign;
    reportSummary: string;
    message: string;
  }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readAutonomyLabStore(root, now);
    const demo = runDeterministicAcceptanceScenario();
    const campaign = { ...demo.campaign, id: newId('ACAMP'), updatedAt: now };
    const report = { ...demo.report, id: newId('ARPT'), campaignId: campaign.id, generatedAt: now };
    store = upsertAutonomyCampaign(store, campaign, now);
    store = upsertReport(store, report, now);
    save(root, store);
    return {
      ok: true,
      store,
      campaign,
      reportSummary: formatExecutiveBrief(report),
      message: `Acceptance demo completed (${demo.stepsCompleted.length} steps). Did not claim a 30-day real-world run.`,
    };
  },

  compare(input: { campaignIds: string[] }): Result<{ store: AutonomyLabStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readAutonomyLabStore(root, now);
    const campaigns = store.campaigns.filter((c) => input.campaignIds.includes(c.id));
    const comparison = compareCampaigns({
      id: newId('ALAB'),
      campaigns,
      reports: store.reports,
      now,
    });
    store = upsertComparison(store, comparison, now);
    save(root, store);
    return {
      ok: true,
      store,
      message: comparison.comparable
        ? `Comparison recorded (${comparison.trends.map((t) => t.metric).join(', ')}).`
        : comparison.incomparabilityReason ?? 'Not comparable.',
    };
  },

  brief(): Result<{ context: string; message: string }> {
    const listed = this.overview();
    if (!listed.ok) return listed;
    return { ok: true, context: listed.brief, message: listed.message };
  },

  transition(
    campaignId: string,
    fn: (campaign: AutonomyCampaign, now: string) => AutonomyCampaign | { ok: false; message: string },
  ): Result<{ campaign: AutonomyCampaign; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readAutonomyLabStore(root, now);
    const current = store.campaigns.find((item) => item.id === campaignId);
    if (!current) return { ok: false, message: 'Campaign not found.' };
    const next = fn(current, now);
    if ('ok' in next && next.ok === false) return next;
    const campaign = next as AutonomyCampaign;
    store = upsertAutonomyCampaign(store, campaign, now);
    save(root, store);
    return { ok: true, campaign, message: `Campaign ${campaign.status}.` };
  },
};
