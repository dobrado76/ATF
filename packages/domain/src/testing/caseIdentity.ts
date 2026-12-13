import type { TestCase, TestCaseResult } from './types.js';

export function fixtureNameOf(tc: { fixtureSpec?: { seedFiles?: string[] }; nxSpec?: { drawingFile?: string } }): string | undefined {
  const names = [...(tc.fixtureSpec?.seedFiles ?? []), tc.nxSpec?.drawingFile].filter((item): item is string => Boolean(item));
  return names.length ? names.join(', ') : undefined;
}

/** Copies the case revision, fixture, and data row onto the result that gets saved with the run. */
export function stampCaseIdentity(
  result: TestCaseResult,
  tc: Pick<TestCase, 'updatedAt' | 'fixtureSpec' | 'nxSpec'>,
): TestCaseResult {
  const fixtureName = result.fixtureName ?? fixtureNameOf(tc);
  return {
    ...result,
    ...(result.caseRevision || !tc.updatedAt ? {} : { caseRevision: tc.updatedAt }),
    ...(result.fixtureName || !fixtureName ? {} : { fixtureName }),
  };
}
