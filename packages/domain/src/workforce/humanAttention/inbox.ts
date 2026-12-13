import type { AttentionItem } from '../attention/types.js';
import { applyAttentionBudget } from './budget.js';
import { classifyHumanAttention } from './classify.js';
import { normaliseInterruptionPolicy, resolveDeliveryMode } from './policy.js';
import { buildExecutiveSummary, compactCardLine } from './summary.js';
import type {
  DigestEntry,
  ExecutiveCard,
  HumanAttentionStore,
  InterruptionPolicy,
} from './types.js';

export type InboxSource = {
  attentionItems: AttentionItem[];
  opportunityTitles?: Array<{ id: string; title: string; stage: string }>;
  completedTitles?: Array<{ id: string; title: string }>;
  deferredAttentionIds?: string[];
  mandatoryAttentionIds?: string[];
  immediateCountThisHour?: number;
};

export function buildExecutiveInbox(input: {
  now: string;
  policy: InterruptionPolicy;
  source: InboxSource;
  existingDigests?: DigestEntry[];
}): {
  cards: ExecutiveCard[];
  heldForDigest: ExecutiveCard[];
  sections: Record<ExecutiveCard['section'], ExecutiveCard[]>;
} {
  const policy = normaliseInterruptionPolicy(input.policy);
  const deferredSet = new Set(input.source.deferredAttentionIds ?? []);
  const mandatorySet = new Set(input.source.mandatoryAttentionIds ?? []);
  const cards: ExecutiveCard[] = [];

  for (const item of input.source.attentionItems) {
    if (['resolved', 'dismissed'].includes(item.state) && !deferredSet.has(item.id)) {
      if (item.state === 'resolved') {
        const classified = classifyHumanAttention(item, { mandatoryApproval: mandatorySet.has(item.id) });
        const summary = buildExecutiveSummary({ item, category: classified.category });
        cards.push({
          id: `card-done-${item.id}`,
          section: 'completed_work',
          category: classified.category,
          title: item.title,
          compactSummary: compactCardLine(summary, policy.preferredDetail),
          summary,
          delivery: 'digest',
          sourceKind: 'attention',
          sourceId: item.id,
          score: item.score,
          createdAt: item.resolvedAt ?? item.lastSeenAt,
        });
      }
      continue;
    }

    const classified = classifyHumanAttention(item, {
      mandatoryApproval: mandatorySet.has(item.id),
      isApprovalRequest: item.response === 'decision_review' || /approval/i.test(item.title),
    });
    const delivery = resolveDeliveryMode({
      nowIso: input.now,
      policy,
      category: classified.category,
      mandatory: classified.mandatory,
      immediateCountThisHour: input.source.immediateCountThisHour ?? 0,
    });
    const summary = buildExecutiveSummary({ item, category: classified.category });
    // Parked states stay out of the actionable inbox / Cosner brief KPI; surface under Watching.
    const parked =
      deferredSet.has(item.id)
      || item.state === 'snoozed'
      || item.state === 'watching'
      || item.state === 'acknowledged';
    const section: ExecutiveCard['section'] =
      parked
        ? 'deferred_items'
        : classified.category === 'approval_required' || classified.category === 'urgent_intervention' || classified.category === 'critical_operational_issue'
          ? 'requires_decision'
          : 'needs_attention';

    cards.push({
      id: `card-${item.id}`,
      section,
      category: classified.category,
      title: item.title,
      compactSummary: compactCardLine(summary, policy.preferredDetail),
      summary,
      delivery,
      sourceKind: 'attention',
      sourceId: item.id,
      score: item.score,
      ...(item.snoozedUntil ? { deferredUntil: item.snoozedUntil } : {}),
      createdAt: item.firstSeenAt,
    });
  }

  for (const opp of input.source.opportunityTitles ?? []) {
    if (/reject|converted/i.test(opp.stage)) continue;
    cards.push({
      id: `card-opp-${opp.id}`,
      section: 'recommended_opportunities',
      category: 'review_recommended',
      title: opp.title,
      compactSummary: opp.title,
      summary: {
        whatChanged: `Opportunity candidate ${opp.stage}`,
        whatMatters: opp.title,
        recommendation: 'Review strategic opportunity; do not auto-execute.',
        whyItMatters: 'Selective next initiative from organisational evidence.',
        ifDeferred: 'Candidate remains until approved, deferred, or rejected.',
        evidenceRefs: [{ kind: 'opportunity', ref: opp.id }],
      },
      delivery: policy.digestMode === 'daily' ? 'deferred' : 'digest',
      sourceKind: 'opportunity',
      sourceId: opp.id,
      score: 40,
      createdAt: input.now,
    });
  }

  for (const done of input.source.completedTitles ?? []) {
    cards.push({
      id: `card-complete-${done.id}`,
      section: 'completed_work',
      category: 'informational',
      title: done.title,
      compactSummary: done.title,
      summary: {
        whatChanged: 'Work completed',
        whatMatters: done.title,
        recommendation: 'No decision required.',
        whyItMatters: 'Progress visibility.',
        ifDeferred: 'Already complete.',
        evidenceRefs: [{ kind: 'work', ref: done.id }],
      },
      delivery: 'digest',
      sourceKind: 'attention',
      sourceId: done.id,
      score: 10,
      createdAt: input.now,
    });
  }

  const budgeted = applyAttentionBudget({
    cards,
    policy,
    mandatorySourceIds: mandatorySet,
  });

  const sections: Record<ExecutiveCard['section'], ExecutiveCard[]> = {
    requires_decision: [],
    needs_attention: [],
    recommended_opportunities: [],
    completed_work: [],
    deferred_items: [],
    digest_history: [],
  };
  for (const card of budgeted.shown) sections[card.section].push(card);
  for (const card of budgeted.heldForDigest) sections.digest_history.push(card);
  for (const digest of input.existingDigests ?? []) {
    sections.digest_history.push({
      id: `digest-card-${digest.id}`,
      section: 'digest_history',
      category: 'informational',
      title: `${digest.mode} digest`,
      compactSummary: digest.titles.slice(0, 3).join('; ') || 'Empty digest',
      summary: {
        whatChanged: `Digest with ${digest.cardIds.length} item(s)`,
        whatMatters: digest.titles[0] ?? 'Digest',
        recommendation: 'Open for detail if needed.',
        whyItMatters: 'Batched non-critical updates.',
        ifDeferred: 'History retained.',
        evidenceRefs: digest.cardIds.slice(0, 5).map((ref) => ({ kind: 'card', ref })),
      },
      delivery: 'digest',
      sourceKind: 'digest',
      sourceId: digest.id,
      score: 5,
      createdAt: digest.at,
    });
  }

  return { cards: budgeted.shown, heldForDigest: budgeted.heldForDigest, sections };
}

export function createDigest(input: {
  id: string;
  now: string;
  mode: 'daily' | 'session';
  held: ExecutiveCard[];
}): DigestEntry {
  return {
    id: input.id,
    at: input.now,
    mode: input.mode,
    cardIds: input.held.map((card) => card.id),
    titles: input.held.map((card) => card.title).slice(0, 20),
    heldCriticalCount: input.held.filter((card) =>
      card.category === 'critical_operational_issue' || card.category === 'urgent_intervention').length,
  };
}

export function mergeInboxIntoStore(
  store: HumanAttentionStore,
  cards: ExecutiveCard[],
  now: string,
): HumanAttentionStore {
  return {
    ...store,
    cards: cards.slice(0, 200),
    updatedAt: now,
  };
}
