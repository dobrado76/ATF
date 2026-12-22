import { effectivePricing } from './discovery.js';
import {
  strengthBandFromScore,
} from './modelStrength.js';

export {
  complexityForSlot,
  requiredStrengthForComplexity,
  requiredStrengthForSlot,
  STRENGTH_BAND_LABEL,
  STRENGTH_BAND_MIN_SCORE,
  STRENGTH_BAND_RANK,
  strengthBandFromScore,
  strengthBandMeets,
  strengthCeiling,
} from './modelStrength.js';
import type {
  DomainCapabilityRating,
  ModelCapabilityDomain,
  ModelPricing,
  ModelRegistryEntry,
  ModelStrengthBand,
  RoutingPreference,
  TaskComplexityLevel,
} from './types.js';

export type KnownTokenCost = {
  currency: string;
  billingUnit: ModelPricing['billingUnit'];
  inputPerMillion: number | null;
  outputPerMillion: number | null;
  cachedInputPerMillion: number | null;
  confidence: ModelPricing['confidence'];
  /**
   * True when input and output USD per 1M tokens are known,
   * or local compute publishes an explicit $0 rate.
   * Subscription seats stay unknown: they are not per-token prices.
   */
  known: boolean;
};

export function knownTokenCost(entry: Pick<ModelRegistryEntry, 'pricing' | 'manualPricingOverride'>): KnownTokenCost {
  const pricing = effectivePricing(entry);
  const input = pricing.inputPerMillion;
  const output = pricing.outputPerMillion;
  const perTokenKnown = pricing.billingUnit === 'per_1m_tokens'
    && pricing.confidence !== 'unknown'
    && input !== undefined
    && output !== undefined;
  const localZero = pricing.billingUnit === 'local_compute';
  const perRequest = pricing.billingUnit === 'per_request'
    && pricing.requestFee !== undefined
    && pricing.confidence !== 'unknown';
  return {
    currency: pricing.currency || 'USD',
    billingUnit: pricing.billingUnit,
    inputPerMillion: perTokenKnown ? input! : localZero ? 0 : null,
    outputPerMillion: perTokenKnown ? output! : localZero ? 0 : null,
    cachedInputPerMillion: pricing.cachedInputPerMillion ?? null,
    confidence: pricing.confidence,
    known: perTokenKnown || localZero || perRequest,
  };
}

export type CapabilityEstimate = {
  /** Mean of scored prioritised domains. */
  score: number | null;
  /** Lowest scored prioritised domain. This is the strength identity for routing. */
  weakestScore: number | null;
  uncertainty: number;
  samples: number;
  source: string;
};

/**
 * Domain evidence without flattening vendors into a single brand rank.
 * Preference: observed_operational (samples >= 3) > mcc_benchmark > published.
 */
/** Older catalogs scored `writing` / `reasoning` / `tool_calling` before the core domain names. */
const LEGACY_DOMAIN_ALIASES: Record<string, readonly string[]> = {
  technical_writing: ['writing'],
  creative_writing: ['writing'],
  general_reasoning: ['reasoning'],
  tool_use: ['tool_calling'],
  evidence_synthesis: ['analysis'],
};

/** Catalog priors (`published-catalog:` / `copilot-cli-prior`) lose to an operator score on a legacy domain name. */
function isCatalogPublishedPrior(rating: DomainCapabilityRating | undefined): boolean {
  if (!rating?.source) return false;
  return rating.source.startsWith('published-catalog:') || rating.source === 'copilot-cli-prior';
}

function chooseEvidence(
  entry: ModelRegistryEntry,
  key: string,
): DomainCapabilityRating | undefined {
  const obs = entry.evidenceProfiles.observed_operational[key];
  const bench = entry.evidenceProfiles.mcc_benchmark[key];
  const pub = entry.evidenceProfiles.published[key];
  const chosen = (obs && obs.score !== null && obs.samples >= 3)
    ? obs
    : (bench && bench.score !== null)
      ? bench
      : (obs && obs.score !== null)
        ? obs
        : (pub && pub.score !== null)
          ? pub
          : undefined;
  return chosen && chosen.score !== null ? chosen : undefined;
}

function ratingForDomain(
  entry: ModelRegistryEntry,
  domain: string,
): DomainCapabilityRating | undefined {
  const direct = chooseEvidence(entry, domain);
  const aliases = LEGACY_DOMAIN_ALIASES[domain] ?? [];
  for (const key of aliases) {
    const legacy = chooseEvidence(entry, key);
    if (!legacy || isCatalogPublishedPrior(legacy)) continue;
    const directIsCatalogPrior = Boolean(
      direct
      && (direct.evidenceClass === 'published' || direct.evidenceClass === undefined)
      && isCatalogPublishedPrior(direct),
    );
    if (!direct || directIsCatalogPrior) return legacy;
  }
  if (direct) return direct;
  for (const key of aliases) {
    const legacy = chooseEvidence(entry, key);
    if (legacy) return legacy;
  }
  return undefined;
}

export function domainCapabilityEstimate(
  entry: ModelRegistryEntry,
  domains: readonly ModelCapabilityDomain[],
): CapabilityEstimate {
  const scores: number[] = [];
  const uncertainties: number[] = [];
  let totalSamples = 0;
  const sources = new Set<string>();

  for (const domain of domains) {
    const chosen = ratingForDomain(entry, domain);
    if (!chosen || chosen.score === null) continue;
    scores.push(chosen.score);
    uncertainties.push(chosen.uncertainty ?? (chosen.samples >= 10 ? 4 : 10));
    totalSamples += chosen.samples;
    if (chosen.evidenceClass) sources.add(chosen.evidenceClass);
  }

  if (!scores.length) {
    return { score: null, weakestScore: null, uncertainty: 25, samples: 0, source: 'insufficient_evidence' };
  }
  const mean = scores.reduce((sum, s) => sum + s, 0) / scores.length;
  const weakest = Math.min(...scores);
  const unc = uncertainties.reduce((sum, u) => sum + u, 0) / uncertainties.length;
  return {
    score: Number(mean.toFixed(1)),
    weakestScore: Number(weakest.toFixed(1)),
    uncertainty: Number(unc.toFixed(1)),
    samples: totalSamples,
    source: [...sources].join('+') || 'unknown',
  };
}

export type ModelCapabilityAssessment = CapabilityEstimate & {
  strength: ModelStrengthBand;
  tokenCost: KnownTokenCost;
  /** High when the weakest link is fragile, limited, or unrated — the models that regress work. */
  regressionRisk: 'high' | 'low';
};

export function assessModelCapability(
  entry: ModelRegistryEntry,
  domains: readonly ModelCapabilityDomain[],
): ModelCapabilityAssessment {
  const estimate = domainCapabilityEstimate(entry, domains);
  const strength = strengthBandFromScore(estimate.weakestScore);
  return {
    ...estimate,
    strength,
    tokenCost: knownTokenCost(entry),
    regressionRisk: strength === 'fragile' || strength === 'limited' || strength === 'unknown' ? 'high' : 'low',
  };
}

/**
 * Higher is better. Cost is penalised in dollars, not so hard that a 15-point
 * intelligence gap loses to a fraction of a cent, and not so softly that a
 * frontier model wins routine work.
 */
export function costIntelligenceRank(input: {
  weakestScore: number | null;
  strength: ModelStrengthBand;
  estimatedCostUsd: number | null;
  complexity: TaskComplexityLevel;
  preference: RoutingPreference;
  uncertainty?: number;
  latencyMsP50?: number;
  isLocal?: boolean;
  /** Chat routing avoids frontier models on easy work. Media slots leave this off so the best voice or image model can still win. */
  penaliseFrontierOnEasyWork?: boolean;
}): number {
  const effective = input.weakestScore ?? 58;
  const cost = input.estimatedCostUsd === null ? 0.02 : input.estimatedCostUsd;
  let weight = 700;
  if (input.preference === 'economy') weight = input.complexity <= 1 ? 12_000 : 2200;
  else if (input.preference === 'quality') weight = 90;
  else if (input.preference === 'fastest') weight = 80;
  else if (input.preference === 'local_first') weight = 400;
  else if (input.complexity <= 1) weight = 8000;
  else if (input.complexity >= 4) weight = 140;
  else if (input.complexity >= 3) weight = 450;
  else weight = 700;

  let rank = effective - cost * weight;
  if (input.preference === 'quality') {
    rank = effective * 1.35 - (input.uncertainty ?? 8) * 0.15 - cost * weight;
  } else if (input.preference === 'fastest') {
    rank = effective * 0.7 - ((input.latencyMsP50 ?? 2000) / 100) - cost * 40;
  } else if (input.preference === 'local_first') {
    rank = (input.isLocal ? 40 : 0) + effective - cost * weight;
  }
  if (input.penaliseFrontierOnEasyWork !== false && input.strength === 'frontier' && input.complexity <= 2 && input.preference !== 'quality') {
    rank -= 18;
  }
  return rank;
}

export function formatTokenRate(cost: KnownTokenCost): string {
  if (cost.billingUnit === 'subscription') return 'subscription (no per-token rate)';
  if (cost.billingUnit === 'local_compute') return 'local $0/token';
  if (cost.billingUnit === 'per_request') return cost.known ? 'per request' : 'request price unknown';
  if (!cost.known || cost.inputPerMillion === null || cost.outputPerMillion === null) return 'token cost unknown';
  return `$${cost.inputPerMillion}/$${cost.outputPerMillion} per 1M`;
}
