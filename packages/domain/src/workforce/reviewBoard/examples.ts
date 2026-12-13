import { consolidateReview } from './consolidate.js';
import { resolveHats } from './hats.js';
import { emptyReviewBoardStore } from './store.js';
import { planReview } from './review.js';
import { runHat } from './runner.js';
import { rubricFor } from './rubrics.js';
import type { AudienceReview, ReviewContentType } from './types.js';
import { SIMULATION_DISCLAIMER } from './types.js';

export type ReviewBoardExample = {
  id: string;
  title: string;
  blurb: string;
  contentType: ReviewContentType;
  intendedAudience: string;
  objective: string;
  /** Original demonstration text, always available without a model. */
  text: string;
  panelHatIds: string[];
  targetHatIds: string[];
};

/**
 * Short original demonstration materials. Bundled with MCC, not library records.
 * Labelled as demonstration content everywhere they appear.
 */
export const REVIEW_BOARD_EXAMPLES: readonly ReviewBoardExample[] = [
  {
    id: 'ex-fantasy-bells',
    title: 'Fantasy excerpt: The Bell Tower',
    blurb: 'A cold-opening YA fantasy page: names, wonder and whether a first-time reader stays.',
    contentType: 'fiction_chapter',
    intendedAudience: 'Young adult fantasy readers aged 13–17',
    objective: 'Would a first-time reader keep going past the opening?',
    panelHatIds: ['reluctant-reader-13', 'ya-enthusiast-15', 'epic-fantasy-enthusiast', 'developmental-editor'],
    targetHatIds: ['ya-enthusiast-15', 'reluctant-reader-13'],
    text: [
      'Chapter One',
      'Mira climbed the bell tower before dawn because the bells had started ringing on their own.',
      '"Nobody rings them anymore," her brother said, pulling his scarf tight. "Not since the flood."',
      'At the top she found Archivist Thale, the Veymarch Concordat seal, the Ninth Lantern of Oru and a letter addressed to Corvane Ashby, none of which she had any reason to recognise.',
      'The rope was still moving. Somewhere below, a door slammed, and Mira realised she was not alone in the tower.',
    ].join('\n\n'),
  },
  {
    id: 'ex-mystery-key',
    title: 'Mystery excerpt: The Wrong Key',
    blurb: 'A short crime beat: clue fairness and whether the reader feels cheated.',
    contentType: 'fiction_excerpt',
    intendedAudience: 'Adult mystery readers',
    objective: 'Are the clues fair, and does the tension hold?',
    panelHatIds: ['mystery-reader', 'thriller-reader', 'highly-analytical-reader', 'casual-fiction-reader'],
    targetHatIds: ['mystery-reader'],
    text: [
      'The flat smelled of lemon cleaner and rain.',
      'Inspector Hale found the second key under the plant pot—the one the neighbour swore had never been moved.',
      'Inside, the desk drawer held a train timetable for a line closed three years ago, and a receipt dated tomorrow.',
      'Hale did not smile. Tomorrow’s date meant either a printer’s joke or a plan that had already outrun them.',
    ].join('\n\n'),
  },
  {
    id: 'ex-science-reeds',
    title: 'Popular science: Listening to Reeds',
    blurb: 'Science for a general reader: clarity without talking down.',
    contentType: 'technical_article',
    intendedAudience: 'Curious non-specialists',
    objective: 'Is the explanation accessible without losing the science?',
    panelHatIds: ['curious-non-specialist', 'science-undergraduate', 'educator', 'impatient-skimmer'],
    targetHatIds: ['curious-non-specialist'],
    text: [
      'Wetlands do not merely store water. They also store silence—or rather, they reshape it.',
      'When researchers placed underwater microphones among reed beds, they found that stem density changed how fish calls travelled, much as a crowded room changes a conversation.',
      'The practical claim is modest: restoring reed structure may help threatened species hear each other again. The data so far come from three sites and one season; the authors do not claim a universal fix.',
      'What the study does show is that habitat is not only food and shelter. It is also the medium through which animals find one another.',
    ].join('\n\n'),
  },
  {
    id: 'ex-philosophy-agency',
    title: 'Philosophy essay: Shared Agency',
    blurb: 'A short argumentative piece for a mixed philosophy audience.',
    contentType: 'philosophical_essay',
    intendedAudience: 'General philosophy readers and undergraduates',
    objective: 'Is the thesis clear, and can a newcomer follow the argument?',
    panelHatIds: ['curious-non-specialist', 'philosophy-undergraduate', 'academic-philosopher', 'time-poor-professional'],
    targetHatIds: ['curious-non-specialist', 'philosophy-undergraduate'],
    text: [
      'We often speak as if a team “decides,” yet only individuals raise hands.',
      'I argue that shared agency is real when three conditions hold: a joint goal, mutually recognised roles, and a willingness to adjust one’s own plan when another’s part fails.',
      'This is not a metaphor for cooperation. It is a claim about who can be held responsible when a collective project harms someone.',
      'Objections that “only brains act” miss the point: responsibility tracks the structure of the plan, not the skull it sits in.',
    ].join('\n\n'),
  },
  {
    id: 'ex-blog-habits',
    title: 'Blog post: Two Calendars',
    blurb: 'A practical blog: takeaway speed for busy readers.',
    contentType: 'blog_post',
    intendedAudience: 'Busy professionals',
    objective: 'Is the takeaway clear in the first screen?',
    panelHatIds: ['time-poor-professional', 'practical-takeaway-seeker', 'impatient-skimmer', 'copy-editor'],
    targetHatIds: ['time-poor-professional', 'practical-takeaway-seeker'],
    text: [
      'Most people run two calendars: the one they show their team, and the one that actually decides their day.',
      'The hidden calendar is made of recovery, thinking time and the meetings you accepted to be polite.',
      'A useful fix is not another productivity app. It is a weekly fifteen-minute pass where you move one polite commitment to next month and protect one block for deep work.',
      'If you cannot name that deep-work block by Friday, the hidden calendar won.',
    ].join('\n\n'),
  },
  {
    id: 'ex-linkedin-launch',
    title: 'LinkedIn post: Quiet Launch',
    blurb: 'Professional social copy: trust, brevity and tone.',
    contentType: 'linkedin_post',
    intendedAudience: 'LinkedIn professionals in manufacturing software',
    objective: 'Would a busy professional stop scrolling and trust this?',
    panelHatIds: ['linkedin-professional', 'time-poor-professional', 'potential-collaborator', 'reputational-risk-reviewer'],
    targetHatIds: ['linkedin-professional'],
    text: [
      'We shipped a quieter release this week: fewer screens, clearer tolerances, same inspection trail.',
      'If you run a precision cell, the change you will notice is the exception queue—exceptions now state the drawing revision they disagree with.',
      'Happy to walk a production lead through a fifteen-minute demo. No slide deck.',
    ].join('\n\n'),
  },
  {
    id: 'ex-marketing-email',
    title: 'Marketing email: Watershed spring brief',
    blurb: 'Donor-facing copy: credibility without hype.',
    contentType: 'donor_communication',
    intendedAudience: 'Prospective and returning donors',
    objective: 'Does this feel trustworthy and concrete about the need?',
    panelHatIds: ['donor-prospect', 'loyal-returning-reader', 'highly-sceptical-reader', 'accessibility-reviewer'],
    targetHatIds: ['donor-prospect', 'loyal-returning-reader'],
    text: [
      'This spring we are restoring 4.2 hectares of reed bed on the south bend—work you can visit on the first Saturday of each month.',
      'Your gift of $40 covers one day of planting for a volunteer crew of eight. We publish receipts and photos within ten days of each workday.',
      'We will not claim the river is “saved.” We will claim this bend is louder with frogs than it was last April, and we will show the counts.',
    ].join('\n\n'),
  },
  {
    id: 'ex-tech-manual',
    title: 'Technical note: Bore check',
    blurb: 'Short documentation: can an operator follow the steps?',
    contentType: 'technical_manual',
    intendedAudience: 'Machine operators and inspectors',
    objective: 'Can someone follow this without guessing?',
    panelHatIds: ['technically-literate-professional', 'systems-engineer', 'accessibility-reviewer', 'practical-takeaway-seeker'],
    targetHatIds: ['technically-literate-professional'],
    text: [
      'Before running batch HX-40, verify main bore diameter against drawing Rev C.',
      '1. Wipe the bore with a lint-free cloth.',
      '2. Zero the bore gauge on the setting ring marked “HX-40 Rev C”.',
      '3. Take three readings at 0°, 120° and 240°. All three must fall within 40.000 ± 0.005 mm.',
      '4. If any reading is outside tolerance, stop the cell and raise an NCR. Do not average the readings to pass the check.',
    ].join('\n\n'),
  },
];

const cache = new Map<string, AudienceReview>();
let seq = 0;
const newId = (prefix: string) => `${prefix}-EX${String(++seq).padStart(4, '0')}`;

/**
 * Build a demonstration review with the offline mock reviewer. No model, no tokens.
 * Results are labelled as fixtures so they are never mistaken for a live run.
 */
export async function buildExampleReview(exampleId: string, now = '2026-01-01T12:00:00.000Z'): Promise<AudienceReview | undefined> {
  const cached = cache.get(exampleId);
  if (cached) return cached;
  const example = REVIEW_BOARD_EXAMPLES.find((item) => item.id === exampleId);
  if (!example) return undefined;
  const planned = planReview({
    store: emptyReviewBoardStore(now),
    submission: {
      title: example.title,
      text: example.text,
      contentType: example.contentType,
      intendedAudience: example.intendedAudience,
      objective: example.objective,
      hatIds: example.panelHatIds,
      depth: 'quick',
      maxBudgetUsd: 0,
      tags: ['demonstration', 'bundled-example'],
    },
    requestedBy: { kind: 'human', id: 'mcc-examples' },
    newId,
    now,
  });
  if (!planned.ok) return undefined;
  const runs = [];
  for (const run of planned.review.runs) {
    runs.push(await runHat({ review: planned.review, run, text: planned.text, budgetUsd: 0, now: () => now }));
  }
  const review: AudienceReview = {
    ...planned.review,
    runs,
    state: 'completed',
    fixture: true,
    simulated: true,
    tags: ['demonstration', 'bundled-example'],
    report: consolidateReview({ ...planned.review, runs }, rubricFor(example.contentType), now),
  };
  // Ensure disclaimer and fixture labelling survive any consolidator wording.
  review.report = {
    ...review.report!,
    disclaimer: `${SIMULATION_DISCLAIMER} This is a bundled demonstration built with the offline mock reviewer. MCC did not call a live model.`,
    executiveSummary: `Demonstration (offline mock reviewer). ${review.report!.executiveSummary}`,
  };
  cache.set(exampleId, review);
  return review;
}

export function listExampleSummaries(): Array<{ id: string; title: string; blurb: string; contentType: ReviewContentType; panelSize: number }> {
  return REVIEW_BOARD_EXAMPLES.map((item) => ({
    id: item.id,
    title: item.title,
    blurb: item.blurb,
    contentType: item.contentType,
    panelSize: item.panelHatIds.length,
  }));
}

/** Confirm every example’s hats exist in the built-in registry. */
export function exampleIntegrity(store = emptyReviewBoardStore(new Date().toISOString())): string[] {
  const known = new Set(resolveHats(store, { includeInactive: true }).map((hat) => hat.id));
  const issues: string[] = [];
  for (const example of REVIEW_BOARD_EXAMPLES) {
    for (const hatId of example.panelHatIds) {
      if (!known.has(hatId)) issues.push(`${example.id}: unknown hat ${hatId}`);
    }
  }
  return issues;
}
