import type { MetacognitionFinding, MetacognitionProposalDraft } from './types.js';

/** Map highest-impact limitations to improvement proposal drafts (approval still required). */
export function proposalsFromFindings(
  findings: readonly MetacognitionFinding[],
  now: string,
): MetacognitionProposalDraft[] {
  const drafts: MetacognitionProposalDraft[] = [];
  let i = 0;
  for (const finding of findings.slice(0, 6)) {
    if (finding.polarity === 'strength') continue;
    if (finding.area === 'infrastructure' || /software|checkpoint|session|architecture/i.test(finding.detail + finding.title)) {
      drafts.push({
        id: `MPROP_${++i}`,
        title: `Improve MCC infrastructure: ${finding.title}`,
        rationale: finding.detail,
        target: 'product_evolution',
        findingIds: [finding.id],
        productSeed: {
          title: finding.title,
          unmetOrAnticipatedNeed: finding.detail,
          evidence: finding.evidenceRefs.map((ref) => ({ kind: 'metacognition', ref, note: finding.calibration, at: now })),
          expectedBenefits: ['Reduce repeated operational failures', 'Improve recovery and reliability'],
          acceptanceCriteria: [
            'Proposal cites evidence refs from metacognition assessment',
            'Approved change uses development supervisor isolation',
            'No silent privilege expansion',
          ],
        },
      });
      continue;
    }
    if (finding.area === 'knowledge') {
      drafts.push({
        id: `MPROP_${++i}`,
        title: `Acquire or repair knowledge: ${finding.title}`,
        rationale: finding.detail,
        target: 'knowledge_acquisition',
        findingIds: [finding.id],
      });
      continue;
    }
    if (finding.area === 'capability' && /employee|trust|Health Check/i.test(finding.title + finding.detail)) {
      drafts.push({
        id: `MPROP_${++i}`,
        title: `Capability remediation: ${finding.title}`,
        rationale: finding.detail,
        target: 'skill',
        findingIds: [finding.id],
      });
      continue;
    }
    if (/model|routing/i.test(finding.title + finding.detail)) {
      drafts.push({
        id: `MPROP_${++i}`,
        title: `Model evaluation: ${finding.title}`,
        rationale: finding.detail,
        target: 'model_evaluation',
        findingIds: [finding.id],
      });
      continue;
    }
    drafts.push({
      id: `MPROP_${++i}`,
      title: `Operational improvement: ${finding.title}`,
      rationale: finding.detail,
      target: finding.area === 'operations' ? 'workflow' : 'operational',
      findingIds: [finding.id],
    });
  }
  return drafts;
}
