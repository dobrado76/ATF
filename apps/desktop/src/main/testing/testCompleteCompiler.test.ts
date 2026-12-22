import { describe, expect, it } from 'vitest';
import { compileTestCompleteRoutine } from './testCompleteCompiler.js';

describe('TestComplete compatibility compiler', () => {
  it('compiles a bounded NX script sequence without evaluating JavaScript', () => {
    const result = compileTestCompleteRoutine('RunScripts.js', `
      function RunScript(jobName) {
        LogStep("Script1 started");
        var scriptPath1 = "C:\\\\project\\\\Script1.scr";
        Aliases.NX.wndIntelliCADPro8ApplicationWindow.Activate();
        Aliases.NX.wndIntelliCADPro8ApplicationWindow.Keys("SCRIPT[Enter]");
        Delay(1000);
        Aliases.NX.wndIntelliCADPro8ApplicationWindow.Keys(scriptPath1 + "[Enter]");
        WaitForScriptExecutionAndAddDealy(600000, "Script1");
        WaitForBOMFile(600000, jobName, "Script3");
      }`, 'RunScript');
    expect(result.diagnostics).toEqual([]);
    expect(result.steps).toEqual([
      { kind: 'log', text: 'Script1 started' },
      { kind: 'activate' },
      { kind: 'keys', text: 'SCRIPT[Enter]' },
      { kind: 'delay', timeoutMs: 1000 },
      { kind: 'nx-script', name: 'Script1.scr' },
      { kind: 'wait-command', timeoutMs: 600000 },
      { kind: 'wait-bom', timeoutMs: 600000 },
    ]);
  });

  it.each([
    'require("child_process")', 'process.exit()', 'eval("1")', 'Function("return 1")()',
    'fs.readFile("secret")', 'fetch("https://example.test")', 'child_process.exec("x")',
    'Aliases.NX.wndIntelliCADPro8ApplicationWindow.Keys("../Script1.scr[Enter]")',
    'RunScript("../outside")', 'RunScript("..\\\\outside")', 'RunScript("C:\\\\outside")',
    'RunScript("")', `RunScript("${'x'.repeat(121)}")`,
    'Delay(10001)', 'while (true) {}',
    'const bad = ;',
  ])('rejects unsupported source: %s', (statement) => {
    const result = compileTestCompleteRoutine('bad.js', `function Test() { ${statement}; }`, 'Test');
    expect(result.steps).toEqual([]);
    expect(result.diagnostics[0]).toMatchObject({ file: 'bad.js', line: 1 });
  });

  it('resolves RunScript as a declarative project call', () => {
    expect(compileTestCompleteRoutine('Main.js', 'function Main(job) { RunScript(job); }', 'Main').steps)
      .toEqual([{ kind: 'call-routine', routine: 'RunScript' }]);
    expect(compileTestCompleteRoutine('Main.js', 'function Main() { RunScript("Job-1"); }', 'Main').diagnostics)
      .toEqual([]);
  });

  it.each([
    'async function Test() { LogStep("x"); }',
    'function* Test() { LogStep("x"); }',
    'function Test() {} function Test() {}',
  ])('rejects ambiguous or asynchronous routine declarations', (source) => {
    const result = compileTestCompleteRoutine('bad.js', source, 'Test');
    expect(result.steps).toEqual([]);
    expect(result.diagnostics).not.toEqual([]);
  });
});
