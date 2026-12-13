import { describe, expect, it } from 'vitest';
import {
  LEGACY_MARKETING_CHANNELS,
  MARKETING_CHANNELS,
  isStoredMarketingChannel,
  labelForMarketingChannel,
  resolveMarketingChannel,
} from './marketingChannels.js';

describe('marketing channels', () => {
  it('retains every legacy Campaign and Promotion channel', () => {
    const existingChannels = [
      'instagram',
      'x',
      'facebook',
      'linkedin',
      'linkedin_mmg',
      'linkedin_personal',
      'reddit',
      'newsletter',
      'medium',
      'substack',
      'mmg_website',
      'youtube',
      'spotify',
      'dailymotion',
      'tiktok',
      'other',
    ];

    expect(existingChannels.every(isStoredMarketingChannel)).toBe(true);
    expect(MARKETING_CHANNELS).toContain('bluesky');
    expect(MARKETING_CHANNELS).toContain('threads');
    expect(LEGACY_MARKETING_CHANNELS).toEqual(['linkedin_mmg', 'linkedin_personal']);
  });

  it('resolves account-specific legacy aliases without rewriting input', () => {
    expect(resolveMarketingChannel('linkedin_mmg')).toEqual({
      channel: 'linkedin',
      destinationKey: 'mmg-linkedin',
      legacyAlias: 'linkedin_mmg',
    });
    expect(resolveMarketingChannel('linkedin_personal')).toEqual({
      channel: 'linkedin',
      destinationKey: 'personal-linkedin',
      legacyAlias: 'linkedin_personal',
    });
  });

  it('does not guess unknown provider values', () => {
    expect(resolveMarketingChannel('future_network')).toBeNull();
    expect(labelForMarketingChannel('future_network')).toBe('future_network');
  });
});
