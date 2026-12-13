import { createHash } from 'node:crypto';
import type { Personality } from './types.js';
import { personalityOverlap } from './resolve.js';

export type PersonalityCandidate = {
  personality: Personality;
  score: number;
  target: boolean;
  reasons: string[];
};

export type PersonalityPanelSelection = {
  hats: PersonalityCandidate[];
  rationale: string;
  seed: string;
};

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function seedNumber(seed: string): number {
  return Number.parseInt(createHash('sha256').update(seed).digest('hex').slice(0, 8), 16);
}

const WORDS: Array<[RegExp, string]> = [
  [/\bya\b|young.?adult|teen/i, 'ya'],
  [/\bfantasy|magic|quest/i, 'fantasy'],
  [/\bmystery|detective|crime/i, 'mystery'],
  [/\bscience.?fiction|\bsf\b|speculative/i, 'sf'],
  [/\bphilosoph/i, 'philosophy'],
  [/\bscience|research|paper/i, 'science'],
  [/\btechnical|engineer|manual/i, 'technical'],
  [/\bmarketing|customer|buyer/i, 'marketing'],
  [/\bdonor|nonprofit|grant/i, 'donor'],
  [/\blinkedin/i, 'linkedin'],
  [/\binstagram|social/i, 'social'],
  [/\bgame|rpg|narrative design/i, 'game'],
  [/\bchild|middle.?grade|young reader/i, 'young'],
];

export function audienceTagsFromText(text: string): string[] {
  return WORDS.filter(([pattern]) => pattern.test(text)).map(([, tag]) => tag);
}

/**
 * Select complementary personalities. Deterministic for a given seed. Diversity is about
 * reading expectations and traits, not demographic box-ticking.
 */
export function selectPersonalityPanel(input: {
  personalities: readonly Personality[];
  contentType: string;
  intendedAudience: string;
  objective: string;
  count: number;
  required?: string[];
  excluded?: string[];
  /** Reproducible selection. Same seed + catalogue → same panel. */
  seed?: string;
}): PersonalityPanelSelection {
  const seed = input.seed ?? createHash('sha256').update(JSON.stringify({
    contentType: input.contentType,
    intendedAudience: input.intendedAudience,
    objective: input.objective,
    count: input.count,
    required: input.required ?? [],
    excluded: input.excluded ?? [],
  })).digest('hex').slice(0, 16);
  const random = mulberry32(seedNumber(seed));
  const wanted = new Set([...audienceTagsFromText(`${input.intendedAudience} ${input.objective}`), input.contentType]);
  const excluded = new Set(input.excluded ?? []);
  const count = Math.max(1, Math.min(input.count, 15));

  const scored: PersonalityCandidate[] = input.personalities
    .filter((p) => p.status === 'active' && !excluded.has(p.id))
    .filter((p) => {
      const types = p.applicability.contentTypes ?? [];
      return !types.length || types.includes(input.contentType) || types.includes('other');
    })
    .map((personality) => {
      const tags = new Set([...(personality.tags ?? []), ...(personality.applicability.audienceTags ?? []), ...(personality.profile.preferredGenres ?? [])]);
      const hits = [...wanted].filter((tag) => tags.has(tag) || [...tags].some((t) => t.includes(tag) || tag.includes(t)));
      const target = hits.length > 0 && audienceTagsFromText(input.intendedAudience).some((tag) => tags.has(tag) || [...tags].some((t) => t.includes(tag)));
      const reasons = hits.map((tag) => `Matches “${tag}”.`);
      if (personality.behaviour.readingStyle === 'skimming' && /pace|skim|brief|hook/i.test(input.objective)) reasons.push('Skimming style fits a pacing check.');
      const jitter = random() * 0.01;
      return { personality, score: hits.length * 10 + (target ? 5 : 0) + jitter, target, reasons: reasons.length ? reasons : ['Adds a different reading expectation.'] };
    })
    .sort((a, b) => b.score - a.score || a.personality.id.localeCompare(b.personality.id));

  const picked: PersonalityCandidate[] = [];
  const required = (input.required ?? []).flatMap((id) => {
    const found = scored.find((item) => item.personality.id === id);
    return found ? [found] : [];
  });
  for (const item of required) {
    if (picked.length < count) picked.push(item);
  }

  const take = (predicate: (item: PersonalityCandidate) => boolean) => {
    for (const item of scored) {
      if (picked.length >= count) return;
      if (picked.some((p) => p.personality.id === item.personality.id)) continue;
      if (!predicate(item)) continue;
      if (picked.some((p) => personalityOverlap(p.personality, item.personality) >= 0.75)) continue;
      picked.push(item);
    }
  };

  take((item) => item.target);
  if (count >= 3) take((item) => !item.target || item.personality.profile.readingExperience === 'newcomer' || (item.personality.traits.needForClarity ?? 0) >= 0.7);
  if (count >= 4) take((item) => (item.personality.traits.analyticalDepth ?? 0) >= 0.7 || (item.personality.tags ?? []).includes('editor'));
  take(() => true);

  return {
    seed,
    hats: picked.slice(0, count),
    rationale: `Selected ${picked.length} personalities for “${input.contentType}” (seed ${seed}). Target-audience tags: ${[...wanted].join(', ') || 'none'}.`,
  };
}
