import type { ReviewContentType, Rubric, RubricFamily } from './types.js';

const c = (id: string, label: string, question: string, flags: { audienceFit?: boolean; comprehension?: boolean; interest?: boolean } = {}) => ({ id, label, question, ...flags });

export const RUBRICS: Record<RubricFamily, Rubric> = {
  fiction: {
    family: 'fiction',
    label: 'Fiction',
    criteria: [
      c('hook', 'Opening hook', 'Did the opening make you want to keep reading?', { interest: true }),
      c('character_interest', 'Character interest', 'Did you care about the characters?', { interest: true }),
      c('character_consistency', 'Character consistency', 'Did characters behave in ways that made sense to you?'),
      c('pacing', 'Pacing', 'Did it move at a speed that kept you with it?', { interest: true }),
      c('plot_clarity', 'Plot clarity', 'Could you follow what was happening and why?', { comprehension: true }),
      c('emotional_impact', 'Emotional impact', 'Did it make you feel something?'),
      c('dialogue', 'Dialogue', 'Did the dialogue sound right and do work?'),
      c('worldbuilding_access', 'Worldbuilding clarity', 'Could you picture the world without being buried in it?', { comprehension: true }),
      c('originality', 'Originality', 'Did it feel fresh to you?'),
      c('tension', 'Narrative tension', 'Did you feel something was at stake?', { interest: true }),
      c('desire_to_continue', 'Desire to continue', 'Would you read the next chapter?', { interest: true, audienceFit: true }),
      c('audience_fit', 'Audience fit', 'Is this written for someone like you?', { audienceFit: true }),
    ],
  },
  scholarly: {
    family: 'scholarly',
    label: 'Scientific or philosophical',
    criteria: [
      c('conceptual_clarity', 'Conceptual clarity', 'Were the key ideas clear to you?', { comprehension: true }),
      c('coherence', 'Logical coherence', 'Did the argument hold together?'),
      c('evidence', 'Evidence', 'Were claims supported?'),
      c('citations', 'Citation quality', 'Were sources appropriate and traceable?'),
      c('accessibility', 'Accessibility', 'Could you follow it with your background?', { comprehension: true, audienceFit: true }),
      c('interest', 'Intellectual interest', 'Did it hold your attention and make you think?', { interest: true }),
      c('structure', 'Argument structure', 'Was the argument well ordered?'),
      c('novelty', 'Perceived novelty', 'Did it say something you had not met before?'),
      c('qualification', 'Appropriate qualification', 'Were limits and uncertainty stated honestly?'),
      c('audience_fit', 'Audience fit', 'Is this pitched for someone like you?', { audienceFit: true }),
    ],
  },
  blog: {
    family: 'blog',
    label: 'Blog',
    criteria: [
      c('opening', 'Opening engagement', 'Did the first lines pull you in?', { interest: true }),
      c('clarity', 'Clarity', 'Was it easy to understand?', { comprehension: true }),
      c('structure', 'Structure', 'Was it easy to find your way through?'),
      c('relevance', 'Relevance', 'Did it matter to you?', { audienceFit: true }),
      c('credibility', 'Credibility', 'Did you trust it?'),
      c('readability', 'Readability', 'Was it comfortable to read?', { comprehension: true }),
      c('connection', 'Personal connection', 'Did you feel a person behind it?'),
      c('takeaway', 'Takeaway value', 'Did you leave with something useful?'),
      c('share', 'Desire to share or explore', 'Would you share it or read more?', { interest: true, audienceFit: true }),
    ],
  },
  social: {
    family: 'social',
    label: 'Social media',
    criteria: [
      c('hook', 'Immediate hook', 'Would you stop scrolling?', { interest: true }),
      c('clarity', 'Clarity', 'Did you get the point at a glance?', { comprehension: true }),
      c('brevity', 'Brevity', 'Was it the right length for the platform?'),
      c('relevance', 'Audience relevance', 'Is it for someone like you?', { audienceFit: true }),
      c('authenticity', 'Authenticity', 'Did it sound genuine?'),
      c('readability', 'Readability', 'Was it easy to read on a phone?', { comprehension: true }),
      c('platform_fit', 'Platform suitability', 'Does it fit where it will appear?'),
      c('engagement', 'Engagement potential', 'Would you like, reply or save it?', { interest: true }),
      c('cta', 'Call to action', 'Was the ask clear and appropriate?'),
      c('promo_risk', 'Not too promotional', 'Did it avoid feeling like an ad or irrelevant?'),
    ],
  },
  video: {
    family: 'video',
    label: 'Video script',
    criteria: [
      c('opening', 'Opening interest', 'Would you keep watching after the first seconds?', { interest: true }),
      c('flow', 'Narrative flow', 'Did it move naturally from point to point?'),
      c('comprehension', 'Comprehension', 'Could you follow it by ear?', { comprehension: true }),
      c('pacing', 'Pacing', 'Was it the right speed?', { interest: true }),
      c('spoken', 'Spoken-language suitability', 'Does it sound right said aloud?'),
      c('visual_support', 'Visual support', 'Do the visuals carry their share?'),
      c('retention', 'Retention potential', 'Would you watch to the end?', { interest: true, audienceFit: true }),
      c('closing', 'Closing effectiveness', 'Did the ending land?'),
    ],
  },
  marketing: {
    family: 'marketing',
    label: 'Marketing and product',
    criteria: [
      c('hook', 'Hook', 'Did it get your attention?', { interest: true }),
      c('clarity', 'Clarity of offer', 'Do you know what is offered and for whom?', { comprehension: true }),
      c('relevance', 'Relevance', 'Does it speak to a need you have?', { audienceFit: true }),
      c('credibility', 'Credibility', 'Did the claims feel supported?'),
      c('tone', 'Tone', 'Did the voice suit the brand and you?'),
      c('differentiation', 'Differentiation', 'Did it stand out from alternatives?'),
      c('cta', 'Call to action', 'Is the next step clear and reasonable?'),
      c('trust_risk', 'Trust risk', 'Did anything feel exaggerated or off-putting?'),
    ],
  },
  instructional: {
    family: 'instructional',
    label: 'Instructions, manuals and proposals',
    criteria: [
      c('task_clarity', 'Task clarity', 'Could you do what it asks?', { comprehension: true }),
      c('structure', 'Structure', 'Could you find what you needed?'),
      c('accuracy', 'Apparent accuracy', 'Did anything look wrong or inconsistent?'),
      c('terminology', 'Terminology', 'Were terms explained or familiar?', { comprehension: true }),
      c('completeness', 'Completeness', 'Was anything missing that you needed?'),
      c('safety', 'Warnings and limits', 'Were risks and limits clear?'),
      c('tone', 'Tone', 'Was it appropriately professional?'),
      c('audience_fit', 'Audience fit', 'Is it pitched at someone like you?', { audienceFit: true }),
    ],
  },
  general: {
    family: 'general',
    label: 'General',
    criteria: [
      c('opening', 'Opening', 'Did the start make you want to continue?', { interest: true }),
      c('clarity', 'Clarity', 'Was it easy to understand?', { comprehension: true }),
      c('structure', 'Structure', 'Was it well organised?'),
      c('credibility', 'Credibility', 'Did you trust it?'),
      c('interest', 'Interest', 'Did it hold your attention?', { interest: true }),
      c('audience_fit', 'Audience fit', 'Is it for someone like you?', { audienceFit: true }),
    ],
  },
};

const FAMILY_BY_TYPE: Record<ReviewContentType, RubricFamily> = {
  fiction_excerpt: 'fiction',
  fiction_chapter: 'fiction',
  short_story: 'fiction',
  manuscript: 'fiction',
  research_paper: 'scholarly',
  technical_article: 'scholarly',
  philosophical_essay: 'scholarly',
  educational_material: 'instructional',
  blog_post: 'blog',
  newsletter: 'blog',
  social_post: 'social',
  instagram_post: 'social',
  linkedin_post: 'social',
  community_reply: 'social',
  marketing_copy: 'marketing',
  product_description: 'marketing',
  web_page: 'marketing',
  video_script: 'video',
  technical_manual: 'instructional',
  proposal: 'instructional',
  donor_communication: 'blog',
  grant_summary: 'scholarly',
  business_communication: 'instructional',
  other: 'general',
};

export function rubricFamilyFor(type: ReviewContentType): RubricFamily {
  return FAMILY_BY_TYPE[type] ?? 'general';
}

export function rubricFor(type: ReviewContentType): Rubric {
  return RUBRICS[rubricFamilyFor(type)];
}

/** Score anchors every hat is told to use. Scores are structured judgements, not probabilities. */
export const SCORE_ANCHORS: ReadonlyArray<{ min: number; max: number; meaning: string }> = [
  { min: 0, max: 20, meaning: 'Does not work for me at all; I would stop.' },
  { min: 21, max: 40, meaning: 'Mostly does not work for me; I would struggle to continue.' },
  { min: 41, max: 60, meaning: 'Mixed: parts work, parts lose me.' },
  { min: 61, max: 80, meaning: 'Works for me, with noticeable issues.' },
  { min: 81, max: 100, meaning: 'Works very well for me; little I would change.' },
];
