import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { EmailMessage } from '../emailIntelligence/types.js';
import { createInteraction } from './crm.js';
import { createDeadline } from './deadlines.js';
import { upsertDeadline, upsertInteraction, upsertLead, upsertLeadStage } from './records.js';
import type {
  BallInCourt,
  BusinessOperationsStore,
  LeadRecord,
  LeadStage,
  LeadStageCategory,
  LeadStageDefinition,
  LeadStateTransition,
} from './types.js';

export const DEFAULT_LEAD_STAGE_DEFINITIONS: readonly LeadStageDefinition[] = [
  { id: 'new', label: 'New', description: 'Newly captured lead awaiting qualification.', category: 'active' },
  { id: 'initiating', label: 'Initiating', description: 'First outreach or intro being prepared/sent.', category: 'active' },
  { id: 'waiting_their_reply', label: 'Waiting their reply', description: 'Ball is in their court; follow-up timer active.', category: 'waiting' },
  { id: 'needs_our_reply', label: 'Needs our reply', description: 'Inbound message received; ball is in our court.', category: 'active' },
  { id: 'in_discussion', label: 'In discussion', description: 'Active exploratory back-and-forth.', category: 'active' },
  { id: 'proposal_review', label: 'Proposal review', description: 'Proposal or scope document under joint review.', category: 'negotiation' },
  { id: 'negotiating', label: 'Negotiating', description: 'Debating terms, pricing, milestones, or deliverables.', category: 'negotiation' },
  { id: 'sealed', label: 'Deal sealed', description: 'Agreement confirmed; transitioning to execution.', category: 'execution' },
  { id: 'executing', label: 'Executing', description: 'Active delivery and partner/client follow-through.', category: 'execution' },
  { id: 'paused', label: 'Paused', description: 'Temporarily parked or deferred.', category: 'paused' },
  { id: 'closed_won', label: 'Closed won', description: 'Successfully completed engagement.', category: 'closed' },
  { id: 'closed_lost', label: 'Closed lost', description: 'Not proceeding.', category: 'closed' },
];

export const DEFAULT_FOLLOW_UP_DAYS = 3;

export function normaliseStageSlug(stage: string): string {
  return stage
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'new';
}

export function humaniseStageLabel(stage: string): string {
  return stage
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function allLeadStageDefinitions(store: Pick<BusinessOperationsStore, 'leadStages'>): LeadStageDefinition[] {
  const map = new Map<string, LeadStageDefinition>();
  for (const def of DEFAULT_LEAD_STAGE_DEFINITIONS) map.set(def.id, def);
  for (const custom of store.leadStages ?? []) {
    if (!custom.id) continue;
    map.set(custom.id, { ...custom, custom: !DEFAULT_LEAD_STAGE_DEFINITIONS.some((d) => d.id === custom.id) });
  }
  return [...map.values()];
}

export function defaultBallInCourtForStage(stage: LeadStage): BallInCourt {
  switch (stage) {
    case 'needs_our_reply':
    case 'new':
      return 'us';
    case 'waiting_their_reply':
    case 'initiating':
      return 'them';
    case 'in_discussion':
    case 'proposal_review':
    case 'negotiating':
    case 'executing':
      return 'mutual';
    case 'sealed':
    case 'paused':
    case 'closed_won':
    case 'closed_lost':
      return 'none';
    default:
      return 'mutual';
  }
}

export function addDaysIso(iso: string, days: number): string {
  const base = Date.parse(iso);
  const ms = Number.isFinite(base) ? base : Date.now();
  return new Date(ms + days * 24 * 60 * 60 * 1000).toISOString();
}

function transitionId(seed: string): string {
  return `ltr-${createHash('sha256').update(seed).digest('hex').slice(0, 12)}`;
}

/**
 * Resolve default lead owner employee id from library workforce files:
 * returns the first active employee whose title/name/position matches "Lead Manager".
 */
export function resolveDefaultLeadOwnerId(libraryRoot: string): string | undefined {
  const empDir = path.join(libraryRoot, 'workforce', 'employees');
  if (!fs.existsSync(empDir)) return undefined;

  const posTitles = new Map<string, string>();
  const posDir = path.join(libraryRoot, 'workforce', 'positions');
  if (fs.existsSync(posDir)) {
    for (const file of fs.readdirSync(posDir)) {
      if (!file.endsWith('.json')) continue;
      try {
        const parsed = JSON.parse(fs.readFileSync(path.join(posDir, file), 'utf8')) as {
          id?: string;
          title?: string;
          templateKey?: string;
        };
        if (parsed.id) {
          posTitles.set(parsed.id, `${parsed.title ?? ''} ${parsed.templateKey ?? ''}`);
        }
      } catch {
        // ignore malformed position files
      }
    }
  }

  for (const file of fs.readdirSync(empDir).sort()) {
    if (!file.endsWith('.json')) continue;
    try {
      const emp = JSON.parse(fs.readFileSync(path.join(empDir, file), 'utf8')) as {
        id?: string;
        name?: string;
        title?: string;
        status?: string;
        positionId?: string;
      };
      if (!emp.id || (emp.status && emp.status !== 'active')) continue;
      const posText = emp.positionId ? (posTitles.get(emp.positionId) ?? '') : '';
      const hay = `${emp.title ?? ''} ${emp.name ?? ''} ${posText}`;
      if (/lead[\s_-]*manager/i.test(hay)) return emp.id;
    } catch {
      // ignore malformed employee files
    }
  }
  return undefined;
}

export function createLeadRecord(input: {
  id?: string;
  now: string;
  partyId: string;
  title: string;
  opportunityId?: string;
  threadIds?: string[];
  emailAccountIds?: string[];
  stage?: LeadStage;
  subState?: string;
  roundLabel?: string;
  ballInCourt?: BallInCourt;
  ownerEmployeeId?: string;
  nextFollowUpAt?: string;
  followUpDeadlineId?: string;
  lastInboundAt?: string;
  lastOutboundAt?: string;
  lastMessageId?: string;
  summary?: string;
  tags?: string[];
  actor?: string;
  reason?: string;
  linkedMessageId?: string;
}): LeadRecord {
  const stage = normaliseStageSlug(input.stage ?? 'new');
  const ballInCourt = input.ballInCourt ?? defaultBallInCourtForStage(stage);
  const id = input.id?.trim() || `lead-${createHash('sha256').update(`${input.partyId}|${input.title}|${input.now}`).digest('hex').slice(0, 12)}`;
  const initialTransition: LeadStateTransition = {
    id: transitionId(`${id}|init|${input.now}|${stage}`),
    at: input.now,
    toStage: stage,
    ...(input.subState?.trim() ? { toSubState: input.subState.trim() } : {}),
    ...(input.roundLabel?.trim() ? { toRoundLabel: input.roundLabel.trim() } : {}),
    toBallInCourt: ballInCourt,
    reason: input.reason?.trim() || 'Lead created',
    actor: input.actor?.trim() || 'business-operations',
    ...(input.linkedMessageId ? { linkedMessageId: input.linkedMessageId } : {}),
  };

  return {
    id,
    partyId: input.partyId,
    title: input.title.trim(),
    ...(input.opportunityId?.trim() ? { opportunityId: input.opportunityId.trim() } : {}),
    threadIds: [...new Set((input.threadIds ?? []).map((t) => t.trim()).filter(Boolean))],
    emailAccountIds: [...new Set((input.emailAccountIds ?? []).map((a) => a.trim()).filter(Boolean))],
    stage,
    ...(input.subState?.trim() ? { subState: input.subState.trim() } : {}),
    ...(input.roundLabel?.trim() ? { roundLabel: input.roundLabel.trim() } : {}),
    ballInCourt,
    ...(input.ownerEmployeeId?.trim() ? { ownerEmployeeId: input.ownerEmployeeId.trim() } : {}),
    ...(input.nextFollowUpAt?.trim() ? { nextFollowUpAt: input.nextFollowUpAt.trim() } : {}),
    ...(input.followUpDeadlineId?.trim() ? { followUpDeadlineId: input.followUpDeadlineId.trim() } : {}),
    ...(input.lastInboundAt ? { lastInboundAt: input.lastInboundAt } : {}),
    ...(input.lastOutboundAt ? { lastOutboundAt: input.lastOutboundAt } : {}),
    ...(input.lastMessageId ? { lastMessageId: input.lastMessageId } : {}),
    summary: input.summary?.trim() || input.title.trim(),
    tags: [...new Set((input.tags ?? []).map((t) => t.trim()).filter(Boolean))],
    stateHistory: [initialTransition],
    createdAt: input.now,
    updatedAt: input.now,
  };
}

export function ensureCustomStageRegistered(
  store: BusinessOperationsStore,
  stage: string,
  now: string,
  options?: { label?: string; description?: string; category?: LeadStageCategory },
): BusinessOperationsStore {
  const id = normaliseStageSlug(stage);
  const all = allLeadStageDefinitions(store);
  if (all.some((d) => d.id === id)) return store;
  const def: LeadStageDefinition = {
    id,
    label: options?.label?.trim() || humaniseStageLabel(id),
    description: options?.description?.trim() || 'Custom library-defined lead stage.',
    category: options?.category ?? 'active',
    custom: true,
  };
  return upsertLeadStage(store, def, now);
}

export function applyLeadStateUpdate(
  store: BusinessOperationsStore,
  lead: LeadRecord,
  input: {
    stage?: LeadStage;
    subState?: string | null;
    roundLabel?: string | null;
    ballInCourt?: BallInCourt;
    ownerEmployeeId?: string;
    nextFollowUpAt?: string | null;
    summary?: string;
    addThreadIds?: string[];
    addEmailAccountIds?: string[];
    opportunityId?: string;
    tags?: string[];
    reason?: string;
    actor?: string;
    linkedMessageId?: string;
    linkedDraftId?: string;
    customStageLabel?: string;
    customStageCategory?: LeadStageCategory;
    now: string;
  },
): { store: BusinessOperationsStore; lead: LeadRecord } {
  const nextStage = input.stage !== undefined ? normaliseStageSlug(input.stage) : lead.stage;
  let nextStore = ensureCustomStageRegistered(store, nextStage, input.now, {
    label: input.customStageLabel,
    category: input.customStageCategory,
  });

  const nextSubState =
    input.subState === null
      ? undefined
      : input.subState !== undefined
        ? input.subState.trim() || undefined
        : lead.subState;
  const nextRoundLabel =
    input.roundLabel === null
      ? undefined
      : input.roundLabel !== undefined
        ? input.roundLabel.trim() || undefined
        : lead.roundLabel;
  const nextBall =
    input.ballInCourt ??
    (input.stage !== undefined && nextStage !== lead.stage ? defaultBallInCourtForStage(nextStage) : lead.ballInCourt);

  const threadIds = [
    ...new Set([
      ...lead.threadIds,
      ...(input.addThreadIds ?? []).map((t) => t.trim()).filter(Boolean),
    ]),
  ];
  const emailAccountIds = [
    ...new Set([
      ...lead.emailAccountIds,
      ...(input.addEmailAccountIds ?? []).map((a) => a.trim()).filter(Boolean),
    ]),
  ];

  let nextFollowUpAt =
    input.nextFollowUpAt === null
      ? undefined
      : input.nextFollowUpAt !== undefined
        ? input.nextFollowUpAt.trim() || undefined
        : lead.nextFollowUpAt;
  let followUpDeadlineId = lead.followUpDeadlineId;

  if (nextFollowUpAt) {
    const dlId = followUpDeadlineId ?? `dl-lead-${lead.id}`;
    const existingDl = nextStore.deadlines.find((d) => d.id === dlId);
    const dl = createDeadline({
      id: dlId,
      now: input.now,
      title: `Lead follow-up: ${lead.title}`,
      kind: 'crm_follow_up',
      dueAt: nextFollowUpAt,
      domain: 'crm',
      partyId: lead.partyId,
      leadId: lead.id,
      evidence: [...new Set([...(existingDl?.evidence ?? []), `lead:${lead.id}`, ...(input.linkedMessageId ? [`email:${input.linkedMessageId}`] : [])])],
    });
    if (existingDl) dl.createdAt = existingDl.createdAt;
    nextStore = upsertDeadline(nextStore, dl, input.now);
    followUpDeadlineId = dl.id;
  } else if (input.nextFollowUpAt === null && followUpDeadlineId) {
    const existingDl = nextStore.deadlines.find((d) => d.id === followUpDeadlineId);
    if (existingDl) {
      nextStore = upsertDeadline(nextStore, { ...existingDl, status: 'done', updatedAt: input.now }, input.now);
    }
    nextFollowUpAt = undefined;
  }

  const changed =
    nextStage !== lead.stage ||
    nextSubState !== lead.subState ||
    nextRoundLabel !== lead.roundLabel ||
    nextBall !== lead.ballInCourt ||
    Boolean(input.reason?.trim()) ||
    Boolean(input.linkedMessageId);

  const transition: LeadStateTransition | null = changed
    ? {
        id: transitionId(`${lead.id}|${input.now}|${lead.stateHistory.length}|${nextStage}|${input.linkedMessageId ?? ''}`),
        at: input.now,
        fromStage: lead.stage,
        toStage: nextStage,
        ...(lead.subState !== nextSubState ? { fromSubState: lead.subState, toSubState: nextSubState } : {}),
        ...(lead.roundLabel !== nextRoundLabel ? { fromRoundLabel: lead.roundLabel, toRoundLabel: nextRoundLabel } : {}),
        ...(lead.ballInCourt !== nextBall ? { fromBallInCourt: lead.ballInCourt, toBallInCourt: nextBall } : {}),
        reason: input.reason?.trim() || `Updated lead state to ${nextStage}`,
        actor: input.actor?.trim() || 'business-operations',
        ...(input.linkedMessageId ? { linkedMessageId: input.linkedMessageId } : {}),
        ...(input.linkedDraftId ? { linkedDraftId: input.linkedDraftId } : {}),
      }
    : null;

  const updated: LeadRecord = {
    ...lead,
    ...(input.opportunityId?.trim() ? { opportunityId: input.opportunityId.trim() } : {}),
    threadIds,
    emailAccountIds,
    stage: nextStage,
    subState: nextSubState,
    roundLabel: nextRoundLabel,
    ballInCourt: nextBall,
    ownerEmployeeId: input.ownerEmployeeId !== undefined ? (input.ownerEmployeeId.trim() || undefined) : lead.ownerEmployeeId,
    nextFollowUpAt,
    followUpDeadlineId,
    summary: input.summary !== undefined ? input.summary.trim() : lead.summary,
    tags: input.tags !== undefined ? [...new Set(input.tags.map((t) => t.trim()).filter(Boolean))] : lead.tags,
    stateHistory: transition ? [...lead.stateHistory, transition] : lead.stateHistory,
    updatedAt: input.now,
  };

  nextStore = upsertLead(nextStore, updated, input.now);
  return { store: nextStore, lead: updated };
}

/**
 * Automatic thread-driven signal on inbound email:
 * updates `lastInboundAt`, flips `ballInCourt` to `'us'` and `stage` to `'needs_our_reply'`
 * (for active/non-closed leads), records `stateHistory`, and logs a party email interaction.
 */
export function applyInboundEmailSignal(
  store: BusinessOperationsStore,
  message: Pick<EmailMessage, 'id' | 'accountId' | 'threadId' | 'from' | 'subject' | 'snippet' | 'receivedAt' | 'linkedLeadId'>,
  now: string,
): { store: BusinessOperationsStore; updatedLeads: LeadRecord[] } {
  let nextStore = store;
  const matching = (store.leads ?? []).filter(
    (lead) =>
      (message.linkedLeadId && lead.id === message.linkedLeadId) ||
      (message.threadId && lead.threadIds.includes(message.threadId)),
  );
  const updatedLeads: LeadRecord[] = [];

  for (const lead of matching) {
    if (lead.lastMessageId === message.id) continue;
    const isTerminal = lead.stage === 'closed_won' || lead.stage === 'closed_lost';
    const targetStage: LeadStage = isTerminal ? lead.stage : 'needs_our_reply';
    const targetBall: BallInCourt = isTerminal ? lead.ballInCourt : 'us';

    const stepped = applyLeadStateUpdate(nextStore, lead, {
      stage: targetStage,
      ballInCourt: targetBall,
      addThreadIds: message.threadId ? [message.threadId] : [],
      addEmailAccountIds: [message.accountId],
      reason: `Inbound email received: ${message.subject}`,
      actor: 'email-sync',
      linkedMessageId: message.id,
      now,
    });
    const stamped: LeadRecord = {
      ...stepped.lead,
      lastInboundAt: message.receivedAt || now,
      lastMessageId: message.id,
      updatedAt: now,
    };
    nextStore = upsertLead(stepped.store, stamped, now);
    nextStore = upsertInteraction(
      nextStore,
      createInteraction({
        now,
        partyId: lead.partyId,
        kind: 'email',
        at: message.receivedAt || now,
        title: `Inbound email: ${message.subject}`,
        summary: message.snippet,
        evidence: [`email:${message.id}`, `lead:${lead.id}`, ...(message.threadId ? [`thread:${message.threadId}`] : [])],
        domain: 'crm',
      }),
      now,
    );
    updatedLeads.push(stamped);
  }

  return { store: nextStore, updatedLeads };
}

/**
 * Automatic thread-driven signal after human-approved outbound email send:
 * updates `lastOutboundAt`, links thread/account, flips `ballInCourt` to `'them'` and
 * `stage` to `'waiting_their_reply'`, schedules/updates the follow-up `OperationalDeadline`,
 * appends `stateHistory`, and logs a party email interaction.
 */
export function applyOutboundEmailSignal(
  store: BusinessOperationsStore,
  input: {
    message: Pick<EmailMessage, 'id' | 'accountId' | 'threadId' | 'to' | 'subject' | 'snippet' | 'receivedAt'>;
    leadId?: string;
    draftId?: string;
    actor?: string;
    followUpDays?: number;
    now: string;
  },
): { store: BusinessOperationsStore; updatedLeads: LeadRecord[] } {
  let nextStore = store;
  const matching = (store.leads ?? []).filter(
    (lead) =>
      (input.leadId && lead.id === input.leadId) ||
      (input.message.threadId && lead.threadIds.includes(input.message.threadId)),
  );
  const updatedLeads: LeadRecord[] = [];
  const followUpAt = addDaysIso(input.message.receivedAt || input.now, input.followUpDays ?? DEFAULT_FOLLOW_UP_DAYS);

  for (const lead of matching) {
    const stepped = applyLeadStateUpdate(nextStore, lead, {
      stage: 'waiting_their_reply',
      ballInCourt: 'them',
      nextFollowUpAt: followUpAt,
      addThreadIds: input.message.threadId ? [input.message.threadId] : [],
      addEmailAccountIds: [input.message.accountId],
      reason: `Approved outbound email sent: ${input.message.subject}`,
      actor: input.actor ?? 'local-owner',
      linkedMessageId: input.message.id,
      linkedDraftId: input.draftId,
      now: input.now,
    });
    const stamped: LeadRecord = {
      ...stepped.lead,
      lastOutboundAt: input.message.receivedAt || input.now,
      lastMessageId: input.message.id,
      updatedAt: input.now,
    };
    nextStore = upsertLead(stepped.store, stamped, input.now);
    nextStore = upsertInteraction(
      nextStore,
      createInteraction({
        now: input.now,
        partyId: lead.partyId,
        kind: 'email',
        at: input.message.receivedAt || input.now,
        title: `Outbound email sent: ${input.message.subject}`,
        summary: input.message.snippet,
        evidence: [
          `email:${input.message.id}`,
          `lead:${lead.id}`,
          ...(input.message.threadId ? [`thread:${input.message.threadId}`] : []),
          ...(input.draftId ? [`draft:${input.draftId}`] : []),
        ],
        domain: 'crm',
      }),
      input.now,
    );
    updatedLeads.push(stamped);
  }

  return { store: nextStore, updatedLeads };
}
