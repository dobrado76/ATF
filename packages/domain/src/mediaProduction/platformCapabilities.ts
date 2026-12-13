import type { HitlConnectorMode } from '../hitl/types.js';
import type { MediaDistributionPlatform } from './types.js';

export type MediaPlatformCapability = {
  platform: MediaDistributionPlatform;
  label: string;
  connectorMode: HitlConnectorMode;
  /** When credentials / partner access are configured, mode may upgrade. */
  configuredMode: HitlConnectorMode;
  supportsDirectUpload: boolean;
  supportsScheduling: boolean;
  supportsVisibilityControl: boolean;
  userInteractionRequired: boolean;
  notes: string;
  documentationUrls: string[];
};

/**
 * Audited 2026-11-15 against YouTube Data API and Spotify for Creators docs.
 * Do not invent a general-purpose Spotify video upload API for ordinary MCC accounts.
 */
export const MEDIA_PLATFORM_CAPABILITIES: MediaPlatformCapability[] = [
  {
    platform: 'youtube',
    label: 'YouTube',
    connectorMode: 'manual_assisted',
    configuredMode: 'api',
    supportsDirectUpload: true,
    supportsScheduling: true,
    supportsVisibilityControl: true,
    userInteractionRequired: false,
    notes:
      'YouTube Data API v3 videos.insert supports resumable uploads. Always set status.privacyStatus explicitly — omitting it defaults to public. Private upload and public publish are separate approvals.',
    documentationUrls: [
      'https://developers.google.com/youtube/v3/guides/uploading_a_video',
      'https://developers.google.com/youtube/v3/guides/using_resumable_upload_protocol',
    ],
  },
  {
    platform: 'podcast_rss',
    label: 'Podcast RSS / host',
    connectorMode: 'manual_assisted',
    configuredMode: 'api',
    supportsDirectUpload: false,
    supportsScheduling: true,
    supportsVisibilityControl: false,
    userInteractionRequired: true,
    notes:
      'Audio podcast distribution via a podcast host and RSS enclosure. Publishing an RSS item is not confirmation that Spotify (or any directory) has ingested it.',
    documentationUrls: [
      'https://support.spotify.com/us/creators/article/getting-your-show-on-spotify/',
    ],
  },
  {
    platform: 'spotify_audio',
    label: 'Spotify (audio via RSS)',
    connectorMode: 'manual_assisted',
    configuredMode: 'manual_assisted',
    supportsDirectUpload: false,
    supportsScheduling: false,
    supportsVisibilityControl: false,
    userInteractionRequired: true,
    notes:
      'Ordinary Spotify availability for audio podcasts is through hosting/RSS submission. Track feed status separately from local publish confirmation.',
    documentationUrls: [
      'https://support.spotify.com/us/creators/article/getting-your-show-on-spotify/',
    ],
  },
  {
    platform: 'spotify_video',
    label: 'Spotify (video podcast)',
    connectorMode: 'manual_assisted',
    configuredMode: 'manual_assisted',
    supportsDirectUpload: false,
    supportsScheduling: false,
    supportsVisibilityControl: false,
    userInteractionRequired: true,
    notes:
      'Spotify video distribution uses Spotify for Creators UI or selected hosting partners via Spotify Distribution API — not a general public MCC upload API. Assisted handoff unless a partner integration is explicitly authorised.',
    documentationUrls: [
      'https://creators.spotify.com/features/video',
      'https://creators.spotify.com/resources/expanding-video-partners-and-platforms',
    ],
  },
];

export function capabilityForPlatform(
  platform: MediaDistributionPlatform,
  configured: {
    youtubeConfigured?: boolean;
    podcastHostConfigured?: boolean;
    spotifyPartnerConfigured?: boolean;
  } = {},
): MediaPlatformCapability {
  const base = MEDIA_PLATFORM_CAPABILITIES.find((row) => row.platform === platform)
    ?? {
      platform,
      label: platform,
      connectorMode: 'unsupported' as const,
      configuredMode: 'unsupported' as const,
      supportsDirectUpload: false,
      supportsScheduling: false,
      supportsVisibilityControl: false,
      userInteractionRequired: true,
      notes: 'Platform not in audited matrix.',
      documentationUrls: [],
    };

  let mode = base.connectorMode;
  if (platform === 'youtube' && configured.youtubeConfigured) mode = base.configuredMode;
  if (platform === 'podcast_rss' && configured.podcastHostConfigured) mode = base.configuredMode;
  if (platform === 'spotify_video' && configured.spotifyPartnerConfigured) {
    // Partner Distribution API is still not a blank cheque for MCC — remain assisted unless adapter lands.
    mode = 'manual_assisted';
  }

  return {
    ...base,
    connectorMode: mode,
    userInteractionRequired: mode !== 'api' || base.userInteractionRequired,
  };
}

export function describePlatformHonesty(configured: {
  youtubeConfigured?: boolean;
  podcastHostConfigured?: boolean;
  spotifyPartnerConfigured?: boolean;
}): string {
  const yt = capabilityForPlatform('youtube', configured);
  const spV = capabilityForPlatform('spotify_video', configured);
  return [
    `YouTube: ${yt.connectorMode} — ${yt.notes}`,
    `Spotify video: ${spV.connectorMode} — ${spV.notes}`,
  ].join(' ');
}
