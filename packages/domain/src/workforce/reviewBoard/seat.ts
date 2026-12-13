import type { ResolvedPersonality } from '../../personalities/types.js';
import { effectiveReadingMode } from './hats.js';
import type { ReadingMode, ReviewHatSnapshot, ReviewerHat } from './types.js';

/**
 * Compose a review seat: who (personality) + role (hat) + reading mode.
 * The resolved personality is snapshotted so later edits do not rewrite history.
 */
export function seatFromPersonality(input: {
  personality: ResolvedPersonality;
  hat: ReviewerHat;
  target: boolean;
  because: string;
  requestedMode?: ReadingMode;
  hasContext: boolean;
}): ReviewHatSnapshot {
  const { personality: p, hat } = input;
  const familiarity = p.knowledge.spoilerPolicy === 'submitted_content_only' && (p.traits.needForClarity ?? 0.5) >= 0.7
    ? 'newcomer'
    : hat.familiarity;
  const attention = /skim|fast/i.test(p.behaviour.readingStyle ?? '')
    ? 'skims'
    : /deep|reflect/i.test(p.behaviour.readingStyle ?? '')
      ? 'deep'
      : hat.attention;
  const mode = effectiveReadingMode(
    { ...hat, familiarity, readingMode: hat.readingMode },
    input.requestedMode,
    input.hasContext && p.knowledge.spoilerPolicy !== 'submitted_content_only',
  );
  return {
    ...hat,
    id: `${p.id}::${hat.id}`,
    name: p.name,
    description: p.description,
    perspective: hat.perspective,
    lifeStage: typeof p.profile.lifeStage === 'string' ? p.profile.lifeStage : hat.lifeStage,
    expertise: typeof p.profile.education === 'string' ? p.profile.education : hat.expertise,
    readingPreferences: p.profile.favouriteTopics ?? hat.readingPreferences,
    genrePreferences: p.profile.preferredGenres ?? hat.genrePreferences,
    motivations: p.profile.motivations ?? hat.motivations,
    expectations: p.profile.expectations ?? hat.expectations,
    objections: p.profile.dislikedElements ?? hat.objections,
    familiarity,
    attention,
    emphasis: p.reviewGuidance?.focus?.length ? p.reviewGuidance.focus : hat.emphasis,
    audienceTags: [...new Set([...(p.tags ?? []), ...(p.applicability.audienceTags ?? []), ...hat.audienceTags])],
    facets: [...new Set([...hat.facets, ...(p.tags ?? []).map((tag) => `tag:${tag}`), `personality:${p.id}`])],
    readingMode: mode,
    mode,
    target: input.target,
    selectedBecause: input.because,
    personalityId: p.id,
    personalityVersion: p.version,
    personalitySnapshot: p as unknown as Record<string, unknown>,
  };
}
