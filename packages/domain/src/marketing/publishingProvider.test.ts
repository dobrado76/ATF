import { describe, expect, it } from 'vitest';
import {
  createPublishingProviderRegistry,
  publishingProviders,
  providerSupportsAction,
  schedulingModeFor,
  textLimitIssue,
} from './publishingProvider.js';

describe('publishing provider registry', () => {
  it('keeps Buffer registered and rejects actions a provider does not offer', () => {
    const buffer = publishingProviders.get('buffer');
    expect(buffer?.capabilities).toContain('scheduleNative');
    expect(publishingProviders.assertAction('buffer', 'schedule').ok).toBe(true);
    expect(publishingProviders.assertAction('manual', 'publish_now')).toMatchObject({ ok: false });
    expect(publishingProviders.assertAction('missing', 'cancel')).toMatchObject({ ok: false });
  });

  it('lets two providers serve LinkedIn and keeps scheduling modes distinct', () => {
    expect(schedulingModeFor(publishingProviders.get('buffer')!)).toBe('provider');
    expect(schedulingModeFor(publishingProviders.get('bluesky')!)).toBe('local');
    expect(schedulingModeFor(publishingProviders.get('manual')!)).toBe('manual');
    expect(providerSupportsAction(publishingProviders.get('linkedin')!, 'publish_now')).toBe(true);
    expect(providerSupportsAction(publishingProviders.get('linkedin')!, 'update')).toBe(false);
  });

  it('refuses a text post that would have to be truncated', () => {
    expect(textLimitIssue('bluesky', 'a'.repeat(301))).toMatch(/300/);
    expect(textLimitIssue('bluesky', 'a'.repeat(300))).toBeNull();
    expect(textLimitIssue('manual', 'a'.repeat(5000))).toBeNull();
  });

  it('rejects an unstable provider id', () => {
    const registry = createPublishingProviderRegistry();
    expect(() =>
      registry.register({
        id: 'My Provider',
        label: 'Mine',
        capabilities: ['publish'],
        channels: [],
        verification: 'fixture',
      }),
    ).toThrow(/stable/);
  });
});
