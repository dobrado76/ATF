import type { MetacognitionAssessment } from './types.js';

export function formatMetacognitionBrief(assessment: MetacognitionAssessment, maxChars = 1600): string {
  const lines = [
    'Organisational metacognition (operational self-model — not consciousness):',
    assessment.evidenceCoverage.note,
    `Coverage: ${assessment.evidenceCoverage.workSpecs} work specs · ${assessment.evidenceCoverage.capabilityRuns} capability runs · ${assessment.evidenceCoverage.learningObservations} learning observations · ${assessment.evidenceCoverage.assumptionsOpen} open assumptions.`,
    '',
    'Highest-impact limitations:',
    ...assessment.highestImpactLimitations.slice(0, 5).map((item) =>
      `- [${item.calibration}/${item.impact}] ${item.title}: ${item.detail.slice(0, 140)}`),
    '',
    'Advisor challenges:',
    ...assessment.advisorChallengeNotes.slice(0, 4).map((item) => `- ${item}`),
    '',
    `Proposals drafted: ${assessment.proposals.length} (require human approval; Product Evolution for software).`,
    'Do not collapse this into one opaque intelligence score.',
  ];
  const text = lines.join('\n');
  return text.length <= maxChars ? text : `${text.slice(0, maxChars - 1)}…`;
}
