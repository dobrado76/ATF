import type { ContentFormat, ContentStage, EditorialProfileId } from './types.js';

/** Full editorial pipeline — not every item needs every stage. */
export const FULL_CONTENT_PIPELINE: readonly ContentStage[] = [
  'brief',
  'research',
  'outline',
  'draft',
  'internal_review',
  'revision',
  'human_approval',
  'scheduled_or_published',
  'performance_evaluation',
] as const;

export function pipelineForFormat(format: ContentFormat): ContentStage[] {
  switch (format) {
    case 'full_article':
    case 'short_essay':
    case 'research_summary':
      return [...FULL_CONTENT_PIPELINE];
    case 'newsletter_digest':
    case 'video_script':
    case 'podcast_outline':
      return ['brief', 'outline', 'draft', 'internal_review', 'human_approval', 'scheduled_or_published', 'performance_evaluation'];
    case 'linkedin_post':
    case 'social_thread':
    case 'promotional_description':
    case 'event_announcement':
      return ['brief', 'draft', 'human_approval', 'scheduled_or_published', 'performance_evaluation'];
    case 'community_contribution':
    case 'forum_reply':
      return ['brief', 'research', 'draft', 'internal_review', 'human_approval', 'scheduled_or_published', 'performance_evaluation'];
    default:
      return ['brief', 'draft', 'human_approval', 'scheduled_or_published'];
  }
}

export function advanceStage(current: ContentStage, pipeline: readonly ContentStage[]): ContentStage | null {
  const index = pipeline.indexOf(current);
  if (index < 0 || index >= pipeline.length - 1) return null;
  return pipeline[index + 1]!;
}

export function stageRequiresHumanApproval(stage: ContentStage): boolean {
  return stage === 'human_approval' || stage === 'scheduled_or_published';
}

/** Channel-specific editorial profiles — never one generic cross-post. */
export function defaultProfileForFormat(format: ContentFormat): EditorialProfileId {
  switch (format) {
    case 'full_article':
    case 'short_essay':
    case 'research_summary':
      return 'owned_article';
    case 'newsletter_digest':
      return 'owned_newsletter';
    case 'linkedin_post':
      return 'professional_linkedin';
    case 'community_contribution':
      return 'scientific_discussion';
    case 'forum_reply':
      return 'philosophy_forum';
    default:
      return 'professional_linkedin';
  }
}

export function editorialGuidance(profile: EditorialProfileId): string {
  switch (profile) {
    case 'scientific_discussion':
      return 'Evidence-led; cite sources; distinguish fact from opinion; no promotional CTA required.';
    case 'philosophy_forum':
      return 'Substantive argument first; contribution must stand without a website link; disclose affiliation if relevant.';
    case 'professional_linkedin':
      return 'Short professional insight; avoid spammy repetition; one clear idea.';
    case 'owned_newsletter':
      return 'Curated valuable update for existing audience; preserve original publication dates where applicable.';
    case 'owned_article':
      return 'Editorial depth; Context Seeds for voice; do not invent findings or canon.';
    case 'community_reply':
      return 'Answer the actual discussion; valuable without promotional links; respect community rules.';
  }
}
