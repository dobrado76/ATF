import type { Personality } from './types.js';
import { personalityOverlap } from './resolve.js';

export type DiversityReport = {
  total: number;
  byCollection: Record<string, number>;
  byReadingStyle: Record<string, number>;
  byFeedbackStyle: Record<string, number>;
  traitMeans: Record<string, number>;
  nearDuplicates: Array<{ a: string; b: string; overlap: number }>;
  gaps: string[];
};

function tally(values: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const value of values) out[value] = (out[value] ?? 0) + 1;
  return out;
}

/**
 * Catalogue diversity across interests and reading behaviour — not demographic counts.
 * Near-duplicates (overlap ≥ 0.8) are listed so bulk generation can avoid them.
 */
export function analyseDiversity(personalities: readonly Personality[]): DiversityReport {
  const active = personalities.filter((item) => item.status === 'active');
  const traitKeys = new Set(active.flatMap((item) => Object.keys(item.traits)));
  const traitMeans: Record<string, number> = {};
  for (const key of traitKeys) {
    const values = active.map((item) => item.traits[key]).filter((value): value is number => typeof value === 'number');
    traitMeans[key] = values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100 : 0;
  }
  const nearDuplicates: DiversityReport['nearDuplicates'] = [];
  for (let i = 0; i < active.length; i += 1) {
    for (let j = i + 1; j < active.length; j += 1) {
      const overlap = personalityOverlap(active[i]!, active[j]!);
      if (overlap >= 0.8) nearDuplicates.push({ a: active[i]!.id, b: active[j]!.id, overlap: Math.round(overlap * 100) / 100 });
    }
  }
  const gaps: string[] = [];
  const styles = new Set(active.map((item) => item.behaviour.readingStyle).filter(Boolean));
  for (const needed of ['fast_immersive', 'skimming', 'deep_reflective', 'steady']) {
    if (![...styles].includes(needed)) gaps.push(`No personality with readingStyle “${needed}”.`);
  }
  if (!active.some((item) => (item.traits.patience ?? 0.5) <= 0.35 && (item.traits.curiosity ?? 0.5) >= 0.7)) {
    gaps.push('No high-curiosity / low-patience combination.');
  }
  if (!active.some((item) => (item.tags ?? []).includes('philosophy') && (item.profile.lifeStage ?? '').includes('student'))) {
    gaps.push('No young / student philosophy-leaning personality.');
  }
  return {
    total: active.length,
    byCollection: tally(active.map((item) => item.collectionId ?? 'none')),
    byReadingStyle: tally(active.map((item) => item.behaviour.readingStyle ?? 'unset')),
    byFeedbackStyle: tally(active.map((item) => item.behaviour.feedbackStyle ?? 'unset')),
    traitMeans,
    nearDuplicates: nearDuplicates.slice(0, 40),
    gaps,
  };
}
