import { describe, expect, it } from 'vitest';
import {
  applyDeduplication,
  applyRuleRelevance,
  fallbackParse,
  primaryItems,
  toNewsItems,
} from '@mmg/domain/newsIntelligence';
import type { ChannelOpportunity, MarketingChannelRecord } from '@mmg/domain/channelIntelligence';
import {
  campaignItemMaterial,
  campaignItemSubmission,
  channelOpportunitySignal,
  newsItemSignal,
  prepareTopOpportunities,
  recommendNextCampaign,
  recordItemResult,
  syncItemsWithHitl,
  writeContentItem,
  type CampaignContentItem,
  type CampaignEngineRun,
} from '@mmg/domain/marketingCampaignEngine';
import {
  assertPublicationAllowed,
  createHitlDraft,
  transitionHitl,
  type HitlActionAuthorisation,
} from '@mmg/domain/hitl';

/**
 * Scenario C: RSS → relevance → opportunity → campaign → draft → HITL →
 * mock publish → result → next recommendation. Pure domain, fixed clock, no
 * network, no model calls, no real connector.
 */

const NOW = '2026-11-14T10:00:00.000Z';
const human = { kind: 'human' as const, id: 'owner', label: 'Owner' };
const employee = { kind: 'employee' as const, id: 'EMP-MKT', label: 'Marketer' };

const RSS = `<?xml version="1.0"?><rss><channel>
<item><guid>a1</guid><title>Meaningfulness study launches community survey</title>
<link>https://news.example/meaning-survey</link>
<description>A new research study on meaningfulness and purpose asks its audience and community to take part.</description>
<pubDate>2026-11-14T08:00:00.000Z</pubDate></item>
<item><guid>a2</guid><title>Meaningfulness study launches community survey</title>
<link>https://news.example/meaning-survey?utm_source=feed</link>
<description>A new research study on meaningfulness and purpose asks its audience and community to take part.</description>
<pubDate>2026-11-14T08:05:00.000Z</pubDate></item>
<item><guid>a3</guid><title>Celebrity buys a yacht</title><link>https://news.example/yacht</link>
<description>Nothing to do with us.</description><pubDate>2026-11-14T07:00:00.000Z</pubDate></item>
</channel></rss>`;

const redditChannel: MarketingChannelRecord = {
  id: 'CH-reddit',
  title: 'r/philosophy',
  kind: 'community',
  platform: 'reddit',
  topics: ['meaning'],
  objectiveIds: [],
  projectIds: [],
  coverageStatus: 'monitored',
  integrationMethod: 'manual',
  rules: { allowsSelfPromotion: false, requiresDisclosure: true, linkPolicy: 'restricted' },
  provenance: [],
  enabled: true,
  createdAt: NOW,
  updatedAt: NOW,
};

const redditThread: ChannelOpportunity = {
  id: 'OP-1',
  channelId: redditChannel.id,
  type: 'community_participation',
  status: 'prioritised',
  title: 'Thread asking how meaning differs from happiness',
  topic: 'meaning',
  summary: 'Members ask whether meaning research is distinct from wellbeing research.',
  discussionUrl: 'https://www.reddit.com/r/philosophy/comments/example',
  evidence: ['https://www.reddit.com/r/philosophy/comments/example'],
  potentialContribution: 'Explain the distinction with one cited study.',
  valuableWithoutLink: true,
  relevantIpIds: [],
  priority: 85,
  fingerprint: 'fp-op-1',
  createdAt: NOW,
  updatedAt: NOW,
  history: [],
};

/** Mastodon-like connector: honours idempotency keys, counts real creates. */
function mockConnector() {
  const created = new Map<string, string>();
  let creates = 0;
  return {
    publish(action: HitlActionAuthorisation, item: CampaignContentItem, key: string) {
      const gate = assertPublicationAllowed({
        action,
        material: campaignItemMaterial(item),
        now: NOW,
        requesterIsAutomated: true,
      });
      if (!gate.ok) return gate;
      const existing = created.get(key);
      if (existing) return { ok: true as const, remoteId: existing, duplicate: true };
      creates += 1;
      const remoteId = `remote-${creates}`;
      created.set(key, remoteId);
      return { ok: true as const, remoteId, duplicate: false };
    },
    creates: () => creates,
  };
}

function submitAndDecide(run: CampaignEngineRun, item: CampaignContentItem, approver: typeof human | typeof employee) {
  const prepared = campaignItemSubmission(run, item);
  if (!prepared.ok) throw new Error(prepared.reason);
  const { submission } = prepared;
  const draft = createHitlDraft({
    id: `HITL_${item.id}`,
    now: NOW,
    by: employee,
    actionType: submission.actionType,
    targetSystem: submission.targetSystem,
    material: submission.material,
    preview: submission.preview,
    subjectEntityId: submission.subjectEntityId,
    subjectEntityType: submission.subjectEntityType,
    campaignId: submission.campaignId,
    destination: submission.destination,
    connectorMode: submission.connectorMode,
  });
  const submitted = transitionHitl(draft, 'submit', { now: NOW, by: employee });
  if (!submitted.ok) throw new Error(submitted.message);
  return { pending: submitted.action, decided: transitionHitl(submitted.action, 'approve', { now: NOW, by: approver, material: submission.material }) };
}

describe('Scenario C: news to measured campaign, with human-controlled publication', () => {
  it('runs the whole loop and refuses every unauthorised shortcut', () => {
    // RSS → items → dedupe → relevance (rules only, fixed clock).
    const parsed = toNewsItems('FEED-1', fallbackParse(RSS), NOW);
    const deduped = applyDeduplication(parsed);
    expect(deduped.duplicateCount).toBe(1);
    const scored = applyRuleRelevance(primaryItems(deduped.items), ['meaningfulness', 'purpose', 'meaning'], NOW);
    const relevant = scored.filter((item) => item.relevance?.marketingCandidate);
    expect(relevant.map((item) => item.title)).toEqual(['Meaningfulness study launches community survey']);

    // Signals via the shared contracts only.
    const signals = [
      ...scored.map(newsItemSignal).filter((signal) => signal !== null),
      channelOpportunitySignal(redditThread, redditChannel),
    ];
    expect(signals.map((signal) => signal.id).some((id) => id.startsWith('news:'))).toBe(true);

    const { runs, proposal } = prepareTopOpportunities({
      idPrefix: 'SC',
      now: NOW,
      signals,
      channelAccess: { mastodon: { apiConnected: true } },
    });
    expect(runs.length).toBe(2);
    expect(runs.flatMap((run) => run.contentPlan).every((item) => item.approvalState === 'draft')).toBe(true);
    expect(proposal.awaitingApproval.every((row) => row.readiness === 'needs_writer')).toBe(true);

    // Scaffolds cannot be submitted.
    const newsRun = runs.find((run) => run.focusSignalId?.startsWith('news:'))!;
    const scaffold = newsRun.contentPlan.find((item) => item.channelHint === 'mastodon')!;
    expect(scaffold).toBeDefined();
    expect(campaignItemSubmission(newsRun, scaffold)).toMatchObject({ ok: false });

    // Agent writes; an agent cannot approve its own work; a human can.
    const written = writeContentItem(newsRun, scaffold.id, { body: 'A new study asks what makes life feel meaningful. Join in.', authoredBy: 'employee' }, NOW);
    if (!written.ok) throw new Error(written.message);
    const mastodonItem = written.run.contentPlan.find((item) => item.id === scaffold.id)!;
    expect(mastodonItem.connectorMode).toBe('api');
    expect(submitAndDecide(written.run, mastodonItem, employee).decided.ok).toBe(false);
    const decision = submitAndDecide(written.run, mastodonItem, human);
    if (!decision.decided.ok) throw new Error(decision.decided.message);
    const approval = decision.decided.action;

    // Pending approval is not publication authority.
    const connector = mockConnector();
    expect(connector.publish(decision.pending, mastodonItem, 'k1')).toMatchObject({ ok: false, code: 'not_approved' });

    // HITL decision mirrors into the plan.
    const synced = syncItemsWithHitl({ ...written.run, contentPlan: written.run.contentPlan.map((item) => (item.id === mastodonItem.id ? { ...item, hitlActionId: approval.id, approvalState: 'pending_review' } : item)) }, () => 'approved', NOW);
    const approvedItem = synced.run.contentPlan.find((item) => item.id === mastodonItem.id)!;
    expect(approvedItem.approvalState).toBe('approved');

    // Edited after approval: refused.
    expect(connector.publish(approval, { ...approvedItem, body: `${approvedItem.body} Buy now!` }, 'k1')).toMatchObject({ ok: false, code: 'binding_mismatch' });
    expect(connector.creates()).toBe(0);

    // Approved exact payload publishes once, even when retried after a restart.
    const key = `mcc-${approvedItem.id}`;
    expect(connector.publish(approval, approvedItem, key)).toMatchObject({ ok: true, duplicate: false });
    expect(connector.publish(approval, approvedItem, key)).toMatchObject({ ok: true, duplicate: true });
    expect(connector.creates()).toBe(1);

    // Reddit stays human-posted even after approval.
    const redditRun = runs.find((run) => run.focusSignalId === 'channel-op:OP-1')!;
    const redditScaffold = redditRun.contentPlan.find((item) => item.channelHint === 'reddit')!;
    const redditWritten = writeContentItem(redditRun, redditScaffold.id, { body: 'Meaning and happiness are measured differently; one cited study.', authoredBy: 'employee' }, NOW);
    if (!redditWritten.ok) throw new Error(redditWritten.message);
    const redditItem = redditWritten.run.contentPlan.find((item) => item.id === redditScaffold.id)!;
    const redditDecision = submitAndDecide(redditWritten.run, redditItem, human);
    if (!redditDecision.decided.ok) throw new Error(redditDecision.decided.message);
    expect(connector.publish(redditDecision.decided.action, redditItem, 'reddit')).toMatchObject({ ok: false, code: 'manual_required' });
    expect(connector.creates()).toBe(1);

    // Measured result drives the next recommendation.
    const measured = recordItemResult(synced.run, approvedItem.id, { publishedUrl: 'https://mastodon.example/@mmg/1', interactions: { value: 22, availability: 'measured' } }, NOW);
    const next = recommendNextCampaign({ now: NOW, runs: [measured, redditWritten.run], signals });
    expect(next.evidence[0]?.availability).toBe('measured');
    expect(next.recommendation.toLowerCase()).toContain('mastodon');
  });
});
