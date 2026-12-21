import { interpolateDataTemplate } from './dataDriven.js';
import type { TestCase, TestSuiteJob } from './types.js';

/** Cases x jobs: every case runs once per job. A suite with no jobs runs each case once. */
export function expandSuiteMatrix(
  cases: TestCase[],
  jobs: TestSuiteJob[] | undefined,
): Array<{ testCase: TestCase; job?: TestSuiteJob }> {
  if (!jobs?.length) return cases.map((testCase) => ({ testCase }));
  return jobs.flatMap((job) => cases.map((testCase) => ({ testCase, job })));
}

/**
 * Returns a copy of the case with {{variable}} placeholders filled from the job. Placeholders with
 * no matching job variable stay as written. Per-case data rows are kept, and a row column wins over a
 * job variable of the same name only when the row is applied later by the case runner.
 */
export function applyJobToCase(tc: TestCase, job: TestSuiteJob): TestCase {
  const fill = (value: string | undefined) =>
    value === undefined ? undefined : interpolateDataTemplate(value, job.variables);
  return {
    ...tc,
    title: `${tc.title} [${job.name}]`,
    command: fill(tc.command),
    workingDirectory: fill(tc.workingDirectory),
    httpRequest: tc.httpRequest
      ? { ...tc.httpRequest, path: fill(tc.httpRequest.path) ?? tc.httpRequest.path, body: fill(tc.httpRequest.body) }
      : tc.httpRequest,
    charter: tc.charter ? { ...tc.charter, goal: fill(tc.charter.goal) ?? tc.charter.goal } : tc.charter,
    nxSpec: tc.nxSpec
      ? {
          ...tc.nxSpec,
          drawingFile: fill(tc.nxSpec.drawingFile) ?? tc.nxSpec.drawingFile,
          actions: tc.nxSpec.actions.map((a) => ({
            ...a,
            drawingFile: fill(a.drawingFile),
            command: fill(a.command),
            outputFile: fill(a.outputFile),
            optionName: fill(a.optionName),
            optionValue: typeof a.optionValue === 'string' ? fill(a.optionValue) : a.optionValue,
          })),
        }
      : tc.nxSpec,
  };
}
