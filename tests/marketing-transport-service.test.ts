import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type {
  BufferAccount,
  BufferChannel,
  TransportResult,
} from '@mmg/domain';
import type { BufferClientLike } from '../apps/desktop/src/main/bufferClient.js';
import {
  MarketingTransportService,
  type BufferSecretStorage,
} from '../apps/desktop/src/main/marketingTransportService.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const account: BufferAccount = {
  id: 'buf_account',
  organizations: [
    { id: 'org-one', name: 'One' },
    { id: 'org-two', name: 'Two' },
  ],
};

const linkedin: BufferChannel = {
  id: 'channel-linkedin',
  organizationId: 'org-one',
  name: 'mmg',
  displayName: 'MMG LinkedIn',
  service: 'linkedin',
  isQueuePaused: false,
  allowedActions: ['createPost'],
};

function secretStorage(available = true): BufferSecretStorage {
  return {
    isEncryptionAvailable: () => available,
    encryptString: (value) => Buffer.from(`encrypted:${value}`, 'utf8'),
    decryptString: (value) =>
      value.toString('utf8').replace(/^encrypted:/, ''),
  };
}

function setup(input?: {
  encryptionAvailable?: boolean;
  accountResult?: TransportResult<BufferAccount>;
}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-buffer-store-'));
  tempDirs.push(root);
  const file = path.join(root, 'buffer.json');
  let channels = [linkedin];
  const client: BufferClientLike = {
    getAccount: async () =>
      input?.accountResult ?? { ok: true, value: account },
    getChannels: async (_apiKey, organizationId) => ({
      ok: true,
      value: channels.filter((channel) => channel.organizationId === organizationId),
    }),
  };
  const service = new MarketingTransportService({
    storePath: () => file,
    secretStorage: secretStorage(input?.encryptionAvailable ?? true),
    client,
    now: () => new Date('2026-09-16T08:00:00.000Z'),
  });
  return {
    file,
    service,
    setChannels(next: BufferChannel[]) {
      channels = next;
    },
  };
}

describe('encrypted Buffer connection and destination store', () => {
  it('connects with multiple organizations and never persists or returns the key', async () => {
    const { file, service } = setup();
    const result = await service.connect('buffer-secret-value');
    expect(result.ok).toBe(true);
    expect(result.status).toMatchObject({
      connected: true,
      accountId: 'buf_account',
      organizations: [{ id: 'org-one' }, { id: 'org-two' }],
    });
    expect(JSON.stringify(result)).not.toContain('buffer-secret-value');
    const disk = fs.readFileSync(file, 'utf8');
    expect(disk).not.toContain('buffer-secret-value');
    expect(disk).toContain('apiKeyEnc');
  });

  it('fails closed when encryption is unavailable or the key is invalid', async () => {
    const encryptionFailure = setup({ encryptionAvailable: false });
    const blocked = await encryptionFailure.service.connect('buffer-secret-value');
    expect(blocked).toMatchObject({
      ok: false,
      code: 'encryption_unavailable',
    });
    expect(fs.existsSync(encryptionFailure.file)).toBe(false);

    const invalid = setup({
      accountResult: {
        ok: false,
        error: {
          code: 'invalid_credentials',
          message: 'Buffer rejected the API key.',
          retryable: false,
        },
      },
    });
    const rejected = await invalid.service.connect('buffer-secret-value');
    expect(rejected).toMatchObject({ ok: false, code: 'invalid_credentials' });
    expect(fs.existsSync(invalid.file)).toBe(false);
  });

  it('rejects duplicate mappings and retains stale mappings after refresh', async () => {
    const { service, setChannels } = setup();
    expect((await service.connect('secret')).ok).toBe(true);
    expect((await service.refreshDestinations()).ok).toBe(true);
    const mapped = service.mapDestination({
      destinationKey: 'linkedin-mmg',
      channel: 'linkedin',
      bufferChannelId: linkedin.id,
    });
    expect(mapped.ok).toBe(true);
    expect(
      service.mapDestination({
        destinationKey: 'linkedin-mmg',
        channel: 'linkedin',
        bufferChannelId: linkedin.id,
      }),
    ).toMatchObject({ ok: false, code: 'conflict' });
    expect(
      service.mapDestination({
        destinationKey: 'another-key',
        channel: 'linkedin',
        bufferChannelId: linkedin.id,
      }),
    ).toMatchObject({ ok: false, code: 'conflict' });

    setChannels([]);
    expect((await service.refreshDestinations()).ok).toBe(true);
    expect(service.status().mappings[0]).toMatchObject({
      destinationKey: 'linkedin-mmg',
      availability: 'stale',
    });
  });

  it('disconnects credentials and mappings without returning secrets', async () => {
    const { file, service } = setup();
    await service.connect('secret');
    await service.refreshDestinations();
    service.mapDestination({
      destinationKey: 'linkedin-mmg',
      channel: 'linkedin',
      bufferChannelId: linkedin.id,
    });
    const result = service.disconnect();
    expect(result).toMatchObject({
      ok: true,
      status: { connected: false, mappings: [] },
    });
    expect(fs.existsSync(file)).toBe(false);
  });

  it('reuses channel metadata until a refresh is forced', async () => {
    const { service } = setup();
    let channelReads = 0;
    const counting = service as unknown as { client: { getChannels: BufferClientLike['getChannels'] } };
    const original = counting.client.getChannels;
    counting.client.getChannels = async (...args) => {
      channelReads += 1;
      return original(...args);
    };
    await service.connect('secret');
    await service.refreshDestinations();
    const afterLive = channelReads;
    const cached = await service.refreshDestinations({ force: false });
    expect(cached.ok).toBe(true);
    expect(cached.message).toContain('cached Buffer channels');
    expect(channelReads).toBe(afterLive);
    await service.refreshDestinations({ force: true });
    expect(channelReads).toBeGreaterThan(afterLive);
  });
});
