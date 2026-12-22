import fs from 'node:fs';
import path from 'node:path';
import { app, safeStorage } from 'electron';
import {
  isBufferDestinationCompatible,
  isDestinationKey,
  mapBufferServiceToMarketingChannel,
  type BufferChannel,
  type BufferDestinationMapping,
  type BufferOrganization,
  type BufferRateLimit,
  type TransportResult,
} from '@mmg/domain';
import { resolveMarketingChannel, serializeCanonicalJson } from '@mmg/schemas';
import type {
  BufferDestinationMapInput,
  MarketingBufferResultDto,
  MarketingBufferStatusDto,
} from '../shared/contracts.js';
import {
  type BufferClientLike,
} from './bufferClient.js';
import { createBufferClient } from './bufferClientFactory.js';
import { BUFFER_CHANNEL_CACHE_MS, bufferRequestGate } from './bufferRequestGate.js';
import { renameSyncWithRetry } from '@mmg/domain';

const STORE_VERSION = 1;
const MAX_RATE_LIMIT_JITTER_MS = 5_000;

function deterministicRateLimitJitterMs(seed: string): number {
  let hash = 0;
  for (const character of seed) {
    hash = (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0;
  }
  return hash % (MAX_RATE_LIMIT_JITTER_MS + 1);
}

type StoredMapping = {
  destinationKey: string;
  channel: string;
  bufferChannelId: string;
  organizationId: string;
  label: string;
  mappedAt: string;
};

export type PublishingRoute = {
  destinationKey: string;
  channel: string;
  providerId: string;
  label: string;
  accountRef?: string;
};

type BufferStore = {
  storeVersion: 1;
  routes?: PublishingRoute[];
  connection?: {
    apiKeyEnc: string;
    accountId: string;
    organizations: BufferOrganization[];
    lastVerifiedAt: string;
  };
  discovery?: {
    channels: BufferChannel[];
    lastDiscoveryAt: string;
  };
  mappings: StoredMapping[];
  rateLimit?: BufferRateLimit;
  rateLimitObservedAt?: string;
};

export interface BufferSecretStorage {
  isEncryptionAvailable(): boolean;
  encryptString(value: string): Buffer;
  decryptString(value: Buffer): string;
}

export type MarketingTransportServiceOptions = {
  storePath: () => string;
  secretStorage: BufferSecretStorage;
  client: BufferClientLike;
  now?: () => Date;
};

function emptyStore(): BufferStore {
  return { storeVersion: STORE_VERSION, mappings: [], routes: [] };
}

export class MarketingTransportService {
  private readonly storePath: () => string;
  private readonly secretStorage: BufferSecretStorage;
  private readonly client: BufferClientLike;
  private readonly now: () => Date;

  constructor(options: MarketingTransportServiceOptions) {
    this.storePath = options.storePath;
    this.secretStorage = options.secretStorage;
    this.client = options.client;
    this.now = options.now ?? (() => new Date());
  }

  status(): MarketingBufferStatusDto {
    return this.publicStatus(this.load());
  }

  /** Buffer mappings stay provider buffer. Direct and manual routes are stored beside them. */
  providerForDestination(destinationKey: string): string | undefined {
    const store = this.load();
    if (store.mappings.some((mapping) => mapping.destinationKey === destinationKey)) return 'buffer';
    return store.routes?.find((route) => route.destinationKey === destinationKey)?.providerId;
  }

  listRoutes(): PublishingRoute[] {
    return [...(this.load().routes ?? [])];
  }

  saveRoute(route: PublishingRoute): { ok: true; routes: PublishingRoute[] } | { ok: false; message: string } {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(route.destinationKey)) {
      return { ok: false, message: 'Destination key must use lowercase letters, numbers, and single hyphens.' };
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(route.providerId) || route.providerId === 'buffer') {
      return { ok: false, message: 'Choose a direct or manual provider. Buffer destinations stay in the Buffer map.' };
    }
    const current = this.load();
    if (current.mappings.some((mapping) => mapping.destinationKey === route.destinationKey)) {
      return { ok: false, message: `Destination key already mapped through Buffer: ${route.destinationKey}` };
    }
    const routes = [...(current.routes ?? []).filter((item) => item.destinationKey !== route.destinationKey), route];
    this.save({ ...current, routes });
    return { ok: true, routes };
  }

  removeRoute(destinationKey: string): PublishingRoute[] {
    const current = this.load();
    const routes = (current.routes ?? []).filter((route) => route.destinationKey !== destinationKey);
    this.save({ ...current, routes });
    return routes;
  }

  async connect(apiKeyInput: string): Promise<MarketingBufferResultDto> {
    const apiKey = apiKeyInput.trim();
    if (!apiKey) return this.failure('invalid_credentials', 'Enter a Buffer API key.');
    if (!this.encryptionAvailable()) {
      return this.failure(
        'encryption_unavailable',
        'OS secure storage is unavailable. The Buffer API key was not saved.',
      );
    }
    const accountResult = await this.client.getAccount(apiKey);
    if (!accountResult.ok) {
      return this.failure(accountResult.error.code, accountResult.error.message);
    }
    let apiKeyEnc: string;
    try {
      apiKeyEnc = this.secretStorage.encryptString(apiKey).toString('base64');
    } catch {
      return this.failure(
        'encryption_unavailable',
        'The Buffer API key could not be encrypted and was not saved.',
      );
    }
    const current = this.load();
    const next: BufferStore = {
      ...current,
      connection: {
        apiKeyEnc,
        accountId: accountResult.value.id,
        organizations: accountResult.value.organizations,
        lastVerifiedAt: this.now().toISOString(),
      },
      ...(accountResult.rateLimit
        ? {
            rateLimit: accountResult.rateLimit,
            rateLimitObservedAt: this.now().toISOString(),
          }
        : {}),
    };
    this.save(next);
    return {
      ok: true,
      status: this.publicStatus(next),
      message: 'Buffer connection verified and stored with OS encryption.',
    };
  }

  disconnect(): MarketingBufferResultDto {
    const file = this.storePath();
    if (fs.existsSync(file)) fs.rmSync(file, { force: true });
    return {
      ok: true,
      status: this.publicStatus(emptyStore()),
      message: 'Buffer disconnected. Canonical Campaigns and Promotions were unchanged.',
    };
  }

  async refreshDestinations(options: { force?: boolean } = {}): Promise<MarketingBufferResultDto> {
    const current = this.load();
    const discoveredAt = Date.parse(current.discovery?.lastDiscoveryAt ?? '');
    const cacheFresh =
      options.force === false &&
      (current.discovery?.channels.length ?? 0) > 0 &&
      Number.isFinite(discoveredAt) &&
      this.now().getTime() - discoveredAt < BUFFER_CHANNEL_CACHE_MS;
    if (cacheFresh) {
      return {
        ok: true,
        status: this.publicStatus(current),
        message: `Using cached Buffer channels from ${current.discovery?.lastDiscoveryAt}. Refresh destinations to ask Buffer again.`,
      };
    }
    const pausedUntil = this.pauseUntil(current);
    if (pausedUntil && pausedUntil.getTime() > this.now().getTime()) {
      return this.failure(
        'rate_limited',
        `Buffer requests are paused until ${pausedUntil.toISOString()}.`,
        current,
      );
    }
    const credential = this.decryptCredential(current);
    if (!credential.ok) return this.failure(credential.code, credential.message, current);
    const channels: BufferChannel[] = [];
    let rateLimit: BufferRateLimit | undefined;
    for (const organization of current.connection?.organizations ?? []) {
      const result = await this.client.getChannels(credential.apiKey, organization.id);
      if (!result.ok) {
        return this.failure(result.error.code, result.error.message, current);
      }
      channels.push(...result.value);
      if (result.rateLimit) rateLimit = result.rateLimit;
    }
    const deduplicated = [...new Map(channels.map((channel) => [channel.id, channel])).values()];
    const next: BufferStore = {
      ...current,
      discovery: {
        channels: deduplicated,
        lastDiscoveryAt: this.now().toISOString(),
      },
      ...(rateLimit
        ? { rateLimit, rateLimitObservedAt: this.now().toISOString() }
        : {}),
    };
    this.save(next);
    return {
      ok: true,
      status: this.publicStatus(next),
      message: `Found ${deduplicated.length} Buffer destination(s).`,
    };
  }

  mapDestination(input: BufferDestinationMapInput): MarketingBufferResultDto {
    const current = this.load();
    if (!current.connection) return this.failure('not_connected', 'Connect Buffer first.', current);
    const destinationKey = input.destinationKey.trim();
    if (!isDestinationKey(destinationKey)) {
      return this.failure(
        'provider_validation',
        'Destination key must use lowercase letters, numbers, and single hyphens.',
        current,
      );
    }
    const channel = resolveMarketingChannel(input.channel)?.channel;
    if (!channel) {
      return this.failure('provider_validation', 'Select a supported MMG channel.', current);
    }
    const remote = current.discovery?.channels.find(
      (candidate) => candidate.id === input.bufferChannelId,
    );
    if (!remote) {
      return this.failure('provider_validation', 'Buffer destination is unavailable or stale.', current);
    }
    if (!isBufferDestinationCompatible(channel, remote.service)) {
      return this.failure(
        'provider_validation',
        `The Buffer ${remote.service} destination is not compatible with ${channel}.`,
        current,
      );
    }
    const duplicateKey = current.mappings.find(
      (mapping) => mapping.destinationKey === destinationKey,
    );
    if (duplicateKey) {
      return this.failure('conflict', `Destination key already exists: ${destinationKey}`, current);
    }
    const duplicateRemote = current.mappings.find(
      (mapping) => mapping.bufferChannelId === remote.id,
    );
    if (duplicateRemote) {
      return this.failure(
        'conflict',
        `That Buffer destination is already mapped as ${duplicateRemote.destinationKey}.`,
        current,
      );
    }
    const next: BufferStore = {
      ...current,
      mappings: [
        ...current.mappings,
        {
          destinationKey,
          channel,
          bufferChannelId: remote.id,
          organizationId: remote.organizationId,
          label: input.label?.trim() || remote.displayName,
          mappedAt: this.now().toISOString(),
        },
      ],
    };
    this.save(next);
    return {
      ok: true,
      status: this.publicStatus(next),
      message: `Mapped ${destinationKey} to ${remote.displayName}.`,
    };
  }

  unmapDestination(destinationKeyInput: string): MarketingBufferResultDto {
    const current = this.load();
    const destinationKey = destinationKeyInput.trim();
    const nextMappings = current.mappings.filter(
      (mapping) => mapping.destinationKey !== destinationKey,
    );
    if (nextMappings.length === current.mappings.length) {
      return this.failure('provider_validation', `Mapping not found: ${destinationKey}`, current);
    }
    const next = { ...current, mappings: nextMappings };
    this.save(next);
    return {
      ok: true,
      status: this.publicStatus(next),
      message: `Unmapped ${destinationKey}. Existing Promotions retain the canonical key.`,
    };
  }

  publishingAccess(destinationKey: string):
    | {
        ok: true;
        apiKey: string;
        mapping: BufferDestinationMapping;
        remoteChannel: BufferChannel;
      }
    | { ok: false; code: string; message: string } {
    const store = this.load();
    const pausedUntil = this.pauseUntil(store);
    if (pausedUntil && pausedUntil.getTime() > this.now().getTime()) {
      return {
        ok: false,
        code: 'rate_limited',
        message: `Buffer requests are paused until ${pausedUntil.toISOString()}.`,
      };
    }
    const credential = this.decryptCredential(store);
    if (!credential.ok) return credential;
    const mapping = store.mappings.find(
      (candidate) => candidate.destinationKey === destinationKey,
    );
    if (!mapping) {
      return {
        ok: false,
        code: 'not_connected',
        message: `Buffer destination is not mapped: ${destinationKey}`,
      };
    }
    const remoteChannel = store.discovery?.channels.find(
      (candidate) => candidate.id === mapping.bufferChannelId,
    );
    if (!remoteChannel) {
      return {
        ok: false,
        code: 'not_connected',
        message: `Buffer destination mapping is stale: ${destinationKey}`,
      };
    }
    const channel = resolveMarketingChannel(mapping.channel)?.channel;
    if (!channel) {
      return {
        ok: false,
        code: 'provider_validation',
        message: `Mapped MMG channel is invalid: ${mapping.channel}`,
      };
    }
    return {
      ok: true,
      apiKey: credential.apiKey,
      mapping: {
        destinationKey: mapping.destinationKey,
        channel,
        bufferChannelId: mapping.bufferChannelId,
        organizationId: mapping.organizationId,
        label: mapping.label,
      },
      remoteChannel,
    };
  }

  recordRateLimit(rateLimit: BufferRateLimit | undefined): void {
    if (!rateLimit) return;
    this.save({
      ...this.load(),
      rateLimit,
      rateLimitObservedAt: this.now().toISOString(),
    });
  }

  private publicStatus(store: BufferStore): MarketingBufferStatusDto {
    const channels = store.discovery?.channels ?? [];
    const channelById = new Map(channels.map((channel) => [channel.id, channel]));
    return {
      connected: Boolean(store.connection),
      encryptionAvailable: this.encryptionAvailable(),
      ...(store.connection
        ? {
            accountId: store.connection.accountId,
            organizations: store.connection.organizations.map((organization) => ({
              ...organization,
            })),
            lastVerifiedAt: store.connection.lastVerifiedAt,
          }
        : { organizations: [] }),
      ...(store.discovery?.lastDiscoveryAt
        ? { lastDiscoveryAt: store.discovery.lastDiscoveryAt }
        : {}),
      channels: channels.map((channel) => ({
        id: channel.id,
        organizationId: channel.organizationId,
        name: channel.name,
        displayName: channel.displayName,
        service: channel.service,
        ...(mapBufferServiceToMarketingChannel(channel.service)
          ? { semanticChannel: mapBufferServiceToMarketingChannel(channel.service)! }
          : {}),
        ...(channel.externalLink ? { externalLink: channel.externalLink } : {}),
        isQueuePaused: channel.isQueuePaused,
        ...(channel.timezone ? { timezone: channel.timezone } : {}),
        allowedActions: [...channel.allowedActions],
      })),
      mappings: store.mappings.map((mapping) => {
        const remote = channelById.get(mapping.bufferChannelId);
        return {
          ...mapping,
          availability: remote ? ('available' as const) : ('stale' as const),
          ...(remote ? { service: remote.service, isQueuePaused: remote.isQueuePaused } : {}),
        };
      }),
      ...(store.rateLimit
        ? {
            rateLimit: {
              ...store.rateLimit,
              ...(this.pauseUntil(store)
                ? { pausedUntil: this.pauseUntil(store)!.toISOString() }
                : {}),
            },
          }
        : {}),
      usage: bufferRequestGate.snapshot(this.now().getTime()),
    };
  }

  private load(): BufferStore {
    const file = this.storePath();
    if (!fs.existsSync(file)) return emptyStore();
    try {
      const value = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<BufferStore>;
      if (value.storeVersion !== STORE_VERSION || !Array.isArray(value.mappings)) {
        return emptyStore();
      }
      return value as BufferStore;
    } catch {
      return emptyStore();
    }
  }

  private pauseUntil(store: BufferStore): Date | null {
    if (!store.rateLimit || !store.rateLimitObservedAt) return null;
    const seconds = Math.max(
      store.rateLimit.retryAfterSeconds ?? 0,
      ...store.rateLimit.windows
        .filter((window) => window.remaining === 0)
        .map((window) => window.resetSeconds ?? 0),
    );
    if (seconds <= 0) return null;
    const observed = Date.parse(store.rateLimitObservedAt);
    return Number.isFinite(observed)
      ? new Date(
          observed +
            seconds * 1000 +
            deterministicRateLimitJitterMs(store.rateLimitObservedAt),
        )
      : null;
  }

  private save(store: BufferStore): void {
    const file = this.storePath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(temp, serializeCanonicalJson(store), 'utf8');
    renameSyncWithRetry(temp, file);
  }

  private encryptionAvailable(): boolean {
    try {
      return this.secretStorage.isEncryptionAvailable();
    } catch {
      return false;
    }
  }

  private decryptCredential(
    store: BufferStore,
  ): { ok: true; apiKey: string } | { ok: false; code: string; message: string } {
    if (!store.connection) {
      return { ok: false, code: 'not_connected', message: 'Buffer is not connected.' };
    }
    if (!this.encryptionAvailable()) {
      return {
        ok: false,
        code: 'encryption_unavailable',
        message: 'OS secure storage is unavailable; the Buffer key cannot be read.',
      };
    }
    try {
      const apiKey = this.secretStorage.decryptString(
        Buffer.from(store.connection.apiKeyEnc, 'base64'),
      );
      if (!apiKey) throw new Error('empty key');
      return { ok: true, apiKey };
    } catch {
      return {
        ok: false,
        code: 'invalid_credentials',
        message: 'The encrypted Buffer credential could not be read. Reconnect Buffer.',
      };
    }
  }

  private failure(
    code: string,
    message: string,
    store = this.load(),
  ): MarketingBufferResultDto {
    return { ok: false, code, message, status: this.publicStatus(store) };
  }
}

export const marketingTransportService = new MarketingTransportService({
  storePath: () => path.join(app.getPath('userData'), 'buffer-marketing.v1.json'),
  secretStorage: safeStorage,
  client: createBufferClient(),
});
