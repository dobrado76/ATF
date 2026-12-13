import { describe, expect, it } from 'vitest';
import { judgeProbe, type SelfCheckProbe } from './selfCheck.js';

const joist: SelfCheckProbe = {
  id: 'TC-SELF-JOIST',
  title: 'Missing joist',
  expectExit: 1,
  expectCategory: 'product_failure',
  expectTextIncludes: ['J-03B'],
  requireRerun: true,
  requireArtifact: true,
  detection: true,
};

const reported = {
  exitCode: 1,
  failureCategory: 'product_failure',
  text: 'Golden diff: J-03B: Expected item "J-03B" missing in actual output',
  rerunCommand: 'node --import tsx scripts/atf-run.ts --library "C:/lib" --case TC-SELF-JOIST',
  artifactCount: 2,
  junitPresent: true,
  junitFailures: 1,
  junitErrors: 0,
};

describe('judgeProbe', () => {
  it('passes a detection probe when ATF names the missing member and keeps the evidence', () => {
    expect(judgeProbe(joist, reported)).toEqual({ ok: true, reasons: [] });
  });

  it('fails when ATF reports the planted failure as a pass', () => {
    const verdict = judgeProbe(joist, {
      ...reported,
      exitCode: 0,
      failureCategory: undefined,
      junitFailures: 0,
      text: 'NX passed',
    });
    expect(verdict.ok).toBe(false);
    expect(verdict.reasons.join(' ')).toContain('exit 0');
    expect(verdict.reasons.join(' ')).toContain('J-03B');
  });

  it('fails when the exit code and the JUnit file disagree', () => {
    const verdict = judgeProbe(
      { id: 'TC-SELF-PASS', title: 'Pass', expectExit: 0, detection: false, requireRerun: true },
      {
        exitCode: 0,
        rerunCommand: 'node --import tsx scripts/atf-run.ts --library "C:/lib" --case TC-SELF-PASS',
        artifactCount: 0,
        junitPresent: true,
        junitFailures: 1,
        junitErrors: 0,
      },
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.reasons.join(' ')).toContain('JUnit');
  });

  it('accepts a timeout and a missing fixture only when the category matches', () => {
    expect(judgeProbe(
      { id: 'TC-SELF-TIMEOUT', title: 'Timeout', expectExit: 2, expectCategory: 'timeout', expectTextIncludes: ['Timed out'], requireRerun: true, detection: true },
      {
        exitCode: 2,
        failureCategory: 'timeout',
        text: 'Timed out after 2000ms',
        rerunCommand: 'node --import tsx scripts/atf-run.ts --library "C:/lib" --case TC-SELF-TIMEOUT',
        junitPresent: true,
        junitFailures: 0,
        junitErrors: 1,
      },
    ).ok).toBe(true);
    expect(judgeProbe(
      { id: 'TC-SELF-FIXTURE', title: 'Fixture', expectExit: 2, expectCategory: 'fixture_error', expectTextIncludes: ['before launch'], requireRerun: true, detection: true },
      {
        exitCode: 2,
        failureCategory: 'fixture_error',
        text: 'Drawing fixture missing before launch: missing/not-a-drawing.dwg. The NX process was not started.',
        rerunCommand: 'node --import tsx scripts/atf-run.ts --library "C:/lib" --case TC-SELF-FIXTURE',
        junitPresent: true,
        junitErrors: 1,
      },
    ).ok).toBe(true);
  });
});
