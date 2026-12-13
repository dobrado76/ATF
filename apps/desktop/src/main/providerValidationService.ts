import { createBlueskyClient, createInstagramClient, createLinkedInClient, createMastodonClient, createThreadsClient } from './directProviderClients.js';
import { marketingTransportService } from './marketingTransportService.js';
import { publishingAccounts } from './publishingAccounts.js';
import { recordProviderValidation, type ProviderValidationRecord } from './providerValidationStore.js';

export async function validatePublishingAccount(input: {
  providerId: string;
  destinationKey: string;
}): Promise<ProviderValidationRecord> {
  if (input.providerId === 'buffer') {
    const status = marketingTransportService.status();
    if (!status.connected) {
      return recordProviderValidation({
        providerId: 'buffer',
        destinationKey: input.destinationKey,
        ok: false,
        message: 'Buffer is not connected. Save an API key first. This check does not publish.',
      });
    }
    const refreshed = await marketingTransportService.refreshDestinations({ force: false });
    const next = refreshed.status;
    return recordProviderValidation({
      providerId: 'buffer',
      destinationKey: input.destinationKey,
      ok: refreshed.ok,
      identity: refreshed.ok
        ? {
            id: next.accountId ?? 'buffer',
            displayName: next.organizations[0]?.name,
            permissions: ['createPost', 'editPost', 'deletePost'],
            destinations: next.channels.map((channel) => channel.displayName),
          }
        : undefined,
      message: refreshed.ok
        ? (refreshed.message?.startsWith('Using cached Buffer channels')
          ? `${refreshed.message} This check does not publish.`
          : `Buffer identity confirmed. ${next.channels.length} accessible channel(s). This check does not publish.`)
        : refreshed.message,
    });
  }

  const secret = publishingAccounts.readSecret(input.destinationKey);
  if (!secret) {
    return recordProviderValidation({
      providerId: input.providerId,
      destinationKey: input.destinationKey,
      ok: false,
      message: 'No credential is stored for this destination.',
    });
  }

  if (input.providerId === 'bluesky') {
    if (!secret.identifier || !secret.appPassword) {
      return recordProviderValidation({
        providerId: input.providerId,
        destinationKey: input.destinationKey,
        ok: false,
        message: 'Bluesky needs a handle and app password.',
      });
    }
    const result = await createBlueskyClient().inspect({
      identifier: secret.identifier,
      appPassword: secret.appPassword,
    });
    return recordProviderValidation({
      providerId: input.providerId,
      destinationKey: input.destinationKey,
      ok: result.ok,
      identity: result.ok ? result.value : undefined,
      message: result.ok
        ? `Bluesky session confirmed for ${result.value.handle ?? result.value.id}. This check does not publish.`
        : result.message,
    });
  }

  if (input.providerId === 'mastodon') {
    if (!secret.instanceUrl || !secret.accessToken) {
      return recordProviderValidation({
        providerId: input.providerId,
        destinationKey: input.destinationKey,
        ok: false,
        message: 'Mastodon needs an instance URL and access token.',
      });
    }
    const result = await createMastodonClient().inspect({
      instanceUrl: secret.instanceUrl,
      accessToken: secret.accessToken,
    });
    return recordProviderValidation({
      providerId: input.providerId,
      destinationKey: input.destinationKey,
      ok: result.ok,
      identity: result.ok ? result.value : undefined,
      message: result.ok
        ? `Mastodon identity confirmed for ${result.value.handle ?? result.value.id}. This check does not publish.`
        : result.message,
    });
  }

  if (input.providerId === 'linkedin') {
    if (!secret.accessToken || !secret.authorUrn) {
      return recordProviderValidation({
        providerId: input.providerId,
        destinationKey: input.destinationKey,
        ok: false,
        message: 'LinkedIn needs a member token and person URN.',
      });
    }
    const result = await createLinkedInClient().inspect({
      accessToken: secret.accessToken,
      authorUrn: secret.authorUrn,
    });
    return recordProviderValidation({
      providerId: input.providerId,
      destinationKey: input.destinationKey,
      ok: result.ok,
      identity: result.ok ? result.value : undefined,
      message: result.ok
        ? `LinkedIn member identity confirmed. Organization Pages stay on Buffer. This check does not publish.`
        : result.message,
    });
  }

  if (input.providerId === 'threads') {
    if (!secret.accessToken || !secret.identifier) {
      return recordProviderValidation({
        providerId: input.providerId,
        destinationKey: input.destinationKey,
        ok: false,
        message: 'Threads needs a user id and access token.',
      });
    }
    const result = await createThreadsClient().inspect({
      accessToken: secret.accessToken,
      userId: secret.identifier,
    });
    return recordProviderValidation({
      providerId: input.providerId,
      destinationKey: input.destinationKey,
      ok: result.ok,
      identity: result.ok ? result.value : undefined,
      message: result.ok
        ? `Threads identity confirmed for ${result.value.handle ?? result.value.id}. This check does not publish.`
        : result.message,
    });
  }

  if (input.providerId === 'instagram') {
    if (!secret.accessToken || !secret.identifier) {
      return recordProviderValidation({
        providerId: input.providerId,
        destinationKey: input.destinationKey,
        ok: false,
        message: 'Instagram needs a professional account id and access token.',
      });
    }
    const result = await createInstagramClient().inspect({
      accessToken: secret.accessToken,
      userId: secret.identifier,
    });
    return recordProviderValidation({
      providerId: input.providerId,
      destinationKey: input.destinationKey,
      ok: result.ok,
      identity: result.ok ? result.value : undefined,
      message: result.ok
        ? `Instagram professional identity confirmed for ${result.value.handle ?? result.value.id}. This check does not publish.`
        : result.message,
    });
  }

  return recordProviderValidation({
    providerId: input.providerId,
    destinationKey: input.destinationKey,
    ok: false,
    message: `${input.providerId} cannot be validated automatically.`,
  });
}
