import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { TestCompleteProjectRecord } from '../../../shared/testCompleteContracts';
import { TestCompleteProjectTree } from './TestCompleteProjectTree';

describe('TestComplete project explorer', () => {
  it('shows missing routines and missing scripts without presenting a pass', () => {
    const project: TestCompleteProjectRecord = {
      id: 'example', projectName: 'Example', source: null,
      units: [{ original: 'Main.js', imported: 'TC-example-Main.js', size: 0, sha256: '0'.repeat(64), state: 'missing', sourcePath: null, sourceState: 'untracked' }],
      routines: {}, executionPlan: [], mappedObjectCount: 0, mappedObjects: [], events: [],
      testedApps: [{ name: 'ExampleApp', enabled: true, runMode: 'Simple', executableName: 'example.exe', executableDirectory: 'C:\\Example' }],
      keywords: [{ name: 'ExampleTest', operations: [{ kind: 'run-script', unit: 'Main', routine: 'Absent', missing: true }] }],
    };
    const html = renderToStaticMarkup(<TestCompleteProjectTree projects={[project]} busy={false} onOpen={vi.fn()} onRun={vi.fn()} onEditKeyword={vi.fn()} />);
    expect(html).toContain('Example project');
    expect(html).toContain('blocked: missing routine');
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Main\.js/);
    expect(html).toContain('No source JavaScript executes');
    expect(html).toContain('ATF library overrides');
    expect(html).toContain('ExampleApp');
    expect(html).toContain('not launched by mock runs');
    expect(html).toContain('remains untrialled');
  });
});
