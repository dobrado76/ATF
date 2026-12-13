import type { Personality, ResolvedPersonality, TraitMap } from './types.js';
import { TRAIT_DEFAULTS } from './types.js';

function mergeTraits(...maps: Array<TraitMap | undefined>): TraitMap {
  const out: TraitMap = { ...TRAIT_DEFAULTS };
  for (const map of maps) {
    if (!map) continue;
    for (const [key, value] of Object.entries(map)) {
      if (typeof value === 'number' && value >= 0 && value <= 1) out[key] = value;
    }
  }
  return out;
}

function mergeLists(...lists: Array<string[] | undefined>): string[] | undefined {
  const merged = lists.flatMap((list) => list ?? []);
  return merged.length ? [...new Set(merged)] : undefined;
}

function mergeRecord<T extends Record<string, unknown>>(...parts: Array<T | undefined>): T {
  return Object.assign({}, ...parts.filter(Boolean)) as T;
}

/**
 * Flatten inheritance. Later bases override earlier ones; the concrete personality wins last.
 * Depth is capped at 4. Cycles throw.
 */
export function resolvePersonality(
  id: string,
  lookup: (id: string) => Personality | undefined,
  now: string,
): ResolvedPersonality {
  const seen = new Set<string>();
  const chain: Personality[] = [];

  const walk = (currentId: string, depth: number): void => {
    if (depth > 4) throw new Error(`Inheritance for “${id}” is deeper than 4 bases.`);
    if (seen.has(currentId)) throw new Error(`Inheritance cycle involving “${currentId}”.`);
    const node = lookup(currentId);
    if (!node) throw new Error(`Personality “${currentId}” was not found.`);
    seen.add(currentId);
    for (const base of node.extends ?? []) walk(base, depth + 1);
    chain.push(node);
  };
  walk(id, 0);

  const layers = chain;
  const last = layers.at(-1)!;
  const profileScalars = mergeRecord(...layers.map((item) => {
    const { preferredGenres: _g, favouriteTopics: _f, dislikedElements: _d, motivations: _m, expectations: _e, languages: _l, ...rest } = item.profile;
    return rest;
  }));
  const resolved: ResolvedPersonality = {
    schema: last.schema,
    schemaVersion: last.schemaVersion,
    id: last.id,
    version: last.version,
    name: last.name,
    description: last.description,
    status: last.status,
    tags: mergeLists(...layers.map((item) => item.tags)),
    ...(last.collectionId ? { collectionId: last.collectionId } : {}),
    ...(last.author ? { author: last.author } : {}),
    ...(last.avatar ? { avatar: last.avatar } : {}),
    ...(last.createdAt ? { createdAt: last.createdAt } : {}),
    updatedAt: last.updatedAt ?? now,
    profile: {
      ...profileScalars,
      ...(mergeLists(...layers.map((item) => item.profile.preferredGenres)) ? { preferredGenres: mergeLists(...layers.map((item) => item.profile.preferredGenres)) } : {}),
      ...(mergeLists(...layers.map((item) => item.profile.favouriteTopics)) ? { favouriteTopics: mergeLists(...layers.map((item) => item.profile.favouriteTopics)) } : {}),
      ...(mergeLists(...layers.map((item) => item.profile.dislikedElements)) ? { dislikedElements: mergeLists(...layers.map((item) => item.profile.dislikedElements)) } : {}),
      ...(mergeLists(...layers.map((item) => item.profile.motivations)) ? { motivations: mergeLists(...layers.map((item) => item.profile.motivations)) } : {}),
      ...(mergeLists(...layers.map((item) => item.profile.expectations)) ? { expectations: mergeLists(...layers.map((item) => item.profile.expectations)) } : {}),
      ...(mergeLists(...layers.map((item) => item.profile.languages)) ? { languages: mergeLists(...layers.map((item) => item.profile.languages)) } : {}),
    },
    traits: mergeTraits(...layers.map((item) => item.traits)),
    behaviour: {
      ...mergeRecord(...layers.map((item) => {
        const { attentionTriggers: _a, disengagementTriggers: _d, ...rest } = item.behaviour;
        return rest;
      })),
      ...(mergeLists(...layers.map((item) => item.behaviour.attentionTriggers)) ? { attentionTriggers: mergeLists(...layers.map((item) => item.behaviour.attentionTriggers)) } : {}),
      ...(mergeLists(...layers.map((item) => item.behaviour.disengagementTriggers)) ? { disengagementTriggers: mergeLists(...layers.map((item) => item.behaviour.disengagementTriggers)) } : {}),
    },
    knowledge: {
      spoilerPolicy: 'submitted_content_only',
      ...mergeRecord(...layers.map((item) => item.knowledge as Record<string, unknown>)),
      subjectFamiliarity: mergeTraits(...layers.map((item) => item.knowledge.subjectFamiliarity)),
    } as ResolvedPersonality['knowledge'],
    applicability: {
      contentTypes: mergeLists(...layers.map((item) => item.applicability.contentTypes)),
      audienceTags: mergeLists(...layers.map((item) => item.applicability.audienceTags)),
      families: mergeLists(...layers.map((item) => item.applicability.families)),
      objectives: mergeLists(...layers.map((item) => item.applicability.objectives)),
      incompatible: mergeLists(...layers.map((item) => item.applicability.incompatible)),
    },
    reviewGuidance: {
      ...mergeRecord(...layers.map((item) => {
        if (!item.reviewGuidance) return undefined;
        const { focus: _f, ...rest } = item.reviewGuidance;
        return rest;
      })),
      ...(mergeLists(...layers.map((item) => item.reviewGuidance?.focus)) ? { focus: mergeLists(...layers.map((item) => item.reviewGuidance?.focus)) } : {}),
    },
    resolvedFrom: layers.map((item) => `${item.id}@${item.version}`),
    resolvedAt: now,
  };
  return resolved;
}

/** Jaccard distance on audience tags + genres + top traits for near-duplicate detection. */
export function personalityOverlap(a: Personality, b: Personality): number {
  const bag = (p: Personality) => new Set([
    ...(p.tags ?? []),
    ...(p.profile.preferredGenres ?? []),
    ...(p.applicability.audienceTags ?? []),
    p.behaviour.readingStyle ?? '',
    p.behaviour.feedbackStyle ?? '',
    ...Object.entries(p.traits)
      .filter(([, v]) => v >= 0.75 || v <= 0.25)
      .map(([k, v]) => `${k}:${v >= 0.75 ? 'high' : 'low'}`),
  ].filter(Boolean));
  const left = bag(a);
  const right = bag(b);
  if (!left.size && !right.size) return 0;
  let inter = 0;
  for (const item of left) if (right.has(item)) inter += 1;
  return inter / (left.size + right.size - inter);
}
