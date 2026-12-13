import {
  MARKETING_CHANNEL_LABELS,
  labelForMarketingChannel,
  resolveMarketingChannel,
} from '@mmg/schemas';

/** Shout-out / social promotion channels for scientific_paper assets. */
export const SCIENTIFIC_PAPER_SHOUTOUT_CHANNELS = [
  'linkedin_mmg',
  'linkedin_personal',
  'x',
  'instagram',
  'facebook',
  'medium',
  'substack',
  'mmg_website',
] as const;

/** Video explainer distribution channels for scientific_paper assets. */
export const SCIENTIFIC_PAPER_VIDEO_CHANNELS = [
  'spotify',
  'youtube',
  'dailymotion',
  'tiktok',
] as const;

export type ScientificPaperShoutoutChannel = (typeof SCIENTIFIC_PAPER_SHOUTOUT_CHANNELS)[number];
export type ScientificPaperVideoChannel = (typeof SCIENTIFIC_PAPER_VIDEO_CHANNELS)[number];

export const OUTREACH_CHANNEL_LABELS: Record<string, string> = {
  ...MARKETING_CHANNEL_LABELS,
  linkedin_mmg: 'LinkedIn (legacy)',
  linkedin_personal: 'LinkedIn (Personal)',
};

/** Hostnames accepted when verifying outbound links. */
export const OUTREACH_CHANNEL_HOSTS: Record<string, string[]> = {
  linkedin_mmg: ['linkedin.com'],
  linkedin_personal: ['linkedin.com'],
  linkedin: ['linkedin.com'],
  x: ['x.com', 'twitter.com'],
  instagram: ['instagram.com'],
  facebook: ['facebook.com', 'fb.com'],
  medium: ['medium.com'],
  substack: ['substack.com'],
  mmg_website: [],
  spotify: ['open.spotify.com', 'spotify.com'],
  youtube: ['youtube.com', 'youtu.be'],
  dailymotion: ['dailymotion.com'],
  tiktok: ['tiktok.com'],
};

export function labelForOutreachChannel(channel: string): string {
  return OUTREACH_CHANNEL_LABELS[channel] ?? labelForMarketingChannel(channel);
}

export function promotionMatchesChannel(recordChannel: string, expected: string): boolean {
  if (recordChannel === expected) return true;
  if (expected === 'linkedin_mmg' && recordChannel === 'linkedin') return true;
  if (expected === 'linkedin_mmg' || expected === 'linkedin_personal') return false;
  const record = resolveMarketingChannel(recordChannel);
  const target = resolveMarketingChannel(expected);
  return record !== null && target !== null && record.channel === target.channel;
}

export function allScientificPaperPromotionChannels(): string[] {
  return [...SCIENTIFIC_PAPER_SHOUTOUT_CHANNELS, ...SCIENTIFIC_PAPER_VIDEO_CHANNELS];
}
