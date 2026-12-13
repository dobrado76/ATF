import type { CausalExperimentStore } from './types.js';

export function formatCausalBrief(store: CausalExperimentStore): string {
  const open = store.experiments.filter((e) => !['aborted', 'decision_recorded'].includes(e.status));
  const lines = [
    'Causal evaluation & experimentation (separate from ordinary tasks):',
    `${open.length} open experiment(s). Observational results are not causal proof.`,
  ];
  for (const exp of open.slice(0, 4)) {
    lines.push(`- ${exp.title} [${exp.method}/${exp.status}] claim=${exp.results?.causalClaim ?? 'pending'}`);
  }
  lines.push('Advisor/JEV must not replace statistical analysis.');
  return lines.join('\n');
}
