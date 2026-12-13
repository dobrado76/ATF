import { rankAttention } from '../workforce/attention/pipeline.js';
import { readAttentionStore } from '../workforce/attention/records.js';
import { buildExecutiveInbox } from '../workforce/humanAttention/inbox.js';
import { formatHumanAttentionBrief } from '../workforce/humanAttention/brief.js';
import { readHumanAttentionStore } from '../workforce/humanAttention/records.js';
import type { ExecutiveCard } from '../workforce/humanAttention/types.js';
import { pendingApprovalActions, readHitlStore } from '../hitl/store.js';
import { groupActivityStories } from '../activityJournal/project.js';
import { awaitingDeliverables, listDeliverableFiles, readActivityJournalFile } from './sources.js';
import type {
  BriefingItemAck,
  ExecutiveBriefingItem,
  ExecutiveHomeProjection,
  ExecutiveHomeSection,
  ExecutiveSourceRef,
} from './types.js';

function fingerprint(kind: string, sourceId: string): string {
  return `${kind}:${sourceId}`;
}

function ackBlocks(acks: readonly BriefingItemAck[], fp: string, now: string): boolean {
  const ack = acks.find((a) => a.fingerprint === fp);
  if (!ack) return false;
  if (ack.state === 'acknowledged' || ack.state === 'resolved') return true;
  if (ack.state === 'deferred') {
    if (!ack.deferUntil) return true;
    return ack.deferUntil > now;
  }
  return false;
}

const CRITICAL_ATTENTION_CATEGORIES = new Set([
  'critical_operational_issue',
  'urgent_intervention',
]);

function isCriticalAttentionCategory(category: string): boolean {
  return CRITICAL_ATTENTION_CATEGORIES.has(category);
}

function cardDeepLink(card: ExecutiveCard): { label: string; route: string } {
  if (card.category === 'approval_required') {
    return { label: 'Open Approvals', route: '/workforce?section=approvals' };
  }
  const taskRef = card.summary.evidenceRefs.find((ref) => /task/i.test(ref.kind));
  if (taskRef) {
    return { label: 'Open task', route: `/tasks?id=${encodeURIComponent(taskRef.ref)}` };
  }
  return {
    label: 'Open source',
    route: `/workforce?attention=${encodeURIComponent(card.sourceId)}`,
  };
}

function cardToItem(card: ExecutiveCard, now: string): ExecutiveBriefingItem {
  const kind =
    card.section === 'requires_decision'
      ? 'decision'
      : card.section === 'recommended_opportunities'
        ? 'opportunity'
        : card.section === 'completed_work'
          ? 'accomplishment'
          : card.section === 'deferred_items'
            ? 'priority'
            : card.category === 'critical_operational_issue'
              ? 'blocker'
              : 'priority';
  const deepLink = cardDeepLink(card);
  const sources: ExecutiveSourceRef[] = [
    { kind: card.sourceKind, id: card.sourceId, title: card.title, route: deepLink.route },
    ...card.summary.evidenceRefs.map((ref) => ({
      kind: ref.kind,
      id: ref.ref,
      note: ref.note,
      route: /task/i.test(ref.kind) ? `/tasks?id=${encodeURIComponent(ref.ref)}` : '/workforce',
    })),
  ];
  const why = card.summary.whyItMatters || card.summary.whatMatters || card.compactSummary;
  return {
    id: card.id,
    kind,
    title: card.title,
    summary: why,
    recommendation: card.summary.recommendation,
    urgency: card.category,
    attentionPriority: String(card.score),
    sources,
    actions: [
      { id: 'open-source', label: deepLink.label, route: deepLink.route },
      { id: 'ask-cosner', label: 'Ask Cosner', route: '/workforce?chat=1' },
    ],
    changeKind: 'new',
    state: 'new',
    fingerprint: fingerprint(card.sourceKind, card.sourceId),
    createdAt: card.createdAt || now,
  };
}

/** Build executive home using Attention Engine ranking — no second prioritisation engine. */
export function buildExecutiveHome(input: {
  libraryRoot: string;
  libraryId: string;
  now?: string;
  acks?: readonly BriefingItemAck[];
}): ExecutiveHomeProjection {
  const now = input.now ?? new Date().toISOString();
  const attentionItems = rankAttention(readAttentionStore(input.libraryRoot).items);
  const haStore = readHumanAttentionStore(input.libraryRoot, now);
  // Mandatory approval immutability is for true approval/privilege gates — not every human_escalation.
  // Escalations still classify as urgent/critical via Attention severity (and stay in requires_decision).
  const mandatoryAttentionIds = attentionItems
    .filter((item) => /approval|constitution|privilege/i.test(`${item.title} ${item.type}`))
    .map((item) => item.id);
  const deferredAttentionIds = attentionItems.filter((item) => item.state === 'snoozed').map((item) => item.id);

  const inbox = buildExecutiveInbox({
    now,
    policy: haStore.policy,
    existingDigests: haStore.digests.slice(0, 5),
    source: {
      attentionItems,
      deferredAttentionIds,
      mandatoryAttentionIds,
      completedTitles: attentionItems
        .filter((item) => item.state === 'resolved')
        .slice(0, 8)
        .map((item) => ({ id: item.id, title: item.title })),
    },
  });

  const hitlPending = pendingApprovalActions(readHitlStore(input.libraryRoot, now));
  const deliverables = awaitingDeliverables(listDeliverableFiles(input.libraryRoot));
  const journal = readActivityJournalFile(input.libraryRoot, input.libraryId);
  const stories = groupActivityStories(journal.entries).slice(0, 8);
  const acks = input.acks ?? [];

  const filterAcked = (items: ExecutiveBriefingItem[]) =>
    items.filter((item) => !ackBlocks(acks, item.fingerprint, now));

  /** Same set the Cosner brief counts — actionable Human Attention inbox. */
  const actionableAttentionCards = [
    ...inbox.sections.requires_decision,
    ...inbox.sections.needs_attention,
  ];
  const attentionInboxItems = actionableAttentionCards.map((card) => cardToItem(card, now));
  const watchingItems = inbox.sections.deferred_items.map((card) => cardToItem(card, now));
  const attentionCriticalCount = actionableAttentionCards.filter((card) =>
    isCriticalAttentionCategory(card.category)).length;

  const priorities = filterAcked(attentionInboxItems.slice(0, 12));

  const approvals: ExecutiveBriefingItem[] = filterAcked(
    hitlPending.slice(0, 12).map((action) => ({
      id: `hitl-${action.id}`,
      kind: 'approval' as const,
      title: action.preview.title,
      summary: action.preview.body ?? action.preview.reason ?? `${action.actionType} awaiting human approval`,
      recommendation: 'Review in Approvals — silence is not approval.',
      urgency: action.risk,
      sources: [
        { kind: 'hitl', id: action.id, title: action.preview.title, route: '/workforce?section=approvals' },
        ...(action.workSpecId
          ? [{ kind: 'work_spec', id: action.workSpecId, route: '/workforce' }]
          : []),
      ],
      actions: [
        { id: 'open-approvals', label: 'Open Approvals', route: '/workforce?section=approvals' },
        { id: 'view-hitl', label: 'Review decision', route: `/workforce?hitl=${encodeURIComponent(action.id)}` },
      ],
      changeKind: 'new' as const,
      state: 'new' as const,
      fingerprint: fingerprint('hitl', action.id),
      createdAt: action.createdAt,
    })),
  );

  const deliverableItems: ExecutiveBriefingItem[] = filterAcked(
    deliverables.slice(0, 12).map((row) => ({
      id: `deliv-${row.id}`,
      kind: 'deliverable' as const,
      title: row.title,
      summary: `${row.type} · lifecycle ${row.lifecycle} · acceptance ${row.acceptanceStatus}`,
      recommendation: 'Open Deliverables to review or accept — task counts are not accomplishments.',
      sources: [
        { kind: 'deliverable', id: row.id, title: row.title, route: `/deliverables?id=${encodeURIComponent(row.id)}` },
      ],
      actions: [
        { id: 'open-deliverable', label: 'Open Deliverable', route: `/deliverables?id=${encodeURIComponent(row.id)}` },
      ],
      changeKind: 'new' as const,
      state: 'new' as const,
      fingerprint: fingerprint('deliverable', row.id),
      createdAt: row.updatedAt,
    })),
  );

  const accomplishments = filterAcked(
    inbox.sections.completed_work.slice(0, 8).map((card) => cardToItem(card, now)),
  );

  const opportunities = filterAcked(
    inbox.sections.recommended_opportunities.slice(0, 6).map((card) => cardToItem(card, now)),
  );

  const discoveries: ExecutiveBriefingItem[] = filterAcked(
    stories.slice(0, 6).map((story) => ({
      id: `story-${story.key}`,
      kind: 'discovery' as const,
      title: story.title,
      summary: `${story.entries.length} related journal entries (${story.startedAt.slice(0, 10)} → ${story.endedAt.slice(0, 10)})`,
      sources: story.entries.slice(0, 3).map((entry) => ({
        kind: entry.sourceSystem,
        id: entry.id,
        title: entry.title,
        route: '/deliverables',
      })),
      actions: [{ id: 'open-journal', label: 'View activity', route: '/deliverables' }],
      changeKind: 'new' as const,
      state: 'new' as const,
      fingerprint: fingerprint('story', story.key),
      createdAt: story.endedAt || now,
    })),
  );

  const sections: ExecutiveHomeSection[] = [
    { id: 'attention_inbox', title: 'Needs you', items: attentionInboxItems },
    { id: 'watching', title: 'Watching', items: watchingItems },
    { id: 'priorities', title: "Today's priorities", items: priorities },
    { id: 'approvals', title: 'Awaiting approval', items: approvals },
    { id: 'deliverables', title: 'Deliverables inbox', items: deliverableItems },
    { id: 'accomplishments', title: 'Completed / resolved', items: accomplishments },
    { id: 'discoveries', title: 'Recent discoveries', items: discoveries },
    { id: 'opportunities', title: 'Opportunities', items: opportunities },
  ];

  return {
    generatedAt: now,
    libraryId: input.libraryId,
    sections,
    metrics: {
      pendingApprovals: hitlPending.length,
      awaitingDeliverables: deliverables.length,
      attentionOpen: attentionInboxItems.length,
      attentionCritical: attentionCriticalCount,
      completedVisible: accomplishments.length,
      opportunities: opportunities.length,
    },
    cosnerBrief: formatHumanAttentionBrief({
      ...haStore,
      cards: inbox.cards,
      updatedAt: now,
    }),
    honesty:
      'Executive Command M1 projects Attention Engine rankings, HITL pending and Deliverables — it does not own approvals or invent a second prioritisation engine. TTS/video/Telegram/multi-library portfolio deferred.',
  };
}

export { fingerprint, ackBlocks, isCriticalAttentionCategory };
