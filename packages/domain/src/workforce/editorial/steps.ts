import { classifyReviewMode, type AudienceReview } from '../reviewBoard/index.js';
import type { WorkExecutionReport } from '../workEngine/lifecycle.js';
import type { WorkSpecification, WorkStep } from '../workEngine/types.js';
import { synthesiseRevisionBrief } from './brief.js';
import { buildOwnerHandoff } from './handoff.js';
import {
  EDITORIAL_CHIEF_EDITOR_SERVICE_KIND,
  EDITORIAL_HANDOFF_SERVICE_KIND,
  EDITORIAL_REVIEW_SERVICE_KIND,
  EDITORIAL_WRITER_SERVICE_KIND,
  parseEditorialStepRef,
} from './spec.js';
import { readEditorialStore, upsertEditorialCycle, writeEditorialStore } from './store.js';
import type { EditorialCycle, EditorialRoundRecord } from './types.js';
import { applyRevisionBrief, type WriterReviser } from './writer.js';

export type EditorialPanelRunResult =
  | { ok: true; review: AudienceReview }
  | { ok: false; code?: string; message: string };

export type EditorialStepDeps = {
  libraryRoot: string;
  now: () => string;
  newId: (prefix: string) => string;
  /**
   * Delegates to the Audience Review Board (submit + execute to completion).
   * Review Board remains the single owner of review records.
   */
  runReviewBoard: (input: {
    cycle: EditorialCycle;
    round: number;
    text: string;
    versionHash: string;
    baselineReviewId?: string;
  }) => Promise<EditorialPanelRunResult>;
  /** Reads an existing review owned by the Audience Review Board. */
  getReview: (reviewId: string) => AudienceReview | undefined;
  /** Writer reviser (live model adapter or deterministic stub). Absent blocks the Writer step honestly. */
  reviser?: WriterReviser;
};

function saveCycle(libraryRoot: string, cycle: EditorialCycle, now: string): void {
  const store = readEditorialStore(libraryRoot, now);
  writeEditorialStore(libraryRoot, upsertEditorialCycle(store, { ...cycle, updatedAt: now }, now));
}

/**
 * Work Engine step runner for the Editorial revision loop.
 * Coordinates Review Board → Chief Editor brief → Writer revision → Re-review → Owner hand-off.
 */
export async function runEditorialServiceStep(
  deps: EditorialStepDeps,
  _spec: WorkSpecification,
  step: WorkStep,
): Promise<WorkExecutionReport> {
  const now = deps.now();
  const kind = step.service?.kind;
  const ref = step.service?.ref ?? '';

  if (kind === EDITORIAL_REVIEW_SERVICE_KIND) {
    const parsed = parseEditorialStepRef(ref);
    if (!parsed) return { state: 'failed', error: 'Invalid editorial review step reference.' };
    const cycle = readEditorialStore(deps.libraryRoot, now).cycles.find((c) => c.id === parsed.cycleId);
    if (!cycle) return { state: 'failed', error: 'Editorial cycle not found.' };
    if (cycle.status === 'ready_for_owner_review') {
      return { state: 'done', output: `Skipped round ${parsed.round}: Chief Editor already marked piece ready for owner review.` };
    }
    const currentVersion = cycle.versions.at(-1)!;
    const previousReviewId = [...cycle.rounds].reverse().find((r) => r.reviewId)?.reviewId;
    const panelResult = await deps.runReviewBoard({
      cycle,
      round: parsed.round,
      text: currentVersion.text,
      versionHash: currentVersion.versionHash,
      ...(previousReviewId ? { baselineReviewId: previousReviewId } : {}),
    });

    let roundRecord: EditorialRoundRecord;
    if (panelResult.ok) {
      const mode = classifyReviewMode(panelResult.review);
      roundRecord = {
        round: parsed.round,
        reviewedVersionHash: currentVersion.versionHash,
        reviewId: panelResult.review.id,
        reviewMode: mode.mode,
        reviewModeLabel: mode.label,
        livePanelRan: mode.liveModel,
        panelNotice: mode.liveModel
          ? `Live model panel completed (${panelResult.review.id}).`
          : `No live panel ran: ${mode.label}.`,
        completedAt: deps.now(),
      };
    } else {
      roundRecord = {
        round: parsed.round,
        reviewedVersionHash: currentVersion.versionHash,
        reviewMode: 'mock',
        reviewModeLabel: 'Simulated reader response (offline mock — not a model review)',
        livePanelRan: false,
        panelNotice: `No live panel ran: ${panelResult.message}`,
        completedAt: deps.now(),
      };
    }

    const rounds = [...cycle.rounds.filter((r) => r.round !== parsed.round), roundRecord];
    saveCycle(deps.libraryRoot, { ...cycle, status: 'in_review', rounds }, deps.now());

    return {
      state: 'done',
      evidence: [
        {
          kind: 'review',
          ref: `editorial:${cycle.id}/round-${parsed.round}/review`,
          passed: true,
          producedBy: 'deterministic',
          note: `${roundRecord.panelNotice} Pinned version ${currentVersion.versionHash.slice(0, 12)}.`,
        },
      ],
      output: roundRecord.panelNotice,
    };
  }

  if (kind === EDITORIAL_CHIEF_EDITOR_SERVICE_KIND) {
    const parsed = parseEditorialStepRef(ref);
    if (!parsed) return { state: 'failed', error: 'Invalid Chief Editor step reference.' };
    const cycle = readEditorialStore(deps.libraryRoot, now).cycles.find((c) => c.id === parsed.cycleId);
    if (!cycle) return { state: 'failed', error: 'Editorial cycle not found.' };
    if (cycle.status === 'ready_for_owner_review') {
      return { state: 'done', output: `Skipped round ${parsed.round} Chief Editor brief: already ready for owner review.` };
    }
    const roundRecord = cycle.rounds.find((r) => r.round === parsed.round);
    if (!roundRecord) return { state: 'failed', error: `No review record found for round ${parsed.round}.` };

    const review = roundRecord.reviewId ? deps.getReview(roundRecord.reviewId) : undefined;
    const brief = synthesiseRevisionBrief({
      ...(review ? { review } : {}),
      round: parsed.round,
      maxRevisionRounds: cycle.maxRevisionRounds,
      sourceVersionHash: roundRecord.reviewedVersionHash,
      ...(cycle.chiefEditorEmployeeId ? { editorEmployeeId: cycle.chiefEditorEmployeeId } : {}),
      ...(!review ? { noPanelReason: roundRecord.panelNotice } : {}),
      newId: deps.newId,
      now: deps.now(),
    });

    const updatedRound: EditorialRoundRecord = {
      ...roundRecord,
      brief,
      livePanelRan: brief.livePanelRan,
      panelNotice: brief.panelNotice,
    };
    const rounds = cycle.rounds.map((r) => (r.round === parsed.round ? updatedRound : r));
    const status = brief.decision === 'ready_for_owner_review' ? 'ready_for_owner_review' : 'awaiting_revision';
    saveCycle(deps.libraryRoot, { ...cycle, status, rounds }, deps.now());

    return {
      state: 'done',
      evidence: [
        {
          kind: 'review',
          ref: `editorial:${cycle.id}/round-${parsed.round}/brief`,
          passed: true,
          producedBy: 'deterministic',
          note: `Chief Editor brief ${brief.id}: ${brief.decision} (${brief.directives.length} directive(s), ${brief.polarisingFlags.length} polarising flag(s)).`,
        },
      ],
      output: brief.summary,
    };
  }

  if (kind === EDITORIAL_WRITER_SERVICE_KIND) {
    const parsed = parseEditorialStepRef(ref);
    if (!parsed) return { state: 'failed', error: 'Invalid Writer step reference.' };
    const cycle = readEditorialStore(deps.libraryRoot, now).cycles.find((c) => c.id === parsed.cycleId);
    if (!cycle) return { state: 'failed', error: 'Editorial cycle not found.' };
    if (cycle.status === 'ready_for_owner_review') {
      return { state: 'done', output: `Skipped round ${parsed.round} Writer revision: Chief Editor marked piece ready.` };
    }
    const roundRecord = cycle.rounds.find((r) => r.round === parsed.round);
    if (!roundRecord?.brief) return { state: 'failed', error: `No Chief Editor brief found for round ${parsed.round}.` };
    if (!deps.reviser) {
      saveCycle(deps.libraryRoot, { ...cycle, status: 'awaiting_revision' }, deps.now());
      return {
        state: 'blocked',
        error: 'No Writer revision adapter is configured; revise the draft manually against the Chief Editor brief or configure a Writer provider before continuing.',
      };
    }

    const currentVersion = cycle.versions.at(-1)!;
    const revised = await applyRevisionBrief({
      title: cycle.title,
      currentVersion,
      brief: roundRecord.brief,
      ...(cycle.writerEmployeeId ? { writerEmployeeId: cycle.writerEmployeeId } : {}),
      reviser: deps.reviser,
      now: deps.now(),
    });
    if (!revised.ok) {
      return { state: revised.code === 'unchanged_revision' ? 'blocked' : 'failed', error: revised.message };
    }

    const updatedRound: EditorialRoundRecord = {
      ...roundRecord,
      revisedVersionHash: revised.version.versionHash,
      revisionSummary: revised.revisionSummary,
      addressedDirectives: revised.addressedDirectives,
    };
    const rounds = cycle.rounds.map((r) => (r.round === parsed.round ? updatedRound : r));
    saveCycle(
      deps.libraryRoot,
      { ...cycle, status: 'in_review', versions: [...cycle.versions, revised.version], rounds },
      deps.now(),
    );

    return {
      state: 'done',
      evidence: [
        {
          kind: 'review',
          ref: `editorial:${cycle.id}/round-${parsed.round}/revision`,
          passed: true,
          producedBy: 'deterministic',
          note: `Writer produced version ${revised.version.versionHash.slice(0, 12)}: ${revised.revisionSummary}`,
        },
      ],
      output: revised.revisionSummary,
    };
  }

  if (kind === EDITORIAL_HANDOFF_SERVICE_KIND) {
    const cycle = readEditorialStore(deps.libraryRoot, now).cycles.find((c) => c.id === ref);
    if (!cycle) return { state: 'failed', error: 'Editorial cycle not found.' };
    const handoff = buildOwnerHandoff({ cycle, newId: deps.newId, now: deps.now() });
    saveCycle(
      deps.libraryRoot,
      { ...cycle, status: 'ready_for_owner_review', ownerHandoff: handoff },
      deps.now(),
    );

    return {
      state: 'done',
      evidence: [
        {
          kind: 'review',
          ref: `editorial:${cycle.id}/loop-integrity`,
          passed: true,
          producedBy: 'deterministic',
          note: `Pinned ${cycle.rounds.length} review round(s); publicationApproved=false.`,
        },
        {
          kind: 'document',
          ref: `editorial:${cycle.id}/handoff/${handoff.id}`,
          passed: true,
          producedBy: 'deterministic',
          note: handoff.readinessSummary,
        },
      ],
      artefacts: [
        {
          kind: 'document',
          ref: `editorial:${cycle.id}/handoff/${handoff.id}`,
          title: `Owner publication hand-off: ${cycle.title}`,
        },
      ],
      output: handoff.readinessSummary,
    };
  }

  return { state: 'blocked', error: 'Unknown Editorial loop step.' };
}
