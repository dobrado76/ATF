import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { BufferAccount, BufferChannel, BufferPost, TransportResult } from '@mmg/domain';
import {
  BUFFER_SUBMIT_FAILURE_BACKOFF_MS,
  BUFFER_VACANCY_SAFETY_MARGIN_MS,
} from '@mmg/domain/marketing/bufferRollingQueue';
import type { BufferClientLike, BufferPublishingClientLike } from '../apps/desktop/src/main/bufferClient.js';
import { MarketingPublishingService } from '../apps/desktop/src/main/marketingPublishingService.js';
import { MarketingTransportService } from '../apps/desktop/src/main/marketingTransportService.js';
import { PublishingExecutor } from '../apps/desktop/src/main/publishingExecutor.js';
import type { EntityDetail } from '../apps/desktop/src/shared/contracts.js';
import type { PromotionRecord } from '@mmg/schemas';
import { memoryHitlGate } from './support/memoryHitlGate.js';

const tempDirs: string[] = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

const channel: BufferChannel = {
  id: 'channel-linkedin',
  organizationId: 'org-mmg',
  name: 'mmg',
  displayName: 'MMG LinkedIn',
  service: 'linkedin',
  isQueuePaused: false,
  allowedActions: ['createPost'],
};

function promotion(approved: boolean): EntityDetail {
  return {
    summary: {
      id: 'MMG-PROMO-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
      entityType: 'promotion',
      title: 'Grounded post',
      path: 'promotions/post.json',
    },
    revision: 'rev-1',
    record: {
      id: 'MMG-PROMO-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
      entityType: 'promotion',
      title: 'Grounded post',
      channel: 'linkedin',
      destinationKey: 'linkedin-mmg',
      body: 'Grounded body.',
      approvalState: approved ? 'approved' : 'draft',
      scheduledAt: '2026-10-01T02:00:00.000Z',
      status: 'planned',
    },
  };
}

async function harness(input: {
  posts?: BufferPost[];
  approved?: boolean;
  createPostOk?: boolean;
}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-buffer-idle-'));
  tempDirs.push(root);
  const discovery: BufferClientLike = {
    getAccount: async (): Promise<TransportResult<BufferAccount>> => ({
      ok: true,
      value: { id: 'account', organizations: [{ id: 'org-mmg', name: 'MMG' }] },
    }),
    getChannels: async () => ({ ok: true, value: [channel] }),
  };
  const connection = new MarketingTransportService({
    storePath: () => path.join(root, 'connection.json'),
    secretStorage: {
      isEncryptionAvailable: () => true,
      encryptString: (value) => Buffer.from(`enc:${value}`),
      decryptString: (value) => value.toString().replace(/^enc:/, ''),
    },
    client: discovery,
    now: () => new Date('2026-09-16T00:00:00.000Z'),
  });
  await connection.connect('secret');
  await connection.refreshDestinations();
  connection.mapDestination({
    destinationKey: 'linkedin-mmg',
    channel: 'linkedin',
    bufferChannelId: channel.id,
  });
  let listCalls = 0;
  let createCalls = 0;
  const client: BufferPublishingClientLike = {
    createPost: async () => {
      createCalls += 1;
      if (input.createPostOk) {
        return {
          ok: true,
          value: {
            id: 'remote-created',
            channelId: channel.id,
            channelService: 'linkedin',
            text: 'Grounded body.',
            status: 'scheduled',
          },
        };
      }
      return { ok: false, error: { code: 'validation_failed', message: 'not in this test', retryable: false } };
    },
    editPost: async () => ({ ok: false, error: { code: 'validation_failed', message: 'not in this test', retryable: false } }),
    deletePost: async () => ({ ok: false, error: { code: 'validation_failed', message: 'not in this test', retryable: false } }),
    getPost: async () => ({ ok: false, error: { code: 'not_found', message: 'not in this test', retryable: false } }),
    listPosts: async () => {
      listCalls += 1;
      return { ok: true, value: input.posts ?? [] };
    },
  };
  let now = Date.parse('2026-09-16T01:00:00.000Z');
  const detail = input.approved == null ? null : promotion(input.approved);
  const hitl = memoryHitlGate(() => new Date(now));
  if (input.approved) hitl.approve(detail!.record as unknown as PromotionRecord);
  const service = new MarketingPublishingService({
    publicationGate: hitl.gate,
    journalPath: () => path.join(root, 'journal.json'),
    client,
    connection,
    entities: {
      get: () => detail,
      save: () => ({ ok: false, code: 'stale_revision', message: 'unused', currentRevision: 'rev-1' }),
      query: () => (detail ? [{ id: detail.summary.id }] : []),
    },
    now: () => new Date(now),
  });
  return {
    service,
    listCalls: () => listCalls,
    createCalls: () => createCalls,
    advance(ms: number) {
      now += ms;
    },
    nowMs: () => now,
  };
}

describe('idle Buffer quota', () => {
  it('makes zero Buffer queue reads while no approved posts are waiting', async () => {
    const idle = await harness({});
    await idle.service.drainBufferQueue();
    for (let tick = 0; tick < 100; tick += 1) {
      idle.advance(30_000);
      await idle.service.drainBufferQueue();
    }
    idle.advance(30 * 24 * 60 * 60 * 1000);
    for (let tick = 0; tick < 100; tick += 1) {
      idle.advance(30_000);
      await idle.service.drainBufferQueue();
    }
    expect(idle.listCalls()).toBe(0);
  });

  it('keeps zero queue reads while the publishing executor ticks in tray mode', async () => {
    const idle = await harness({});
    const executor = new PublishingExecutor({
      lockPath: () => path.join(os.tmpdir(), `mmg-tray-${Date.now()}.lock`),
      drain: async () => {
        await idle.service.drainBufferQueue();
      },
      intervalMs: 30_000,
    });
    executor.start('ui');
    for (let tick = 0; tick < 50; tick += 1) {
      idle.advance(30_000);
      await executor.tick();
    }
    idle.advance(7 * 24 * 60 * 60 * 1000);
    await executor.tick();
    executor.stop();
    expect(idle.listCalls()).toBe(0);
  });

  it('reads once when approved work appears, then waits for a vacancy instead of polling every two minutes', async () => {
    const waiting = await harness({ approved: true });
    await waiting.service.drainBufferQueue();
    expect(waiting.listCalls()).toBe(1);
    waiting.advance(30 * 60 * 1000);
    await waiting.service.drainBufferQueue();
    expect(waiting.listCalls()).toBe(1);
  });

  it('rechecks a full queue near the earliest scheduled Buffer post', async () => {
    const earliestDue = '2026-09-16T03:00:00.000Z';
    const full = await harness({
      approved: true,
      posts: Array.from({ length: 10 }, (_, index) => ({
        id: `queued-${index}`,
        channelId: channel.id,
        channelService: 'linkedin' as const,
        text: `queued ${index}`,
        status: 'scheduled' as const,
        dueAt: index === 0 ? earliestDue : '2026-10-01T02:00:00.000Z',
      })),
    });
    await full.service.drainBufferQueue();
    expect(full.listCalls()).toBe(1);
    const checkAt =
      Date.parse(earliestDue) - BUFFER_VACANCY_SAFETY_MARGIN_MS - full.nowMs();
    full.advance(Math.max(0, checkAt - 1_000));
    await full.service.drainBufferQueue();
    expect(full.listCalls()).toBe(1);
    full.advance(2_000);
    await full.service.drainBufferQueue();
    expect(full.listCalls()).toBe(2);
  });

  it('does not repeat queue reads after a failed submit until the submit backoff elapses', async () => {
    const waiting = await harness({ approved: true, createPostOk: false });
    await waiting.service.drainBufferQueue();
    expect(waiting.listCalls()).toBe(1);
    expect(waiting.createCalls()).toBeGreaterThan(0);
    waiting.advance(5 * 60 * 1000);
    await waiting.service.drainBufferQueue();
    expect(waiting.listCalls()).toBe(1);
    waiting.advance(BUFFER_SUBMIT_FAILURE_BACKOFF_MS);
    await waiting.service.drainBufferQueue();
    expect(waiting.listCalls()).toBe(1);
    expect(waiting.createCalls()).toBeGreaterThan(1);
  });
});
