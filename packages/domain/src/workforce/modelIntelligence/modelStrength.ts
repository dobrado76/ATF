import type {
  ModelStrengthBand,
  RoutingPreference,
  RoutingTaskSlot,
  TaskComplexityLevel,
} from './types.js';

export type { ModelStrengthBand } from './types.js';

/**
 * Browser-safe strength bands. This file must not import discovery, records,
 * or anything that pulls node:crypto / node:fs. The renderer imports it.
 *
 * fragile  < 68   — likely to fail or regress working work
 * limited  68–77  — cheap extraction / triage only
 * competent 78–83 — routine and substantial work
 * strong   84–91  — complex engineering and research
 * frontier >= 92  — critical work, or when nothing weaker will hold
 */
export const STRENGTH_BAND_RANK: Record<ModelStrengthBand, number> = {
  unknown: 0,
  fragile: 1,
  limited: 2,
  competent: 3,
  strong: 4,
  frontier: 5,
};

export const STRENGTH_BAND_LABEL: Record<ModelStrengthBand, string> = {
  unknown: 'Unrated',
  fragile: 'Fragile',
  limited: 'Limited',
  competent: 'Competent',
  strong: 'Strong',
  frontier: 'Frontier',
};

/** Lowest weakest-link score that qualifies for the band. */
export const STRENGTH_BAND_MIN_SCORE: Record<ModelStrengthBand, number> = {
  unknown: 0,
  fragile: 0,
  limited: 68,
  competent: 78,
  strong: 84,
  frontier: 92,
};

const BAND_ORDER: readonly ModelStrengthBand[] = ['fragile', 'limited', 'competent', 'strong', 'frontier'];

export function strengthBandFromScore(score: number | null | undefined): ModelStrengthBand {
  if (score === null || score === undefined || !Number.isFinite(score)) return 'unknown';
  if (score >= 92) return 'frontier';
  if (score >= 84) return 'strong';
  if (score >= 78) return 'competent';
  if (score >= 68) return 'limited';
  return 'fragile';
}

export function strengthBandMeets(actual: ModelStrengthBand, required: ModelStrengthBand): boolean {
  return STRENGTH_BAND_RANK[actual] >= STRENGTH_BAND_RANK[required];
}

/** One band above the floor. JEV may choose inside this ceiling, not a frontier model for a trivial task. */
export function strengthCeiling(required: ModelStrengthBand): ModelStrengthBand {
  if (required === 'unknown' || required === 'frontier') return 'frontier';
  const idx = BAND_ORDER.indexOf(required);
  if (idx < 0) return 'frontier';
  return BAND_ORDER[Math.min(BAND_ORDER.length - 1, idx + 1)] ?? 'frontier';
}

/**
 * Minimum strength for a complexity level.
 * Balanced keeps limited/fragile models off routine and harder work.
 * Economy may drop one band for trivial and routine tasks only.
 * Quality raises the floor so costly models are used when the operator asked for them.
 */
export function requiredStrengthForComplexity(
  complexity: TaskComplexityLevel,
  preference: RoutingPreference,
): ModelStrengthBand {
  const base: Record<TaskComplexityLevel, ModelStrengthBand> = {
    1: 'limited',
    2: 'competent',
    3: 'competent',
    4: 'strong',
    5: 'frontier',
  };
  if (preference === 'economy') {
    if (complexity <= 1) return 'fragile';
    if (complexity === 2) return 'limited';
    return base[complexity];
  }
  if (preference === 'quality') {
    if (complexity <= 1) return 'competent';
    if (complexity === 2 || complexity === 3) return 'strong';
    return 'frontier';
  }
  return base[complexity];
}

/** Slot floors used by the Verified Routing Table. Dispatch still applies the task complexity floor. */
export function requiredStrengthForSlot(slot: RoutingTaskSlot): ModelStrengthBand {
  switch (slot) {
    case 'routine_fast':
    case 'structured_extraction':
    case 'embedding':
    case 'tts':
    case 'audio_transcription':
    case 'music_generation':
    case 'sound_effects':
    case 'voice_studio':
    case 'realtime_audio':
      return 'limited';
    case 'coding_agent':
    case 'research_synthesis':
    case 'computer_use':
      return 'strong';
    default:
      return 'competent';
  }
}

/** Representative complexity so slot ranking spends like the work that slot usually is. */
export function complexityForSlot(slot: RoutingTaskSlot): TaskComplexityLevel {
  const band = requiredStrengthForSlot(slot);
  if (band === 'strong' || band === 'frontier') return 4;
  if (band === 'competent') return 2;
  return 1;
}
