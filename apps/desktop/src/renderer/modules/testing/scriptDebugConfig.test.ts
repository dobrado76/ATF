import { expect, it } from 'vitest';
import { scriptDebugConfig } from './scriptDebugConfig';

it('generates a VS Code node:test launch configuration for the selected library file', () => {
  const config = JSON.parse(scriptDebugConfig('C:\\Library', 'case.mjs'));
  expect(config.version).toBe('0.2.0');
  expect(config.configurations[0]).toMatchObject({
    type: 'node', request: 'launch',
    program: 'C:\\Library\\testing\\scripts\\case.mjs',
    cwd: 'C:\\Library\\testing\\scripts',
    runtimeArgs: ['--test', '--test-reporter=tap'],
    autoAttachChildProcesses: true,
  });
});
