import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  isBufferDestinationCompatible,
  mapBufferPostStatus,
  mapBufferServiceToMarketingChannel,
  parseBufferAccount,
  parseBufferChannels,
  parseBufferDeletePost,
  parseBufferPost,
  parseBufferPostAction,
  parseBufferRateLimit,
} from './bufferTransport.js';

type FixtureCase = {
  name: string;
  body: unknown;
  headers?: {
    rateLimit?: string[];
    rateLimitPolicy?: string[];
    retryAfter?: string;
  };
};

const fixtures = JSON.parse(
  fs.readFileSync(
    path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      '__fixtures__',
      'buffer-contract-responses.json',
    ),
    'utf8',
  ),
) as { cases: FixtureCase[] };

function fixture(name: string): FixtureCase {
  return fixtures.cases.find((candidate) => candidate.name === name)!;
}

describe('Buffer transport contract guards', () => {
  it('parses account and channel discovery fixtures', () => {
    const account = parseBufferAccount(fixture('organizations-success').body);
    expect(account.ok).toBe(true);
    if (account.ok) {
      expect(account.value).toMatchObject({
        id: 'buf_account_fixture',
        organizations: [{ id: 'buf_org_mmg', name: 'MMG Test Workspace' }],
      });
    }

    const channels = parseBufferChannels(fixture('channels-success').body);
    expect(channels.ok).toBe(true);
    if (channels.ok) {
      expect(channels.value).toHaveLength(2);
      expect(channels.value[1]).toMatchObject({
        service: 'bluesky',
        isQueuePaused: true,
      });
    }
  });

  it('maps Buffer service and status values without guessing', () => {
    expect(mapBufferServiceToMarketingChannel('twitter')).toBe('x');
    expect(mapBufferServiceToMarketingChannel('linkedin')).toBe('linkedin');
    expect(mapBufferServiceToMarketingChannel('substack')).toBe('substack');
    expect(mapBufferServiceToMarketingChannel('unknown-network')).toBeNull();
    expect(isBufferDestinationCompatible('linkedin_mmg', 'linkedin')).toBe(true);
    expect(isBufferDestinationCompatible('linkedin', 'bluesky')).toBe(false);
    expect(mapBufferPostStatus('sent')).toBe('sent');
    expect(mapBufferPostStatus('future-value')).toBe('unknown');
  });

  it('guards mutation success, validation failure, and post responses', () => {
    const created = parseBufferPostAction(
      fixture('create-custom-scheduled-success').body,
      'createPost',
    );
    expect(created.ok).toBe(true);
    if (created.ok) expect(created.value.status).toBe('scheduled');

    const rejected = parseBufferPostAction(
      fixture('create-validation-error').body,
      'createPost',
    );
    expect(rejected).toMatchObject({
      ok: false,
      error: { code: 'provider_validation' },
    });

    const sentBody = fixture('sent-post-with-metrics').body as {
      data: { post: unknown };
    };
    const sent = parseBufferPost(sentBody.data.post);
    expect(sent.ok).toBe(true);
    if (sent.ok) {
      expect(sent.value.externalLink).toMatch(/^https:/);
      expect(sent.value.metricsUpdatedAt).toBe('2026-09-15T02:30:00.000Z');
      expect(sent.value.metrics).toEqual([
        { type: 'impressions', name: 'Impressions', value: 842, unit: 'count' },
        { type: 'reactions', name: 'Reactions', value: 31, unit: 'count' },
        { type: 'comments', name: 'Comments', value: 4, unit: 'count' },
        { type: 'clicks', name: 'Clicks', value: 19, unit: 'count' },
      ]);
    }

    const failedBody = fixture('failed-post-redacted').body as {
      data: { post: unknown };
    };
    const failed = parseBufferPost(failedBody.data.post);
    expect(failed.ok).toBe(true);
    if (failed.ok) {
      expect(failed.value.metrics).toBeNull();
      expect(failed.value.metricsUpdatedAt).toBeNull();
    }

    expect(
      parseBufferDeletePost(
        {
          data: {
            deletePost: {
              __typename: 'DeletePostSuccess',
              postId: 'remote-post',
            },
          },
        },
        'fallback',
      ),
    ).toEqual({ ok: true, value: { id: 'remote-post' } });
    expect(
      parseBufferDeletePost({
        errors: [
          {
            message: 'Unauthorized',
            extensions: { code: 'UNAUTHENTICATED' },
          },
        ],
      }),
    ).toMatchObject({ ok: false, error: { code: 'invalid_credentials' } });
  });

  it('parses rate-limit windows and retry timing', () => {
    const rateCase = fixture('rate-limited');
    const rate = parseBufferRateLimit({
      rateLimit: rateCase.headers?.rateLimit,
      rateLimitPolicy: rateCase.headers?.rateLimitPolicy,
      retryAfter: rateCase.headers?.retryAfter,
    });
    expect(rate).toMatchObject({
      retryAfterSeconds: 753,
      windows: [{ name: '100-in-15min', remaining: 0, limit: 100 }],
    });
  });

  it('rejects malformed discovery responses', () => {
    expect(parseBufferAccount({ data: { account: { organizations: [] } } })).toMatchObject({
      ok: false,
      error: { code: 'malformed_response' },
    });
    expect(parseBufferChannels({ data: {} })).toMatchObject({
      ok: false,
      error: { code: 'malformed_response' },
    });
  });
});
