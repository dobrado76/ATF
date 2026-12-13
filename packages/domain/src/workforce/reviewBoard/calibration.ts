import { rubricFor } from './rubrics.js';
import type { AudienceReview, RealFeedback } from './types.js';

export type CalibrationFlag =
  | 'overestimates_clarity'
  | 'overestimates_interest'
  | 'misses_confusion'
  | 'overly_agreeable'
  | 'underestimates'
  | 'overemphasises_technical';

export type HatCalibration = {
  hatId: string;
  comparisons: number;
  meanError: number;
  byCriterion: Array<{ criterion: string; n: number; meanError: number }>;
  flags: CalibrationFlag[];
  note: string;
};

/**
 * Compare simulated predictions with genuine feedback on the same content version.
 * Positive error means the hat was more positive than real readers. The result informs
 * prompt, rubric and panel changes; it never rewrites earlier reviews and it does not aim
 * to make hats agree with each other.
 */
export function calibrate(reviews: readonly AudienceReview[], feedback: readonly RealFeedback[]): HatCalibration[] {
  const rows = new Map<string, Array<{ criterion: string; error: number; comprehension: boolean; interest: boolean; missedConfusion: boolean }>>();
  for (const item of feedback) {
    const review = reviews.find((r) => (item.reviewId ? r.id === item.reviewId : r.source.versionHash === item.sourceVersionHash));
    if (!review || review.fixture) continue;
    const rubric = rubricFor(review.source.contentType);
    const runs = review.runs.filter((run) => run.output && (!item.hatId || run.hatId === item.hatId));
    for (const run of runs) {
      for (const [criterion, real] of Object.entries(item.scores)) {
        const predicted = run.output!.scores.find((score) => score.criterion === criterion);
        const definition = rubric.criteria.find((c) => c.id === criterion);
        if (!predicted || !definition || !Number.isFinite(real)) continue;
        const list = rows.get(run.hatId) ?? [];
        list.push({
          criterion,
          error: predicted.score - real,
          comprehension: Boolean(definition.comprehension),
          interest: Boolean(definition.interest),
          missedConfusion: item.confusions.length > 0 && run.output!.confusions.length === 0,
        });
        rows.set(run.hatId, list);
      }
    }
  }
  return [...rows.entries()].map(([hatId, list]) => {
    const mean = (values: number[]) => (values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : 0);
    const criteria = [...new Set(list.map((item) => item.criterion))].map((criterion) => {
      const errors = list.filter((item) => item.criterion === criterion).map((item) => item.error);
      return { criterion, n: errors.length, meanError: mean(errors) };
    });
    const meanError = mean(list.map((item) => item.error));
    const flags: CalibrationFlag[] = [];
    if (mean(list.filter((item) => item.comprehension).map((item) => item.error)) > 10) flags.push('overestimates_clarity');
    if (mean(list.filter((item) => item.interest).map((item) => item.error)) > 10) flags.push('overestimates_interest');
    if (list.some((item) => item.missedConfusion)) flags.push('misses_confusion');
    if (meanError > 12) flags.push('overly_agreeable');
    if (meanError < -12) flags.push('underestimates');
    const n = list.length;
    return {
      hatId,
      comparisons: n,
      meanError,
      byCriterion: criteria,
      flags,
      note: n < 5 ? `Only ${n} comparison(s): too few to change anything yet.` : flags.length ? 'Consider adjusting this hat’s description or emphasis.' : 'No systematic bias detected in the comparisons so far.',
    };
  }).sort((a, b) => b.comparisons - a.comparisons || a.hatId.localeCompare(b.hatId));
}
