/**
 * Provider registry. Adapters register capabilities here.
 * Network calls stay in the Electron main process.
 */

export const PUBLISHING_CAPABILITIES = [
  'connect',
  'publish',
  'scheduleNative',
  'scheduleLocal',
  'update',
  'cancel',
  'reconcile',
  'metrics',
  'manualConfirm',
] as const;

export type PublishingCapability = (typeof PUBLISHING_CAPABILITIES)[number];

export type PublishingProviderVerification = 'fixture' | 'live';

export type PublishingProviderDescriptor = {
  id: string;
  label: string;
  capabilities: readonly PublishingCapability[];
  /** Empty means the provider may serve any semantic channel the user maps. */
  channels: readonly string[];
  verification: PublishingProviderVerification;
  notes?: string;
};

export type PublishingProviderAction =
  | 'schedule'
  | 'publish_now'
  | 'update'
  | 'cancel'
  | 'reconcile'
  | 'confirm';

const ACTION_CAPABILITIES: Record<PublishingProviderAction, readonly PublishingCapability[]> = {
  schedule: ['scheduleNative', 'scheduleLocal'],
  publish_now: ['publish'],
  update: ['update'],
  cancel: ['cancel'],
  reconcile: ['reconcile'],
  confirm: ['manualConfirm'],
};

export function schedulingModeFor(
  provider: PublishingProviderDescriptor,
): 'provider' | 'local' | 'manual' {
  if (provider.capabilities.includes('manualConfirm') && !provider.capabilities.includes('publish')) {
    return 'manual';
  }
  if (provider.capabilities.includes('scheduleNative')) return 'provider';
  if (provider.capabilities.includes('scheduleLocal')) return 'local';
  return 'provider';
}

export function providerSupportsAction(
  provider: PublishingProviderDescriptor,
  action: PublishingProviderAction,
): boolean {
  const needed = ACTION_CAPABILITIES[action];
  return needed.some((capability) => provider.capabilities.includes(capability));
}

export function createPublishingProviderRegistry(initial: PublishingProviderDescriptor[] = []) {
  const providers = new Map<string, PublishingProviderDescriptor>();
  for (const provider of initial) providers.set(provider.id, provider);
  return {
    register(provider: PublishingProviderDescriptor) {
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(provider.id)) {
        throw new Error(`Publishing provider id is not stable: ${provider.id}`);
      }
      providers.set(provider.id, provider);
    },
    get(id: string) {
      return providers.get(id);
    },
    list() {
      return [...providers.values()];
    },
    hasCapability(id: string, capability: PublishingCapability) {
      return providers.get(id)?.capabilities.includes(capability) ?? false;
    },
    assertAction(providerId: string, action: PublishingProviderAction) {
      const provider = providers.get(providerId);
      if (!provider) {
        return { ok: false as const, message: `Publishing provider is not registered: ${providerId}` };
      }
      if (!providerSupportsAction(provider, action)) {
        return {
          ok: false as const,
          message: `${provider.label} does not support ${action}.`,
        };
      }
      return { ok: true as const, provider };
    },
  };
}

export const BUILTIN_PUBLISHING_PROVIDERS: readonly PublishingProviderDescriptor[] = [
  {
    id: 'buffer',
    label: 'Buffer',
    capabilities: ['connect', 'publish', 'scheduleNative', 'update', 'cancel', 'reconcile', 'metrics'],
    channels: [],
    verification: 'fixture',
    notes: 'Existing Buffer GraphQL transport. Schedule is held by Buffer.',
  },
  {
    id: 'manual',
    label: 'Manual',
    capabilities: ['manualConfirm'],
    channels: [],
    verification: 'fixture',
    notes: 'Track a destination that has no usable publishing API. Opening the site does not mark it published.',
  },
  {
    id: 'bluesky',
    label: 'Bluesky',
    capabilities: ['connect', 'publish', 'scheduleLocal', 'reconcile'],
    channels: ['bluesky'],
    verification: 'fixture',
    notes: 'AT Protocol. Posts run while the MCC process is running. Live accounts are not verified in this build.',
  },
  {
    id: 'mastodon',
    label: 'Mastodon',
    capabilities: ['connect', 'publish', 'scheduleLocal', 'reconcile'],
    channels: ['mastodon'],
    verification: 'fixture',
    notes:
      'Instance API with an Idempotency-Key on status creation. MCC holds the schedule locally so approval is re-checked at send time; server-side scheduled statuses are not used.',
  },
  {
    id: 'linkedin',
    label: 'LinkedIn',
    capabilities: ['connect', 'publish', 'scheduleLocal', 'reconcile'],
    channels: ['linkedin'],
    verification: 'fixture',
    notes:
      'Personal posts via the official Posts API, only after a member token is connected. Without one, LinkedIn items are prepared as manual drafts. Organization pages and comments need Community Management API approval and stay unavailable.',
  },
  {
    id: 'threads',
    label: 'Threads',
    capabilities: ['connect', 'publish', 'scheduleLocal', 'reconcile'],
    channels: ['threads'],
    verification: 'fixture',
    notes: 'Official Threads API. Text and a single public image. Live accounts are not verified in this build.',
  },
  {
    id: 'instagram',
    label: 'Instagram',
    capabilities: ['connect', 'publish', 'scheduleLocal', 'reconcile'],
    channels: ['instagram'],
    verification: 'fixture',
    notes: 'Instagram professional Graph API. A public image URL is required. Live accounts are not verified in this build.',
  },
  {
    id: 'x',
    label: 'X',
    capabilities: [],
    channels: ['x'],
    verification: 'fixture',
    notes: 'Official posting requires a paid X API plan. The adapter stays disabled until that billing is explicitly authorized.',
  },
  {
    id: 'youtube',
    label: 'YouTube',
    capabilities: [],
    channels: ['youtube'],
    verification: 'fixture',
    notes:
      'YouTube Data API v3 resumable videos.insert is planned. Capabilities stay empty until OAuth + quota are configured. Always set privacyStatus explicitly — API default is public. Private upload ≠ public publish.',
  },
  {
    id: 'spotify',
    label: 'Spotify',
    capabilities: [],
    channels: ['spotify'],
    verification: 'fixture',
    notes:
      'Audio via podcast host/RSS; video via Spotify for Creators or authorised hosting partners (Distribution API). No general public episode-upload API for MCC. Assisted until an authorised adapter is enabled.',
  },
];

export const publishingProviders = createPublishingProviderRegistry([...BUILTIN_PUBLISHING_PROVIDERS]);

/** Text limits in Unicode code points. Exceeding a limit is a validation error. */
export const PROVIDER_TEXT_LIMITS: Readonly<Record<string, number>> = {
  bluesky: 300,
  mastodon: 500,
  linkedin: 3000,
  threads: 500,
  instagram: 2200,
  x: 280,
};

export function textLimitIssue(providerId: string, text: string): string | null {
  const limit = PROVIDER_TEXT_LIMITS[providerId];
  if (!limit) return null;
  const length = [...text].length;
  if (length <= limit) return null;
  return `${providerId} allows ${limit} characters. This post is ${length}.`;
}
