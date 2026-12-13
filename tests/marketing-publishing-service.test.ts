import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type {
  BufferAccount,
  BufferChannel,
  BufferPost,
  ExternalActionAuditInput,
  ExternalSideEffectAuthorization,
  RegisteredIntegration,
  TransportResult,
} from '@mmg/domain';
import type {
  EntityDetail,
  EntitySummary,
  SaveEntityResult,
} from '../apps/desktop/src/shared/contracts.js';
import type {
  BufferClientLike,
  BufferCreatePostInput,
  BufferEditPostInput,
  BufferPublishingClientLike,
} from '../apps/desktop/src/main/bufferClient.js';
import {
  MarketingTransportService,
} from '../apps/desktop/src/main/marketingTransportService.js';
import {
  MarketingPublishingService,
} from '../apps/desktop/src/main/marketingPublishingService.js';
import { memoryHitlGate } from './support/memoryHitlGate.js';
import type { PromotionRecord } from '@mmg/schemas';

const tempDirs: string[] = [];
const promotionId = 'MMG-PROMO-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
const campaignId = 'MMG-CAMP-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const channel: BufferChannel = {
  id: 'channel-linkedin',
  organizationId: 'org-mmg',
  name: 'mmg',
  displayName: 'MMG LinkedIn',
  service: 'linkedin',
  isQueuePaused: false,
  allowedActions: ['createPost', 'editPost', 'deletePost'],
};

class PublishingClient implements BufferPublishingClientLike {
  createResult: TransportResult<BufferPost> = {
    ok: true,
    value: {
      id: 'remote-post',
      channelId: channel.id,
      channelService: 'linkedin',
      text: 'Grounded body.\n\nRead more\n\nhttps://example.com',
      status: 'scheduled',
      dueAt: '2026-10-01T02:00:00.000Z',
    },
  };
  post: BufferPost = this.createResult.ok ? this.createResult.value : ({} as BufferPost);
  createCalls = 0;
  createInputs: BufferCreatePostInput[] = [];
  editInputs: BufferEditPostInput[] = [];
  throwOnCreate = false;

  async createPost(
    _apiKey: string,
    input: BufferCreatePostInput,
  ): Promise<TransportResult<BufferPost>> {
    this.createCalls += 1;
    this.createInputs.push(structuredClone(input));
    if (this.throwOnCreate) throw new Error('Authorization: Bearer raw-provider-secret');
    return this.createResult;
  }

  async editPost(
    _apiKey: string,
    input: BufferEditPostInput,
  ): Promise<TransportResult<BufferPost>> {
    this.editInputs.push(structuredClone(input));
    this.post = { ...this.post, id: input.id, text: input.text, dueAt: input.dueAt };
    return { ok: true, value: this.post };
  }

  async deletePost(
    _apiKey: string,
    remotePostId: string,
  ): Promise<TransportResult<{ id: string }>> {
    return { ok: true, value: { id: remotePostId } };
  }

  async getPost(): Promise<TransportResult<BufferPost>> {
    return { ok: true, value: this.post };
  }

  async listPosts(): Promise<TransportResult<BufferPost[]>> {
    return { ok: true, value: [] };
  }
}

function entityAdapter() {
  let detail: EntityDetail = {
    summary: {
      id: promotionId,
      entityType: 'promotion',
      title: 'Grounded post',
      path: 'ip/demo/assets/source/promotions/promotion.json',
      campaignId,
    } as EntitySummary,
    revision: 'rev-1',
    record: {
      $schema: 'mmg://schemas/promotion/1.0.0',
      schemaVersion: '1.0.0',
      id: promotionId,
      entityType: 'promotion',
      title: 'Grounded post',
      assetId: 'MMG-ASSET-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
      campaignId,
      channel: 'linkedin',
      destinationKey: 'linkedin-mmg',
      body: 'Grounded body.',
      callToAction: 'Read more',
      targetUrl: 'https://example.com',
      scheduledAt: '2026-10-01T02:00:00.000Z',
      status: 'planned',
      approvalState: 'approved',
    },
  };
  let failSave = false;
  return {
    get: (id: string) => (id === promotionId ? structuredClone(detail) : null),
    save: (input: {
      id: string;
      expectedRevision: string;
      record: Record<string, unknown>;
    }): SaveEntityResult => {
      if (failSave || input.expectedRevision !== detail.revision) {
        return {
          ok: false,
          code: 'stale_revision',
          message: 'stale',
          currentRevision: detail.revision,
        };
      }
      const record = { ...detail.record, ...input.record };
      if (record.deliveryError === null) delete record.deliveryError;
      detail = { ...detail, revision: `${detail.revision}-next`, record };
      return { ok: true, detail: structuredClone(detail) };
    },
    query: () => [{ id: promotionId, campaignId }],
    current: () => structuredClone(detail),
    edit: (patch: Record<string, unknown>) => {
      detail = {
        ...detail,
        revision: `${detail.revision}-edit`,
        record: { ...detail.record, ...patch },
      };
    },
    failNextSave: () => {
      failSave = true;
    },
  };
}

async function setup(integrations: RegisteredIntegration[] = []) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-publishing-'));
  tempDirs.push(root);
  const discoveryClient: BufferClientLike = {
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
    client: discoveryClient,
    now: () => new Date('2026-09-16T00:00:00.000Z'),
  });
  await connection.connect('secret');
  await connection.refreshDestinations();
  connection.mapDestination({
    destinationKey: 'linkedin-mmg',
    channel: 'linkedin',
    bufferChannelId: channel.id,
  });
  const client = new PublishingClient();
  const entities = entityAdapter();
  const audit: ExternalActionAuditInput[] = [];
  const now = () => new Date('2026-09-16T01:00:00.000Z');
  const hitl = memoryHitlGate(now);
  const service = new MarketingPublishingService({
    journalPath: () => path.join(root, 'journal.json'),
    client,
    connection,
    entities,
    now,
    integrations: () => integrations,
    auditExternalAction: (event) => audit.push(event),
    publicationGate: hitl.gate,
  });
  return { root, connection, client, entities, service, audit, hitl };
}

function integrationAuthorization(
  expectedRevision: string,
  integrationId: string,
): ExternalSideEffectAuthorization {
  return {
    actor: { kind: 'integration', integrationId },
    provider: 'buffer',
    permission: 'marketing_transport',
    sourcePromotionId: promotionId,
    expectedRevision,
    currentRevision: expectedRevision,
    destinationKey: 'linkedin-mmg',
    action: 'schedule',
  };
}

describe('durable explicit Buffer publishing', () => {
  it('journals before submission and saves confirmed remote references', async () => {
    const { service, entities, client, audit } = await setup();
    const before = entities.current();
    const result = await service.execute({
      promotionId,
      expectedRevision: before.revision,
      action: 'schedule',
    });
    expect(result.ok).toBe(true);
    expect(client.createCalls).toBe(1);
    expect(service.history(promotionId)[0]).toMatchObject({
      action: 'schedule',
      state: 'succeeded',
      remotePostId: 'remote-post',
    });
    expect(entities.current().record).toMatchObject({
      status: 'scheduled',
      transport: {
        provider: 'buffer',
        remotePostId: 'remote-post',
        remoteStatus: 'scheduled',
        outOfSync: false,
      },
    });
    expect(audit).toEqual([
      expect.objectContaining({
        provider: 'buffer',
        sourceRecordId: promotionId,
        sourceRevision: 'rev-1',
        destinationKey: 'linkedin-mmg',
        permission: 'marketing_transport',
        action: 'schedule',
        status: 'succeeded',
      }),
    ]);
  });

  it('freezes ambiguous submissions across service restart and never double-submits', async () => {
    const { root, service, entities, client, connection } = await setup();
    client.createResult = {
      ok: false,
      error: {
        code: 'indeterminate',
        message: 'Response lost; post may exist.',
        retryable: false,
        indeterminate: true,
      },
    };
    const before = entities.current();
    const first = await service.execute({
      promotionId,
      expectedRevision: before.revision,
      action: 'schedule',
    });
    expect(first).toMatchObject({
      ok: false,
      operation: { state: 'indeterminate' },
    });

    const restarted = new MarketingPublishingService({
      journalPath: () => path.join(root, 'journal.json'),
      client,
      connection,
      entities,
      now: () => new Date('2026-09-16T01:05:00.000Z'),
    });
    const retry = await restarted.execute({
      promotionId,
      expectedRevision: before.revision,
      action: 'schedule',
    });
    expect(retry).toMatchObject({ ok: false });
    expect(client.createCalls).toBe(1);
  });

  it('permits an explicit retry after a confirmed pre-submit provider failure', async () => {
    const { service, entities, client } = await setup();
    client.createResult = {
      ok: false,
      error: {
        code: 'network',
        message: 'Request was not submitted.',
        retryable: true,
      },
    };
    const before = entities.current();
    expect(
      await service.execute({
        promotionId,
        expectedRevision: before.revision,
        action: 'schedule',
      }),
    ).toMatchObject({
      ok: false,
      operation: { state: 'failed' },
    });
    client.createResult = {
      ok: true,
      value: client.post,
    };
    expect(
      await service.execute({
        promotionId,
        expectedRevision: before.revision,
        action: 'schedule',
      }),
    ).toMatchObject({ ok: true });
    expect(client.createCalls).toBe(2);
  });

  it('records rate limiting and pauses further Buffer actions', async () => {
    const { service, entities, client, connection } = await setup();
    client.createResult = {
      ok: false,
      error: {
        code: 'rate_limited',
        message: 'Rate limited.',
        retryable: true,
      },
      rateLimit: {
        retryAfterSeconds: 300,
        windows: [{ name: '100-in-15min', remaining: 0, resetSeconds: 300 }],
      },
    };
    const before = entities.current();
    expect(
      await service.execute({
        promotionId,
        expectedRevision: before.revision,
        action: 'schedule',
      }),
    ).toMatchObject({ ok: false, code: 'rate_limited' });
    const pausedUntil = Date.parse(connection.status().rateLimit?.pausedUntil ?? '');
    const pauseMs = pausedUntil - Date.parse('2026-09-16T00:00:00.000Z');
    expect(pauseMs).toBeGreaterThanOrEqual(300_000);
    expect(pauseMs).toBeLessThanOrEqual(305_000);
    expect(service.check(promotionId, 'schedule').issues.join(' ')).toMatch(/paused until/i);
  });

  it('marks canonical revision conflicts after remote success indeterminate', async () => {
    const { service, entities, audit } = await setup();
    entities.failNextSave();
    const result = await service.execute({
      promotionId,
      expectedRevision: entities.current().revision,
      action: 'schedule',
    });
    expect(result).toMatchObject({
      ok: false,
      code: 'indeterminate',
      operation: { state: 'indeterminate', remotePostId: 'remote-post' },
    });
    expect(audit[0]).toMatchObject({
      status: 'indeterminate',
      safeErrorSummary: 'Canonical state could not be saved after Buffer confirmed the action.',
    });
  });

  it('requires marketing_transport permission for integration actors', async () => {
    const integration: RegisteredIntegration = {
      id: 'integration-1',
      name: 'Limited integration',
      kind: 'flowise',
      enabled: true,
      permissions: ['return_proposal'],
      createdAt: '2026-09-16T00:00:00.000Z',
      updatedAt: '2026-09-16T00:00:00.000Z',
    };
    const { service, entities, client, hitl } = await setup([integration]);
    hitl.approve(entities.current().record as unknown as PromotionRecord);
    const revision = entities.current().revision;
    const result = await service.execute({
      promotionId,
      expectedRevision: revision,
      action: 'schedule',
      authorization: integrationAuthorization(revision, integration.id),
    });

    expect(result).toMatchObject({ ok: false, code: 'forbidden' });
    expect(client.createCalls).toBe(0);
  });

  it('never lets a background scheduler authorise itself from approvalState alone', async () => {
    const { service, entities, client, hitl } = await setup();
    const revision = entities.current().revision;
    expect(
      await service.execute({ promotionId, expectedRevision: revision, action: 'schedule', origin: 'automation' }),
    ).toMatchObject({ ok: false, code: 'authorization_failed' });
    expect(client.createCalls).toBe(0);

    hitl.approve(entities.current().record as unknown as PromotionRecord);
    expect(
      await service.execute({ promotionId, expectedRevision: revision, action: 'schedule', origin: 'automation' }),
    ).toMatchObject({ ok: true });
    expect(client.createCalls).toBe(1);
  });

  it('does not treat proposal approval as transport authorization', async () => {
    const { service, entities, client } = await setup();
    const revision = entities.current().revision;
    const authorization = {
      ...integrationAuthorization(revision, 'proposal-1'),
      actor: { kind: 'proposal', proposalId: 'approved-proposal' },
    } as unknown as ExternalSideEffectAuthorization;
    const result = await service.execute({
      promotionId,
      expectedRevision: revision,
      action: 'schedule',
      authorization,
    });

    expect(result).toMatchObject({ ok: false, code: 'forbidden' });
    expect(client.createCalls).toBe(0);
  });

  it('isolates thrown transport failures and audits no raw provider error', async () => {
    const { service, entities, client, audit } = await setup();
    client.throwOnCreate = true;
    const before = entities.current();
    const result = await service.execute({
      promotionId,
      expectedRevision: before.revision,
      action: 'schedule',
    });

    expect(result).toMatchObject({
      ok: false,
      code: 'indeterminate',
      operation: { state: 'indeterminate' },
    });
    expect(entities.current().record).toEqual(before.record);
    expect(JSON.stringify(audit)).not.toContain('raw-provider-secret');
    expect(audit[0]).toMatchObject({
      status: 'indeterminate',
      safeErrorSummary: 'Buffer request outcome is unknown.',
    });
  });

  it('requires an exact fingerprint confirmation for remote editorial updates', async () => {
    const { service, entities, hitl } = await setup();
    const scheduled = await service.execute({
      promotionId,
      expectedRevision: entities.current().revision,
      action: 'schedule',
    });
    expect(scheduled.ok).toBe(true);
    entities.edit({ body: 'Changed approved body.' });
    const current = entities.current();
    const preview = service.check(promotionId, 'update');
    expect(
      await service.execute({
        promotionId,
        expectedRevision: current.revision,
        action: 'update',
        confirmedFingerprint: preview.fingerprint,
      }),
    ).toMatchObject({ ok: false, code: 'authorization_failed' });
    hitl.approve(current.record as unknown as PromotionRecord);
    expect(preview.differences.some((difference) => difference.field === 'body')).toBe(true);
    expect(
      await service.execute({
        promotionId,
        expectedRevision: current.revision,
        action: 'update',
      }),
    ).toMatchObject({ ok: false, code: 'confirmation_required' });
    expect(
      await service.execute({
        promotionId,
        expectedRevision: current.revision,
        action: 'update',
        confirmedFingerprint: preview.fingerprint,
      }),
    ).toMatchObject({ ok: true });
  });

  it('sends AI provenance, edit scheduling mode, and explicit media clearing', async () => {
    const { service, entities, client, hitl } = await setup();
    entities.edit({
      provenance: { sourceKind: 'ai' },
      mediaLinks: [
        { id: 'hero', kind: 'url', value: 'https://example.com/hero.png' },
      ],
    });
    expect(
      await service.execute({
        promotionId,
        expectedRevision: entities.current().revision,
        action: 'schedule',
      }),
    ).toMatchObject({ ok: true });
    expect(client.createInputs[0]).toMatchObject({
      aiAssisted: true,
      mediaUrls: ['https://example.com/hero.png'],
    });

    entities.edit({ body: 'Updated body.', mediaLinks: [] });
    const current = entities.current();
    hitl.approve(current.record as unknown as PromotionRecord);
    const preview = service.check(promotionId, 'update');
    expect(
      await service.execute({
        promotionId,
        expectedRevision: current.revision,
        action: 'update',
        confirmedFingerprint: preview.fingerprint,
      }),
    ).toMatchObject({ ok: true });
    expect(client.editInputs[0]).toMatchObject({
      mode: 'customScheduled',
      dueAt: '2026-10-01T02:00:00.000Z',
      mediaUrls: [],
    });
  });

  it('reconciles remote delivery conflicts without overwriting canonical copy', async () => {
    const { service, entities, client } = await setup();
    await service.execute({
      promotionId,
      expectedRevision: entities.current().revision,
      action: 'schedule',
    });
    client.post = {
      ...client.post,
      text: 'Remote copy changed elsewhere.',
      status: 'sent',
      sentAt: '2026-09-16T02:00:00.000Z',
      externalLink: 'https://linkedin.example/post',
    };
    const result = await service.reconcile(promotionId);
    expect(result.ok).toBe(true);
    expect(result.message).toMatch(/differs/i);
    expect(entities.current().record.body).toBe('Grounded body.');
    expect(entities.current().record).toMatchObject({
      status: 'published',
      transport: { remoteStatus: 'sent', outOfSync: true },
    });
  });
});
