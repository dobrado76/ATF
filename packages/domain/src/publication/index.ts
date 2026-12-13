export {
  SCIENTIFIC_PAPER_PLATFORMS,
  SCIENTIFIC_PLATFORM_LABELS,
  PLATFORM_URL_HOSTS,
  isScientificPaperPlatform,
  labelForScientificPlatform,
} from './scientificPlatforms.js';
export type { ScientificPaperPlatform } from './scientificPlatforms.js';
export {
  verifyPublicationLink,
  assessArticleMatch,
  urlMatchesPlatform,
} from './linkVerification.js';
export type {
  LinkVerificationResult,
  ArticleMatchState,
  PublicationLike,
} from './linkVerification.js';
export {
  buildScientificPaperPlatformRows,
} from './platformStatus.js';
export {
  buildShoutoutChannelRows,
  buildVideoChannelRows,
} from './outreachStatus.js';
export type { PromotionChannelRow, PromotionLike } from './outreachStatus.js';
export {
  SCIENTIFIC_PAPER_SHOUTOUT_CHANNELS,
  SCIENTIFIC_PAPER_VIDEO_CHANNELS,
  OUTREACH_CHANNEL_LABELS,
  OUTREACH_CHANNEL_HOSTS,
  labelForOutreachChannel,
  promotionMatchesChannel,
  allScientificPaperPromotionChannels,
} from './outreachChannels.js';
export type { ScientificPlatformRow, PublicationAppealScore } from './platformStatus.js';
