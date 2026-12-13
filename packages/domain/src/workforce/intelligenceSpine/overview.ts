import type {
  OverviewSignal,
  SpinePerformanceSnapshot,
  UnifiedOperationsOverview,
} from './types.js';

export type OverviewInput = {
  now: string;
  attention: Array<{ id: string; title: string; status: string; severity?: string; category?: string }>;
  workSpecs: Array<{
    id: string;
    title: string;
    state: string;
    result?: { outcome?: string };
    usage?: { costUsd?: number };
    approvals?: Array<{ status: string }>;
  }>;
  planningProposals: Array<{ id: string; title: string; state: string }>;
  productProposals: Array<{ id: string; title: string; state: string }>;
  learning: {
    observations: number;
    lessons: number;
    openProposals: number;
  };
  improvementCycles?: Array<{ id: string; title: string; state: string }>;
  recommendations?: string[];
};

function severity(value?: string): OverviewSignal['severity'] {
  if (value === 'critical' || value === 'high') return 'critical';
  if (value === 'attention' || value === 'medium') return 'attention';
  return 'info';
}

export function buildPerformanceSnapshot(input: OverviewInput): SpinePerformanceSnapshot {
  const verified = input.workSpecs.filter((item) => item.result?.outcome === 'verified' || item.state === 'delivered').length;
  const open = input.workSpecs.filter((item) => !['delivered', 'cancelled', 'canceled', 'failed'].includes(item.state)).length;
  const awaiting =
    input.planningProposals.filter((item) => item.state === 'proposed').length
    + input.productProposals.filter((item) => /proposed|awaiting/i.test(item.state)).length
    + (input.improvementCycles ?? []).filter((item) => item.state === 'proposed').length
    + input.workSpecs.filter((item) => item.approvals?.some((row) => row.status === 'pending')).length;
  const attentionOpen = input.attention.filter((item) => !/resolved|dismissed|closed/i.test(item.status)).length;
  const cost = input.workSpecs.reduce((sum, item) => sum + (item.usage?.costUsd ?? 0), 0);
  const interventions =
    input.attention.filter((item) => /escalat|owner|human/i.test(`${item.status} ${item.category ?? ''}`)).length
    + input.workSpecs.filter((item) => /awaiting_approval|blocked/i.test(item.state)).length;

  return {
    objectiveProgressNotes: [
      `${verified} verified/delivered work specification(s) in library scope.`,
      `${attentionOpen} open attention item(s); ${awaiting} item(s) awaiting approval.`,
    ],
    verifiedTaskCompletion: verified,
    openWorkSpecs: open,
    awaitingApproval: awaiting,
    attentionOpen,
    learningLessons: input.learning.lessons,
    productProposalsOpen: input.productProposals.filter((item) => /proposed|assess/i.test(item.state)).length,
    modelCostUsdRecent: Number(cost.toFixed(4)),
    humanInterventionRequired: interventions,
    note: 'Multiple measures — not a single opaque organisational intelligence score.',
  };
}

/** Pure overview over existing authoritative records — no parallel task database. */
export function buildUnifiedOperationsOverview(input: OverviewInput): UnifiedOperationsOverview {
  const openAttention = input.attention.filter((item) => !/resolved|dismissed|closed/i.test(item.status));
  const needsAttention: OverviewSignal[] = openAttention.slice(0, 12).map((item) => ({
    id: `attn:${item.id}`,
    kind: 'attention',
    title: item.title,
    severity: severity(item.severity),
    refKind: 'attention_item',
    refId: item.id,
    hrefHint: 'workforce-work-attention',
  }));

  const inProgress: OverviewSignal[] = input.workSpecs
    .filter((item) => /running|executing|in_progress|specified|ready|advancing/i.test(item.state))
    .slice(0, 12)
    .map((item) => ({
      id: `work:${item.id}`,
      kind: 'work',
      title: item.title,
      refKind: 'work_specification',
      refId: item.id,
      hrefHint: 'workforce-work-engine',
    }));

  const blocked: OverviewSignal[] = [
    ...input.workSpecs.filter((item) => /blocked|failed/i.test(item.state)).map((item) => ({
      id: `blocked:${item.id}`,
      kind: 'blocked' as const,
      title: item.title,
      severity: 'critical' as const,
      refKind: 'work_specification' as const,
      refId: item.id,
      hrefHint: 'workforce-work-engine',
    })),
    ...openAttention.filter((item) => /blocked|blocker/i.test(`${item.title} ${item.category ?? ''}`)).map((item) => ({
      id: `attn-block:${item.id}`,
      kind: 'blocked' as const,
      title: item.title,
      severity: 'attention' as const,
      refKind: 'attention_item' as const,
      refId: item.id,
      hrefHint: 'workforce-work-attention',
    })),
  ].slice(0, 12);

  const awaitingApproval: OverviewSignal[] = [
    ...input.planningProposals.filter((item) => item.state === 'proposed').map((item) => ({
      id: `plan:${item.id}`,
      kind: 'approval' as const,
      title: item.title,
      refKind: 'planning_proposal' as const,
      refId: item.id,
      hrefHint: 'workforce-dashboard-planning',
    })),
    ...input.productProposals.filter((item) => /proposed|awaiting/i.test(item.state)).map((item) => ({
      id: `pe:${item.id}`,
      kind: 'approval' as const,
      title: item.title,
      refKind: 'product_evolution' as const,
      refId: item.id,
      hrefHint: 'workforce-dashboard-improvement',
    })),
    ...(input.improvementCycles ?? []).filter((item) => item.state === 'proposed').map((item) => ({
      id: `cycle:${item.id}`,
      kind: 'approval' as const,
      title: item.title,
      hrefHint: 'workforce-dashboard-improvement',
    })),
  ].slice(0, 12);

  const recentlyCompleted: OverviewSignal[] = input.workSpecs
    .filter((item) => item.state === 'delivered' || item.result?.outcome === 'verified')
    .slice(0, 8)
    .map((item) => ({
      id: `done:${item.id}`,
      kind: 'completed',
      title: item.title,
      refKind: 'work_specification',
      refId: item.id,
      hrefHint: 'workforce-work-engine',
    }));

  const recommendations: OverviewSignal[] = [
    ...(input.recommendations ?? []).slice(0, 6).map((line, index) => ({
      id: `rec:${index}`,
      kind: 'recommendation' as const,
      title: line,
      hrefHint: 'workforce-work-unified',
    })),
    ...(input.learning.openProposals
      ? [{
        id: 'rec:learning',
        kind: 'learning' as const,
        title: `${input.learning.openProposals} organisational-learning proposal(s) ready to review.`,
        hrefHint: 'workforce-organization-learning',
      }]
      : []),
  ];

  const performance = buildPerformanceSnapshot(input);
  const verifiedDeliveries = input.workSpecs.filter((item) => item.result?.outcome === 'verified').length;
  const failedOrBlocked = input.workSpecs.filter((item) => /failed|blocked/i.test(item.state) || item.result?.outcome === 'failed').length;

  return {
    generatedAt: input.now,
    needsAttention,
    inProgress,
    blocked,
    awaitingApproval,
    recentlyCompleted,
    recommendations,
    reliability: {
      verifiedDeliveries,
      failedOrBlockedSpecs: failedOrBlocked,
      openAttentionCritical: openAttention.filter((item) => severity(item.severity) === 'critical').length,
      humanInterventionsOpen: performance.humanInterventionRequired,
      learningObservations: input.learning.observations,
      note: 'Reliability is multi-signal. Do not collapse it into one opaque score.',
    },
    performance,
    unsupported: [
      'Silent self-modification of the running MCC executable.',
      'Automatic privilege expansion by any intelligence subsystem.',
      'Monte Carlo organisational forecasts without empirical distributions.',
      'A single composite “organisational intelligence” score.',
    ],
  };
}
