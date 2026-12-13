import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runFixtureScan } from './fixtures.js';
import { assertNoAutoApply, dismissDevelopment, proposeResponse } from './lifecycle.js';
import { enableCostlyWatch, suggestInterestsFromOrganisation } from './policy.js';
import {
  readExternalWorldStore,
  replaceDevelopments,
  upsertInterest,
  upsertSource,
  writeExternalWorldStore,
} from './records.js';

describe('external world awareness', () => {
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
  });

  it('detects releases, skips duplicates/stale, and suppresses false relevance', () => {
    const scan = runFixtureScan();
    expect(scan.release.observations.length).toBeGreaterThan(0);
    expect(scan.release.skippedStale).toBeGreaterThan(0);
    expect(scan.releaseAgain.skippedUnchanged).toBeGreaterThan(0);
    expect(scan.merged.suppressedPopular).toBeGreaterThan(0);
    expect(scan.merged.developments.some((d) => /meme/i.test(d.title) && d.recommendedAction !== 'none')).toBe(false);

    const gpt = scan.merged.developments.find((d) => /gpt-x/i.test(d.title) && d.changeKind === 'new_release');
    expect(gpt).toBeTruthy();
    expect(gpt!.affectedEntities.some((e) => e.id === 'gpt-x')).toBe(true);
    expect(gpt!.recommendedAction).not.toBe('none');

    const cve = scan.afterConflict.developments.find((d) => d.changeKind === 'security_vulnerability');
    expect(cve).toBeTruthy();
    expect(cve!.sourceIds.length).toBeGreaterThan(1);
    expect(cve!.recommendedAction).toBe('security_review');

    expect(scan.price?.changeKind).toBe('price_change');
  });

  it('requires confirmation for costly watches and never auto-applies', () => {
    const scan = runFixtureScan();
    const suggested = suggestInterestsFromOrganisation({
      now: scan.fx.now,
      objectiveTitles: ['Ship secure AI features'],
      capabilityTitles: ['llm routing'],
      preferredModelIds: ['gpt-x'],
    });
    expect(suggested.some((s) => s.kind === 'ai_models_providers')).toBe(true);
    expect(suggested.every((s) => s.enabled === false)).toBe(true);

    const enabled = enableCostlyWatch(scan.fx.interestModels, scan.fx.now);
    expect('ok' in enabled && enabled.ok === false).toBe(false);
    expect((enabled as typeof scan.fx.interestModels).confirmedCostlyAt).toBeTruthy();
    expect(assertNoAutoApply(true).message).toMatch(/never automatically authorise/i);

    const gpt = scan.merged.developments.find((d) => /gpt-x 2\.1/i.test(d.title))!;
    const proposed = proposeResponse(gpt, scan.fx.now, 'owner');
    expect('ok' in proposed && proposed.ok === false).toBe(false);
    expect((proposed as typeof gpt).history.at(-1)?.note).toMatch(/no auto-apply/i);

    const hype = scan.merged.developments.find((d) => d.popularityOnly);
    if (hype) {
      expect('ok' in proposeResponse(hype, scan.fx.now, 'owner') && (proposeResponse(hype, scan.fx.now, 'owner') as { ok: false }).ok === false).toBe(true);
    }
  });

  it('handles rate-limit bookkeeping, outage error, dismiss, and restart persistence', () => {
    const scan = runFixtureScan();
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-ewa-'));
    roots.push(root);
    let store = readExternalWorldStore(root, scan.fx.now);
    store = upsertInterest(store, scan.fx.interestModels, scan.fx.now);
    store = upsertSource(store, {
      ...scan.fx.sourceReleases,
      lastError: '429 rate limited',
      lastFetchedAt: scan.fx.now,
    }, scan.fx.now);
    store = replaceDevelopments(store, scan.merged.developments, [
      ...scan.release.observations,
      ...(scan.price ? [scan.price] : []),
    ], scan.fx.now);

    const first = store.developments[0]!;
    const dismissed = dismissDevelopment(first, scan.fx.now, 'Not actionable now');
    expect('ok' in dismissed && dismissed.ok === false).toBe(false);
    store = {
      ...store,
      developments: store.developments.map((d) => d.id === first.id ? dismissed as typeof first : d),
    };
    writeExternalWorldStore(root, store);

    const loaded = readExternalWorldStore(root, scan.fx.now);
    expect(loaded.policy.autoApplyForbidden).toBe(true);
    expect(loaded.policy.semanticMonitoringDefault).toBe(false);
    expect(loaded.sources[0]?.lastError).toMatch(/rate limited/i);
    expect(loaded.developments.some((d) => d.status === 'dismissed')).toBe(true);
  });
});
