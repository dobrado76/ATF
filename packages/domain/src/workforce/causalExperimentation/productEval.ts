import type { OutcomeMeasure } from './types.js';

/** Product improvement evaluation measures — not feature-count rewards. */
export function productImprovementMeasures(): OutcomeMeasure[] {
  return [
    { id: 'manual_effort', name: 'Manual effort', unit: 'minutes', direction: 'lower_better', primary: true, minimumMeaningfulEffect: 5 },
    { id: 'reliability', name: 'Reliability (verified rate)', unit: 'rate', direction: 'higher_better', primary: false, minimumMeaningfulEffect: 0.05 },
    { id: 'cost', name: 'Cost', unit: 'usd', direction: 'lower_better', primary: false, minimumMeaningfulEffect: 0.1 },
    { id: 'quality', name: 'Completion quality', unit: 'score', direction: 'higher_better', primary: false, minimumMeaningfulEffect: 0.1 },
    { id: 'latency', name: 'Latency', unit: 'seconds', direction: 'lower_better', primary: false, minimumMeaningfulEffect: 2 },
    { id: 'strategic_progress', name: 'Strategic progress', unit: 'score', direction: 'higher_better', primary: false, minimumMeaningfulEffect: 0.1 },
  ];
}

export function modelComparisonMeasures(): OutcomeMeasure[] {
  return [
    { id: 'verified_rate', name: 'Verified success rate', unit: 'rate', direction: 'higher_better', primary: true, minimumMeaningfulEffect: 0.05 },
    { id: 'cost_per_success', name: 'Cost per verified success', unit: 'usd', direction: 'lower_better', primary: false, minimumMeaningfulEffect: 0.05 },
    { id: 'latency', name: 'Latency', unit: 'seconds', direction: 'lower_better', primary: false, minimumMeaningfulEffect: 1 },
  ];
}

export function featureCountIsNotAReward(): string {
  return 'Do not reward the number of features implemented — evaluate effort, reliability, cost, quality, latency, and strategic progress.';
}
