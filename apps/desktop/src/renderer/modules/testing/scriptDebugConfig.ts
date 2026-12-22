export function scriptDebugConfig(root: string, name: string): string {
  const directory = `${root.replace(/[\\/]+$/, '')}\\testing\\scripts`;
  return JSON.stringify({
    version: '0.2.0',
    configurations: [{
      type: 'node',
      request: 'launch',
      name: `Debug ${name}`,
      program: `${directory}\\${name}`,
      cwd: directory,
      runtimeArgs: ['--test', '--test-reporter=tap'],
      autoAttachChildProcesses: true,
      console: 'integratedTerminal',
    }],
  }, null, 2);
}
