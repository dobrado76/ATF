import { remixBufferMapping, remixTargetTransport } from '../journal/remixTransport.js';

export type IntegrationChannelDraft = {
  id: string;
  label: string;
  platform: string;
  providerId: string;
  destinationKey?: string;
};

type RemixTarget = { id: string; label: string };
type Mapping = { destinationKey: string; channel: string; label?: string };
type Route = { destinationKey: string; channel: string; providerId: string; label?: string };

function platformFor(target: RemixTarget): string {
  const transport = remixTargetTransport(target.id);
  if (transport.mode === 'buffer') return transport.channel;
  if (target.id === 'medium') return 'medium';
  if (target.id === 'newsletter') return 'newsletter';
  return 'other';
}

function providerFor(target: RemixTarget): string {
  const transport = remixTargetTransport(target.id);
  if (transport.mode === 'buffer') return 'buffer';
  if (transport.mode === 'direct') return 'manual';
  return 'none';
}

/**
 * First load of the shared catalog.
 * Existing remix ids stay put. A Buffer mapping attaches to the row that already claims it.
 * Mappings and direct routes with no row are appended.
 */
export function buildIntegrationChannels(input: {
  remixTargets: RemixTarget[];
  mappings?: Mapping[];
  routes?: Route[];
}): IntegrationChannelDraft[] {
  const targets = input.remixTargets.filter((target) => target.id && target.label && target.id !== 'mmg_website');
  const mappings = input.mappings ?? [];
  const routes = input.routes ?? [];
  const targetIds = targets.map((target) => target.id);
  const channels: IntegrationChannelDraft[] = targets.map((target) => {
    const transport = remixTargetTransport(target.id);
    const channel: IntegrationChannelDraft = {
      id: target.id,
      label: target.label,
      platform: platformFor(target),
      providerId: providerFor(target),
    };
    if (transport.mode === 'buffer') {
      const mapping = remixBufferMapping(target.id, targetIds, mappings);
      channel.destinationKey = mapping?.destinationKey ?? transport.destinationKey;
      if (mapping?.channel) channel.platform = mapping.channel;
    }
    return channel;
  });
  const used = new Set(channels.map((channel) => channel.destinationKey).filter((key): key is string => Boolean(key)));
  for (const mapping of mappings) {
    if (used.has(mapping.destinationKey)) continue;
    channels.push({
      id: mapping.destinationKey,
      label: mapping.label?.trim() || mapping.destinationKey,
      platform: mapping.channel,
      providerId: 'buffer',
      destinationKey: mapping.destinationKey,
    });
    used.add(mapping.destinationKey);
  }
  for (const route of routes) {
    if (used.has(route.destinationKey) || channels.some((channel) => channel.id === route.destinationKey)) continue;
    channels.push({
      id: route.destinationKey,
      label: route.label?.trim() || route.destinationKey,
      platform: route.channel,
      providerId: route.providerId,
      destinationKey: route.destinationKey,
    });
    used.add(route.destinationKey);
  }
  return channels;
}
