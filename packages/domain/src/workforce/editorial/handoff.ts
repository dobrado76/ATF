import { VISUAL_REVIEW_SCOPE_V1, type EditorialCycle, type OwnerPublicationHandoff } from './types.js';

/**
 * Build the Owner Publication Hand-off record when the Chief Editor marks a piece ready
 * (or when the bounded revision round cap is reached).
 *
 * Invariant: `publicationApproved` is ALWAYS `false` and `requiresHitlApproval` is ALWAYS `true`.
 * Neither the Audience Review Board nor the Chief Editor approves or triggers outbound publication.
 */
export function buildOwnerHandoff(input: {
  cycle: EditorialCycle;
  newId: (prefix: string) => string;
  now: string;
}): OwnerPublicationHandoff {
  const { cycle, now } = input;
  const latestVersion = cycle.versions.at(-1)!;
  const latestRound = cycle.rounds.at(-1);
  const latestBrief = latestRound?.brief;
  const reachedRoundCap = cycle.rounds.length >= cycle.maxRevisionRounds && latestBrief?.decision !== 'revise'
    ? latestBrief?.decisionReason.includes('round cap') ?? false
    : false;
  const livePanelRan = cycle.rounds.some((r) => r.livePanelRan);
  const panelNotice = latestRound?.panelNotice ?? 'No live Audience Review Board panel ran.';
  const openPolarisingFlags = latestBrief?.polarisingFlags ?? [];
  const remainingOpenDirectives = latestBrief?.directives ?? [];

  const summary = [
    `Piece “${cycle.title}” (version ${latestVersion.versionHash.slice(0, 12)}) completed ${cycle.rounds.length} review round(s) and is ready for owner publication review.`,
    livePanelRan
      ? 'At least one live simulated reader panel ran.'
      : `No live panel ran: ${panelNotice}`,
    openPolarisingFlags.length
      ? `${openPolarisingFlags.length} polarising/contradictory panel view(s) remain flagged for owner judgement.`
      : '',
    'Outbound publication is NOT approved and requires explicit human HITL approval.',
  ].filter(Boolean).join(' ');

  return {
    id: input.newId('EHAND'),
    cycleId: cycle.id,
    title: cycle.title,
    finalVersionHash: latestVersion.versionHash,
    finalRound: latestVersion.round,
    ...(latestRound?.reviewId ? { finalReviewId: latestRound.reviewId } : {}),
    handedOffAt: now,
    handedOffBy: cycle.chiefEditorEmployeeId ?? 'chief_editor',
    livePanelRan,
    panelNotice,
    readinessSummary: summary,
    openPolarisingFlags,
    remainingOpenDirectives,
    reachedRoundCap,
    publicationApproved: false,
    requiresHitlApproval: true,
    nextAction: 'owner_hitl_review',
    visualReviewScope: VISUAL_REVIEW_SCOPE_V1,
  };
}
