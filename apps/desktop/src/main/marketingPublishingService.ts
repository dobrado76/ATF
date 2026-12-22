import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { app } from 'electron';
import {
  authorizeExternalSideEffect,
  diffPromotionSnapshots,
  promotionContentFingerprint,
  promotionPublishSnapshot,
  directPublishRequest,
  manualConfirmPatch,
  manualPreparePatch,
  reconcileBufferPost,
  decideDirectReconcile,
  schedulingModeFor,
  publishingProviders,
  validateDirectTransport,
  validatePromotionTransport,
  type BufferPost,
  type ExternalActionAuditInput,
  type DirectRemoteLookup,
  type ExternalSideEffectAuthorization,
  type PromotionPublishSnapshot,
  type RegisteredIntegration,
} from '@mmg/domain';
import { assertChannelProviderAllowed } from '@mmg/domain/marketing/connectorAccess';
import { serializeCanonicalJson, type PromotionRecord } from '@mmg/schemas';
import type {
  EntityDetail,
  MarketingTransportActionDto,
  MarketingBufferStatusDto,
  MarketingTransportCheckDto,
  MarketingTransportOperationDto,
  MarketingTransportResultDto,
  SaveEntityResult,
} from '../shared/contracts.js';
import {
  type BufferPublishingClientLike,
} from './bufferClient.js';
import { createBufferClient } from './bufferClientFactory.js';
import { createBlueskyClient, createLinkedInClient, createMastodonClient, createInstagramClient, createThreadsClient } from './directProviderClients.js';
import { hitlService, type PromotionPublicationGate } from './hitlService.js';
import { localPublishQueue, publishingAccounts } from './publishingAccounts.js';
import {
  BUFFER_SUBMIT_FAILURE_BACKOFF_MS,
  scheduleNextBufferQueueCheck,
  selectBufferRefill,
  type BufferQueueCandidate,
  type BufferQueueMapping,
  type BufferRefillDecision,
} from '@mmg/domain/marketing/bufferRollingQueue';
import { bufferRequestGate } from './bufferRequestGate.js';
import { recordAutomationMeasures } from './automationMeasuresStore.js';
import { libraryService } from './libraryService.js';
import {
  marketingTransportService,
  type MarketingTransportService,
} from './marketingTransportService.js';
import {
  appendExternalActionAudit,
  listIntegrations,
} from './integrationsService.js';
import { refuseInDemo } from './demoIsolation.js';
import { renameSyncWithRetry } from '@mmg/domain';

type JournalOperation = MarketingTransportOperationDto & {
  submittedText?: string;
  publishSnapshot?: PromotionPublishSnapshot;
  remoteChannelId?: string;
  organizationId?: string;
};

type Journal = {
  storeVersion: 1;
  operations: JournalOperation[];
};

type PublishingEntities = {
  get(id: string): EntityDetail | null;
  save(input: {
    id: string;
    expectedRevision: string;
    record: Record<string, unknown>;
  }): SaveEntityResult;
  query(input: { entityType?: string; campaignId?: string }): Array<{
    id: string;
    campaignId?: string;
  }>;
};

export type MarketingPublishingServiceOptions = {
  journalPath: () => string;
  client: BufferPublishingClientLike;
  connection: MarketingTransportService;
  entities: PublishingEntities;
  now?: () => Date;
  integrations?: () => RegisteredIntegration[];
  auditExternalAction?: (input: ExternalActionAuditInput) => void;
  publicationGate?: PromotionPublicationGate;
};

export class MarketingPublishingService {
  private readonly publicationGate: PromotionPublicationGate;
  private readonly journalPath: () => string;
  private readonly client: BufferPublishingClientLike;
  private readonly connection: MarketingTransportService;
  private readonly entities: PublishingEntities;
  private readonly now: () => Date;
  private readonly integrations: () => RegisteredIntegration[];
  private readonly auditExternalAction?: (input: ExternalActionAuditInput) => void;
  private bufferQueue: BufferRefillDecision | null = null;
  private lastRemoteListAt: number | null = null;
  private lastCandidateSignature = '';
  private lastListedRemotes: BufferPost[] = [];
  private nextBufferQueueCheckAt: number | null = null;
  private nextBufferSubmitAttemptAt: number | null = null;

  constructor(options: MarketingPublishingServiceOptions) {
    this.journalPath = options.journalPath;
    this.client = options.client;
    this.connection = options.connection;
    this.entities = options.entities;
    this.now = options.now ?? (() => new Date());
    this.integrations = options.integrations ?? (() => []);
    this.auditExternalAction = options.auditExternalAction;
    this.publicationGate =
      options.publicationGate ?? ((record, request) => hitlService.assertPromotionPublish(record, request));
  }

  history(promotionId: string): MarketingTransportOperationDto[] {
    return this.loadJournal()
      .operations.filter((operation) => operation.promotionId === promotionId)
      .map((operation) => this.publicOperation(operation));
  }

  check(
    promotionId: string,
    action: MarketingTransportActionDto,
  ): MarketingTransportCheckDto {
    const detail = this.entities.get(promotionId);
    if (!detail || detail.summary.entityType !== 'promotion') {
      return {
        ok: false,
        issues: ['Promotion not found.'],
        fingerprint: '',
        differences: [],
        connection: this.connection.status(),
        providerId: 'buffer',
        capabilities: [...(publishingProviders.get('buffer')?.capabilities ?? [])],
        schedulingMode: 'provider',
      };
    }
    const promotion = detail.record as unknown as PromotionRecord;
    const providerId = this.providerId(promotion);
    if (providerId !== 'buffer') {
      const provider = publishingProviders.get(providerId);
      const validation = validateDirectTransport({
        promotion: { ...promotion, transport: { ...(promotion.transport ?? { provider: providerId }), provider: providerId } },
        action,
      });
      return {
        ok: validation.ok,
        issues: validation.issues,
        fingerprint: promotionContentFingerprint(promotion),
        differences: [],
        connection: this.connection.status(),
        providerId,
        capabilities: [...(provider?.capabilities ?? [])],
        schedulingMode: provider ? schedulingModeFor(provider) : 'provider',
      };
    }
    if (action === 'confirm') {
      return {
        ok: false,
        issues: ['Buffer does not support URL confirmation.'],
        fingerprint: '',
        differences: [],
        connection: this.connection.status(),
        providerId: 'buffer',
        capabilities: [...(publishingProviders.get('buffer')?.capabilities ?? [])],
        schedulingMode: 'provider',
      };
    }
    const access = this.connection.publishingAccess(promotion.destinationKey ?? '');
    const validation = validatePromotionTransport({
      promotion,
      command: action,
      ...(access.ok
        ? { mapping: access.mapping, remoteChannel: access.remoteChannel }
        : {}),
      now: this.now(),
    });
    const latest = this.latestSuccessfulMutation(promotionId);
    const differences =
      action === 'update' && latest?.publishSnapshot
        ? diffPromotionSnapshots(latest.publishSnapshot, promotion)
        : [];
    const issues = [...validation.issues];
    if (!access.ok) issues.push(access.message);
    if (action === 'update' && differences.length === 0) {
      issues.push('No publish-relevant changes were found.');
    }
    const active = this.activeOperation(promotionId);
    if (active) issues.push(`Operation ${active.id} is ${active.state}; reconcile it first.`);
    const bufferProvider = publishingProviders.get('buffer');
    return {
      ok: issues.length === 0,
      issues: [...new Set(issues)],
      fingerprint: validation.fingerprint,
      differences: differences.map((difference) => ({ ...difference })),
      connection: this.connection.status(),
      providerId: 'buffer',
      capabilities: [...(bufferProvider?.capabilities ?? [])],
      schedulingMode: 'provider',
    };
  }

  async drainLocalQueue(): Promise<void> {
    localPublishQueue.recoverStaleSubmissions();
    for (const job of localPublishQueue.due(this.now())) {
      localPublishQueue.mark(job.id, 'submitted');
      try {
        const result = await this.execute({
          promotionId: job.promotionId,
          expectedRevision: job.expectedRevision,
          action: 'publish_now',
          origin: 'automation',
        });
        const indeterminate = result.ok ? false : result.code === 'indeterminate' || result.code === 'network';
        localPublishQueue.mark(job.id, result.ok ? 'succeeded' : indeterminate ? 'indeterminate' : 'failed');
      } catch {
        localPublishQueue.mark(job.id, 'indeterminate');
      }
    }
  }

  lastBufferQueue(): BufferRefillDecision | null {
    return this.bufferQueue;
  }

  async drainBufferQueue(): Promise<BufferRefillDecision> {
    const status = this.connection.status();
    const empty: BufferRefillDecision = {
      submit: [],
      hold: [],
      occupancies: [],
      preferredSlots: { flex: [] },
    };
    if (!status.connected || status.rateLimit?.pausedUntil) {
      this.bufferQueue = empty;
      return empty;
    }
    const now = this.now();
    const nowMs = now.getTime();
    const candidates = this.bufferCandidates();
    const signature = this.candidateSignature(candidates);
    if (!signature) {
      this.nextBufferQueueCheckAt = null;
      this.nextBufferSubmitAttemptAt = null;
      return this.bufferQueue ?? empty;
    }
    const mappings = this.bufferQueueMappings(status.mappings);
    let decision = this.bufferQueue;
    if (this.shouldFetchBufferRemotes(signature, nowMs)) {
      if (!bufferRequestGate.allows('listPosts', nowMs)) {
        return decision ?? empty;
      }
      const remotes: BufferPost[] = [];
      const from = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
      const to = new Date(nowMs + 120 * 24 * 60 * 60 * 1000).toISOString();
      for (const mapping of status.mappings) {
        const access = this.connection.publishingAccess(mapping.destinationKey);
        if (!access.ok) continue;
        const listed = await this.client.listPosts(access.apiKey, {
          organizationId: mapping.organizationId,
          channelId: mapping.bufferChannelId,
          from,
          to,
        });
        if (listed.rateLimit) this.connection.recordRateLimit(listed.rateLimit);
        if (!listed.ok) continue;
        remotes.push(...listed.value);
      }
      this.lastRemoteListAt = nowMs;
      this.lastCandidateSignature = signature;
      this.lastListedRemotes = remotes;
      decision = selectBufferRefill({ mappings, remotes, candidates });
      this.bufferQueue = decision;
      this.nextBufferQueueCheckAt = scheduleNextBufferQueueCheck({
        decision,
        remotes,
        mappings,
        nowMs,
      });
    }
    decision ??= empty;
    const canSubmit =
      this.nextBufferSubmitAttemptAt == null || nowMs >= this.nextBufferSubmitAttemptAt;
    if (canSubmit && decision.submit.length > 0) {
      let scheduled = 0;
      let submitFailed = false;
      for (const item of decision.submit.slice(0, 5)) {
        const candidate = candidates.find((row) => row.promotionId === item.promotionId);
        if (!candidate) continue;
        const result = await this.execute({
          promotionId: item.promotionId,
          expectedRevision: candidate.revision,
          action: 'schedule',
          origin: 'automation',
        });
        if (result.ok) scheduled += 1;
        else submitFailed = true;
      }
      if (scheduled > 0) {
        this.nextBufferSubmitAttemptAt = null;
        recordAutomationMeasures({ postsScheduledAutomatically: scheduled });
      }
      if (submitFailed) {
        this.nextBufferSubmitAttemptAt = nowMs + BUFFER_SUBMIT_FAILURE_BACKOFF_MS;
      }
    }
    return decision;
  }

  private bufferCandidates(): Array<BufferQueueCandidate & { revision: string }> {
    return this.entities.query({ entityType: 'promotion' }).flatMap((row) => {
      const detail = this.entities.get(row.id);
      if (!detail || detail.summary.entityType !== 'promotion') return [];
      const promotion = detail.record as unknown as PromotionRecord;
      if (this.providerId(promotion) !== 'buffer') return [];
      return [{
        promotionId: promotion.id,
        destinationKey: promotion.destinationKey ?? '',
        scheduledAt: promotion.scheduledAt ?? '',
        fingerprint: promotionContentFingerprint(promotion),
        approved: promotion.approvalState === 'approved',
        remotePostId: promotion.transport?.remotePostId,
        text: promotion.body,
        revision: detail.revision,
      }];
    });
  }

  private candidateSignature(candidates: readonly BufferQueueCandidate[]): string {
    return candidates
      .filter((candidate) => candidate.approved && !candidate.remotePostId)
      .map((candidate) => `${candidate.promotionId}:${candidate.scheduledAt}`)
      .sort()
      .join('|');
  }

  private shouldFetchBufferRemotes(signature: string, nowMs: number): boolean {
    if (!signature) return false;
    if (signature !== this.lastCandidateSignature) return true;
    if (this.lastRemoteListAt == null) return true;
    return this.nextBufferQueueCheckAt != null && nowMs >= this.nextBufferQueueCheckAt;
  }

  private bufferQueueMappings(
    mappings: MarketingBufferStatusDto['mappings'],
  ): BufferQueueMapping[] {
    return mappings.map((mapping) => ({
      destinationKey: mapping.destinationKey,
      channelId: mapping.bufferChannelId,
      organizationId: mapping.organizationId,
      channel: mapping.channel,
      label: mapping.label,
      queuePaused: mapping.isQueuePaused,
    }));
  }

  private providerId(promotion: PromotionRecord): string {
    if (promotion.transport?.remotePostId && promotion.transport.provider) {
      return promotion.transport.provider;
    }
    return (
      this.connection.providerForDestination(promotion.destinationKey ?? '') ??
      promotion.transport?.provider ??
      'buffer'
    );
  }

  async execute(input: {
    promotionId: string;
    expectedRevision: string;
    action: MarketingTransportActionDto;
    confirmedFingerprint?: string;
    publishedUrl?: string;
    authorization?: ExternalSideEffectAuthorization;
    /** Background schedulers must say so; only a human click may backfill HITL. */
    origin?: 'human' | 'automation';
  }): Promise<MarketingTransportResultDto> {
    const detail = this.entities.get(input.promotionId);
    if (!detail || detail.summary.entityType !== 'promotion') {
      return { ok: false, code: 'not_found', message: 'Promotion not found.' };
    }
    if (detail.revision !== input.expectedRevision) {
      return {
        ok: false,
        code: 'stale_revision',
        message: 'Promotion changed. Reopen transport controls and review the latest version.',
      };
    }
    const check = this.check(input.promotionId, input.action);
    if (!check.ok) {
      return {
        ok: false,
        code: 'validation_failed',
        message: check.issues.join(' '),
      };
    }
    if (input.action === 'update' && input.confirmedFingerprint !== check.fingerprint) {
      return {
        ok: false,
        code: 'confirmation_required',
        message: 'Review and confirm the exact current differences before updating Buffer.',
      };
    }

    const promotion = detail.record as unknown as PromotionRecord;
    if (input.action === 'schedule' || input.action === 'publish_now' || input.action === 'update') {
      const scheduledAt = typeof promotion.scheduledAt === 'string' ? promotion.scheduledAt : undefined;
      const hitl = this.publicationGate(promotion, {
        requester:
          input.authorization?.actor?.kind === 'integration'
            ? 'integration'
            : input.origin === 'automation'
              ? 'automation'
              : 'human',
        deliveryAt: input.action === 'publish_now' ? this.now().toISOString() : scheduledAt,
      });
      if (!hitl.ok) {
        return { ok: false, code: 'authorization_failed', message: hitl.message };
      }
      const channelAccess = assertChannelProviderAllowed(String(promotion.channel ?? ''), check.providerId);
      if (!channelAccess.ok) {
        return { ok: false, code: 'validation_failed', message: channelAccess.message };
      }
    }
    const demo = refuseInDemo('publish', `${input.action} ${String(promotion.channel ?? '')} promotion ${input.promotionId}`);
    if (demo) return { ok: false, code: 'authorization_failed', message: demo };
    if (check.providerId !== 'buffer') {
      return this.executeDirect(input, promotion, detail.revision, check.providerId, check.schedulingMode);
    }
    if (input.action === 'confirm') {
      return { ok: false, code: 'validation_failed', message: 'Buffer does not support URL confirmation.' };
    }
    const access = this.connection.publishingAccess(promotion.destinationKey ?? '');
    if (!access.ok) return { ok: false, code: access.code, message: access.message };
    if (
      (input.action === 'schedule' || input.action === 'publish_now') &&
      promotion.transport?.remotePostId
    ) {
      return {
        ok: false,
        code: 'conflict',
        message: 'This Promotion already has a Buffer post. Use Update or Reconcile.',
      };
    }

    const validated = validatePromotionTransport({
      promotion,
      command: input.action,
      mapping: access.mapping,
      remoteChannel: access.remoteChannel,
      now: this.now(),
    });
    const authorization: ExternalSideEffectAuthorization =
      input.authorization ?? {
        actor: { kind: 'user' },
        provider: 'buffer',
        permission: 'marketing_transport',
        sourcePromotionId: detail.summary.id,
        expectedRevision: input.expectedRevision,
        currentRevision: detail.revision,
        destinationKey: promotion.destinationKey!,
        action: input.action,
      };
    if (
      authorization.provider !== 'buffer' ||
      authorization.permission !== 'marketing_transport' ||
      authorization.sourcePromotionId !== detail.summary.id ||
      authorization.expectedRevision !== input.expectedRevision ||
      authorization.currentRevision !== detail.revision ||
      authorization.destinationKey !== promotion.destinationKey ||
      authorization.action !== input.action
    ) {
      return {
        ok: false,
        code: 'authorization_failed',
        message: 'External action authorization does not match the current Promotion command.',
      };
    }
    const authorized = authorizeExternalSideEffect(this.integrations(), authorization);
    if (!authorized.ok) {
      return {
        ok: false,
        code: authorized.code,
        message: authorized.message,
      };
    }
    const operation = this.prepareOperation({
      detail,
      action: input.action,
      fingerprint: validated.fingerprint,
      submittedText: validated.text,
      publishSnapshot: promotionPublishSnapshot(promotion),
      destinationKey: promotion.destinationKey,
      remotePostId: promotion.transport?.remotePostId,
      remoteChannelId: access.remoteChannel.id,
      organizationId: access.mapping.organizationId,
      differences: check.differences,
    });
    if (!operation.ok) return operation.result;
    let journalOperation = operation.operation;
    journalOperation = this.updateOperation(journalOperation.id, {
      state: 'submitted',
      updatedAt: this.now().toISOString(),
    });

    const submit = () =>
      input.action === 'schedule' || input.action === 'publish_now'
        ? this.client.createPost(access.apiKey, {
            text: validated.text,
            channelId: access.remoteChannel.id,
            mode: input.action === 'schedule' ? 'customScheduled' : 'shareNow',
              aiAssisted: promotion.provenance?.sourceKind === 'ai',
            ...(input.action === 'schedule' && promotion.scheduledAt
              ? { dueAt: promotion.scheduledAt }
              : {}),
            ...(validated.mediaUrls.length ? { mediaUrls: validated.mediaUrls } : {}),
          })
        : input.action === 'update'
          ? this.client.editPost(access.apiKey, {
              id: promotion.transport!.remotePostId!,
              text: validated.text,
                ...(promotion.scheduledAt
                  ? { dueAt: promotion.scheduledAt, mode: 'customScheduled' as const }
                  : {}),
                ...(check.differences.some((difference) => difference.field === 'media')
                  ? { mediaUrls: validated.mediaUrls }
                  : {}),
            })
          : this.client.deletePost(
              access.apiKey,
              promotion.transport!.remotePostId!,
            );
    let result: Awaited<ReturnType<typeof submit>>;
    try {
      result = await submit();
    } catch {
      journalOperation = this.updateOperation(journalOperation.id, {
        state: 'indeterminate',
        updatedAt: this.now().toISOString(),
        error: {
          code: 'indeterminate',
          message: 'Buffer request failed unexpectedly; reconcile before retrying.',
        },
      });
      this.recordExternalActionAudit(
        authorization,
        journalOperation,
        'indeterminate',
        'Buffer request outcome is unknown.',
      );
      return {
        ok: false,
        code: 'indeterminate',
        message: journalOperation.error!.message,
        operation: this.publicOperation(journalOperation),
      };
    }
    this.connection.recordRateLimit(result.rateLimit);

    if (!result.ok) {
      const state = result.error.indeterminate ? 'indeterminate' : 'failed';
      journalOperation = this.updateOperation(journalOperation.id, {
        state,
        updatedAt: this.now().toISOString(),
        error: { code: result.error.code, message: result.error.message },
      });
      this.recordExternalActionAudit(
        authorization,
        journalOperation,
        state,
        `Buffer action failed (${result.error.code}).`,
      );
      const candidates =
        state === 'indeterminate'
          ? await this.findIndeterminateCandidates(journalOperation, access.apiKey)
          : [];
      return {
        ok: false,
        code: result.error.code,
        message: result.error.message,
        operation: this.publicOperation(journalOperation),
        ...(candidates.length ? { candidates } : {}),
      };
    }

    const saved =
      input.action === 'cancel'
        ? this.entities.save({
            id: detail.summary.id,
            expectedRevision: detail.revision,
            record: {
              status: 'cancelled',
              transport: {
                ...(promotion.transport ?? { provider: 'buffer' }),
                provider: 'buffer',
                remoteStatus: 'unknown',
                outOfSync: false,
                lastSyncedAt: this.now().toISOString(),
              },
              deliveryError: null,
            },
          })
        : this.saveConfirmedPost(detail, promotion, result.value as BufferPost, validated.fingerprint);
    if (!saved.ok) {
      journalOperation = this.updateOperation(journalOperation.id, {
        state: 'indeterminate',
        updatedAt: this.now().toISOString(),
        remotePostId:
          input.action === 'cancel'
            ? promotion.transport?.remotePostId
            : (result.value as BufferPost).id,
        error: {
          code: saved.code,
          message:
            'Buffer confirmed the action, but canonical state changed before it could be saved.',
        },
      });
      this.recordExternalActionAudit(
        authorization,
        journalOperation,
        'indeterminate',
        'Canonical state could not be saved after Buffer confirmed the action.',
      );
      return {
        ok: false,
        code: 'indeterminate',
        message: journalOperation.error!.message,
        operation: this.publicOperation(journalOperation),
      };
    }
    journalOperation = this.updateOperation(journalOperation.id, {
      state: 'succeeded',
      updatedAt: this.now().toISOString(),
      remotePostId:
        input.action === 'cancel'
          ? promotion.transport?.remotePostId
          : (result.value as BufferPost).id,
    });
    this.recordExternalActionAudit(authorization, journalOperation, 'succeeded');
    return {
      ok: true,
      message:
        input.action === 'cancel'
          ? 'Buffer post cancelled.'
          : input.action === 'update'
            ? 'Buffer post updated.'
            : input.action === 'schedule'
              ? 'Promotion scheduled through Buffer.'
              : 'Promotion sent to Buffer for immediate publishing.',
      operation: this.publicOperation(journalOperation),
      detail: saved.detail,
    };
  }

  async reconcile(promotionId: string): Promise<MarketingTransportResultDto> {
    const detail = this.entities.get(promotionId);
    if (!detail || detail.summary.entityType !== 'promotion') {
      return { ok: false, code: 'not_found', message: 'Promotion not found.' };
    }
    const promotion = detail.record as unknown as PromotionRecord;
    const providerId = this.providerId(promotion);
    if (providerId !== 'buffer') {
      return this.reconcileDirect(detail, promotion, providerId);
    }
    const access = this.connection.publishingAccess(promotion.destinationKey ?? '');
    if (!access.ok) return { ok: false, code: access.code, message: access.message };
    const remotePostId = promotion.transport?.remotePostId;
    if (!remotePostId) {
      const active = this.activeOperation(promotionId);
      if (active?.state === 'indeterminate') {
        const candidates = await this.findIndeterminateCandidates(active, access.apiKey);
        return {
          ok: false,
          code: 'candidate_selection_required',
          message:
            candidates.length === 1
              ? 'One possible Buffer post was found. Confirm it explicitly.'
              : `${candidates.length} possible Buffer posts found; select the correct one.`,
          operation: this.publicOperation(active),
          candidates,
        };
      }
      return { ok: false, code: 'not_found', message: 'No Buffer post reference exists.' };
    }
    const remote = await this.client.getPost(access.apiKey, remotePostId);
    this.connection.recordRateLimit(remote.rateLimit);
    if (!remote.ok) return { ok: false, code: remote.error.code, message: remote.error.message };
    return this.applyReconciliation(detail, promotion, remote.value);
  }

  async reconcileCampaign(campaignId: string): Promise<{
    ok: boolean;
    checked: number;
    updated: number;
    failures: string[];
  }> {
    const staleBefore = this.now().getTime() - 15 * 60 * 1000;
    const ids = this.entities
      .query({ entityType: 'promotion', campaignId })
      .filter((candidate) => candidate.campaignId === campaignId)
      .map((candidate) => candidate.id)
      .filter((id) => {
        const detail = this.entities.get(id);
        const transport =
          detail?.record.transport &&
          typeof detail.record.transport === 'object' &&
          !Array.isArray(detail.record.transport)
            ? (detail.record.transport as Record<string, unknown>)
            : null;
        if (!transport || typeof transport.remotePostId !== 'string') return false;
        const lastSynced = Date.parse(String(transport.lastSyncedAt ?? ''));
        return !Number.isFinite(lastSynced) || lastSynced < staleBefore;
      })
      .slice(0, 20);
    let updated = 0;
    const failures: string[] = [];
    for (const id of ids) {
      const result = await this.reconcile(id);
      if (result.ok) updated += 1;
      else failures.push(`${id}: ${result.message}`);
    }
    return { ok: failures.length === 0, checked: ids.length, updated, failures };
  }

  async resolveCandidate(
    operationId: string,
    remotePostId: string,
  ): Promise<MarketingTransportResultDto> {
    const operation = this.loadJournal().operations.find(
      (candidate) => candidate.id === operationId,
    );
    if (!operation || operation.state !== 'indeterminate') {
      return { ok: false, code: 'not_found', message: 'Indeterminate operation not found.' };
    }
    const detail = this.entities.get(operation.promotionId);
    if (!detail || detail.summary.entityType !== 'promotion') {
      return { ok: false, code: 'not_found', message: 'Promotion not found.' };
    }
    const promotion = detail.record as unknown as PromotionRecord;
    const access = this.connection.publishingAccess(operation.destinationKey ?? '');
    if (!access.ok) return { ok: false, code: access.code, message: access.message };
    const remote = await this.client.getPost(access.apiKey, remotePostId);
    if (!remote.ok) return { ok: false, code: remote.error.code, message: remote.error.message };
    if (
      remote.value.channelId !== operation.remoteChannelId ||
      remote.value.text !== operation.submittedText
    ) {
      return {
        ok: false,
        code: 'conflict',
        message: 'Selected Buffer post does not match the submitted destination and copy.',
      };
    }
    const result = this.applyReconciliation(detail, promotion, remote.value, operation);
    return result;
  }

  private applyReconciliation(
    detail: EntityDetail,
    promotion: PromotionRecord,
    post: BufferPost,
    indeterminate?: JournalOperation,
  ): MarketingTransportResultDto {
    const expected =
      indeterminate?.submittedText ??
      this.latestSuccessfulMutation(detail.summary.id)?.submittedText;
    const reconciled = reconcileBufferPost({
      promotion,
      post,
      expectedText: expected,
      now: this.now(),
    });
    const saved = this.entities.save({
      id: detail.summary.id,
      expectedRevision: detail.revision,
      record: reconciled.patch,
    });
    if (!saved.ok) {
      return { ok: false, code: saved.code, message: saved.message };
    }
    if (indeterminate) {
      this.updateOperation(indeterminate.id, {
        state: 'succeeded',
        updatedAt: this.now().toISOString(),
        remotePostId: post.id,
        error: undefined,
      });
    }
    const message = reconciled.remoteEditorialConflict
      ? 'Delivery state reconciled; remote editorial copy differs and was not imported.'
      : 'Buffer delivery state reconciled.';
    return { ok: true, message, detail: saved.detail };
  }

  private saveConfirmedPost(
    detail: EntityDetail,
    promotion: PromotionRecord,
    post: BufferPost,
    fingerprint: string,
  ): SaveEntityResult {
    return this.entities.save({
      id: detail.summary.id,
      expectedRevision: detail.revision,
      record: {
        status:
          post.status === 'sent'
            ? 'published'
            : post.status === 'error'
              ? 'failed'
              : 'scheduled',
        transport: {
          provider: 'buffer',
          remotePostId: post.id,
          remoteChannelId: post.channelId,
          remoteStatus: post.status,
          synchronisedFingerprint: fingerprint,
          outOfSync: false,
          ...(post.dueAt ? { remoteDueAt: post.dueAt } : {}),
          ...(post.sentAt ? { remoteSentAt: post.sentAt } : {}),
          lastSyncedAt: this.now().toISOString(),
        },
        ...(post.sentAt ? { publishedAt: post.sentAt } : {}),
        ...(post.externalLink ? { url: post.externalLink } : {}),
        deliveryError: post.error
          ? {
              message: post.error.message,
              occurredAt: this.now().toISOString(),
              ...(post.error.supportUrl ? { supportUrl: post.error.supportUrl } : {}),
            }
          : null,
      },
    });
  }

  private prepareOperation(input: {
    detail: EntityDetail;
    action: MarketingTransportActionDto;
    fingerprint: string;
    submittedText: string;
    publishSnapshot: PromotionPublishSnapshot;
    destinationKey?: string;
    remotePostId?: string;
    remoteChannelId: string;
    organizationId: string;
    differences: Array<{ field: string; before: unknown; after: unknown }>;
  }):
    | { ok: true; operation: JournalOperation }
    | { ok: false; result: MarketingTransportResultDto } {
    const active = this.activeOperation(input.detail.summary.id);
    if (active) {
      return {
        ok: false,
        result: {
          ok: false,
          code: 'operation_active',
          message: `Operation ${active.id} is ${active.state}; reconcile it before retrying.`,
          operation: this.publicOperation(active),
        },
      };
    }
    const stamp = this.now().toISOString();
    const operation: JournalOperation = {
      id: `buffer-${randomUUID()}`,
      promotionId: input.detail.summary.id,
      expectedRevision: input.detail.revision,
      action: input.action,
      state: 'prepared',
      createdAt: stamp,
      updatedAt: stamp,
      fingerprint: input.fingerprint,
      submittedText: input.submittedText,
      publishSnapshot: input.publishSnapshot,
      ...(input.destinationKey ? { destinationKey: input.destinationKey } : {}),
      ...(input.remotePostId ? { remotePostId: input.remotePostId } : {}),
      remoteChannelId: input.remoteChannelId,
      organizationId: input.organizationId,
      ...(input.differences.length ? { differences: input.differences } : {}),
    };
    const journal = this.loadJournal();
    journal.operations.unshift(operation);
    this.saveJournal(journal);
    return { ok: true, operation };
  }

  private async findIndeterminateCandidates(
    operation: JournalOperation,
    apiKey: string,
  ): Promise<Array<{ id: string; dueAt?: string; status: string }>> {
    if (!operation.organizationId || !operation.remoteChannelId) return [];
    const centre = Date.parse(
      operation.publishSnapshot?.scheduledAt ?? operation.createdAt,
    );
    const from = new Date(centre - 60 * 60 * 1000).toISOString();
    const to = new Date(centre + 60 * 60 * 1000).toISOString();
    const result = await this.client.listPosts(apiKey, {
      organizationId: operation.organizationId,
      channelId: operation.remoteChannelId,
      from,
      to,
    });
    if (!result.ok) return [];
    return result.value
      .filter(
        (post) =>
          post.channelId === operation.remoteChannelId &&
          post.text === operation.submittedText,
      )
      .map((post) => ({
        id: post.id,
        ...(post.dueAt ? { dueAt: post.dueAt } : {}),
        status: post.status,
      }));
  }

  private latestSuccessfulMutation(promotionId: string): JournalOperation | undefined {
    return this.loadJournal().operations.find(
      (operation) =>
        operation.promotionId === promotionId &&
        operation.state === 'succeeded' &&
        operation.action !== 'reconcile',
    );
  }

  private activeOperation(promotionId: string): JournalOperation | undefined {
    return this.loadJournal().operations.find(
      (operation) =>
        operation.promotionId === promotionId &&
        (operation.state === 'prepared' ||
          operation.state === 'submitted' ||
          operation.state === 'indeterminate'),
    );
  }

  private publicOperation(operation: JournalOperation): MarketingTransportOperationDto {
    const {
      submittedText: _submittedText,
      publishSnapshot: _publishSnapshot,
      remoteChannelId: _remoteChannelId,
      organizationId: _organizationId,
      ...publicOperation
    } = operation;
    return publicOperation;
  }

  private async executeDirect(
    input: {
      promotionId: string;
      expectedRevision: string;
      action: MarketingTransportActionDto;
      publishedUrl?: string;
    },
    promotion: PromotionRecord,
    revision: string,
    providerId: string,
    schedulingMode: 'provider' | 'local' | 'manual',
  ): Promise<MarketingTransportResultDto> {
    const now = this.now().toISOString();
    const savePatch = (patch: Record<string, unknown>, message: string): MarketingTransportResultDto => {
      const saved = this.entities.save({
        id: promotion.id,
        expectedRevision: revision,
        record: { ...(promotion as unknown as Record<string, unknown>), ...patch },
      });
      if (!saved.ok) return { ok: false, code: saved.code, message: saved.message ?? 'Promotion was not saved.' };
      const journal = this.loadJournal();
      journal.operations.unshift({
        id: `${providerId}-${randomUUID()}`,
        promotionId: promotion.id,
        expectedRevision: revision,
        action: input.action,
        state: 'succeeded',
        createdAt: now,
        updatedAt: now,
        fingerprint: promotionContentFingerprint(promotion),
        ...(promotion.destinationKey ? { destinationKey: promotion.destinationKey } : {}),
      });
      this.saveJournal(journal);
      return { ok: true, message, detail: saved.detail };
    };
    if (providerId === 'manual') {
      if (input.action === 'confirm') {
        const confirmed = manualConfirmPatch({ promotion, url: input.publishedUrl ?? '', now });
        if (!confirmed.ok) return { ok: false, code: 'validation_failed', message: confirmed.message };
        return savePatch(confirmed.patch, 'Manual publication recorded.');
      }
      return savePatch(manualPreparePatch(now), 'Manual publication is waiting for the published URL. Opening the site does not mark it published.');
    }
    const shaped = { ...promotion, transport: { ...(promotion.transport ?? { provider: providerId }), provider: providerId } };
    const request = directPublishRequest(shaped);
    if (!request.ok) return { ok: false, code: 'validation_failed', message: request.issues.join(' ') };
    if (input.action === 'schedule' && schedulingMode === 'local') {
      const job = localPublishQueue.enqueue({
        id: randomUUID(),
        promotionId: promotion.id,
        expectedRevision: revision,
        destinationKey: promotion.destinationKey ?? '',
        providerId,
        fingerprint: promotionContentFingerprint(promotion),
        dueAt: promotion.scheduledAt ?? now,
      });
      return savePatch(
        {
          status: 'scheduled',
          transport: {
            ...(promotion.transport ?? {}),
            provider: providerId,
            schedulingMode: 'local',
            remoteStatus: 'scheduled',
            synchronisedFingerprint: job.fingerprint,
            lastSyncedAt: now,
          },
        },
        'Scheduled locally. The MCC process refills and publishes while it is running, including when the window is closed.',
      );
    }
    const secret = publishingAccounts.readSecret(promotion.destinationKey ?? '');
    if (!secret) return { ok: false, code: 'not_connected', message: 'Connect this destination in Settings before publishing.' };
    if (providerId === 'bluesky') {
      if (!secret.identifier || !secret.appPassword) {
        return { ok: false, code: 'invalid_credentials', message: 'Bluesky needs an identifier and app password.' };
      }
      const result = await createBlueskyClient().publish({
        identifier: secret.identifier,
        appPassword: secret.appPassword,
        request: request.request,
        title: promotion.title,
        createdAt: now,
      });
      if (!result.ok) return { ok: false, code: result.code, message: result.message };
      return savePatch({
        status: 'published',
        url: result.value.uri,
        publishedAt: now,
        transport: { provider: 'bluesky', schedulingMode: 'local', remotePostId: result.value.uri, remoteStatus: 'sent', lastSyncedAt: now },
      }, 'Published to Bluesky.');
    }
    if (providerId === 'mastodon') {
      if (!secret.instanceUrl || !secret.accessToken) {
        return { ok: false, code: 'invalid_credentials', message: 'Mastodon needs an instance URL and access token.' };
      }
      const result = await createMastodonClient().publish({
        instanceUrl: secret.instanceUrl,
        accessToken: secret.accessToken,
        request: request.request,
        idempotencyKey: `mcc-${promotion.id}-${promotionContentFingerprint(promotion).slice('sha256:'.length, 'sha256:'.length + 24)}`,
      });
      if (!result.ok) return { ok: false, code: result.code, message: result.message };
      return savePatch({
        status: 'published',
        url: result.value.url,
        publishedAt: now,
        transport: { provider: 'mastodon', schedulingMode: 'local', remotePostId: result.value.id, remoteStatus: 'sent', lastSyncedAt: now },
      }, 'Published to Mastodon.');
    }
    if (providerId === 'linkedin') {
      if (!secret.accessToken || !secret.authorUrn) {
        return { ok: false, code: 'invalid_credentials', message: 'LinkedIn needs a member token and person URN. Organization pages are not authorized.' };
      }
      const result = await createLinkedInClient().publish({
        accessToken: secret.accessToken,
        authorUrn: secret.authorUrn,
        request: request.request,
      });
      if (!result.ok) return { ok: false, code: result.code, message: result.message };
      return savePatch({
        status: 'published',
        publishedAt: now,
        transport: { provider: 'linkedin', schedulingMode: 'local', remotePostId: result.value.id, remoteStatus: 'sent', lastSyncedAt: now },
      }, 'Published to LinkedIn. Live organization posting is not authorized.');
    }
    if (providerId === 'threads') {
      if (!secret.accessToken || !secret.identifier) {
        return { ok: false, code: 'invalid_credentials', message: 'Threads needs a user id and access token.' };
      }
      const result = await createThreadsClient().publish({
        accessToken: secret.accessToken,
        userId: secret.identifier,
        request: request.request,
      });
      if (!result.ok) return { ok: false, code: result.code, message: result.message };
      return savePatch({
        status: 'published',
        publishedAt: now,
        transport: { provider: 'threads', schedulingMode: 'local', remotePostId: result.value.id, remoteStatus: 'sent', lastSyncedAt: now },
      }, 'Published to Threads. Live accounts are not verified in this build.');
    }
    if (providerId === 'instagram') {
      if (!secret.accessToken || !secret.identifier) {
        return { ok: false, code: 'invalid_credentials', message: 'Instagram needs a professional account id and access token.' };
      }
      const result = await createInstagramClient().publish({
        accessToken: secret.accessToken,
        userId: secret.identifier,
        request: request.request,
      });
      if (!result.ok) return { ok: false, code: result.code, message: result.message };
      return savePatch({
        status: 'published',
        publishedAt: now,
        transport: { provider: 'instagram', schedulingMode: 'local', remotePostId: result.value.id, remoteStatus: 'sent', lastSyncedAt: now },
      }, 'Published to Instagram. Live accounts are not verified in this build.');
    }
    if (providerId === 'x') {
      return { ok: false, code: 'validation_failed', message: 'X posting stays disabled until a paid API plan is explicitly authorized.' };
    }
    return { ok: false, code: 'provider_error', message: `No publisher is registered for ${providerId}.` };
  }

  private async reconcileDirect(
    detail: EntityDetail,
    promotion: PromotionRecord,
    providerId: string,
  ): Promise<MarketingTransportResultDto> {
    const secret = publishingAccounts.readSecret(promotion.destinationKey ?? '');
    if (!secret) {
      return { ok: false, code: 'not_connected', message: 'Connect this destination in Settings before reconciling.' };
    }
    const remotePostId = promotion.transport?.remotePostId;
    const submittedText =
      this.latestSuccessfulMutation(detail.summary.id)?.submittedText ?? promotion.body ?? '';
    const lookup = remotePostId
      ? await this.lookupDirect(providerId, secret, { remotePostId })
      : await this.lookupDirect(providerId, secret, { text: submittedText });
    const decision = decideDirectReconcile({
      ...(remotePostId ? { remotePostId } : {}),
      lookup,
    });
    const active = this.activeOperation(detail.summary.id);
    if (decision.outcome === 'indeterminate') {
      return {
        ok: false,
        code: decision.candidates.length > 0 ? 'candidate_selection_required' : 'indeterminate',
        message: decision.message,
        ...(active ? { operation: this.publicOperation(active) } : {}),
        candidates: decision.candidates.map((candidate) => ({
          id: candidate.remotePostId,
          status: candidate.remoteStatus ?? 'unknown',
        })),
      };
    }
    const now = this.now().toISOString();
    if (decision.outcome === 'confirmed_failed') {
      const saved = this.entities.save({
        id: detail.summary.id,
        expectedRevision: detail.revision,
        record: {
          status: 'failed',
          deliveryError: { message: decision.message, occurredAt: now },
          transport: {
            ...(promotion.transport ?? { provider: providerId }),
            provider: providerId,
            remoteStatus: 'error',
            lastSyncedAt: now,
            ...(decision.remotePostId ? { remotePostId: decision.remotePostId } : {}),
          },
        },
      });
      if (!saved.ok) return { ok: false, code: saved.code, message: saved.message ?? 'Promotion was not saved.' };
      if (active?.state === 'indeterminate') {
        this.updateOperation(active.id, { state: 'failed', updatedAt: now, error: { code: 'provider_validation', message: decision.message } });
      }
      return { ok: true, message: `Remote publication confirmed missing. ${decision.message}`, detail: saved.detail };
    }
    const saved = this.entities.save({
      id: detail.summary.id,
      expectedRevision: detail.revision,
      record: {
        status: 'published',
        ...(decision.url ? { url: decision.url } : {}),
        publishedAt: promotion.publishedAt ?? now,
        transport: {
          ...(promotion.transport ?? { provider: providerId }),
          provider: providerId,
          remotePostId: decision.remotePostId,
          remoteStatus: decision.remoteStatus,
          lastSyncedAt: now,
          outOfSync: false,
        },
      },
    });
    if (!saved.ok) return { ok: false, code: saved.code, message: saved.message ?? 'Promotion was not saved.' };
    if (active?.state === 'indeterminate') {
      this.updateOperation(active.id, { state: 'succeeded', updatedAt: now, remotePostId: decision.remotePostId, error: undefined });
    }
    return { ok: true, message: `${providerId} publication confirmed remotely.`, detail: saved.detail };
  }

  private async lookupDirect(
    providerId: string,
    secret: { identifier?: string; appPassword?: string; instanceUrl?: string; accessToken?: string; authorUrn?: string },
    query: { remotePostId?: string; text?: string },
  ): Promise<DirectRemoteLookup> {
    if (providerId === 'bluesky') {
      if (!secret.identifier || !secret.appPassword) {
        return { kind: 'unauthorized', message: 'Bluesky needs an identifier and app password.' };
      }
      const client = createBlueskyClient();
      return query.remotePostId
        ? client.getPost({ identifier: secret.identifier, appPassword: secret.appPassword, uri: query.remotePostId })
        : client.searchRecent({ identifier: secret.identifier, appPassword: secret.appPassword, text: query.text ?? '' });
    }
    if (providerId === 'mastodon') {
      if (!secret.instanceUrl || !secret.accessToken) {
        return { kind: 'unauthorized', message: 'Mastodon needs an instance URL and access token.' };
      }
      const client = createMastodonClient();
      return query.remotePostId
        ? client.getPost({ instanceUrl: secret.instanceUrl, accessToken: secret.accessToken, id: query.remotePostId })
        : client.searchRecent({ instanceUrl: secret.instanceUrl, accessToken: secret.accessToken, text: query.text ?? '' });
    }
    if (providerId === 'linkedin') {
      if (!secret.accessToken) {
        return { kind: 'unauthorized', message: 'LinkedIn needs a member token.' };
      }
      const client = createLinkedInClient();
      return query.remotePostId
        ? client.getPost({ accessToken: secret.accessToken, id: query.remotePostId })
        : client.searchRecent();
    }
    if (providerId === 'threads') {
      if (!secret.accessToken || !secret.identifier) {
        return { kind: 'unauthorized', message: 'Threads needs a user id and access token.' };
      }
      const client = createThreadsClient();
      return query.remotePostId
        ? client.getPost({ accessToken: secret.accessToken, id: query.remotePostId })
        : client.searchRecent({ accessToken: secret.accessToken, userId: secret.identifier, text: query.text ?? '' });
    }
    if (providerId === 'instagram') {
      if (!secret.accessToken || !secret.identifier) {
        return { kind: 'unauthorized', message: 'Instagram needs a professional account id and access token.' };
      }
      const client = createInstagramClient();
      return query.remotePostId
        ? client.getPost({ accessToken: secret.accessToken, id: query.remotePostId })
        : client.searchRecent({ accessToken: secret.accessToken, userId: secret.identifier, text: query.text ?? '' });
    }
    return { kind: 'empty', message: `${providerId} has no reconcile lookup.` };
  }

  private loadJournal(): Journal {
    const file = this.journalPath();
    if (!fs.existsSync(file)) return { storeVersion: 1, operations: [] };
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Journal;
      return parsed.storeVersion === 1 && Array.isArray(parsed.operations)
        ? parsed
        : { storeVersion: 1, operations: [] };
    } catch {
      return { storeVersion: 1, operations: [] };
    }
  }

  private saveJournal(journal: Journal): void {
    const file = this.journalPath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(
      temp,
      serializeCanonicalJson({
        storeVersion: 1,
        operations: journal.operations.slice(0, 500),
      }),
      'utf8',
    );
    renameSyncWithRetry(temp, file);
  }

  private updateOperation(
    id: string,
    patch: Partial<JournalOperation>,
  ): JournalOperation {
    const journal = this.loadJournal();
    const index = journal.operations.findIndex((operation) => operation.id === id);
    if (index < 0) throw new Error(`Transport operation not found: ${id}`);
    journal.operations[index] = { ...journal.operations[index]!, ...patch };
    this.saveJournal(journal);
    return journal.operations[index]!;
  }

  private recordExternalActionAudit(
    authorization: ExternalSideEffectAuthorization,
    operation: JournalOperation,
    status: ExternalActionAuditInput['status'],
    safeErrorSummary?: string,
  ): void {
    if (!this.auditExternalAction) return;
    try {
      this.auditExternalAction({
        ...(authorization.actor.kind === 'integration'
          ? { integrationId: authorization.actor.integrationId }
          : {}),
        provider: authorization.provider,
        operationId: operation.id,
        sourceRecordId: authorization.sourcePromotionId,
        sourceRevision: authorization.currentRevision,
        destinationKey: authorization.destinationKey,
        permission: authorization.permission,
        action: authorization.action,
        status,
        ...(safeErrorSummary ? { safeErrorSummary } : {}),
      });
    } catch {
      // Audit persistence cannot turn a terminal transport outcome into a retry.
    }
  }
}

export const marketingPublishingService = new MarketingPublishingService({
  journalPath: () =>
    path.join(app.getPath('userData'), 'marketing-transport-operations.v1.json'),
  client: createBufferClient(),
  connection: marketingTransportService,
  entities: libraryService,
  integrations: () => listIntegrations() as RegisteredIntegration[],
  auditExternalAction: appendExternalActionAudit,
});
