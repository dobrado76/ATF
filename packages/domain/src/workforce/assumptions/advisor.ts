import { rankAssumptions } from './lifecycle.js';
import type { AssumptionAdvisorBrief, AssumptionRecord, AssumptionStore, AssumptionSubjectRef } from './types.js';
import { assumptionsForSubject } from './dependency.js';

/**
 * Package uncertainty for the Advisor. Distinguishes uncertainty (known unknowns)
 * from ignorance (no records). Never copies JEV confidence into factual probability.
 */
export function buildAssumptionAdvisorBrief(
  store: AssumptionStore,
  input: { subject?: AssumptionSubjectRef; decisionHasOptions?: boolean; now?: string } = {},
): AssumptionAdvisorBrief {
  const pool = input.subject
    ? assumptionsForSubject(store, input.subject)
    : store.assumptions.filter((item) => !['superseded', 'resolved'].includes(item.status));
  const ranked = rankAssumptions(pool);
  const criticalUnknowns = ranked.filter((item) =>
    (item.status === 'unverified' || item.status === 'plausible' || item.status === 'under_investigation')
    && (item.impactIfIncorrect === 'high' || item.impactIfIncorrect === 'critical'));
  const contradicted = ranked.filter((item) => item.status === 'contradicted');
  const underInvestigation = ranked.filter((item) => item.status === 'under_investigation');

  const evidenceGathering = [...criticalUnknowns, ...underInvestigation]
    .slice(0, 6)
    .map((item) => `Validate: ${item.statement.slice(0, 120)} — ${item.validationMethod}`);

  const consequenceNotes = [...contradicted, ...criticalUnknowns].slice(0, 6).map((item) => {
    const deps = item.dependents.length ? item.dependents.map((ref) => `${ref.kind}:${ref.id}`).join(', ') : 'no linked dependents';
    return `If false (${item.impactIfIncorrect} impact): ${item.statement.slice(0, 100)} (affects ${deps}).`;
  });

  const jevEligible = Boolean(input.decisionHasOptions) && criticalUnknowns.length > 0 && contradicted.length === 0;

  const summary = !pool.length
    ? 'No uncertainty records are linked. That is ignorance of assumptions, not proof that none exist.'
    : [
      contradicted.length ? `${contradicted.length} contradicted assumption(s) need review before action.` : null,
      criticalUnknowns.length ? `${criticalUnknowns.length} critical unknown(s) favour evidence gathering over irreversible action.` : null,
      jevEligible ? 'A bounded JEV judgment may help choose among stated options; its confidence is not a factual probability for these assumptions.' : 'JEV is not suggested until options are bounded and contradictions are cleared.',
    ].filter(Boolean).join(' ');

  return {
    criticalUnknowns,
    contradicted,
    underInvestigation,
    evidenceGathering,
    consequenceNotes,
    jevEligible,
    summary,
  };
}

export function formatAdvisorAssumptionContext(brief: AssumptionAdvisorBrief): string {
  const lines = [
    'Assumptions & uncertainty (qualitative — not probabilities):',
    brief.summary,
    ...brief.criticalUnknowns.slice(0, 4).map((item) => `- Unknown (${item.impactIfIncorrect}): ${item.statement}`),
    ...brief.contradicted.slice(0, 3).map((item) => `- Contradicted: ${item.statement}`),
    ...brief.evidenceGathering.slice(0, 3).map((item) => `- ${item}`),
  ];
  return lines.join('\n');
}

export function criticalAssumptionsForWork(store: AssumptionStore, workSpecId: string): AssumptionRecord[] {
  const linked = rankAssumptions(assumptionsForSubject(store, { kind: 'work_spec', id: workSpecId }))
    .filter((item) => !['superseded', 'resolved'].includes(item.status));
  const critical = linked.filter((item) => item.impactIfIncorrect === 'high' || item.impactIfIncorrect === 'critical' || item.status === 'contradicted');
  // Prefer critical/contradicted; if none yet, still surface linked material assumptions so the Work strip is useful.
  return critical.length ? critical : linked;
}
