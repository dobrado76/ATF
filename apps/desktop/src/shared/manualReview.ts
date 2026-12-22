import type { TestCaseResult, TestRun } from '@mmg/domain/testing';

export const MANUAL_REVIEW_STATUSES = ['passed', 'failed'] as const;
export type ManualReviewStatus = (typeof MANUAL_REVIEW_STATUSES)[number];

/**
 * A reviewer may only resolve a result that is still awaiting human review (`blocked`) on a run
 * that has finished executing. Rows skipped by Stop, executed results and in-flight runs are not
 * eligible, so a manual edit can never hide incompleteness or overwrite automated evidence.
 */
export function isManualReviewEligible(
  run: Pick<TestRun, 'status'>,
  result: Pick<TestCaseResult, 'status'>,
): boolean {
  return run.status !== 'running' && run.status !== 'queued' && result.status === 'blocked';
}
