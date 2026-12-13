import type { AudienceReview, ComparisonReport, CriterionDelta } from './types.js';

const MEANINGFUL = 10;

/**
 * Compare a review of a revised version with the review of the earlier one. Only hats and
 * criteria present in both count; the original review is never changed.
 */
export function compareReviews(baseline: AudienceReview, revised: AudienceReview): ComparisonReport {
  const shared = baseline.hats.map((hat) => hat.id).filter((hatId) => revised.hats.some((hat) => hat.id === hatId));
  const missing = [
    ...baseline.hats.filter((hat) => !shared.includes(hat.id)).map((hat) => hat.id),
    ...revised.hats.filter((hat) => !shared.includes(hat.id)).map((hat) => hat.id),
  ];
  const sameRubric = baseline.rubric === revised.rubric;
  const deltas: CriterionDelta[] = [];
  for (const hatId of shared) {
    const before = baseline.runs.find((run) => run.hatId === hatId)?.output?.scores ?? [];
    const after = revised.runs.find((run) => run.hatId === hatId)?.output?.scores ?? [];
    for (const score of after) {
      const prior = before.find((item) => item.criterion === score.criterion);
      if (prior) deltas.push({ criterion: score.criterion, hatId, before: prior.score, after: score.score, delta: score.score - prior.score });
    }
  }
  const improvements = deltas.filter((item) => item.delta >= MEANINGFUL).sort((a, b) => b.delta - a.delta);
  const regressions = deltas.filter((item) => item.delta <= -MEANINGFUL).sort((a, b) => a.delta - b.delta);
  const earlier = baseline.report?.recommendations ?? [];
  const now = revised.report?.recommendations ?? [];
  const weakCriteria = new Set((revised.report?.findings ?? []).filter((item) => item.kind === 'consensus_weakness' && item.criterion).map((item) => item.criterion));
  const resolved: string[] = [];
  const remaining: string[] = [];
  for (const rec of earlier) {
    const stillWeak = rec.criterion ? weakCriteria.has(rec.criterion) : false;
    const stillRaised = now.some((item) => item.criterion && item.criterion === rec.criterion && item.hatIds.some((hatId) => rec.hatIds.includes(hatId)));
    (stillWeak || stillRaised ? remaining : resolved).push(rec.text);
  }
  const summary = [
    `Compared ${shared.length} reviewer(s) present in both reviews${sameRubric ? '' : ' (different rubrics; criterion names may not line up)'}.`,
    `${improvements.length} criterion score(s) rose by ${MEANINGFUL}+ points and ${regressions.length} fell by ${MEANINGFUL}+.`,
    `${resolved.length} earlier recommendation(s) no longer show up; ${remaining.length} still do.`,
    missing.length ? `Not compared: ${missing.length} reviewer(s) were on only one panel.` : '',
    'Score changes between simulated panels are indicators, not measurements.',
  ].filter(Boolean).join(' ');
  return { baselineReviewId: baseline.id, sharedHatIds: shared, missingHatIds: missing, sameRubric, improvements, regressions, resolved, remaining, summary };
}
