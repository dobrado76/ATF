import { generateEntityId } from '@mmg/schemas';
import {
  appendDigest,
  appendFeedback,
  assertExplicitApproval,
  buildApprovalBundle,
  buildExecutiveInbox,
  createDigest,
  derivePresentationHints,
  formatHumanAttentionBrief,
  makeApprovalScope,
  readHumanAttentionStore,
  recordFeedback,
  replaceCards,
  setPolicy,
  upsertBundle,
  writeHumanAttentionStore,
  type AttentionFeedbackKind,
  type ExecutiveCard,
  type HumanAttentionStore,
  type InterruptionPolicy,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';
import { readAttentionStore, rankAttention } from '@mmg/domain/workforce';
import { readOpportunityStore } from '@mmg/domain/workforce';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function newId(prefix: 'HATT' | 'HGRP' | 'HDIG' | 'HFBK'): string {
  try {
    return generateEntityId(prefix);
  } catch {
    return `${prefix}_${Date.now().toString(36)}`;
  }
}

function save(root: string, store: HumanAttentionStore): void {
  writeHumanAttentionStore(root, store);
}

export const humanAttentionService = {
  overview(): Result<{
    store: HumanAttentionStore;
    sections: Record<ExecutiveCard['section'], ExecutiveCard[]>;
    brief: string;
    message: string;
  }> {
    const rebuilt = this.rebuild();
    if (!rebuilt.ok) return rebuilt;
    return {
      ok: true,
      store: rebuilt.store,
      sections: rebuilt.sections,
      brief: formatHumanAttentionBrief(rebuilt.store),
      message: rebuilt.message,
    };
  },

  rebuild(): Result<{
    store: HumanAttentionStore;
    sections: Record<ExecutiveCard['section'], ExecutiveCard[]>;
    message: string;
  }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readHumanAttentionStore(root, now);
    // Read Attention / Opportunities stores directly — avoid importing attentionService
    // (it depends on workforceService and would cycle through this module).
    const attentionItems = rankAttention(readAttentionStore(root).items);
    const mandatoryAttentionIds = attentionItems
      .filter((item) => item.response === 'human_escalation' || /approval|constitution|privilege/i.test(item.title))
      .map((item) => item.id);
    const deferredAttentionIds = attentionItems.filter((item) => item.state === 'snoozed').map((item) => item.id);

    let opportunityTitles: Array<{ id: string; title: string; stage: string }> = [];
    try {
      opportunityTitles = readOpportunityStore(root).opportunities
        .filter((item) => !['rejected', 'converted'].includes(item.stage))
        .slice(0, 8)
        .map((item) => ({ id: item.id, title: item.title, stage: item.stage }));
    } catch {
      opportunityTitles = [];
    }

    const inbox = buildExecutiveInbox({
      now,
      policy: store.policy,
      existingDigests: store.digests.slice(0, 5),
      source: {
        attentionItems,
        opportunityTitles,
        completedTitles: attentionItems
          .filter((item) => item.state === 'resolved')
          .slice(0, 6)
          .map((item) => ({ id: item.id, title: item.title })),
        mandatoryAttentionIds,
        deferredAttentionIds,
        immediateCountThisHour: store.cards.filter((c) => c.delivery === 'immediate').length,
      },
    });

    if (inbox.heldForDigest.length && store.policy.digestMode !== 'off') {
      const digest = createDigest({
        id: newId('HDIG'),
        now,
        mode: store.policy.digestMode === 'daily' ? 'daily' : 'session',
        held: inbox.heldForDigest,
      });
      // Avoid spamming digests every overview — only append when new held ids appear
      const prior = new Set(store.digests[0]?.cardIds ?? []);
      const novel = digest.cardIds.some((id) => !prior.has(id));
      if (novel && digest.cardIds.length) store = appendDigest(store, digest, now);
    }

    store = replaceCards(store, [...inbox.cards, ...inbox.heldForDigest], now);
    save(root, store);
    return {
      ok: true,
      store,
      sections: inbox.sections,
      message: `Inbox: ${inbox.sections.requires_decision.length} decisions, ${inbox.sections.needs_attention.length} attention, ${inbox.heldForDigest.length} held for digest.`,
    };
  },

  setPolicy(input: Partial<InterruptionPolicy>): Result<{ store: HumanAttentionStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readHumanAttentionStore(root, now);
    store = setPolicy(store, input, now);
    // Learn presentation hints from feedback without treating ignored urgent as unimportant
    const hints = derivePresentationHints(store.feedback, store.policy);
    if (Object.keys(hints).length) store = setPolicy(store, hints, now);
    save(root, store);
    return { ok: true, store, message: 'Interruption policy updated (mandatory approvals remain immutable; silence is not approval).' };
  },

  groupApprovals(input: { title?: string; scopeIds?: string[] }): Result<{ bundleId: string; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readHumanAttentionStore(root, now);
    if (!store.policy.groupLowRiskApprovals) {
      return { ok: false, message: 'Grouping is disabled in interruption policy.' };
    }

    const decisionCards = store.cards.filter((card) => card.section === 'requires_decision' && card.category === 'approval_required');
    const scopes = decisionCards
      .filter((card) => !input.scopeIds?.length || input.scopeIds.includes(card.id))
      .map((card) => makeApprovalScope({
        id: card.id,
        sourceKind: card.sourceKind === 'opportunity' || card.sourceKind === 'digest' ? 'attention' : card.sourceKind,
        sourceId: card.sourceId,
        requestedAction: card.summary.decisionRequired ?? card.title,
        expectedConsequence: card.summary.whatMatters,
        relevantRisk: card.category,
        now,
        risk: 'low',
        mandatory: false,
        category: card.category,
        boundaries: ['Individual scope preserved', 'Silence is not approval'],
      }));

    const bundle = buildApprovalBundle({
      id: newId('HGRP'),
      title: input.title ?? 'Grouped low-risk reviews',
      now,
      scopes,
      groupLowRisk: true,
    });
    if ('ok' in bundle && bundle.ok === false) return bundle;
    store = upsertBundle(store, bundle as Exclude<typeof bundle, { ok: false }>, now);
    save(root, store);
    return {
      ok: true,
      bundleId: (bundle as { id: string }).id,
      message: `Grouped ${(bundle as { memberIds: string[] }).memberIds.length} low-risk items — each still needs an explicit decision.`,
    };
  },

  decideBundle(input: {
    bundleId: string;
    decidedScopeIds: string[];
  }): Result<{ message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readHumanAttentionStore(root, now);
    const bundle = store.bundles.find((item) => item.id === input.bundleId);
    if (!bundle) return { ok: false, message: 'Bundle not found.' };
    if (store.policy.allowSimilarAutoApprove !== true) {
      // similar prior acceptances never imply approval unless explicit delegation
    }
    const check = assertExplicitApproval({
      scopeIds: bundle.memberIds,
      decidedIds: input.decidedScopeIds,
      silenceIsNotApproval: true,
    });
    if (!check.ok) return check;
    store = {
      ...store,
      bundles: store.bundles.map((item) => item.id === bundle.id ? { ...item, status: 'closed' as const } : item),
      updatedAt: now,
    };
    save(root, store);
    return { ok: true, message: 'Bundle closed after explicit decisions on every scope.' };
  },

  feedback(input: {
    kind: AttentionFeedbackKind;
    cardId?: string;
    sourceId?: string;
    note?: string;
  }): Result<{ message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readHumanAttentionStore(root, now);
    const entry = recordFeedback({
      id: newId('HFBK'),
      at: now,
      kind: input.kind,
      ...(input.cardId ? { cardId: input.cardId } : {}),
      ...(input.sourceId ? { sourceId: input.sourceId } : {}),
      ...(input.note ? { note: input.note } : {}),
    });
    store = appendFeedback(store, entry, now);
    if (entry.learnable) {
      const hints = derivePresentationHints(store.feedback, store.policy);
      if (Object.keys(hints).length) store = setPolicy(store, hints, now);
    }
    save(root, store);
    return {
      ok: true,
      message: entry.learnable
        ? 'Feedback recorded for presentation learning.'
        : 'Ignored urgent alert recorded but not used to mark the matter unimportant.',
    };
  },

  brief(): Result<{ context: string; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const store = readHumanAttentionStore(root);
    return {
      ok: true,
      context: formatHumanAttentionBrief(store),
      message: `${store.cards.length} executive card(s).`,
    };
  },
};
