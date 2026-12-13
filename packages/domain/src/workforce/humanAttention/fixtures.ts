import type { AttentionItem } from '../attention/types.js';
import { classifyHumanAttention, preventCategoryDemotion } from './classify.js';
import { assertExplicitApproval, buildApprovalBundle, makeApprovalScope } from './group.js';
import { buildExecutiveInbox } from './inbox.js';
import { defaultInterruptionPolicy } from './policy.js';
import { recordFeedback, derivePresentationHints } from './feedback.js';

const NOW = '2026-11-14T14:00:00.000Z';

function item(partial: Partial<AttentionItem> & Pick<AttentionItem, 'id' | 'title' | 'type' | 'severity' | 'response'>): AttentionItem {
  return {
    correlationKey: partial.id,
    detector: 'fixture',
    kind: 'condition',
    summary: partial.summary ?? partial.title,
    state: 'open',
    priority: partial.priority ?? 'medium',
    score: partial.score ?? 50,
    scoreReasons: [],
    urgency: partial.urgency ?? 'soon',
    impact: partial.impact ?? partial.title,
    subject: { kind: 'task', id: partial.id },
    affected: { objectiveIds: [], projectIds: [], employeeIds: [], taskIds: [partial.id] },
    evidence: [{ kind: 'fixture', ref: partial.id, at: NOW }],
    fingerprint: partial.id,
    resolutionCondition: 'Resolved when addressed',
    requiresSemantic: false,
    firstSeenAt: NOW,
    lastSeenAt: NOW,
    lastChangedAt: NOW,
    occurrences: 1,
    recurrences: 0,
    history: [],
    links: {},
    ...partial,
  };
}

export function humanAttentionFixtures() {
  const mandatory = item({
    id: 'attn-approve',
    title: 'Approve constitution privilege expansion',
    type: 'work_stuck',
    severity: 'high',
    response: 'human_escalation',
    priority: 'high',
    urgency: 'immediate',
  });
  const info = item({
    id: 'attn-info',
    title: 'Milestone noted',
    type: 'milestone_completed',
    severity: 'info',
    response: 'inform',
    priority: 'low',
    score: 10,
  });
  const duplicate = item({
    id: 'attn-dup',
    title: 'Milestone noted again',
    type: 'milestone_completed',
    severity: 'info',
    response: 'inform',
    priority: 'low',
    score: 10,
  });
  const urgent = item({
    id: 'attn-urgent',
    title: 'Security outage on publish path',
    type: 'task_failed',
    severity: 'critical',
    response: 'human_escalation',
    priority: 'critical',
    urgency: 'immediate',
    score: 95,
  });
  const lowA = makeApprovalScope({
    id: 'scope-a',
    sourceKind: 'planning_proposal',
    sourceId: 'WFPROP_a',
    requestedAction: 'Rename draft label',
    expectedConsequence: 'Cosmetic UI label change',
    relevantRisk: 'Low',
    now: NOW,
    risk: 'low',
    mandatory: false,
    category: 'approval_required',
    expiresAt: '2026-11-20T00:00:00.000Z',
  });
  const lowB = makeApprovalScope({
    id: 'scope-b',
    sourceKind: 'planning_proposal',
    sourceId: 'WFPROP_b',
    requestedAction: 'Tweak helper text',
    expectedConsequence: 'Cosmetic copy change',
    relevantRisk: 'Low',
    now: NOW,
    risk: 'low',
    mandatory: false,
    category: 'approval_required',
    expiresAt: '2026-11-20T00:00:00.000Z',
  });
  const expired = makeApprovalScope({
    id: 'scope-exp',
    sourceKind: 'work_approval',
    sourceId: 'WAPPR_old',
    requestedAction: 'Spend $5',
    expectedConsequence: 'Small spend',
    relevantRisk: 'Low',
    now: NOW,
    risk: 'low',
    mandatory: false,
    category: 'approval_required',
    expiresAt: '2026-11-01T00:00:00.000Z',
  });

  const policy = {
    ...defaultInterruptionPolicy(),
    quietPeriods: [{ startHhMm: '13:00', endHhMm: '15:00', label: 'Focus block' }],
    attentionBudgetPerSession: 2,
  };

  return {
    now: NOW,
    quietNow: '2026-11-14T14:30:00.000Z',
    items: [mandatory, info, duplicate, urgent],
    mandatory,
    info,
    urgent,
    lowA,
    lowB,
    expired,
    policy,
    classifiedMandatory: classifyHumanAttention(mandatory, { mandatoryApproval: true }),
    demotionBlocked: preventCategoryDemotion(
      classifyHumanAttention(mandatory, { mandatoryApproval: true }),
      'informational',
    ),
    bundle: buildApprovalBundle({
      id: 'HGRP_1',
      title: 'Cosmetic tweaks',
      now: NOW,
      scopes: [lowA, lowB, expired],
      groupLowRisk: true,
    }),
    silenceCheck: assertExplicitApproval({
      scopeIds: [lowA.id, lowB.id],
      decidedIds: [lowA.id],
      silenceIsNotApproval: true,
    }),
    inbox: buildExecutiveInbox({
      now: NOW,
      policy,
      source: {
        attentionItems: [mandatory, info, urgent],
        opportunityTitles: [{ id: 'SOPP_1', title: 'Publish anthology follow-up', stage: 'candidate' }],
        mandatoryAttentionIds: [mandatory.id],
        immediateCountThisHour: 0,
      },
    }),
    ignoredUrgentFeedback: recordFeedback({
      id: 'HFBK_1',
      at: NOW,
      kind: 'ignored_urgent',
      sourceId: urgent.id,
    }),
    hintsFromIgnored: derivePresentationHints([
      recordFeedback({ id: 'HFBK_1', at: NOW, kind: 'ignored_urgent', sourceId: urgent.id }),
    ], policy),
  };
}
