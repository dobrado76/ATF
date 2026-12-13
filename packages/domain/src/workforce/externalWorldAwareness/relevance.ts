import type { ExternalObservation, RecommendedAction, WatchInterest } from './types.js';

export type RelevanceContext = {
  projectTitles: string[];
  installedSoftware: string[];
  modelIds: string[];
  skillIds: string[];
  objectiveTitles: string[];
  capabilityGaps: string[];
  technicalDebt: string[];
  preferenceKeywords: string[];
  interests: WatchInterest[];
};

/**
 * Assess relevance against organisational state.
 * Do not generate proposals merely because a popular technology was released.
 */
export function evaluateRelevance(input: {
  observation: ExternalObservation;
  context: RelevanceContext;
}): {
  score: number;
  reasons: string[];
  popularityOnly: boolean;
  recommendedAction: RecommendedAction;
  affectedEntities: Array<{ kind: string; id: string; title?: string }>;
  watchInterestIds: string[];
} {
  const text = `${input.observation.title} ${input.observation.summary} ${JSON.stringify(input.observation.structured ?? {})}`.toLowerCase();
  const reasons: string[] = [];
  const affected: Array<{ kind: string; id: string; title?: string }> = [];
  let score = 0;

  const enabledInterests = input.context.interests.filter((i) => i.enabled);
  const matchedInterests = enabledInterests.filter((interest) =>
    interest.keywords.some((kw) => text.includes(kw.toLowerCase()))
    || text.includes(interest.title.toLowerCase().slice(0, 12)));
  for (const interest of matchedInterests) {
    score += 15;
    reasons.push(`Matches watch interest “${interest.title}”`);
  }

  for (const model of input.context.modelIds) {
    if (model && text.includes(model.toLowerCase())) {
      score += 25;
      reasons.push(`Affects configured model ${model}`);
      affected.push({ kind: 'model', id: model, title: model });
    }
  }
  for (const soft of input.context.installedSoftware) {
    if (soft && text.includes(soft.toLowerCase())) {
      score += 20;
      reasons.push(`Affects installed software ${soft}`);
      affected.push({ kind: 'software', id: soft, title: soft });
    }
  }
  for (const gap of input.context.capabilityGaps) {
    if (gap && text.includes(gap.toLowerCase().slice(0, 16))) {
      score += 18;
      reasons.push(`Related to capability gap: ${gap}`);
      affected.push({ kind: 'capability_gap', id: gap });
    }
  }
  for (const obj of input.context.objectiveTitles) {
    const tokens = obj.toLowerCase().split(/\s+/).filter((t) => t.length > 4);
    if (tokens.some((t) => text.includes(t))) {
      score += 12;
      reasons.push(`Related to objective: ${obj}`);
      affected.push({ kind: 'objective', id: obj, title: obj });
    }
  }
  for (const debt of input.context.technicalDebt) {
    if (debt && text.includes(debt.toLowerCase().slice(0, 12))) {
      score += 10;
      reasons.push(`Touches known technical debt: ${debt}`);
    }
  }

  if (input.observation.changeKind === 'security_vulnerability') {
    score += affected.length ? 30 : 5;
    reasons.push(affected.length ? 'Security advisory with internal exposure' : 'Security advisory without clear internal exposure');
  }
  if (input.observation.changeKind === 'price_change' && affected.length) {
    score += 15;
    reasons.push('Price change on a used provider/product');
  }
  if (input.observation.changeKind === 'deprecation' && affected.length) {
    score += 22;
    reasons.push('Deprecation affecting current configuration');
  }

  const popularCue = /trending|viral|hype|everyone.?is.?using|popular/i.test(text);
  const popularityOnly = popularCue && score < 20 && matchedInterests.length === 0 && affected.length === 0;
  if (popularityOnly) {
    reasons.push('Popular technology signal without organisational relevance — no proposal.');
    score = Math.min(score, 5);
  }

  // Authority weighting — aggregators are weaker than official
  if (input.observation.authority === 'official' || input.observation.authority === 'primary') score += 5;
  if (input.observation.authority === 'aggregator') score -= 3;

  const recommendedAction = recommendAction({
    score,
    popularityOnly,
    changeKind: input.observation.changeKind,
    hasAffected: affected.length > 0,
  });

  return {
    score: Math.max(0, Math.min(100, score)),
    reasons,
    popularityOnly,
    recommendedAction,
    affectedEntities: affected.slice(0, 12),
    watchInterestIds: matchedInterests.map((i) => i.id),
  };
}

function recommendAction(input: {
  score: number;
  popularityOnly: boolean;
  changeKind: ExternalObservation['changeKind'];
  hasAffected: boolean;
}): RecommendedAction {
  if (input.popularityOnly || input.score < 12) return 'none';
  if (input.changeKind === 'security_vulnerability' && input.hasAffected) return 'security_review';
  if (input.changeKind === 'price_change' || input.changeKind === 'api_change' || input.changeKind === 'deprecation') {
    return input.hasAffected ? 'run_model_evaluation' : 'inform';
  }
  if (input.changeKind === 'research_finding') return input.score >= 25 ? 'start_research' : 'inform';
  if (input.changeKind === 'new_capability' && input.score >= 35) return 'strategic_opportunity';
  if (input.changeKind === 'new_release' && input.hasAffected && input.score >= 30) return 'product_evolution';
  if (input.score >= 40) return 'raise_attention';
  if (input.score >= 20) return 'inform';
  return 'none';
}
