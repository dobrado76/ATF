import type { AudienceReview, HatRun } from './types.js';
import { SIMULATION_DISCLAIMER } from './types.js';

export type ReviewExecutionMode = 'model' | 'mock' | 'mixed' | 'none';

export const REVIEW_MODE_LABELS: Record<ReviewExecutionMode, string> = {
  mock: 'Simulated reader response (offline mock — not a model review)',
  model: 'Simulated reader response (live model)',
  mixed: 'Simulated reader response (mixed — includes offline mock runs, not a full live model review)',
  none: 'No live model review completed (incomplete / failed — not a model review)',
};

/**
 * Authoritative classification of whether a review ran on a live model or the offline mock
 * reviewer. Used consistently across markdown reports, UI badges and the Editorial loop so
 * mock, failed, or queued output is never mistaken for a real model review.
 */
export function classifyReviewMode(review: Pick<AudienceReview, 'fixture' | 'runs'>): {
  mode: ReviewExecutionMode;
  label: string;
  liveModel: boolean;
} {
  if (review.fixture) {
    return { mode: 'mock', label: REVIEW_MODE_LABELS.mock, liveModel: false };
  }
  const finished = review.runs.filter((run) => (run.state === 'completed' || run.state === 'partial') && Boolean(run.output));
  if (!finished.length) {
    if (review.runs.some((run) => run.engine === 'mock' || run.engine === 'fixture')) {
      return { mode: 'mock', label: REVIEW_MODE_LABELS.mock, liveModel: false };
    }
    return { mode: 'none', label: REVIEW_MODE_LABELS.none, liveModel: false };
  }
  const hasMock = finished.some((run) => run.engine === 'mock' || run.engine === 'fixture');
  const hasLive = finished.some((run) => run.engine === 'model' || (run.engine === 'cache' && Boolean(run.model)));
  if (hasLive && !hasMock) {
    return { mode: 'model', label: REVIEW_MODE_LABELS.model, liveModel: true };
  }
  if (hasLive && hasMock) {
    return { mode: 'mixed', label: REVIEW_MODE_LABELS.mixed, liveModel: false };
  }
  return { mode: 'mock', label: REVIEW_MODE_LABELS.mock, liveModel: false };
}

const anchor = (a?: { paragraph: number; excerpt?: string }) => (a ? ` (¶${a.paragraph}${a.excerpt ? `: “${a.excerpt}”` : ''})` : '');

export function renderReviewMarkdown(review: AudienceReview): string {
  const report = review.report;
  const mode = classifyReviewMode(review);
  const lines: string[] = [
    `# Audience Review Board: ${review.title}`,
    '',
    `**${mode.label}**`,
    '',
    `> ${SIMULATION_DISCLAIMER}${review.fixture ? ' This review is a historical demo fixture; MCC did not run it.' : ''}`,
    '',
    `- Content: ${review.source.contentType.replaceAll('_', ' ')} — ${review.source.title} (version ${review.source.versionHash.slice(0, 12)})`,
    `- Intended audience: ${review.config.intendedAudience || 'not stated'}`,
    `- Objective: ${review.config.objective || 'not stated'}`,
    `- Panel: ${review.hats.map((hat) => `${hat.name}${hat.target ? ' (intended reader)' : ''} — ${hat.mode}`).join('; ')}`,
    `- State: ${review.state}${review.workSpecId ? ` · Work ${review.workSpecId}` : ''}`,
    '',
  ];
  if (report) {
    lines.push('## Summary', '', report.executiveSummary, '', '## Intended audience', '', report.target.summary, '');
    lines.push('## Scores', '', '| Criterion | Mean | Median | Range | Weighted | Agreement |', '| --- | --- | --- | --- | --- | --- |');
    for (const item of report.criteria) lines.push(`| ${item.label} | ${item.mean} | ${item.median} | ${item.min}–${item.max} | ${item.weightedMean} | ${item.agreement} |`);
    lines.push('', 'Weighted values are configured panel aggregates, not forecasts.', '');
    const section = (title: string, kinds: string[]) => {
      const rows = report.findings.filter((item) => kinds.includes(item.kind));
      if (!rows.length) return;
      lines.push(`## ${title}`, '', ...rows.map((item) => `- ${item.text}${item.anchors.map(anchor).join('')}`), '');
    };
    section('Panel agreement', ['consensus_strength', 'consensus_weakness']);
    if (report.integrity.correlationNote) lines.push(`> ${report.integrity.correlationNote}`, '');
    section('Polarisation and audience differences', ['polarising', 'audience_difference', 'contradiction']);
    section('Minority findings', ['minority']);
    if (report.recommendations.length) {
      lines.push('## Recommendations', '', 'Reader reactions are not editorial instructions. Keep what serves the work.', '');
      for (const rec of report.recommendations) lines.push(`- [${rec.status}] (${rec.severity}, ${rec.basis.replace('_', ' ')}) ${rec.text}${rec.reason ? ` — ${rec.reason}` : ''}`);
      lines.push('');
    }
    if (report.preserve.length) lines.push('## Worth preserving', '', ...report.preserve.map((item) => `- ${item}`), '');
    lines.push('## Integrity', '', `- ${report.integrity.hatsCompleted} of ${report.integrity.hatsTotal} reviewers completed; partial: ${report.integrity.partial.length}; failed: ${report.integrity.failed.length}.`, `- Anchors verified: ${report.integrity.anchorsVerified}; dropped as unverifiable: ${report.integrity.anchorsDropped}.`, report.integrity.notesOnlyHats.length ? `- Judged from own reading notes: ${report.integrity.notesOnlyHats.join(', ')}.` : '', `- Models: ${report.integrity.models.map((item) => `${item.model} (${item.hatIds.length} hat${item.hatIds.length === 1 ? '' : 's'})`).join(', ') || 'none'}.`, `- Cost: $${report.costUsd.toFixed(4)} across ${report.modelCalls} model call(s).`, '');
  }
  lines.push('## Individual reviewers', '');
  for (const run of review.runs) {
    const hat = review.hats.find((item) => item.id === run.hatId);
    lines.push(`### ${hat?.name ?? run.hatId}`, '', `State ${run.state} · ${run.engine}${run.model ? ` · ${run.model}` : ''} · read ${run.readingMode} · ${run.coverage.directlyRead.length}/${run.coverage.segmentsTotal} segment(s) read directly`, '');
    if (run.output?.reaction) lines.push(`> ${run.output.reaction}`, '');
    for (const obs of run.output?.observations ?? []) lines.push(`- ${obs.kind}, ${obs.sentiment}: ${obs.text}${anchor(obs.anchor)}`);
    if (run.integrity.issues.length) lines.push('', `Integrity: ${run.integrity.issues.join(' ')}`);
    lines.push('');
  }
  if (review.comparison) lines.push('## Comparison with the earlier version', '', review.comparison.summary, '');
  return lines.filter((line, i, all) => !(line === '' && all[i - 1] === '')).join('\n');
}
