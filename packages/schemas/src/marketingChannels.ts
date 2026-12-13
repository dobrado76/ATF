/**
 * Semantic outbound destinations understood by MMG records.
 *
 * Account/profile identity is stored separately as a destination key. Keep
 * provider-specific service names (for example Buffer's `twitter`) out of
 * canonical records and map them in the provider adapter.
 */
export const MARKETING_CHANNELS = [
  'instagram',
  'x',
  'facebook',
  'linkedin',
  'reddit',
  'newsletter',
  'youtube',
  'tiktok',
  'bluesky',
  'threads',
  'pinterest',
  'mastodon',
  'google_business',
  'medium',
  'substack',
  'mmg_website',
  'spotify',
  'dailymotion',
  'other',
] as const;

export type MarketingChannel = (typeof MARKETING_CHANNELS)[number];

/**
 * Values accepted from existing Promotion records. New records should use a
 * semantic channel plus destinationKey instead.
 */
export const LEGACY_MARKETING_CHANNELS = ['linkedin_mmg', 'linkedin_personal'] as const;

export type LegacyMarketingChannel = (typeof LEGACY_MARKETING_CHANNELS)[number];
export type StoredMarketingChannel = MarketingChannel | LegacyMarketingChannel;

export type MarketingChannelResolution = {
  channel: MarketingChannel;
  destinationKey?: string;
  legacyAlias?: LegacyMarketingChannel;
};

export const LEGACY_MARKETING_CHANNEL_ALIASES: Readonly<
  Record<LegacyMarketingChannel, MarketingChannelResolution>
> = {
  linkedin_mmg: {
    channel: 'linkedin',
    destinationKey: 'mmg-linkedin',
    legacyAlias: 'linkedin_mmg',
  },
  linkedin_personal: {
    channel: 'linkedin',
    destinationKey: 'personal-linkedin',
    legacyAlias: 'linkedin_personal',
  },
};

export const MARKETING_CHANNEL_LABELS: Readonly<Record<StoredMarketingChannel, string>> = {
  instagram: 'Instagram',
  x: 'X',
  facebook: 'Facebook',
  linkedin: 'LinkedIn',
  reddit: 'Reddit',
  newsletter: 'Newsletter',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  bluesky: 'Bluesky',
  threads: 'Threads',
  pinterest: 'Pinterest',
  mastodon: 'Mastodon',
  google_business: 'Google Business',
  medium: 'Medium',
  substack: 'Substack',
  mmg_website: 'Website',
  spotify: 'Spotify',
  dailymotion: 'Dailymotion',
  other: 'Other',
  linkedin_mmg: 'LinkedIn (legacy)',
  linkedin_personal: 'LinkedIn (Personal, legacy)',
};

const MARKETING_CHANNEL_SET = new Set<string>(MARKETING_CHANNELS);
const LEGACY_MARKETING_CHANNEL_SET = new Set<string>(LEGACY_MARKETING_CHANNELS);

export function isMarketingChannel(value: string): value is MarketingChannel {
  return MARKETING_CHANNEL_SET.has(value);
}

export function isStoredMarketingChannel(value: string): value is StoredMarketingChannel {
  return MARKETING_CHANNEL_SET.has(value) || LEGACY_MARKETING_CHANNEL_SET.has(value);
}

/**
 * Resolves known stored values without guessing. Unknown values return null so
 * callers can surface schema/provider drift rather than silently using Other.
 */
export function resolveMarketingChannel(value: string): MarketingChannelResolution | null {
  if (isMarketingChannel(value)) return { channel: value };
  if (LEGACY_MARKETING_CHANNEL_SET.has(value)) {
    return LEGACY_MARKETING_CHANNEL_ALIASES[value as LegacyMarketingChannel];
  }
  return null;
}

export function labelForMarketingChannel(value: string): string {
  if (!isStoredMarketingChannel(value)) return value;
  return MARKETING_CHANNEL_LABELS[value];
}
