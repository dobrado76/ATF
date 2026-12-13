import type { MarketingChannel } from '@mmg/schemas';

export type RemixBufferTransport = {
  mode: 'buffer';
  channel: MarketingChannel;
  destinationKey: string;
  limitation?: string;
};

export type RemixTransport =
  | RemixBufferTransport
  | { mode: 'direct'; provider: 'medium' }
  | { mode: 'account'; providerId: string }
  | { mode: 'unavailable' };

const BUFFER_TARGETS: Record<string, RemixBufferTransport> = {
  linkedin: { mode: 'buffer', channel: 'linkedin', destinationKey: 'linkedin' },
  linkedin_mmg: { mode: 'buffer', channel: 'linkedin', destinationKey: 'mmg-linkedin' },
  linkedin_personal: { mode: 'buffer', channel: 'linkedin', destinationKey: 'personal-linkedin' },
  x: { mode: 'buffer', channel: 'x', destinationKey: 'x' },
  instagram: { mode: 'buffer', channel: 'instagram', destinationKey: 'instagram' },
  facebook: { mode: 'buffer', channel: 'facebook', destinationKey: 'facebook' },
  substack: {
    mode: 'buffer',
    channel: 'substack',
    destinationKey: 'substack',
    limitation: 'Buffer publishes Substack Notes, not the long newsletter.',
  },
};

/** Transport for a shared integration channel. Remix ids stay on the channel. */
export function channelTransport(channel: {
  id: string;
  platform: string;
  providerId: string;
  destinationKey?: string;
}): RemixTransport {
  if (channel.providerId === 'buffer') {
    return {
      mode: 'buffer',
      channel: channel.platform as MarketingChannel,
      destinationKey: channel.destinationKey || channel.id,
      ...(channel.platform === 'substack'
        ? { limitation: 'Buffer publishes Substack Notes, not the long newsletter.' }
        : {}),
    };
  }
  if (channel.providerId === 'manual' && channel.platform === 'medium') {
    return { mode: 'direct', provider: 'medium' };
  }
  if (channel.providerId === 'none' || channel.providerId === 'manual') {
    return { mode: 'unavailable' };
  }
  return { mode: 'account', providerId: channel.providerId };
}

/** Legacy remix-target ids. Used to migrate settings that have no channel catalog yet. */
export function remixTargetTransport(targetId: string): RemixTransport {
  if (targetId === 'medium') return { mode: 'direct', provider: 'medium' };
  return BUFFER_TARGETS[targetId] ?? { mode: 'unavailable' };
}

/** The Buffer mapping that already belongs to this remix row. */
export function remixBufferMapping<T extends { destinationKey: string; channel: string }>(
  targetId: string,
  targetIds: string[],
  mappings: T[],
): T | undefined {
  const transport = remixTargetTransport(targetId);
  if (transport.mode !== 'buffer') return undefined;
  const exact = mappings.find(
    (item) => item.destinationKey === transport.destinationKey && item.channel === transport.channel,
  );
  if (exact) return exact;
  const peers = targetIds.filter((id) => {
    const other = remixTargetTransport(id);
    return other.mode === 'buffer' && other.channel === transport.channel;
  });
  if (peers.length !== 1) return undefined;
  return mappings.find((item) => item.channel === transport.channel);
}
