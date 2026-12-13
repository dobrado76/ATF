import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { recordFeedback } from './feedback.js';
import { humanAttentionFixtures } from './fixtures.js';
import { similarAutoApproveAllowed } from './group.js';
import { buildExecutiveInbox, createDigest } from './inbox.js';
import { defaultInterruptionPolicy, isInQuietPeriod, resolveDeliveryMode } from './policy.js';
import {
  appendDigest,
  appendFeedback,
  readHumanAttentionStore,
  replaceCards,
  setPolicy,
  writeHumanAttentionStore,
} from './records.js';

describe('human attention optimisation', () => {
  const fx = humanAttentionFixtures();
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
  });

  it('classifies mandatory approvals immutably and blocks demotion', () => {
    expect(fx.classifiedMandatory.category).toBe('approval_required');
    expect(fx.classifiedMandatory.mandatory).toBe(true);
    expect(fx.demotionBlocked.category).toBe('approval_required');
    expect(fx.demotionBlocked.reason).toMatch(/cannot be lowered/i);
  });

  it('groups low-risk approvals, expires old ones, and rejects silence-as-approval', () => {
    expect('ok' in fx.bundle && fx.bundle.ok === false).toBe(false);
    const bundle = fx.bundle as { memberIds: string[]; scopes: Array<{ id: string }> };
    expect(bundle.memberIds).toContain('scope-a');
    expect(bundle.memberIds).toContain('scope-b');
    expect(bundle.memberIds).not.toContain('scope-exp');
    expect(fx.expired.expired).toBe(true);
    expect(fx.silenceCheck.ok).toBe(false);
    expect(similarAutoApproveAllowed(false)).toBe(false);
    expect(similarAutoApproveAllowed(true)).toBe(true);
  });

  it('respects quiet periods with critical exceptions and attention budget', () => {
    expect(isInQuietPeriod(fx.quietNow, fx.policy)).toBe(true);
    const infoDelivery = resolveDeliveryMode({
      nowIso: fx.quietNow,
      policy: fx.policy,
      category: 'informational',
      mandatory: false,
      immediateCountThisHour: 0,
    });
    expect(infoDelivery === 'quiet_hold' || infoDelivery === 'deferred').toBe(true);
    const criticalDelivery = resolveDeliveryMode({
      nowIso: fx.quietNow,
      policy: fx.policy,
      category: 'critical_operational_issue',
      mandatory: false,
      immediateCountThisHour: 99,
    });
    expect(criticalDelivery).toBe('immediate');

    expect(fx.inbox.sections.requires_decision.some((c) => c.sourceId === fx.mandatory.id)).toBe(true);
    expect(fx.inbox.sections.requires_decision.some((c) => c.sourceId === fx.urgent.id)).toBe(true);
    expect(fx.inbox.cards.some((c) => c.sourceId === fx.mandatory.id)).toBe(true);
  });

  it('parks watching, snoozed, and acknowledged items under deferred_items', () => {
    const parked = buildExecutiveInbox({
      now: fx.now,
      policy: defaultInterruptionPolicy(),
      source: {
        attentionItems: [
          { ...fx.urgent, id: 'open-urgent', state: 'open' },
          { ...fx.info, id: 'watch-info', state: 'watching' },
          { ...fx.info, id: 'ack-info', state: 'acknowledged', title: 'Ack milestone' },
          {
            ...fx.info,
            id: 'snooze-info',
            state: 'snoozed',
            title: 'Snoozed milestone',
            snoozedUntil: '2026-11-20T00:00:00.000Z',
          },
        ],
      },
    });
    expect(parked.sections.requires_decision.some((c) => c.sourceId === 'open-urgent')).toBe(true);
    expect(parked.sections.needs_attention.some((c) => ['watch-info', 'ack-info', 'snooze-info'].includes(c.sourceId))).toBe(false);
    expect(parked.sections.deferred_items.map((c) => c.sourceId).sort()).toEqual(['ack-info', 'snooze-info', 'watch-info']);
  });

  it('does not learn from ignored urgent alerts and persists through restart', () => {
    expect(fx.ignoredUrgentFeedback.learnable).toBe(false);
    expect(Object.keys(fx.hintsFromIgnored).length).toBe(0);

    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-hatt-'));
    roots.push(root);
    let store = readHumanAttentionStore(root, fx.now);
    store = setPolicy(store, { quietPeriods: fx.policy.quietPeriods, attentionBudgetPerSession: 2 }, fx.now);
    store = replaceCards(store, fx.inbox.cards, fx.now);
    store = appendFeedback(store, recordFeedback({
      id: 'HFBK_d',
      at: fx.now,
      kind: 'dismissed',
      cardId: fx.inbox.cards[0]?.id,
    }), fx.now);
    const digest = createDigest({
      id: 'HDIG_1',
      now: fx.now,
      mode: 'session',
      held: fx.inbox.heldForDigest,
    });
    store = appendDigest(store, digest, fx.now);
    writeHumanAttentionStore(root, store);
    const loaded = readHumanAttentionStore(root, fx.now);
    expect(loaded.cards.length).toBeGreaterThan(0);
    expect(loaded.digests[0]?.id).toBe('HDIG_1');
    expect(loaded.policy.silenceIsNotApproval).toBe(true);
    expect(loaded.policy.mandatoryApprovalsImmutable).toBe(true);
  });
});
