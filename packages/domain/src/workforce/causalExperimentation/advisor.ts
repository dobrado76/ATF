import type { AdvisorAssessment, CausalExperiment } from './types.js';

/**
 * Advisor helps evaluate whether evidence supports a conclusion.
 * JEV may assist bounded semantic judgments but must not replace statistical analysis.
 */
export function buildAdvisorAssessment(experiment: CausalExperiment, now: string, usedJev = false): AdvisorAssessment {
  const results = experiment.results;
  const lines: string[] = [];
  if (!results) {
    lines.push('No statistical report yet — do not conclude.');
  } else {
    lines.push(`Causal claim: ${results.causalClaim.replaceAll('_', ' ')}.`);
    if (results.observationalOnly) {
      lines.push('Observational design — do not present as causal proof.');
    }
    if (results.conclusive) {
      lines.push('Evidence is conclusive only under stated assumptions and limitations.');
    } else {
      lines.push('Evidence is inconclusive for adoption as proven improvement.');
    }
    if (results.confounders.length) {
      lines.push(`Confounders: ${results.confounders.slice(0, 3).join('; ')}.`);
    }
    lines.push(results.confidenceNote);
  }
  if (experiment.protocol?.postLockChanges.length) {
    lines.push('Primary criteria were amended after lock — scrutinise cherry-picking risk.');
  }
  lines.push('Advisor/JEV must not replace statistical analysis or causal identification.');
  return {
    at: now,
    text: lines.join(' '),
    usedJev,
    doesNotReplaceStatistics: true,
  };
}

export function attachAdvisor(experiment: CausalExperiment, now: string, usedJev = false): CausalExperiment {
  return {
    ...experiment,
    advisor: buildAdvisorAssessment(experiment, now, usedJev),
    updatedAt: now,
    provenance: [...experiment.provenance, { at: now, actor: 'advisor', event: 'assessment' }],
  };
}
