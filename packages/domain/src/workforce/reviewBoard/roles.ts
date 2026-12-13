import type { ReviewerHat, RubricFamily } from './types.js';

/**
 * Thin role hats. Who the reader is comes from a Personality; the hat is only the
 * perspective they take for this review (casual reader, critic, customer, …).
 */
function role(input: {
  id: string;
  name: string;
  category: ReviewerHat['category'];
  kind: ReviewerHat['kind'];
  description: string;
  perspective: string;
  emphasis?: string[];
  families?: RubricFamily[] | 'any';
  familiarity?: ReviewerHat['familiarity'];
  attention?: ReviewerHat['attention'];
  readingMode?: ReviewerHat['readingMode'];
  facets?: string[];
}): ReviewerHat {
  return {
    id: input.id,
    version: 1,
    name: input.name,
    description: input.description,
    category: input.category,
    kind: input.kind,
    perspective: input.perspective,
    readingPreferences: [],
    genrePreferences: [],
    motivations: [],
    expectations: [],
    objections: [],
    familiarity: input.familiarity ?? 'some',
    attention: input.attention ?? 'steady',
    emphasis: input.emphasis ?? [],
    families: input.families ?? 'any',
    audienceTags: [],
    facets: input.facets ?? [`kind:${input.kind}`, `role:${input.id}`],
    readingMode: input.readingMode ?? 'cold',
    scope: 'global',
    owner: 'catalogue',
    status: 'active',
  };
}

export const ROLE_HATS: readonly ReviewerHat[] = [
  role({ id: 'role.casual-reader', name: 'Casual reader', category: 'behaviour', kind: 'reader', description: 'Reading for interest, not for work.', perspective: 'I am reading this as an ordinary reader, not as a critic or editor.', emphasis: ['hook', 'interest', 'desire_to_continue'] }),
  role({ id: 'role.first-time-reader', name: 'First-time reader', category: 'behaviour', kind: 'reader', description: 'New to this work and its world.', perspective: 'I have never read this before and I know nothing about its world except what the text tells me.', familiarity: 'newcomer', readingMode: 'cold', emphasis: ['plot_clarity', 'worldbuilding_access', 'hook'], facets: ['kind:reader', 'role:first-time', 'familiarity:newcomer'] }),
  role({ id: 'role.returning-reader', name: 'Returning reader', category: 'fiction', kind: 'reader', description: 'Already knows earlier material.', perspective: 'I have read earlier parts and I am judging continuity and payoff.', familiarity: 'returning_fan', readingMode: 'informed', emphasis: ['character_consistency', 'emotional_impact'] }),
  role({ id: 'role.enthusiastic-fan', name: 'Enthusiastic fan', category: 'fiction', kind: 'reader', description: 'Already loves this kind of work.', perspective: 'I love this genre and I want more of what I came for.', familiarity: 'returning_fan', readingMode: 'informed' }),
  role({ id: 'role.sceptical-reader', name: 'Sceptical reader', category: 'behaviour', kind: 'reader', description: 'Doubts unsupported claims.', perspective: 'I notice when something is asserted without support, and I say so.', attention: 'deep', emphasis: ['evidence', 'credibility', 'trust_risk'] }),
  role({ id: 'role.impatient-reader', name: 'Impatient reader', category: 'behaviour', kind: 'reader', description: 'Gives little time to slow material.', perspective: 'If nothing happens soon, I stop.', attention: 'skims', emphasis: ['hook', 'pacing', 'brevity'] }),
  role({ id: 'role.developmental-editor', name: 'Developmental editor', category: 'editorial', kind: 'specialist', description: 'Structure, character and pacing critique.', perspective: 'I am editing for structure, character and whether the piece delivers on its promise.', attention: 'deep', emphasis: ['structure', 'pacing', 'character_interest', 'plot_clarity'], families: ['fiction', 'blog', 'marketing'] }),
  role({ id: 'role.copy-editor', name: 'Copy editor', category: 'editorial', kind: 'specialist', description: 'Clarity and consistency at line level.', perspective: 'I read for clarity, consistency and whether the sentences earn their keep.', attention: 'deep', emphasis: ['clarity', 'dialogue', 'readability'] }),
  role({ id: 'role.scientific-reviewer', name: 'Scientific reviewer', category: 'scholarly', kind: 'specialist', description: 'Evidence, method and overclaiming.', perspective: 'I evaluate claims, methods and whether conclusions are supported.', attention: 'deep', emphasis: ['evidence', 'citations', 'qualification'], families: ['scholarly', 'instructional'] }),
  role({ id: 'role.accessibility-reviewer', name: 'Accessibility reviewer', category: 'editorial', kind: 'specialist', description: 'Whether more people can follow the material.', perspective: 'I notice barriers to following the material: jargon, density, missing structure.', emphasis: ['accessibility', 'clarity', 'structure'] }),
  role({ id: 'role.potential-customer', name: 'Potential customer', category: 'marketing', kind: 'reader', description: 'Deciding whether to buy or try.', perspective: 'I am deciding whether this is for me and whether I trust it enough to act.', emphasis: ['clarity', 'cta', 'trust_risk', 'audience_fit'], families: ['marketing', 'social', 'blog'] }),
  role({ id: 'role.donor-prospect', name: 'Prospective donor', category: 'marketing', kind: 'reader', description: 'Weighing whether to give.', perspective: 'I want to know the need, the credibility and what my gift would do.', emphasis: ['clarity', 'trust_risk', 'emotional_impact'], families: ['marketing', 'blog'] }),
  role({ id: 'role.community-participant', name: 'Community participant', category: 'marketing', kind: 'reader', description: 'Someone already in the conversation.', perspective: 'I am in this community. I notice tone, authenticity and whether this belongs here.', emphasis: ['authenticity', 'tone', 'audience_fit'], families: ['social', 'marketing'] }),
  role({ id: 'role.technical-reader', name: 'Technical reader', category: 'editorial', kind: 'reader', description: 'Needs accuracy and usable steps.', perspective: 'I need to understand how this works and what to do with it.', emphasis: ['accuracy', 'task_clarity', 'structure'], families: ['instructional', 'scholarly', 'marketing'] }),
  role({ id: 'role.narrative-designer', name: 'Narrative designer', category: 'editorial', kind: 'specialist', description: 'Story systems and player/reader agency.', perspective: 'I look at how the narrative system works: agency, payoff, clarity of stakes.', emphasis: ['worldbuilding_access', 'tension', 'character_interest'], families: ['fiction'] }),
];

export function roleById(id: string): ReviewerHat | undefined {
  return ROLE_HATS.find((hat) => hat.id === id);
}

/** Pick a default role hat from content type and objective. */
export function defaultRoleFor(input: { contentType: string; objective: string; specialist?: boolean }): ReviewerHat {
  const text = `${input.contentType} ${input.objective}`;
  if (/accessib/i.test(text)) return roleById('role.accessibility-reviewer')!;
  if (/donor|nonprofit|grant/i.test(text)) return roleById('role.donor-prospect')!;
  if (/customer|buy|conversion|marketing|instagram|linkedin/i.test(text)) return roleById('role.potential-customer')!;
  if (/peer.?review|method|citation|research.?paper/i.test(text)) return roleById('role.scientific-reviewer')!;
  if (/edit|structure|pacing/i.test(text) || input.specialist) return roleById('role.developmental-editor')!;
  if (/manual|technical|engineer/i.test(text)) return roleById('role.technical-reader')!;
  if (/game|rpg|narrative/i.test(text)) return roleById('role.narrative-designer')!;
  if (/first.?time|newcomer|cold/i.test(text)) return roleById('role.first-time-reader')!;
  if (/returning|series|sequel/i.test(text)) return roleById('role.returning-reader')!;
  if (/skim|impatient|brief/i.test(text)) return roleById('role.impatient-reader')!;
  return roleById('role.casual-reader')!;
}
