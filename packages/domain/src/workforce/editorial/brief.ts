import { classifyReviewMode, type AudienceReview } from '../reviewBoard/index.js';
import type {
  ChiefEditorBrief,
  ChiefEditorDecision,
  EditorialDirective,
  EditorialPolarisingFlag,
} from './types.js';

export type SynthesiseBriefInput = {
  review?: AudienceReview;
  round: number;
  maxRevisionRounds: number;
  sourceVersionHash: string;
  editorEmployeeId?: string;
  /** Explains why no live panel ran when `review` is absent (e.g. no Audience Review Analyst hired). */
  noPanelReason?: string;
  newId: (prefix: string) => string;
  now: string;
};

const SEVERITY_RANK = { major: 3, moderate: 2, minor: 1 } as const;

function guidanceForFlag(kind: EditorialPolarisingFlag['kind']): string {
  if (kind === 'polarising') {
    return 'Panel is split: do not average this away. Preserve intended-reader voice and confirm trade-off with the owner if unresolved.';
  }
  if (kind === 'contradiction') {
    return 'Reviewers reached opposite conclusions on whether to continue. Clarify intent without flattening the opening.';
  }
  return 'Specialist and newcomer expectations diverge. Keep accuracy while removing avoidable jargon for first-time readers.';
}

/**
 * Chief Editor step.
 *
 * Receives Audience Review Board output, synthesises one concrete revision brief for the Writer,
 * flags contradictions and polarising views explicitly, records whether a live panel ran, and
 * NEVER rewrites the draft directly.
 */
export function synthesiseRevisionBrief(input: SynthesiseBriefInput): ChiefEditorBrief {
  const { review, round, maxRevisionRounds, sourceVersionHash, now } = input;
  if (!review || !review.report) {
    const notice = input.noPanelReason
      ? `No live Audience Review Board panel ran: ${input.noPanelReason}`
      : 'No live Audience Review Board panel ran for this round.';
    return {
      id: input.newId('EBRIEF'),
      round,
      reviewId: review?.id ?? 'none',
      sourceVersionHash,
      createdAt: now,
      ...(input.editorEmployeeId ? { editorEmployeeId: input.editorEmployeeId } : {}),
      reviewMode: 'mock',
      reviewModeLabel: 'Simulated reader response (offline mock — not a model review)',
      livePanelRan: false,
      panelNotice: notice,
      summary: `${notice} Chief Editor is handing the draft directly for owner review without simulated panel changes.`,
      directives: [],
      polarisingFlags: [],
      preserve: [],
      decision: 'ready_for_owner_review',
      decisionReason: 'No live panel report was available to justify automated revision directives.',
      rewroteDraftDirectly: false,
    };
  }

  const mode = classifyReviewMode(review);
  const panelNotice = mode.liveModel
    ? `Live model panel completed (${review.report.integrity.hatsCompleted}/${review.report.integrity.hatsTotal} hats). Simulated reader response — never publication approval.`
    : `No live Audience Review Board panel ran (${mode.label}). Treat these findings as offline heuristic signals only, not a model review.`;

  const polarisingFlags: EditorialPolarisingFlag[] = review.report.findings
    .filter((f): f is typeof f & { kind: EditorialPolarisingFlag['kind'] } =>
      f.kind === 'polarising' || f.kind === 'contradiction' || f.kind === 'audience_difference',
    )
    .map((f) => ({
      findingId: f.id,
      kind: f.kind,
      summary: f.text,
      hatIds: [...f.hatIds],
      ...(f.criterion ? { criterion: f.criterion } : {}),
      guidance: guidanceForFlag(f.kind),
    }));

  const openRecs = review.report.recommendations
    .filter((rec) => rec.status !== 'rejected')
    .sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || b.priority - a.priority);

  const directives: EditorialDirective[] = openRecs.slice(0, 6).map((rec, index) => ({
    id: input.newId('EDIR'),
    priority: index + 1,
    severity: rec.severity,
    instruction: rec.text,
    rationale: `${rec.basis === 'specialist_critique' ? 'Specialist critique' : 'Simulated reader reaction'} (${rec.hatIds.length} hat${rec.hatIds.length === 1 ? '' : 's'}${rec.targetAudienceInvolved ? ', includes intended audience' : ''}).`,
    anchors: [...rec.anchors],
    ...(rec.criterion ? { criterion: rec.criterion } : {}),
    targetAudienceInvolved: rec.targetAudienceInvolved,
  }));

  const consensusWeaknesses = review.report.findings.filter((f) => f.kind === 'consensus_weakness');
  const hasActionableIssues =
    directives.some((d) => d.severity === 'major' || d.severity === 'moderate') ||
    consensusWeaknesses.length > 0 ||
    review.report.target.verdict === 'does_not_work';

  const canReviseFurther = round < maxRevisionRounds;
  let decision: ChiefEditorDecision;
  let decisionReason: string;
  if (!hasActionableIssues) {
    decision = 'ready_for_owner_review';
    decisionReason = 'No major or moderate revision directives remain; piece is ready for owner publication review (HITL required).';
  } else if (!canReviseFurther) {
    decision = 'ready_for_owner_review';
    decisionReason = `Reached revision round cap (${maxRevisionRounds}); handing off to owner with ${directives.length} open item(s) noted.`;
  } else {
    decision = 'revise';
    decisionReason = `${directives.length} concrete directive(s) prepared for the Writer (round ${round}/${maxRevisionRounds}).`;
  }

  const summaryParts = [
    `Round ${round} Chief Editor brief for version ${sourceVersionHash.slice(0, 12)}.`,
    panelNotice,
    directives.length
      ? `Prepared ${directives.length} revision directive(s) (top priority: ${directives[0]!.instruction}).`
      : 'No concrete revision directives required.',
    polarisingFlags.length
      ? `Flagged ${polarisingFlags.length} polarising/contradictory view(s) for explicit attention.`
      : '',
    `Decision: ${decision === 'revise' ? 'send to Writer for revision' : 'ready for owner publication review'}.`,
  ].filter(Boolean);

  return {
    id: input.newId('EBRIEF'),
    round,
    reviewId: review.id,
    sourceVersionHash,
    createdAt: now,
    ...(input.editorEmployeeId ? { editorEmployeeId: input.editorEmployeeId } : {}),
    reviewMode: mode.mode,
    reviewModeLabel: mode.label,
    livePanelRan: mode.liveModel,
    panelNotice,
    summary: summaryParts.join(' '),
    directives,
    polarisingFlags,
    preserve: [...review.report.preserve],
    decision,
    decisionReason,
    rewroteDraftDirectly: false,
  };
}
