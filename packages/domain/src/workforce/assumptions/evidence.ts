import { attachAssumptionEvidence, setAssumptionStatus } from './lifecycle.js';
import { traverseAssumptionImpact } from './dependency.js';
import type { AssumptionImpactReport, AssumptionRecord, AssumptionStore } from './types.js';

export type IntegrityFindingLike = {
  id: string;
  kind: string;
  sourceRef: string;
  relatedRef?: string;
  summary: string;
  status: string;
  severity?: string;
};

export type AssumptionEvidenceSweepResult = {
  store: AssumptionStore;
  changed: AssumptionRecord[];
  impacts: AssumptionImpactReport[];
  /** Correlation keys suitable for Attention observations. */
  attentionSeeds: Array<{
    correlationKey: string;
    assumptionId: string;
    title: string;
    summary: string;
    severity: 'medium' | 'high' | 'critical';
    subjects: AssumptionRecord['subjects'];
    dependents: AssumptionRecord['dependents'];
  }>;
};

/**
 * Deterministic evidence sensitivity: open integrity findings that match assumption evidence
 * reevaluate status. Never rewrites decisions — only flags impact for review.
 */
export function reevaluateAssumptionsFromIntegrity(
  store: AssumptionStore,
  findings: readonly IntegrityFindingLike[],
  input: { now: string; actor?: string },
): AssumptionEvidenceSweepResult {
  const actor = input.actor ?? 'knowledge-integrity';
  let next = store;
  const changed: AssumptionRecord[] = [];
  const open = findings.filter((item) => item.status === 'open');

  for (const assumption of store.assumptions) {
    if (['superseded', 'resolved', 'contradicted'].includes(assumption.status)) continue;
    const hits = open.filter((finding) => evidenceTouches(assumption, finding));
    if (!hits.length) continue;

    const contradicting = hits.filter((item) => ['contradiction', 'invalidated_assumption', 'superseded_as_current', 'duplicate_inconsistent_revision'].includes(item.kind));
    for (const finding of hits) {
      const attached = attachAssumptionEvidence(next, {
        assumptionId: assumption.id,
        actor,
        now: input.now,
        evidence: {
          kind: 'integrity_finding',
          ref: finding.id,
          note: finding.summary,
          at: input.now,
          polarity: contradicting.includes(finding) || finding.kind === 'invalidated_assumption' ? 'contradicting' : 'supporting',
        },
      });
      if (attached.ok) next = attached.store;
    }

    const latest = next.assumptions.find((item) => item.id === assumption.id)!;
    if (contradicting.length && latest.status !== 'contradicted') {
      const set = setAssumptionStatus(next, {
        assumptionId: assumption.id,
        status: 'contradicted',
        actor,
        now: input.now,
        note: `Integrity finding ${contradicting[0]!.id}: ${contradicting[0]!.summary}`,
      });
      if (set.ok) {
        next = set.store;
        changed.push(set.record);
      }
    } else if (latest.status !== assumption.status || latest.evidence.length !== assumption.evidence.length) {
      changed.push(latest);
    }
  }

  const impacts = changed
    .map((item) => traverseAssumptionImpact(next, item.id))
    .filter((item): item is AssumptionImpactReport => Boolean(item));

  const attentionSeeds = impacts
    .filter((item) => item.attentionSuggested)
    .map((item) => {
      const record = next.assumptions.find((row) => row.id === item.assumptionId)!;
      return {
        correlationKey: `assumption:${item.assumptionId}:invalidated`,
        assumptionId: item.assumptionId,
        title: `Assumption invalidated: ${record.statement.slice(0, 80)}`,
        summary: item.explanation.join(' '),
        severity: (record.impactIfIncorrect === 'critical' ? 'critical' : 'high') as 'critical' | 'high',
        subjects: record.subjects,
        dependents: record.dependents,
      };
    });

  return { store: next, changed, impacts, attentionSeeds };
}

function evidenceTouches(assumption: AssumptionRecord, finding: IntegrityFindingLike): boolean {
  if (assumption.evidence.some((item) => item.ref === finding.sourceRef || item.ref === finding.relatedRef || item.ref === finding.id)) return true;
  if (assumption.subjects.some((item) => item.id === finding.sourceRef || item.id === finding.relatedRef)) return true;
  const hay = assumption.statement.toLowerCase();
  if (finding.sourceRef && finding.sourceRef.length >= 8 && hay.includes(finding.sourceRef.toLowerCase())) return true;
  if (finding.relatedRef && finding.relatedRef.length >= 8 && hay.includes(finding.relatedRef.toLowerCase())) return true;
  return false;
}
