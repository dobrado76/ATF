import type { WorkExecutionReport } from '../workEngine/lifecycle.js';
import type { WorkSpecification, WorkStep } from '../workEngine/types.js';
import { compareReviews } from './compare.js';
import { consolidateReview } from './consolidate.js';
import { cachedRunFor, reviewStateOf } from './review.js';
import { rubricFor } from './rubrics.js';
import { runHat, type HatCompleter } from './runner.js';
import { CONSOLIDATE_SERVICE_KIND, HAT_SERVICE_KIND, parseHatServiceRef } from './spec.js';
import { readReviewBoardStore, readSourceSnapshot, upsertReview, writeReviewBoardStore } from './store.js';
import type { AudienceReview, HatRun } from './types.js';

export type ReviewStepDeps = {
  libraryRoot: string;
  /** Absent means the offline mock reviewer. */
  complete?: HatCompleter;
  /** Chooses a completer per hat, e.g. for per-hat model routing. Wins over `complete`. */
  completerFor?: (review: AudienceReview, hatId: string) => HatCompleter | undefined;
  now: () => string;
  concurrency?: number;
};

const inFlight = new Map<string, Promise<HatRun>>();

function saveRun(libraryRoot: string, reviewId: string, run: HatRun, now: string): AudienceReview | undefined {
  const store = readReviewBoardStore(libraryRoot, now);
  const review = store.reviews.find((item) => item.id === reviewId);
  if (!review) return undefined;
  const runs = review.runs.map((item) => (item.id === run.id ? run : item));
  const next: AudienceReview = { ...review, runs, state: review.state === 'canceled' ? 'canceled' : reviewStateOf(runs), updatedAt: now };
  writeReviewBoardStore(libraryRoot, upsertReview(store, next, now));
  return next;
}

function isCanceled(libraryRoot: string, reviewId: string): boolean {
  return readReviewBoardStore(libraryRoot).reviews.find((item) => item.id === reviewId)?.state === 'canceled';
}

async function executeHat(deps: ReviewStepDeps, review: AudienceReview, run: HatRun): Promise<HatRun> {
  const now = deps.now();
  const store = readReviewBoardStore(deps.libraryRoot, now);
  const completer = deps.completerFor ? deps.completerFor(review, run.hatId) : deps.complete;
  const engine = completer ? 'model' : 'mock';
  const cached = run.bypassCache ? undefined : cachedRunFor(store, review, run, engine);
  if (cached) {
    saveRun(deps.libraryRoot, review.id, cached, now);
    return cached;
  }
  const text = readSourceSnapshot(deps.libraryRoot, review.source.versionHash);
  if (text === undefined) {
    const failed: HatRun = { ...run, engine, state: 'failed', error: 'The reviewed version’s text is missing from the library.', finishedAt: now };
    saveRun(deps.libraryRoot, review.id, failed, now);
    return failed;
  }
  saveRun(deps.libraryRoot, review.id, { ...run, engine, state: 'running', startedAt: now }, now);
  const share = review.config.maxBudgetUsd / Math.max(1, review.runs.length);
  let result: HatRun;
  try {
    result = await runHat({
      review,
      run,
      text,
      ...(completer ? { complete: completer } : {}),
      isCanceled: () => isCanceled(deps.libraryRoot, review.id),
      budgetUsd: share,
      now: deps.now,
    });
  } catch (error) {
    result = { ...run, engine, state: 'failed', error: error instanceof Error ? error.message : String(error), finishedAt: deps.now() };
  }
  saveRun(deps.libraryRoot, review.id, result, deps.now());
  return result;
}

/** Start every pending hat of the review, at most `concurrency` at a time. Idempotent. */
function startPool(deps: ReviewStepDeps, review: AudienceReview): void {
  const pending = review.runs.filter((run) => (run.state === 'pending' || run.state === 'running') && !inFlight.has(run.id));
  if (!pending.length) return;
  const limit = Math.max(1, deps.concurrency ?? 3);
  const lanes: Array<Promise<unknown>> = Array.from({ length: limit }, () => Promise.resolve());
  pending.forEach((run, index) => {
    const lane = index % limit;
    const job = lanes[lane]!.then(() => executeHat(deps, review, run));
    lanes[lane] = job.catch(() => undefined);
    inFlight.set(run.id, job);
    void job.finally(() => inFlight.delete(run.id));
  });
}

function hatReport(run: HatRun, reviewId: string): WorkExecutionReport {
  const ok = run.state === 'completed';
  const note = ok
    ? `${run.engine === 'mock' ? 'Offline mock reviewer. ' : run.engine === 'cache' ? 'Reused an identical earlier run. ' : ''}Validated: ${run.integrity.validAnchors} anchor(s) found in the text.`
    : `${run.state}: ${run.error ?? (run.integrity.issues.join(' ') || 'incomplete')}`;
  return {
    state: 'done',
    evidence: [{ kind: 'review', ref: `review-board:${reviewId}/${run.id}`, passed: ok, producedBy: 'deterministic', note }],
    costUsd: run.costUsd,
    modelCalls: run.modelCalls,
    output: note,
  };
}

/**
 * Work Engine handler for Review Board steps. A hat that fails or is only partial still
 * reports `done` with failed evidence, so the panel consolidates what it has and the
 * Work outcome says honestly that not every reviewer completed.
 */
export async function runReviewServiceStep(deps: ReviewStepDeps, _spec: WorkSpecification, step: WorkStep): Promise<WorkExecutionReport> {
  if (step.service?.kind === HAT_SERVICE_KIND) {
    const ref = parseHatServiceRef(step.service.ref);
    const review = ref && readReviewBoardStore(deps.libraryRoot).reviews.find((item) => item.id === ref.reviewId);
    const run = review?.runs.find((item) => item.id === ref?.runId);
    if (!review || !run) return { state: 'failed', error: 'The review this step belongs to no longer exists.' };
    if (review.state === 'canceled') return { state: 'failed', error: 'The review was canceled.' };
    if (run.state !== 'pending' && run.state !== 'running') return hatReport(run, review.id);
    startPool(deps, review);
    const result = await (inFlight.get(run.id) ?? executeHat(deps, review, run));
    return hatReport(result, review.id);
  }
  if (step.service?.kind === CONSOLIDATE_SERVICE_KIND) {
    const now = deps.now();
    const store = readReviewBoardStore(deps.libraryRoot, now);
    const review = store.reviews.find((item) => item.id === step.service!.ref);
    if (!review) return { state: 'failed', error: 'The review this step belongs to no longer exists.' };
    const report = consolidateReview(review, rubricFor(review.source.contentType), now);
    const baseline = review.config.baselineReviewId ? store.reviews.find((item) => item.id === review.config.baselineReviewId) : undefined;
    const next: AudienceReview = {
      ...review,
      report,
      ...(baseline ? { comparison: compareReviews(baseline, { ...review, report }) } : {}),
      state: review.state === 'canceled' ? 'canceled' : reviewStateOf(review.runs),
      updatedAt: now,
    };
    writeReviewBoardStore(deps.libraryRoot, upsertReview(store, next, now));
    const usable = report.integrity.hatsCompleted + report.integrity.partial.length;
    return {
      state: 'done',
      evidence: [{ kind: 'document', ref: `review-board:${review.id}/report`, passed: usable > 0, producedBy: 'deterministic', note: `${usable} of ${report.integrity.hatsTotal} reviewer(s) contributed.` }],
      artefacts: [{ kind: 'report', ref: `review-board:${review.id}`, title: `Audience report: ${review.title}` }],
      output: report.executiveSummary,
    };
  }
  return { state: 'blocked', error: 'Unknown Review Board step.' };
}
