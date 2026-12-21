import type { TestCase, TestTarget } from '@mmg/domain/testing';

type Props = {
  testCase: TestCase;
  target?: TestTarget;
  loading?: boolean;
  runError?: string;
  onRefresh: () => void;
  onRun: () => void;
};

export function CaseExecutionReview({ testCase, target, loading = false, runError, onRefresh, onRun }: Props) {
  return (
    <div>
      {runError && <div role="alert"><strong>Test run request failed:</strong> {runError}<p>Check run history before retrying; the request may have started a run. Refresh this review if the case or target changed.</p></div>}
      <p>Opening this review does not run or approve the test. This is not a snapshot-bound approval.</p>
      {['cli', 'vitest', 'playwright'].includes(testCase.kind)
        ? <p>Before running, ATF checks that the saved case and target records still match this review. External files, fixtures, inherited environment, and other dependencies are not checked.</p>
        : <p>The case, target, and dependencies can change before execution; this test kind does not have the command-case consistency check.</p>}
      <p>Shell commands can change files and run other programs. Review the case, target, flow, fixtures, and environment before running. Some target values are hidden below.</p>
      <dl>
        <dt>Case</dt><dd>{testCase.id} — {testCase.title}</dd>
        <dt>Kind</dt><dd>{testCase.kind}</dd>
        <dt>Case updated</dt><dd>{testCase.updatedAt}</dd>
        <dt>Target</dt><dd>{loading ? 'Refreshing…' : target ? `${target.name} (${target.id}, ${target.kind})` : testCase.targetId ? `Not found: ${testCase.targetId}` : 'None specified'}</dd>
        {target?.executablePath && <><dt>Target executable</dt><dd>{target.executablePath}</dd></>}
        {target?.baseUrl && <><dt>Target URL</dt><dd>{target.baseUrl}</dd></>}
        {target?.workingDirectory && <><dt>Target working directory</dt><dd>{target.workingDirectory}</dd></>}
        {target?.launchArgs?.length ? <><dt>Target launch arguments</dt><dd>{target.launchArgs.length} configured (values hidden)</dd></> : null}
        {target?.env && Object.keys(target.env).length > 0 && <><dt>Target environment keys</dt><dd>{Object.keys(target.env).sort().join(', ')} (values hidden)</dd></>}
        {testCase.workingDirectory && <><dt>Case working directory</dt><dd>{testCase.workingDirectory}</dd></>}
        {testCase.flowId && <><dt>Flow</dt><dd>{testCase.flowId} (review separately)</dd></>}
        {testCase.fixtureSpec?.seedFiles.length ? <><dt>Fixture files</dt><dd>{testCase.fixtureSpec.seedFiles.join(', ')}</dd></> : null}
      </dl>
      {testCase.command && <><strong>Command</strong><pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{testCase.command}</pre></>}
      <button type="button" className="btn btn-secondary" onClick={onRefresh} disabled={loading}>Refresh review</button>
      <button type="button" className="btn btn-primary" onClick={onRun} disabled={loading || Boolean(testCase.targetId && !target)}>Run this case</button>
    </div>
  );
}
