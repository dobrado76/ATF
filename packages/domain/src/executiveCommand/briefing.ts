import { buildExecutiveHome, fingerprint } from './project.js';
import type {
  BriefingDepth,
  BriefingFormat,
  BriefingItemAck,
  ExecutiveBriefing,
  ExecutiveBriefingItem,
  ExecutiveCommandPrefs,
  ExecutiveHomeProjection,
} from './types.js';

function hoursAgo(now: string, hours: number): string {
  const ms = Date.parse(now);
  return new Date(ms - hours * 3600_000).toISOString();
}

function markChangeKinds(
  items: ExecutiveBriefingItem[],
  previous: ExecutiveBriefing | undefined,
  acks: readonly BriefingItemAck[],
  now: string,
): ExecutiveBriefingItem[] {
  const prevFp = new Set(previous?.items.map((i) => i.fingerprint) ?? []);
  return items.map((item) => {
    const ack = acks.find((a) => a.fingerprint === item.fingerprint);
    if (ack?.state === 'resolved') {
      return { ...item, changeKind: 'resolved', state: 'resolved' };
    }
    if (ack?.state === 'deferred' && (!ack.deferUntil || ack.deferUntil > now)) {
      return { ...item, changeKind: 'repeated', state: 'deferred' };
    }
    if (prevFp.has(item.fingerprint)) {
      return { ...item, changeKind: 'repeated', state: ack?.state === 'acknowledged' ? 'acknowledged' : 'viewed' };
    }
    return { ...item, changeKind: 'new', state: 'new' };
  });
}

function selectItems(
  home: ExecutiveHomeProjection,
  prefs: ExecutiveCommandPrefs,
): ExecutiveBriefingItem[] {
  const byId = new Map<string, ExecutiveBriefingItem>();
  for (const section of home.sections) {
    for (const item of section.items) {
      if (prefs.quietNonCritical && item.kind === 'opportunity') continue;
      if (prefs.quietNonCritical && item.kind === 'discovery' && item.urgency === 'informational') continue;
      byId.set(item.fingerprint, item);
    }
  }
  const all = [...byId.values()];
  const limit = prefs.depth === 'compact' ? 8 : prefs.depth === 'detailed' ? 24 : 14;
  const rank = (item: ExecutiveBriefingItem) => {
    if (item.kind === 'approval' || item.kind === 'decision') return 0;
    if (item.kind === 'blocker') return 1;
    if (item.kind === 'deliverable') return 2;
    if (item.kind === 'priority') return 3;
    if (item.kind === 'accomplishment') return 4;
    return 5;
  };
  return all.sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title)).slice(0, limit);
}

function narrativeFor(
  items: ExecutiveBriefingItem[],
  emptyActivity: boolean,
  format: BriefingFormat,
): { headline: string; narrative: string } {
  if (emptyActivity) {
    return {
      headline: 'No meaningful organisational activity in this window',
      narrative:
        'No consequential approvals, deliverables awaiting review, or open Attention items were found. This is reported plainly — progress was not invented to fill the briefing.',
    };
  }
  const approvals = items.filter((i) => i.kind === 'approval' || i.kind === 'decision').length;
  const deliverables = items.filter((i) => i.kind === 'deliverable').length;
  const blockers = items.filter((i) => i.kind === 'blocker').length;
  const done = items.filter((i) => i.kind === 'accomplishment').length;
  const headline = [
    approvals ? `${approvals} need your decision` : null,
    deliverables ? `${deliverables} deliverable(s) await review` : null,
    blockers ? `${blockers} blocker(s)` : null,
    done ? `${done} completed/resolved` : null,
  ].filter(Boolean).join(' · ') || 'Executive briefing';

  const lines = items.slice(0, format === 'detailed_report' ? 20 : 10).map((item) => {
    const src = item.sources[0] ? ` [${item.sources[0].kind}:${item.sources[0].id}]` : ' [unsubstantiated]';
    return `- (${item.kind}${item.changeKind !== 'new' ? `, ${item.changeKind}` : ''}) ${item.title}${src}`;
  });
  return {
    headline,
    narrative: [
      'Grounded in Attention Engine rankings, HITL pending actions and Deliverables — not a second prioritisation engine.',
      ...lines,
      'Recommendations are not authorised decisions. Open source links to inspect evidence.',
    ].join('\n'),
  };
}

export function generateExecutiveBriefing(input: {
  libraryRoot: string;
  libraryId: string;
  prefs: ExecutiveCommandPrefs;
  acks: readonly BriefingItemAck[];
  previous?: ExecutiveBriefing;
  now?: string;
  windowFrom?: string;
  id?: string;
}): ExecutiveBriefing {
  const now = input.now ?? new Date().toISOString();
  const windowFrom = input.windowFrom
    ?? input.previous?.generatedAt
    ?? hoursAgo(now, input.prefs.defaultLookbackHours);
  const home = buildExecutiveHome({
    libraryRoot: input.libraryRoot,
    libraryId: input.libraryId,
    now,
    acks: input.acks,
  });
  let items = markChangeKinds(selectItems(home, input.prefs), input.previous, input.acks, now);
  // Suppress acknowledged/deferred-as-new
  items = items.filter((item) => {
    if (item.changeKind === 'repeated' && item.state === 'acknowledged') return false;
    if (item.changeKind === 'repeated' && item.state === 'deferred') return false;
    if (item.changeKind === 'resolved') return false;
    return true;
  });

  const emptyActivity = items.length === 0
    && home.metrics.pendingApprovals === 0
    && home.metrics.awaitingDeliverables === 0
    && home.metrics.attentionOpen === 0;

  const unsubstantiatedCount = items.filter((i) => i.sources.length === 0).length;
  const grounded = items.filter((i) => i.sources.length > 0);
  const { headline, narrative } = narrativeFor(
    emptyActivity ? [] : grounded,
    emptyActivity,
    input.prefs.format,
  );

  return {
    id: input.id ?? `brief-${Date.now().toString(36)}`,
    libraryId: input.libraryId,
    generatedAt: now,
    windowFrom,
    windowTo: now,
    depth: input.prefs.depth,
    format: input.prefs.format,
    headline,
    narrative,
    items: emptyActivity ? [] : grounded,
    emptyActivity,
    unsubstantiatedCount,
    sourceSummary: [
      `attentionOpen=${home.metrics.attentionOpen}`,
      `pendingApprovals=${home.metrics.pendingApprovals}`,
      `awaitingDeliverables=${home.metrics.awaitingDeliverables}`,
      `opportunities=${home.metrics.opportunities}`,
    ],
  };
}

export function focusSearch(home: ExecutiveHomeProjection, query: string): {
  answer: string;
  items: ExecutiveBriefingItem[];
  citations: Array<{ kind: string; id: string; route?: string }>;
} {
  const q = query.trim().toLowerCase();
  const all = home.sections.flatMap((s) => s.items);
  const wantsApprovals = /approv|decision|waiting|authoris|authoriz/.test(q);
  const wantsFocus = /focus|today|priorit|should i|attention/.test(q);
  const wantsAway = /while i was away|happened|changed|since/.test(q);
  const wantsTrouble = /trouble|risk|block|fail|outage/.test(q);
  const wantsDone = /accomplish|completed|done|deliver/.test(q);
  const wantsProceed = /without me|proceed|safe/.test(q);

  let items = all;
  if (wantsApprovals) items = all.filter((i) => i.kind === 'approval' || i.kind === 'decision');
  else if (wantsTrouble) items = all.filter((i) => i.kind === 'blocker' || i.urgency === 'critical_operational_issue' || i.urgency === 'urgent_intervention');
  else if (wantsDone) items = all.filter((i) => i.kind === 'accomplishment' || i.kind === 'deliverable');
  else if (wantsProceed) {
    items = all.filter((i) => i.kind === 'accomplishment' || i.kind === 'opportunity');
  } else if (wantsFocus || wantsAway || !q) {
    items = all.filter((i) => i.kind === 'approval' || i.kind === 'decision' || i.kind === 'blocker' || i.kind === 'priority' || i.kind === 'deliverable');
  } else {
    items = all.filter((i) => `${i.title} ${i.summary}`.toLowerCase().includes(q));
  }

  items = items.slice(0, 8);
  const citations = items.flatMap((i) => i.sources.slice(0, 2)).map((s) => ({
    kind: s.kind,
    id: s.id,
    route: s.route,
  }));

  const answer = items.length
    ? [
        wantsProceed
          ? 'Work that can continue without you (informational / opportunities) — approvals still need explicit human authority:'
          : 'Focus items grounded in organisational records:',
        ...items.map((i) => `- ${i.title} (${i.kind}; sources: ${i.sources.map((s) => `${s.kind}:${s.id}`).join(', ') || 'none'})`),
        home.cosnerBrief,
      ].join('\n')
    : 'No matching consequential items in the current projection. Empty results are reported plainly — nothing was invented.';

  return { answer, items, citations };
}

export { fingerprint };
