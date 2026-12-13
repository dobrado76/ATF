import { describe, expect, it } from 'vitest';
import type { PromotionRecord } from '@mmg/schemas';
import type { BufferChannel, BufferDestinationMapping, BufferPost } from './bufferTransport.js';
import {
  promotionOutboundText,
  reconcileBufferPost,
  validatePromotionTransport,
} from './publishingTransport.js';

const mapping: BufferDestinationMapping = {
  destinationKey: 'linkedin-mmg',
  channel: 'linkedin',
  bufferChannelId: 'channel-linkedin',
  organizationId: 'org-mmg',
  label: 'MMG LinkedIn',
};

const remoteChannel: BufferChannel = {
  id: 'channel-linkedin',
  organizationId: 'org-mmg',
  name: 'mmg',
  displayName: 'MMG LinkedIn',
  service: 'linkedin',
  isQueuePaused: false,
  allowedActions: ['createPost', 'editPost', 'deletePost'],
};

function promotion(overrides: Partial<PromotionRecord> = {}): PromotionRecord {
  return {
    $schema: 'mmg://schemas/promotion/1.0.0',
    schemaVersion: '1.0.0',
    id: 'MMG-PROMO-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
    entityType: 'promotion',
    title: 'Grounded post',
    assetId: 'MMG-ASSET-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
    channel: 'linkedin',
    destinationKey: 'linkedin-mmg',
    body: 'Grounded body.',
    callToAction: 'Read more',
    targetUrl: 'https://example.com',
    status: 'planned',
    approvalState: 'approved',
    scheduledAt: '2026-10-01T02:00:00.000Z',
    ...overrides,
  };
}

describe('Promotion transport rules', () => {
  it('validates explicit approved schedule intent and composes outbound text', () => {
    const record = promotion();
    const result = validatePromotionTransport({
      promotion: record,
      command: 'schedule',
      mapping,
      remoteChannel,
      now: new Date('2026-09-16T00:00:00.000Z'),
    });
    expect(result.ok).toBe(true);
    expect(result.text).toBe('Grounded body.\n\nRead more\n\nhttps://example.com/');
    expect(promotionOutboundText(record)).toBe(result.text);
  });

  it('blocks unapproved, incompatible, past, and local-media schedules', () => {
    const result = validatePromotionTransport({
      promotion: promotion({
        approvalState: 'draft',
        scheduledAt: '2026-01-01T00:00:00.000Z',
        mediaLinks: [
          { id: 'local', kind: 'external_file', value: 'C:/private/image.png' },
          { id: 'http', kind: 'url', value: 'http://example.com/image.png' },
        ],
      }),
      command: 'schedule',
      mapping,
      remoteChannel: { ...remoteChannel, service: 'bluesky' },
      now: new Date('2026-09-16T00:00:00.000Z'),
    });
    expect(result.ok).toBe(false);
    expect(result.issues.join(' ')).toMatch(/approved/i);
    expect(result.issues.join(' ')).toMatch(/future/i);
    expect(result.issues.join(' ')).toMatch(/public HTTPS/i);
    expect(result.issues.join(' ')).toMatch(/incompatible/i);
  });

  it('publishes the same tracked URL shown in the editor', () => {
    const record = promotion({
      targetUrl: 'https://example.com/article?ref=existing',
      tracking: {
        source: 'linkedin',
        medium: 'social',
        campaign: 'connections-launch',
      },
    });
    expect(promotionOutboundText(record)).toContain(
      'https://example.com/article?ref=existing&utm_source=linkedin&utm_medium=social&utm_campaign=connections-launch',
    );
  });

  it('enforces destination capabilities and paused queues', () => {
    const paused = validatePromotionTransport({
      promotion: promotion(),
      command: 'schedule',
      mapping,
      remoteChannel: {
        ...remoteChannel,
        isQueuePaused: true,
        allowedActions: [],
      },
      now: new Date('2026-09-16T00:00:00.000Z'),
    });
    expect(paused.ok).toBe(false);
    expect(paused.issues.join(' ')).toMatch(/createPost/);
    expect(paused.issues.join(' ')).toMatch(/queue is paused/i);

    expect(
      validatePromotionTransport({
        promotion: promotion({
          transport: { provider: 'buffer', remotePostId: 'remote-post' },
        }),
        command: 'update',
        mapping,
        remoteChannel: { ...remoteChannel, allowedActions: ['createPost'] },
      }).issues.join(' '),
    ).toMatch(/editPost/);
  });

  it('reconciles delivery fields without importing remote editorial copy', () => {
    const local = promotion({
      transport: {
        provider: 'buffer',
        remotePostId: 'remote-post',
        remoteChannelId: 'channel-linkedin',
        remoteStatus: 'scheduled',
        synchronisedFingerprint: 'previous-fingerprint',
        outOfSync: false,
      },
    });
    const post: BufferPost = {
      id: 'remote-post',
      channelId: 'channel-linkedin',
      channelService: 'linkedin',
      text: 'Remote copy was edited.',
      status: 'sent',
      sentAt: '2026-09-16T02:00:00.000Z',
      externalLink: 'https://linkedin.example/post',
    };
    const result = reconcileBufferPost({
      promotion: local,
      post,
      expectedText: promotionOutboundText(local),
      now: new Date('2026-09-16T03:00:00.000Z'),
    });
    expect(result.remoteEditorialConflict).toBe(true);
    expect(result.patch).toMatchObject({
      status: 'published',
      publishedAt: post.sentAt,
      url: post.externalLink,
      transport: {
        remoteStatus: 'sent',
        outOfSync: true,
      },
    });
    expect(result.patch).not.toHaveProperty('body');
  });
});
