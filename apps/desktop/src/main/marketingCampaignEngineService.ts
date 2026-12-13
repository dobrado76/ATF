import { randomUUID } from 'node:crypto';
import {
  AWARENESS_INSTRUCTION,
  applyItemDecision,
  approvePreparation,
  campaignItemSubmission,
  channelOpportunitySignal,
  coverageGapSignal,
  markAwaitingHitl,
  newsItemSignal,
  prepareTopOpportunities,
  proposeCampaignStrategy,
  publishableItems,
  readMarketingEngineStore,
  recommendNextCampaign,
  recordItemResult,
  refreshProposal,
  syncItemsWithHitl,
  runMarketingAcceptanceScenario,
  upsertEngineRun,
  writeContentItem,
  writeMarketingEngineStore,
  type CampaignEngineRun,
  type CampaignItemResult,
  type ChannelAccess,
  type MarketingCampaignEngineStore,
  type MarketingOpportunityProposal,
  type NextCampaignRecommendation,
  type RankableSignal,
} from '@mmg/domain/marketingCampaignEngine';
import {
  attachEditorialDraftToRun,
  normaliseContentFormat,
  type EditorialCycle,
} from '@mmg/domain/editorial';
import { hitlService } from './hitlService.js';
import { libraryService } from './libraryService.js';
import { publishingAccounts } from './publishingAccounts.js';
import { libraryWatcher } from './watcher.js';
import { channelIntelligenceService } from './channelIntelligenceService.js';
import { newsIntelligenceService } from './newsIntelligenceService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

function notify(reason: string): void {
  libraryWatcher.notifyMutation(reason);
}

function collectSignals(): RankableSignal[] {
  const signals: RankableSignal[] = [];
  const channels = channelIntelligenceService.overview();
  if (channels.ok) {
    const channelById = new Map(channels.store.channels.map((channel) => [channel.id, channel]));
    for (const op of channels.prioritised.slice(0, 20)) {
      signals.push(channelOpportunitySignal(op, op.channelId ? channelById.get(op.channelId) : undefined));
    }
    for (const gap of channels.store.gaps.slice(0, 10)) signals.push(coverageGapSignal(gap));
  }
  const news = newsIntelligenceService.overview();
  if (news.ok) {
    for (const item of news.store.items) {
      const signal = newsItemSignal(item);
      if (signal) signals.push(signal);
    }
  }
  return signals;
}

function channelAccess(): ChannelAccess {
  const access: ChannelAccess = {};
  for (const account of publishingAccounts.list()) {
    const channel = account.channel.toLowerCase();
    const secret = account.providerId === 'linkedin' ? publishingAccounts.readSecret(account.destinationKey) : null;
    access[channel] = {
      apiConnected: account.providerId !== 'manual',
      ...(account.providerId === 'linkedin'
        ? { platformApprovalConfirmed: Boolean(secret?.accessToken && secret.authorUrn?.startsWith('urn:li:person:')) }
        : {}),
    };
  }
  return access;
}

function existingContentTitles(): string[] {
  return libraryService
    .query({})
    .filter((row) => row.title && (row.entityType === 'asset' || row.entityType === 'promotion'))
    .map((row) => row.title!)
    .slice(0, 500);
}

function openSignalIds(store: MarketingCampaignEngineStore): string[] {
  return store.runs
    .filter((run) => run.status !== 'cancelled' && run.status !== 'completed' && run.focusSignalId)
    .map((run) => run.focusSignalId!);
}

/** Active workforce seats for marketing role assignment. Lazy require avoids cycle with operationalWorkspace. */
function availableEmployees(): Array<{ employeeId: string; templateKey?: string; title?: string }> {
  try {
    const { workforceService } = require('./workforce/workforceService.js') as typeof import('./workforce/workforceService.js');
    const result = workforceService.snapshot();
    if (!result.ok) return [];
    const desk = result.desk as unknown as {
      snapshot: {
        employees: Array<{ id: string; title?: string; status?: string; positionId?: string }>;
        positions: Array<{ id: string; templateKey?: string; title?: string }>;
      };
    };
    const snap = desk.snapshot;
    if (!snap?.employees) return [];
    return snap.employees
      .filter((employee) => employee.status === 'active')
      .map((employee) => {
        const position = snap.positions.find((item) => item.id === employee.positionId);
        return {
          employeeId: employee.id,
          ...(position?.templateKey ? { templateKey: position.templateKey } : {}),
          ...(employee.title || position?.title ? { title: employee.title || position?.title } : {}),
        };
      });
  } catch {
    return [];
  }
}

function withRefreshedProposals(store: MarketingCampaignEngineStore): MarketingCampaignEngineStore {
  return { ...store, proposals: (store.proposals ?? []).map((proposal) => refreshProposal(proposal, store.runs)) };
}

function syncWithHitl(store: MarketingCampaignEngineStore, now: string): { store: MarketingCampaignEngineStore; changed: boolean } {
  const hitl = hitlService.list();
  if (!hitl.ok) return { store, changed: false };
  const states = new Map(hitl.store.actions.map((action) => [action.id, action.state]));
  let changed = false;
  let next = store;
  for (const run of store.runs) {
    const synced = syncItemsWithHitl(run, (id) => states.get(id), now);
    if (synced.changed) {
      changed = true;
      next = upsertEngineRun(next, synced.run, now);
    }
  }
  return { store: changed ? withRefreshedProposals(next) : next, changed };
}

export const marketingCampaignEngineService = {
  overview(): Result<{ store: MarketingCampaignEngineStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const synced = syncWithHitl(readMarketingEngineStore(root, now), now);
    const store = synced.store;
    if (synced.changed) writeMarketingEngineStore(root, store);
    return {
      ok: true,
      store,
      message: `${store.runs.length} campaign engine run(s). Preparation never publishes without HITL.`,
    };
  },

  propose(input: {
    objective: string;
    audience?: string;
    theme?: string;
    strategicGoal?: string;
    ipIds?: string[];
    channelIds?: string[];
  }): Result<{ store: MarketingCampaignEngineStore; run: CampaignEngineRun; workBrief: string; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    if (!input.objective?.trim()) return { ok: false, message: 'Objective required.' };
    const now = new Date().toISOString();
    let store = readMarketingEngineStore(root, now);
    const { run, workBrief } = proposeCampaignStrategy({
      id: newId('MCE'),
      now,
      objective: input.objective.trim(),
      audience: input.audience,
      theme: input.theme,
      strategicGoal: input.strategicGoal,
      ipIds: input.ipIds,
      channelIds: input.channelIds,
      signals: collectSignals(),
      availableEmployees: availableEmployees(),
    });
    store = upsertEngineRun(store, run, now);
    writeMarketingEngineStore(root, store);
    notify('marketing-engine-propose');
    return {
      ok: true,
      store,
      run,
      workBrief,
      message: 'Campaign proposal prepared. Approve preparation, then approve each public item via HITL.',
    };
  },

  approvePreparation(id: string): Result<{ store: MarketingCampaignEngineStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readMarketingEngineStore(root, now);
    const current = store.runs.find((r) => r.id === id);
    if (!current) return { ok: false, message: 'Engine run not found.' };
    const next = approvePreparation(current, now);
    store = upsertEngineRun(store, next, now);
    writeMarketingEngineStore(root, store);
    notify('marketing-engine-approve-prep');
    return { ok: true, store, message: 'Preparation approved — not publication authority.' };
  },

  submitForHitl(id: string): Result<{ store: MarketingCampaignEngineStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readMarketingEngineStore(root, now);
    const current = store.runs.find((r) => r.id === id);
    if (!current) return { ok: false, message: 'Engine run not found.' };
    if (current.status === 'draft' || current.status === 'proposed') {
      return { ok: false, message: 'Approve preparation before submitting items for HITL.' };
    }
    const next = markAwaitingHitl(current, now);
    store = upsertEngineRun(store, next, now);
    writeMarketingEngineStore(root, store);
    notify('marketing-engine-hitl');
    return {
      ok: true,
      store,
      message: 'Items awaiting human approval. Use Workforce → Work → Publication approvals for outbound sends.',
    };
  },

  decideItem(input: {
    runId: string;
    itemId: string;
    decision: 'approved' | 'rejected' | 'deferred';
  }): Result<{ store: MarketingCampaignEngineStore; publishable: number; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readMarketingEngineStore(root, now);
    const current = store.runs.find((r) => r.id === input.runId);
    if (!current) return { ok: false, message: 'Engine run not found.' };
    const next = applyItemDecision(current, input.itemId, input.decision, now);
    store = upsertEngineRun(store, next, now);
    writeMarketingEngineStore(root, store);
    notify('marketing-engine-item');
    const publishable = publishableItems(next).length;
    return {
      ok: true,
      store,
      publishable,
      message:
        input.decision === 'approved'
          ? 'Item marked approved in the engine plan. Connector publish still requires matching HITL authorisation.'
          : `Item ${input.decision}.`,
    };
  },

  /** Cosner's awareness brief: top opportunities → one prepared campaign each → concise proposal. */
  prepareTopOpportunities(input: { count?: number; instruction?: string; requestingEmployeeId?: string } = {}): Result<{
    store: MarketingCampaignEngineStore;
    proposal: MarketingOpportunityProposal;
    runs: CampaignEngineRun[];
    message: string;
  }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readMarketingEngineStore(root, now);
    const { runs, proposal } = prepareTopOpportunities({
      idPrefix: newId('AWR'),
      now,
      instruction: input.instruction?.trim() || AWARENESS_INSTRUCTION,
      signals: collectSignals(),
      count: input.count ?? 3,
      channelAccess: channelAccess(),
      existingContentTitles: existingContentTitles(),
      excludeSignalIds: openSignalIds(store),
      availableEmployees: availableEmployees(),
    });
    if (runs.length === 0) {
      return { ok: false, message: proposal.summary };
    }
    for (const run of runs) store = upsertEngineRun(store, run, now);
    store = { ...store, proposals: [proposal, ...(store.proposals ?? [])].slice(0, 20) };
    writeMarketingEngineStore(root, store);
    notify('marketing-engine-awareness-brief');
    return {
      ok: true,
      store,
      proposal,
      runs,
      message: 'Campaigns prepared. Content Writer drafts are next; nothing is published without your approval of each item.',
    };
  },

  writeItem(input: {
    runId: string;
    itemId: string;
    title?: string;
    body: string;
    sources?: string[];
    authoredBy?: 'employee' | 'human';
  }): Result<{ store: MarketingCampaignEngineStore; run: CampaignEngineRun; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readMarketingEngineStore(root, now);
    const current = store.runs.find((r) => r.id === input.runId);
    if (!current) return { ok: false, message: 'Engine run not found.' };
    const written = writeContentItem(
      current,
      input.itemId,
      { title: input.title, body: input.body, sources: input.sources, authoredBy: input.authoredBy ?? 'employee' },
      now,
    );
    if (!written.ok) return written;
    store = withRefreshedProposals(upsertEngineRun(store, written.run, now));
    writeMarketingEngineStore(root, store);
    notify('marketing-engine-write');
    return { ok: true, store, run: written.run, message: 'Draft saved for review. It is not approved.' };
  },

  /**
   * Sends written items to the HITL queue with their exact text and connector
   * mode. Scaffold bodies are refused: only written material can be approved.
   */
  submitItemsForApproval(input: { runId: string; itemIds?: string[]; requestingEmployeeId?: string }): Result<{
    store: MarketingCampaignEngineStore;
    submitted: string[];
    skipped: Array<{ itemId: string; reason: string }>;
    message: string;
  }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readMarketingEngineStore(root, now);
    const current = store.runs.find((r) => r.id === input.runId);
    if (!current) return { ok: false, message: 'Engine run not found.' };
    const wanted = input.itemIds?.length ? new Set(input.itemIds) : null;
    const submitted: string[] = [];
    const skipped: Array<{ itemId: string; reason: string }> = [];
    const contentPlan = current.contentPlan.map((item) => {
      if (wanted && !wanted.has(item.id)) return item;
      const prepared = campaignItemSubmission(current, item);
      if (!prepared.ok) {
        skipped.push({ itemId: item.id, reason: prepared.reason });
        return item;
      }
      const result = hitlService.submitOutbound({
        ...prepared.submission,
        ...(input.requestingEmployeeId ? { requestingEmployeeId: input.requestingEmployeeId } : {}),
      });
      if (!result.ok) {
        skipped.push({ itemId: item.id, reason: result.message });
        return item;
      }
      submitted.push(item.id);
      return { ...item, hitlActionId: result.action.id, stage: 'human_approval' as const, approvalState: 'pending_review' as const };
    });
    const next: CampaignEngineRun = {
      ...current,
      contentPlan,
      status: submitted.length ? 'awaiting_publication_approvals' : current.status,
      updatedAt: now,
      history: submitted.length
        ? [...current.history, { at: now, event: 'submitted_for_hitl', note: submitted.join(', ') }]
        : current.history,
    };
    store = withRefreshedProposals(upsertEngineRun(store, next, now));
    writeMarketingEngineStore(root, store);
    notify('marketing-engine-submit-items');
    return {
      ok: true,
      store,
      submitted,
      skipped,
      message: submitted.length
        ? `${submitted.length} item(s) are in the approval queue with their exact text.`
        : 'Nothing submitted. Write the content before asking for approval.',
    };
  },

  attachEditorialMaterial(input: {
    campaignId?: string;
    proposalId?: string;
    cycle: EditorialCycle;
    channel: string;
    format: string;
    requestingEmployeeId?: string;
  }): Result<{
    runId: string;
    itemId: string;
    hitlSubmitted: boolean;
    hitlActionId?: string;
    message: string;
  }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readMarketingEngineStore(root, now);

    let target: CampaignEngineRun | undefined;
    if (input.campaignId) {
      target = store.runs.find((r) => r.id === input.campaignId || r.campaignId === input.campaignId);
    }
    if (!target && input.proposalId) {
      const proposal = (store.proposals ?? []).find((p) => p.id === input.proposalId);
      const linkedRunId = proposal?.opportunities[0]?.runId;
      if (linkedRunId) target = store.runs.find((r) => r.id === linkedRunId);
    }
    if (!target) {
      return {
        ok: false,
        message: `Marketing campaign or proposal not found (${input.campaignId ?? input.proposalId ?? 'missing id'}).`,
      };
    }

    const attached = attachEditorialDraftToRun({
      run: target,
      cycle: input.cycle,
      channel: input.channel,
      format: normaliseContentFormat(input.format),
      now,
    });
    store = withRefreshedProposals(upsertEngineRun(store, attached.run, now));
    writeMarketingEngineStore(root, store);
    notify('marketing-engine-editorial-attach');

    const submitted = this.submitItemsForApproval({
      runId: target.id,
      itemIds: [attached.item.id],
      ...(input.requestingEmployeeId ? { requestingEmployeeId: input.requestingEmployeeId } : {}),
    });
    const hitlSubmitted = submitted.ok && submitted.submitted.includes(attached.item.id);
    const updatedItem = submitted.ok
      ? submitted.store.runs.find((r) => r.id === target.id)?.contentPlan.find((c) => c.id === attached.item.id)
      : undefined;

    return {
      ok: true,
      runId: target.id,
      itemId: attached.item.id,
      hitlSubmitted,
      ...(updatedItem?.hitlActionId ? { hitlActionId: updatedItem.hitlActionId } : {}),
      message: hitlSubmitted
        ? 'Editorial draft attached to campaign and queued for owner HITL approval. Nothing was published.'
        : 'Editorial draft attached to campaign. Submit for owner HITL approval before publishing.',
    };
  },

  recordResult(input: {
    runId: string;
    itemId: string;
    result: Omit<CampaignItemResult, 'recordedAt'>;
  }): Result<{ store: MarketingCampaignEngineStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = syncWithHitl(readMarketingEngineStore(root, now), now).store;
    const current = store.runs.find((r) => r.id === input.runId);
    if (!current) return { ok: false, message: 'Engine run not found.' };
    const target = current.contentPlan.find((c) => c.id === input.itemId);
    if (!target) return { ok: false, message: 'Content item not found.' };
    if (target.approvalState !== 'approved') {
      return { ok: false, message: 'Only approved items can have results. Approve the exact item first.' };
    }
    store = upsertEngineRun(store, recordItemResult(current, input.itemId, input.result, now), now);
    writeMarketingEngineStore(root, store);
    notify('marketing-engine-result');
    return { ok: true, store, message: 'Result recorded.' };
  },

  recommendNext(): Result<{
    store: MarketingCampaignEngineStore;
    recommendation: NextCampaignRecommendation;
    message: string;
  }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readMarketingEngineStore(root, now);
    const recommendation = recommendNextCampaign({ now, runs: store.runs, signals: collectSignals() });
    store = { ...store, recommendations: [recommendation, ...(store.recommendations ?? [])].slice(0, 20), updatedAt: now };
    writeMarketingEngineStore(root, store);
    notify('marketing-engine-recommend');
    return { ok: true, store, recommendation, message: recommendation.recommendation };
  },

  runAcceptanceDemo(): Result<{
    store: MarketingCampaignEngineStore;
    steps: string[];
    published: string[];
    blocked: string[];
    improvement: string;
    message: string;
  }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readMarketingEngineStore(root, now);
    const result = runMarketingAcceptanceScenario(now);
    store = upsertEngineRun(store, result.run, now);
    writeMarketingEngineStore(root, store);
    notify('marketing-engine-acceptance');
    return {
      ok: true,
      store,
      steps: result.steps,
      published: result.published,
      blocked: result.blocked,
      improvement: result.improvement,
      message: 'Acceptance demo recorded with mock connector — no public content was sent.',
    };
  },
};
