import { summariseTrends } from './stats.js';
import type {
  LearningDashboard,
  LearningStore,
} from './types.js';

export function buildLearningDashboard(store: LearningStore): LearningDashboard {
  const trends = summariseTrends(store.observations);
  const hypotheses = store.lessons
    .filter((item) => ['hypothesis', 'weak', 'supported'].includes(item.status))
    .slice(0, 12);
  const completedExperiments = store.experiments
    .filter((item) => ['completed', 'retained', 'reverted'].includes(item.status))
    .slice(0, 12);
  const retainedOrReverted = store.lessons
    .filter((item) => item.status === 'retained' || item.status === 'reverted')
    .slice(0, 12);
  const recommendedNext = store.proposals
    .filter((item) => item.status === 'proposed')
    .slice(0, 8);
  const insufficient = trends.filter((item) => item.uncertainty.level === 'insufficient' || item.uncertainty.level === 'high').length;
  return {
    trends,
    evidenceCoverage: {
      observations: store.observations.length,
      lessons: store.lessons.length,
      experimentsCompleted: completedExperiments.length,
      proposalsOpen: recommendedNext.length,
    },
    hypotheses,
    completedExperiments,
    retainedOrReverted,
    recommendedNext,
    uncertaintyNote: store.observations.length < 3
      ? 'Limited evidence — reporting uncertainty explicitly; no opaque organisational intelligence score.'
      : insufficient
        ? `${insufficient} trend(s) still have high/insufficient uncertainty. Prefer experiments over confident policy changes.`
        : 'Evidence coverage is improving; still distinguish correlation from causation and protect evaluation definitions.',
  };
}

/**
 * Bounded hints for future planning / model routing.
 * Never auto-applies consequential changes; consumers must respect learning policy.
 */
export function formatLearningBrief(store: LearningStore): string {
  const dash = buildLearningDashboard(store);
  const lines = [
    'Organisational learning (process lessons — not model weights):',
    dash.uncertaintyNote,
    `Coverage: ${dash.evidenceCoverage.observations} observations · ${dash.evidenceCoverage.lessons} lessons · ${dash.evidenceCoverage.experimentsCompleted} completed experiments.`,
    ...dash.hypotheses.slice(0, 4).map((item) =>
      `- [${item.domain}/${item.status}] n=${item.sampleSize} (${item.uncertainty.level}): ${item.statement.slice(0, 160)}`),
    ...dash.recommendedNext.slice(0, 3).map((item) =>
      `- Proposal → ${item.promoteTarget}: ${item.title} — ${item.hypothesis.slice(0, 120)}`),
    'Do not weaken tests, drop hard tasks, hide retries from cost, or treat employee self-reports as verified success.',
  ];
  return lines.join('\n');
}

export function routingHintsFromLessons(store: LearningStore): Array<{ workKind: string; preferModelId?: string; note: string; sampleSize: number }> {
  const hints: Array<{ workKind: string; preferModelId?: string; note: string; sampleSize: number }> = [];
  for (const lesson of store.lessons) {
    if (lesson.domain !== 'model') continue;
    if (!['supported', 'retained'].includes(lesson.status)) continue;
    if (lesson.sampleSize < store.policy.minSamplesForSupport) continue;
    if (lesson.uncertainty.level === 'insufficient') continue;
    const modelId = lesson.configuration.subject;
    if (!modelId || modelId === 'unknown') continue;
    hints.push({
      workKind: lesson.configuration.workKind ?? 'software',
      preferModelId: modelId,
      sampleSize: lesson.sampleSize,
      note: `${lesson.statement.slice(0, 120)} (uncertainty ${lesson.uncertainty.level}; correlation≠causation)`,
    });
  }
  return hints.slice(0, 8);
}
