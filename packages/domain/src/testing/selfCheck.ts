/**
 * Independent reading of an ATF candidate run.
 * The caller supplies the process exit code and the files ATF wrote.
 * A detection probe is supposed to fail inside ATF. The self-check passes
 * when ATF reports that failure. A green report of that probe is a self-check failure.
 */

import type { FailureCategory } from './types.js';

export const PLANTED_SELF_CHECK_PREFIX = 'TC-SELF-';

export function isPlantedSelfCheckCase(caseId: string): boolean {
  return caseId.startsWith(PLANTED_SELF_CHECK_PREFIX);
}

export type SelfCheckProbe = {
  id: string;
  title: string;
  /** Exit code a correct ATF process must return. */
  expectExit: 0 | 1 | 2;
  expectCategory?: FailureCategory;
  /** Substrings that must appear in the case error, summary, or assertion text. */
  expectTextIncludes?: string[];
  requireRerun?: boolean;
  requireArtifact?: boolean;
  /**
   * True when this probe is supposed to fail inside ATF.
   * The self-check passes when ATF reports that failure.
   */
  detection: boolean;
};

export type CandidateObservation = {
  exitCode: number | null;
  failureCategory?: string;
  status?: string;
  text?: string;
  rerunCommand?: string;
  artifactCount?: number;
  junitPresent?: boolean;
  junitFailures?: number;
  junitErrors?: number;
};

export type ProbeVerdict = {
  ok: boolean;
  reasons: string[];
};

export function judgeProbe(probe: SelfCheckProbe, observed: CandidateObservation): ProbeVerdict {
  const reasons: string[] = [];
  if (observed.exitCode !== probe.expectExit) {
    reasons.push(`exit ${observed.exitCode ?? 'none'}, expected ${probe.expectExit}`);
  }
  if (probe.expectCategory && observed.failureCategory !== probe.expectCategory) {
    reasons.push(`category ${observed.failureCategory ?? 'none'}, expected ${probe.expectCategory}`);
  }
  if (!probe.expectCategory && probe.expectExit === 0 && observed.failureCategory) {
    reasons.push(`category ${observed.failureCategory} on a passing probe`);
  }
  const text = observed.text ?? '';
  for (const needle of probe.expectTextIncludes ?? []) {
    if (!text.includes(needle)) reasons.push(`report text missing “${needle}”`);
  }
  if (
    probe.requireRerun &&
    !(observed.rerunCommand?.includes('atf-run.ts') && observed.rerunCommand.includes(probe.id))
  ) {
    reasons.push('rerun command missing');
  }
  if (probe.requireArtifact && (observed.artifactCount ?? 0) < 1) {
    reasons.push('no retained evidence file');
  }
  if (!observed.junitPresent) {
    reasons.push('JUnit report missing');
  } else if (probe.expectExit === 0 && ((observed.junitFailures ?? 0) > 0 || (observed.junitErrors ?? 0) > 0)) {
    reasons.push('JUnit reports a failure while the exit code is 0');
  } else if (probe.expectExit === 1 && (observed.junitFailures ?? 0) < 1) {
    reasons.push('JUnit has no failure for a product failure');
  } else if (probe.expectExit === 2 && (observed.junitErrors ?? 0) < 1) {
    reasons.push('JUnit has no error for an infrastructure failure');
  }
  return { ok: reasons.length === 0, reasons };
}
