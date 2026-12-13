import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readChannelStore } from '../channelIntelligence/store.js';
import {
  ensureDemoMailbox,
  getRelationshipRadar,
  prepareEmailClassification,
  prepareEmailEngagementOpportunity,
  prepareEmailMailboxAction,
  prepareSocialFollowProposal,
  searchEmailIntelligence,
} from './actions.js';
import { buildDemoEmailIntelStore } from './fixtures.js';
import { writeEmailIntelStore } from './records.js';
import { buildRelationshipRadar } from './radar.js';

const NOW = '2026-11-15T10:00:00.000Z';

describe('emailIntelligence', () => {
  it('classifies fixture mail without marking messages read', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'email-'));
    writeEmailIntelStore(root, buildDemoEmailIntelStore({ libraryId: 'lib', now: NOW, flavour: 'emberforge' }));
    const msg = prepareEmailClassification(root, 'mail-ember-follow');
    expect(msg.ok).toBe(true);
    if (!msg.ok) return;
    expect(msg.classification.categories).toContain('new_follower');
    expect(msg.readUnchanged).toBe(true);
    expect(msg.message.read).toBe(false);

    const phish = prepareEmailClassification(root, 'mail-ember-phish');
    expect(phish.ok && phish.classification.priority).toBe('suspicious');
  });

  it('proposes follow-back without executing externally', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'email-'));
    writeEmailIntelStore(root, buildDemoEmailIntelStore({ libraryId: 'lib', now: NOW, flavour: 'emberforge' }));
    const got = prepareSocialFollowProposal(root, { messageId: 'mail-ember-follow' });
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    expect(got.engagement.kind).toBe('follow_back');
    expect(got.executedExternally).toBe(false);
    expect(got.engagement.executedExternally).toBe(false);
  });

  it('creates channel opportunity from research alert without second campaign DB', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'email-'));
    writeEmailIntelStore(root, buildDemoEmailIntelStore({ libraryId: 'lib', now: NOW, flavour: 'emberforge' }));
    const got = prepareEmailEngagementOpportunity(root, { messageId: 'mail-ember-paper', topic: 'narrative games' });
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    const channels = readChannelStore(root, NOW);
    expect(channels.opportunities.some((o) => o.id === got.channel.opportunityId || o.evidence.some((e) => e.includes('email:mail-ember-paper')))).toBe(true);
    const again = prepareEmailEngagementOpportunity(root, { messageId: 'mail-ember-paper' });
    expect(again.ok).toBe(true);
  });

  it('archives fixture mail and builds relationship radar across touches', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'email-'));
    writeEmailIntelStore(root, buildDemoEmailIntelStore({ libraryId: 'lib', now: NOW, flavour: 'watershed' }));
    prepareSocialFollowProposal(root, { messageId: 'mail-ws-follow' });
    prepareEmailEngagementOpportunity(root, { messageId: 'mail-ws-paper' });
    const archived = prepareEmailMailboxAction(root, { messageId: 'mail-ws-follow', action: 'archive' });
    expect(archived.ok && archived.message.labels.includes('archived')).toBe(true);
    expect(archived.ok && archived.message.labels.includes('inbox')).toBe(false);

    const radar = getRelationshipRadar(root);
    expect(radar.radar.some((r) => /okonkwo/i.test(r.displayName) && r.touchCount >= 1)).toBe(true);
    const storeRadar = buildRelationshipRadar(ensureDemoMailbox(root, { flavour: 'watershed' }).store);
    expect(storeRadar.length).toBeGreaterThan(0);
  });

  it('answers Cosner-style searches with cited message ids', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'email-'));
    writeEmailIntelStore(root, buildDemoEmailIntelStore({ libraryId: 'lib', now: NOW, flavour: 'meridian' }));
    const focus = searchEmailIntelligence(root, 'What important emails arrived?');
    expect(focus.messages.some((m) => m.classification?.priority === 'urgent' || m.classification?.priority === 'important')).toBe(true);
    expect(focus.answer).toMatch(/mail-mer-/);
  });
});
