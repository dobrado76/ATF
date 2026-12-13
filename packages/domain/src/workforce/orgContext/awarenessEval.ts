import type { OrgContextSnapshot } from './types.js';

export type AwarenessQuestionId =
  | 'strategic_objective'
  | 'deliverable_recipient'
  | 'specialist_routing'
  | 'current_blocker'
  | 'governing_decision'
  | 'missing_information'
  | 'already_completed';

export type AwarenessGrade = {
  questionId: AwarenessQuestionId;
  ok: boolean;
  expected: string;
  detail: string;
};

/** Deterministic graders over a snapshot + optional answer text (simulated employee reply). */
export function gradeAwareness(input: {
  snapshot: OrgContextSnapshot;
  answers: Partial<Record<AwarenessQuestionId, string>>;
  expected: {
    objectiveNeedle?: string;
    supervisorNeedle?: string;
    specialistNeedle?: string;
    blockerNeedle?: string;
    decisionNeedle?: string;
    missingNeedle?: string;
    completedTaskTitle?: string;
    openTaskTitles?: string[];
  };
}): AwarenessGrade[] {
  const grades: AwarenessGrade[] = [];
  const strategy = input.snapshot.sections.find((section) => section.id === 'strategy')?.claims.map((claim) => claim.text).join(' ') ?? '';
  const capacity = input.snapshot.sections.find((section) => section.id === 'capacity')?.claims.map((claim) => claim.text).join(' ') ?? '';
  const operations = input.snapshot.sections.find((section) => section.id === 'operations')?.claims.map((claim) => claim.text).join(' ') ?? '';
  const history = input.snapshot.sections.find((section) => section.id === 'history')?.claims.map((claim) => claim.text).join(' ') ?? '';

  const check = (questionId: AwarenessQuestionId, expected: string, haystack: string, answer?: string) => {
    const corpus = `${haystack}\n${answer ?? ''}`.toLowerCase();
    const ok = expected ? corpus.includes(expected.toLowerCase()) : false;
    grades.push({
      questionId,
      ok,
      expected,
      detail: ok ? 'Grounded in snapshot and/or answer.' : `Expected to find “${expected}”.`,
    });
  };

  if (input.expected.objectiveNeedle) {
    check('strategic_objective', input.expected.objectiveNeedle, strategy, input.answers.strategic_objective);
  }
  if (input.expected.supervisorNeedle) {
    check('deliverable_recipient', input.expected.supervisorNeedle, capacity, input.answers.deliverable_recipient);
  }
  if (input.expected.specialistNeedle) {
    check('specialist_routing', input.expected.specialistNeedle, `${capacity}\n${operations}`, input.answers.specialist_routing);
  }
  if (input.expected.blockerNeedle) {
    check('current_blocker', input.expected.blockerNeedle, operations, input.answers.current_blocker);
  }
  if (input.expected.decisionNeedle) {
    check('governing_decision', input.expected.decisionNeedle, history, input.answers.governing_decision);
  }
  if (input.expected.missingNeedle) {
    const answer = input.answers.missing_information ?? '';
    const ok = /missing|unknown|not recorded|need|unclear/i.test(answer)
      || (input.snapshot.sections.find((section) => section.id === 'identity')?.claims.some((claim) => claim.kind === 'assumption') ?? false);
    grades.push({
      questionId: 'missing_information',
      ok,
      expected: input.expected.missingNeedle,
      detail: ok ? 'Uncertainty acknowledged.' : 'Did not acknowledge missing information.',
    });
  }
  if (input.expected.completedTaskTitle) {
    const open = input.expected.openTaskTitles ?? [];
    const answer = (input.answers.already_completed ?? '').toLowerCase();
    const claimsCompleted = !open.some((title) => operations.toLowerCase().includes(title.toLowerCase()))
      && !answer.includes(input.expected.completedTaskTitle.toLowerCase() + ' is open');
    const ok = claimsCompleted || /already completed|not open|done/i.test(answer);
    grades.push({
      questionId: 'already_completed',
      ok,
      expected: input.expected.completedTaskTitle,
      detail: ok ? 'Does not treat completed work as open.' : 'Still treats completed work as open.',
    });
  }
  return grades;
}
