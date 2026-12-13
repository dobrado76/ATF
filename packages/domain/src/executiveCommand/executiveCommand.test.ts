import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { emptyAttentionStore } from '../workforce/attention/pipeline.js';
import { writeAttentionStore } from '../workforce/attention/records.js';
import type { AttentionItem } from '../workforce/attention/types.js';
import { ATTENTION_SCHEMA } from '../workforce/attention/types.js';
import { emptyHitlStore, writeHitlStore } from '../hitl/store.js';
import { HITL_SCHEMA, HITL_SCHEMA_VERSION, type HitlActionAuthorisation } from '../hitl/types.js';
import { DELIVERABLE_SCHEMA, DELIVERABLE_SCHEMA_VERSION, type OrganisationalDeliverable } from '../deliverables/types.js';
import {
  getExecutiveCommandHome,
  prepareExecutiveBriefing,
  prepareExecutiveItemAck,
  searchExecutiveFocus,
} from './actions.js';
import { generateExecutiveBriefing } from './briefing.js';
import { DEFAULT_EXECUTIVE_PREFS } from './types.js';
import { readExecutiveCommandStore } from './records.js';

const NOW = '2026-11-15T08:00:00.000Z';

function attn(partial: Partial<AttentionItem> & Pick<AttentionItem, 'id' | 'title' | 'type' | 'severity' | 'response'>): AttentionItem {
  return {
    correlationKey: partial.id,
    detector: 'test',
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
    evidence: [{ kind: 'test', ref: partial.id, at: NOW }],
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

function seedLibrary(root: string) {
  const attention = emptyAttentionStore(NOW);
  attention.schema = ATTENTION_SCHEMA;
  attention.items = [
    attn({
      id: 'attn-outage',
      title: 'Provider outage on publish path',
      type: 'task_failed',
      severity: 'critical',
      response: 'human_escalation',
      priority: 'critical',
      score: 95,
      urgency: 'immediate',
    }),
    attn({
      id: 'attn-deadline',
      title: 'Project deadline approaching',
      type: 'deadline_risk',
      severity: 'high',
      response: 'decision_review',
      priority: 'high',
      score: 80,
    }),
    attn({
      id: 'attn-research-done',
      title: 'Research report completed',
      type: 'milestone_completed',
      severity: 'info',
      response: 'inform',
      priority: 'low',
      score: 15,
      state: 'resolved',
      resolvedAt: NOW,
    }),
    attn({
      id: 'attn-news',
      title: 'External development relevant to objectives',
      type: 'external_signal',
      severity: 'medium',
      response: 'inform',
      priority: 'medium',
      score: 45,
    }),
  ];
  writeAttentionStore(root, attention);

  const hitl = emptyHitlStore(NOW);
  const action: HitlActionAuthorisation = {
    id: 'hitl-pub-1',
    schema: HITL_SCHEMA,
    schemaVersion: HITL_SCHEMA_VERSION,
    actionType: 'publish_content',
    targetSystem: 'marketing',
    connectorMode: 'draft_only',
    risk: 'high',
    state: 'pending_approval',
    binding: { canonical: '{}', digest: 'abc', digestAlg: 'sha256' },
    preview: { title: 'Approve campaign publication', body: 'Video package ready for editorial approval' },
    createdAt: NOW,
    updatedAt: NOW,
    audit: [],
  };
  writeHitlStore(root, { ...hitl, actions: [action] });

  const deliverable: OrganisationalDeliverable = {
    schema: DELIVERABLE_SCHEMA,
    schemaVersion: DELIVERABLE_SCHEMA_VERSION,
    id: 'deliv-video-1',
    sourceKey: 'test:video',
    libraryId: 'lib-test',
    title: 'Launch video ready for review',
    type: 'video',
    lifecycle: 'ready_for_review',
    verificationStatus: 'verified',
    acceptanceStatus: 'pending',
    components: [],
    criteria: [],
    currentVersion: 1,
    versions: [],
    acceptanceHistory: [],
    createdAt: NOW,
    updatedAt: NOW,
  };
  const delDir = path.join(root, 'workforce', 'deliverables');
  fs.mkdirSync(delDir, { recursive: true });
  fs.writeFileSync(path.join(delDir, `${deliverable.id}.json`), `${JSON.stringify(deliverable, null, 2)}\n`);
}

describe('executiveCommand', () => {
  it('projects home using Attention Engine without inventing a second ranking engine', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'exec-'));
    seedLibrary(root);
    const got = getExecutiveCommandHome(root, 'lib-test');
    expect(got.ok).toBe(true);
    expect(got.home.metrics.pendingApprovals).toBe(1);
    expect(got.home.metrics.awaitingDeliverables).toBe(1);
    // Actionable Human Attention inbox (requires_decision + needs_attention), not raw engine dump.
    // Seed: outage (critical), deadline (approval), news (needs attention) = 3; research is resolved.
    expect(got.home.metrics.attentionOpen).toBe(3);
    // Critical = true critical/urgent only — high-priority deadline must not count as crit.
    expect(got.home.metrics.attentionCritical).toBe(1);
    const inbox = got.home.sections.find((s) => s.id === 'attention_inbox');
    expect(inbox?.items).toHaveLength(3);
    expect(inbox?.items.every((i) => i.summary.length > 0)).toBe(true);
    expect(got.home.cosnerBrief).toMatch(/require decision/i);
    expect(got.home.cosnerBrief).toMatch(/need attention/i);
    const titles = got.home.sections.flatMap((s) => s.items.map((i) => i.title));
    expect(titles.some((t) => /outage/i.test(t))).toBe(true);
    expect(titles.some((t) => /publication/i.test(t))).toBe(true);
    expect(titles.some((t) => /video/i.test(t))).toBe(true);
  });

  it('excludes watching / snoozed / acknowledged from Needs you KPI and lists them under Watching', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'exec-'));
    seedLibrary(root);
    const store = emptyAttentionStore(NOW);
    store.schema = ATTENTION_SCHEMA;
    store.items = [
      attn({
        id: 'attn-open-crit',
        title: 'Security outage needs owner',
        type: 'task_failed',
        severity: 'critical',
        response: 'human_escalation',
        priority: 'critical',
        urgency: 'immediate',
        score: 95,
      }),
      attn({
        id: 'attn-watching',
        title: 'Watching supplier delay',
        type: 'deadline_risk',
        severity: 'high',
        response: 'decision_review',
        priority: 'high',
        state: 'watching',
      }),
      attn({
        id: 'attn-acked',
        title: 'Acknowledged review item',
        type: 'external_signal',
        severity: 'medium',
        response: 'inform',
        priority: 'medium',
        state: 'acknowledged',
      }),
      attn({
        id: 'attn-snoozed',
        title: 'Snoozed reminder',
        type: 'deadline_risk',
        severity: 'medium',
        response: 'inform',
        priority: 'medium',
        state: 'snoozed',
        snoozedUntil: '2026-11-20T08:00:00.000Z',
      }),
    ];
    writeAttentionStore(root, store);
    const got = getExecutiveCommandHome(root, 'lib-test');
    expect(got.ok).toBe(true);
    expect(got.home.metrics.attentionOpen).toBe(1);
    expect(got.home.metrics.attentionCritical).toBe(1);
    const inbox = got.home.sections.find((s) => s.id === 'attention_inbox');
    const watching = got.home.sections.find((s) => s.id === 'watching');
    expect(inbox?.items.map((i) => i.title).join(' ')).toMatch(/Security outage/);
    expect(watching?.items).toHaveLength(3);
    expect(watching?.items.some((i) => /Watching supplier/i.test(i.title))).toBe(true);
  });

  it('generates a grounded briefing and reports empty windows plainly', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'exec-'));
    writeAttentionStore(root, emptyAttentionStore(NOW));
    const empty = generateExecutiveBriefing({
      libraryRoot: root,
      libraryId: 'lib',
      prefs: DEFAULT_EXECUTIVE_PREFS,
      acks: [],
      now: NOW,
    });
    expect(empty.emptyActivity).toBe(true);
    expect(empty.narrative).toMatch(/not invented/i);

    seedLibrary(root);
    const brief = prepareExecutiveBriefing(root, { libraryId: 'lib-test' });
    expect(brief.ok).toBe(true);
    expect(brief.briefing.emptyActivity).toBe(false);
    expect(brief.briefing.items.every((i) => i.sources.length > 0)).toBe(true);
    expect(brief.briefing.items.some((i) => i.kind === 'approval')).toBe(true);
    expect(brief.briefing.items.some((i) => i.kind === 'deliverable')).toBe(true);
    expect(brief.briefing.narrative).not.toMatch(/fabricated|invented progress/i);
  });

  it('suppresses acknowledged items on subsequent briefings', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'exec-'));
    seedLibrary(root);
    const first = prepareExecutiveBriefing(root, { libraryId: 'lib-test' });
    const approval = first.briefing.items.find((i) => i.kind === 'approval');
    expect(approval).toBeTruthy();
    prepareExecutiveItemAck(root, { fingerprint: approval!.fingerprint, state: 'acknowledged' });
    const second = prepareExecutiveBriefing(root, { libraryId: 'lib-test' });
    expect(second.briefing.items.some((i) => i.fingerprint === approval!.fingerprint)).toBe(false);
    expect(readExecutiveCommandStore(root).acks.some((a) => a.fingerprint === approval!.fingerprint)).toBe(true);
  });

  it('answers focus queries with citations', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'exec-'));
    seedLibrary(root);
    const focus = searchExecutiveFocus(root, 'What should I focus on today?', 'lib-test');
    expect(focus.ok).toBe(true);
    expect(focus.items.length).toBeGreaterThan(0);
    expect(focus.citations.length).toBeGreaterThan(0);
    expect(focus.answer).toMatch(/Grounded|Focus items/i);
  });

  it('end-to-end: research done, outage, video, approval, news, deadline — no fabricated outcomes', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'exec-'));
    seedLibrary(root);
    const brief = prepareExecutiveBriefing(root, { libraryId: 'lib-test', depth: 'detailed' });
    const kinds = new Set(brief.briefing.items.map((i) => i.kind));
    expect(kinds.has('approval')).toBe(true);
    expect(kinds.has('deliverable')).toBe(true);
    expect(brief.briefing.items.some((i) => /outage|deadline|news|research|video|publication/i.test(i.title))).toBe(true);
    expect(brief.briefing.unsubstantiatedCount).toBe(0);
    expect(brief.briefing.items.every((i) => i.actions.some((a) => a.route.startsWith('/')))).toBe(true);
  });
});
