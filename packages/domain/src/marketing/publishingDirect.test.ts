import { describe, expect, it } from 'vitest';
import type { PromotionRecord } from '@mmg/schemas';
import {
  buildBlueskyPost,
  buildInstagramContainer,
  buildLinkedInPost,
  buildThreadsContainer,
  draftPromotionFromPublishedArticle,
  manualConfirmPatch,
  manualPreparePatch,
  validateDirectTransport,
} from './publishingDirect.js';

function promotion(overrides: Partial<PromotionRecord> = {}): PromotionRecord {
  return {
    $schema: 'mmg://schemas/promotion/1.0.0',
    schemaVersion: '1.0.0',
    id: 'MMG-PROMO-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
    entityType: 'promotion',
    title: 'Grounded post',
    assetId: 'MMG-ASSET-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
    channel: 'bluesky',
    destinationKey: 'mmg-bluesky',
    body: 'Hello from MMG.',
    status: 'planned',
    approvalState: 'approved',
    transport: { provider: 'bluesky', schedulingMode: 'local' },
    ...overrides,
  };
}

describe('direct publishing contracts', () => {
  it('rejects an unapproved Bluesky publish and a post that exceeds the text limit', () => {
    expect(validateDirectTransport({
      promotion: promotion({ approvalState: 'draft' }),
      action: 'publish_now',
    }).ok).toBe(false);
    expect(validateDirectTransport({
      promotion: promotion({ body: 'x'.repeat(301) }),
      action: 'publish_now',
    }).issues.join(' ')).toMatch(/300/);
  });

  it('does not mark a manual promotion published until a URL is confirmed', () => {
    const prepared = manualPreparePatch('2026-11-01T00:00:00.000Z');
    expect(prepared).not.toHaveProperty('status');
    expect(prepared.transport).toMatchObject({ remoteStatus: 'awaiting_confirmation' });
    const confirmed = manualConfirmPatch({
      promotion: promotion({ channel: 'medium', transport: { provider: 'manual' } }),
      url: 'https://medium.com/@mmg/story-abc?source=user',
      now: '2026-11-01T01:00:00.000Z',
    });
    expect(confirmed.ok).toBe(true);
    if (confirmed.ok) {
      expect(confirmed.patch.status).toBe('published');
      expect(confirmed.patch.url).toBe('https://medium.com/@mmg/story-abc');
    }
  });

  it('builds a Bluesky record with a link facet and a personal LinkedIn body', () => {
    const record = buildBlueskyPost({
      text: 'Read this',
      link: 'https://example.com/blog/f/agency',
      images: [],
      createdAt: '2026-11-01T00:00:00.000Z',
      title: 'Agency',
    });
    expect(record.text).toContain('https://example.com/blog/f/agency');
    expect(record.facets?.[0]?.features[0]?.uri).toMatch(/^https:/);
    expect(buildLinkedInPost({
      text: 'Personal post',
      images: [],
      authorUrn: 'urn:li:person:fixture',
    }).author).toBe('urn:li:person:fixture');
    expect(buildThreadsContainer({ text: 'Hello', images: [] }).ok).toBe(true);
    expect(buildInstagramContainer({ text: 'Caption', images: [] }).ok).toBe(false);
    expect(buildInstagramContainer({
      text: 'Caption',
      images: [{ url: 'https://example.com/media/cover.jpg', alt: 'Cover' }],
    })).toMatchObject({ ok: true });
  });

  it('seeds a draft promotion from a published article and refuses to publish it', () => {
    const missing = draftPromotionFromPublishedArticle({
      publicUrl: 'https://example.com/blog/f/agency',
      title: 'Agency',
      channel: 'medium',
      destinationKey: 'medium-manual',
      providerId: 'manual',
    });
    expect(missing.ok).toBe(false);
    const draft = draftPromotionFromPublishedArticle({
      publicUrl: 'https://example.com/blog/f/agency',
      title: 'Agency',
      assetId: 'MMG-ASSET-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
      campaignId: 'MMG-CAMP-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
      channel: 'medium',
      destinationKey: 'medium-manual',
      providerId: 'manual',
    });
    expect(draft.ok).toBe(true);
    if (draft.ok) {
      expect(draft.record.status).toBe('planned');
      expect(draft.record.approvalState).toBe('draft');
    }
  });
});