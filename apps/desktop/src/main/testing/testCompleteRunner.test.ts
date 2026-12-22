import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { commitTestCompleteImport, listTestCompleteProjects, prepareTestCompleteImport, saveTestCompleteKeywordEdit } from './testCompleteImport.js';
import { cancelTestCompleteRun, getTestCompleteRun, listSavedTestCompleteRuns, startTestCompleteRun } from './testCompleteRunner.js';

const roots: string[] = [];
function fixture(timeout = 1000, additionalSource = '', keywordRoutine = 'RunScript') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-tc-run-'));
  roots.push(root);
  const base = path.join(root, 'testing', 'imports', 'example');
  const project = path.join(base, 'project', 'Example');
  fs.mkdirSync(path.join(project, 'Script'), { recursive: true });
  fs.mkdirSync(path.join(project, 'NameMapping'), { recursive: true });
  fs.mkdirSync(path.join(project, 'KeywordTests'), { recursive: true });
  fs.mkdirSync(path.join(project, 'TestedApps'), { recursive: true });
  fs.mkdirSync(path.join(base, 'macros'), { recursive: true });
  fs.writeFileSync(path.join(project, 'Example.mds'), `<Root><children>
    <child type="Script" path="Script\\Script.tcScript"/>
    <child type="Name Mapping" path="NameMapping\\NameMapping.tcNM"/>
    <child type="Keyword Testing" path="KeywordTests\\KeywordTests.tcKDT"/>
    <child type="Tested Applications" path="TestedApps\\TestedApps.tcTAs"/>
  </children></Root>`);
  fs.writeFileSync(path.join(project, 'Script', 'Script.tcScript'), '<Root><children><child name="RunScripts" path="RunScripts.js"/></children></Root>');
  fs.writeFileSync(path.join(project, 'Script', 'RunScripts.js'), `function RunScript(job) {
    Aliases.NX.wndIntelliCADPro8ApplicationWindow.Activate();
    Aliases.NX.wndIntelliCADPro8ApplicationWindow.Keys("C:\\\\fixture\\\\Script1.scr[Enter]");
    Aliases.NX.wndIntelliCADPro8ApplicationWindow.Keys("C:\\\\fixture\\\\Script2.scr[Enter]");
    Aliases.NX.wndIntelliCADPro8ApplicationWindow.Keys("C:\\\\fixture\\\\Script3.scr[Enter]");
    WaitForBOMFile(${timeout}, job, "Script3");
  }
  function Alternate() { LogStep("alternate target"); }
  ${additionalSource}`);
  fs.writeFileSync(path.join(project, 'NameMapping', 'NameMapping.tcNM'), `<Root><Nodes><Children><Child Name="Sys"><Children>
    <Child Name="NX"><Children><Child Name="wndIntelliCADPro8ApplicationWindow"/></Children></Child>
  </Children></Child></Children></Nodes></Root>`);
  fs.writeFileSync(path.join(project, 'KeywordTests', 'KeywordTests.tcKDT'), '<Root><children><child name="Example" path="Example.tcKDTest"/></children></Root>');
  fs.writeFileSync(path.join(project, 'KeywordTests', 'Example.tcKDTest'), `<Root><TestData><Children>
    <Operation Type="{206B0810-0B42-45AB-90F5-9F8DF0D669D2}"><Data Unit="RunScripts" TestName="${keywordRoutine}"/></Operation>
  </Children></TestData></Root>`);
  fs.writeFileSync(path.join(project, 'TestedApps', 'TestedApps.tcTAs'), '<Root><children><child><config nodeName="Example" enabled="True"><runModeParams activeRunMode="Simple"><param name="Simple" fileName="example.exe" parameters="original"/></runModeParams></config></child></children></Root>');
  for (const name of ['Script1.scr', 'Script2.scr', 'Script3.scr']) fs.writeFileSync(path.join(base, 'macros', name), 'EXPORTBOM\n_STOPSCRIPT\n');
  const preview = prepareTestCompleteImport(root, path.join(project, 'Example.mds'));
  commitTestCompleteImport(root, preview.token);
  return { root, project: listTestCompleteProjects(root)[0]! };
}
afterEach(() => {
  vi.useRealTimers();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});
async function finished(root: string, id: string) {
  for (let i = 0; i < 100; i++) {
    const run = getTestCompleteRun(root, id);
    if (run.status !== 'running') return run;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('Timed out waiting for mock run.');
}

describe('TestComplete mock runner', () => {
  it('dispatches only allowlisted macro commands and leaves missing BOM evidence blocked', async () => {
    const { root, project } = fixture();
    const started = startTestCompleteRun(root, project.id, { kind: 'routine', unit: 'RunScripts', routine: 'RunScript' });
    const run = await finished(root, started.id);
    expect(run.status).toBe('blocked');
    expect(run.logs.join('\n')).toContain('mock Script1.scr: EXPORTBOM');
    expect(run.logs.join('\n')).toContain('mock Script2.scr: EXPORTBOM');
    expect(run.logs.join('\n')).toContain('mock Script3.scr: EXPORTBOM');
    expect(run.artifacts).toHaveLength(3);
    expect(fs.readFileSync(path.join(root, run.artifacts[2]!), 'utf8')).toContain('<skipped');
  });

  it('cancels without reporting a pass', async () => {
    const { root, project } = fixture();
    const started = startTestCompleteRun(root, project.id, { kind: 'routine', unit: 'RunScripts', routine: 'RunScript' });
    cancelTestCompleteRun(root, started.id);
    expect((await finished(root, started.id)).status).toBe('cancelled');
  });

  it('reopens saved reports without the original in-memory run and rejects forged artifact paths', async () => {
    const { root, project } = fixture();
    const started = startTestCompleteRun(root, project.id, { kind: 'routine', unit: 'RunScripts', routine: 'RunScript' });
    const run = await finished(root, started.id);
    const reopenedRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-tc-reopen-'));
    roots.push(reopenedRoot);
    const destination = path.join(reopenedRoot, 'testing', 'imports', 'testcomplete', 'runs');
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.cpSync(path.join(root, 'testing', 'imports', 'testcomplete', 'runs'), destination, { recursive: true });
    expect(listSavedTestCompleteRuns(reopenedRoot)).toMatchObject([{ id: run.id, projectId: project.id, status: 'blocked' }]);
    expect(getTestCompleteRun(reopenedRoot, run.id)).toEqual(run);
    expect(() => getTestCompleteRun(reopenedRoot, '..\\outside')).toThrow(/Invalid TestComplete run ID/);
    const markdown = path.join(destination, run.id, 'report.md');
    const savedMarkdown = fs.readFileSync(markdown);
    fs.unlinkSync(markdown);
    expect(listSavedTestCompleteRuns(reopenedRoot)).toMatchObject([{ id: run.id, status: 'incomplete', issue: expect.stringContaining('ENOENT') }]);
    fs.writeFileSync(markdown, savedMarkdown);
    const report = path.join(destination, run.id, 'result.json');
    fs.writeFileSync(report, JSON.stringify({ ...run, artifacts: ['..\\outside'] }));
    expect(() => getTestCompleteRun(reopenedRoot, run.id)).toThrow(/Invalid TestComplete run artifacts/);
    expect(listSavedTestCompleteRuns(reopenedRoot)).toMatchObject([{ id: run.id, status: 'incomplete', issue: expect.stringContaining('Invalid') }]);
    fs.unlinkSync(report);
    expect(listSavedTestCompleteRuns(reopenedRoot)).toMatchObject([{ id: run.id, status: 'incomplete', issue: expect.stringContaining('ENOENT') }]);
  });

  it('reports oversized result output explicitly instead of saving unreadable history', async () => {
    vi.useFakeTimers();
    const source = `function Oversized() { var text = "${'\\x01'.repeat(4096)}"; ${'LogStep(text);'.repeat(400)} }`;
    const { root, project } = fixture(1000, source);
    const started = startTestCompleteRun(root, project.id, { kind: 'routine', unit: 'RunScripts', routine: 'Oversized' });
    await vi.runAllTimersAsync();
    const run = getTestCompleteRun(root, started.id);
    expect(run.status).toBe('error');
    expect(run.logs.at(-1)).toContain('8 MiB history limit');
    expect(run.artifacts).toEqual([]);
    expect(listSavedTestCompleteRuns(root)).toEqual([]);
  });

  it('executes a keyword RunScript in mock mode', async () => {
    const { root, project } = fixture();
    const started = startTestCompleteRun(root, project.id, { kind: 'keyword', name: 'Example' });
    const run = await finished(root, started.id);
    expect(run.status).toBe('blocked');
    expect(run.logs.join('\n')).toContain('mock Script3.scr: EXPORTBOM');
  });

  it('identifies a missing keyword routine and its step without executing it', async () => {
    const { root, project } = fixture(1000, '', 'Missing');
    const started = startTestCompleteRun(root, project.id, { kind: 'keyword', name: 'Example' });
    const run = await finished(root, started.id);
    expect(run.status).toBe('blocked');
    expect(run.logs.join('\n')).toContain('Keyword test Example step 1 references missing routine RunScripts.Missing.');
    expect(run.logs.join('\n')).not.toContain('Compiled');
  });

  it('persists reviewed keyword target overrides without modifying the source', async () => {
    const { root, project } = fixture();
    const file = path.join(root, 'testing', 'imports', 'example', 'project', 'Example', 'KeywordTests', 'Example.tcKDTest');
    const original = fs.readFileSync(file);
    const edit = {
      projectId: project.id, name: 'Example', index: 0, expectedUnit: 'RunScripts', expectedRoutine: 'RunScript',
      target: { unit: 'RunScripts', routine: 'Alternate' },
    };
    saveTestCompleteKeywordEdit(root, edit);
    expect(fs.readFileSync(file)).toEqual(original);
    expect(listTestCompleteProjects(root)[0]?.keywords[0]?.operations[0]?.routine).toBe('Alternate');
    expect(() => saveTestCompleteKeywordEdit(root, edit)).toThrow(/changed/);
    expect(() => saveTestCompleteKeywordEdit(root, { ...edit, expectedRoutine: 'Alternate', target: { unit: '..\\outside', routine: 'Run' } }))
      .toThrow(/imported project/);
    const started = startTestCompleteRun(root, project.id, { kind: 'keyword', name: 'Example' });
    const run = await finished(root, started.id);
    expect(run.logs.join('\n')).toContain('alternate target');
    expect(run.logs.join('\n')).toContain('ATF keyword override, step 1: RunScripts.Alternate');
    expect(run.status).toBe('blocked');
    saveTestCompleteKeywordEdit(root, { ...edit, expectedRoutine: 'Alternate', target: null });
    expect(listTestCompleteProjects(root)[0]?.keywords[0]?.operations[0]?.routine).toBe('RunScript');
    expect(fs.readFileSync(file)).toEqual(original);
  });

  it('blocks changed keyword metadata before compiling the snapshot', async () => {
    const { root, project } = fixture();
    const keyword = path.join(root, 'testing', 'imports', 'example', 'project', 'Example', 'KeywordTests', 'Example.tcKDTest');
    fs.writeFileSync(keyword, '<Root/>');
    const started = startTestCompleteRun(root, project.id, { kind: 'keyword', name: 'Example' });
    expect((await finished(root, started.id)).logs.join('\n')).toContain('keywords changed');
  });

  it('blocks source changes after launch and before compilation', async () => {
    const { root, project } = fixture();
    const started = startTestCompleteRun(root, project.id, { kind: 'routine', unit: 'RunScripts', routine: 'RunScript' });
    const source = path.join(root, 'testing', 'imports', 'example', 'project', 'Example', 'Script', 'RunScripts.js');
    fs.appendFileSync(source, '\n');
    expect((await finished(root, started.id)).logs.join('\n')).toContain('descriptor or source changed');
  });

  it('blocks unretained TestedApps parameter changes after launch', async () => {
    const { root, project } = fixture();
    const started = startTestCompleteRun(root, project.id, { kind: 'routine', unit: 'RunScripts', routine: 'RunScript' });
    const descriptor = path.join(root, 'testing', 'imports', 'example', 'project', 'Example', 'TestedApps', 'TestedApps.tcTAs');
    fs.writeFileSync(descriptor, fs.readFileSync(descriptor, 'utf8').replace('parameters="original"', 'parameters="changed"'));
    const run = await finished(root, started.id);
    expect(run.status).toBe('blocked');
    expect(run.logs.join('\n')).toContain('tested applications changed');
  });

  it('reports an exhausted step deadline as blocked, never passed', async () => {
    const { root, project } = fixture(0);
    const started = startTestCompleteRun(root, project.id, { kind: 'routine', unit: 'RunScripts', routine: 'RunScript' });
    const run = await finished(root, started.id);
    expect(run.status).toBe('blocked');
    expect(run.logs.join('\n')).toContain('timed out');
  });

  it('blocks missing routines and changed scripts', async () => {
    const { root, project } = fixture();
    const missing = startTestCompleteRun(root, project.id, { kind: 'routine', unit: 'RunScripts', routine: 'Missing' });
    expect((await finished(root, missing.id)).logs.join('\n')).toContain('Missing routine');
    const traversal = startTestCompleteRun(root, project.id, { kind: 'routine', unit: '..\\outside', routine: 'RunScript' });
    expect((await finished(root, traversal.id)).logs.join('\n')).toContain('Missing routine');
    fs.appendFileSync(path.join(root, 'testing', 'scripts', project.units[0]!.imported), '\n');
    const changed = startTestCompleteRun(root, project.id, { kind: 'routine', unit: 'RunScripts', routine: 'RunScript' });
    expect((await finished(root, changed.id)).logs.join('\n')).toContain('changed');
  });

  it('blocks a RunScript job argument containing traversal before running any steps', async () => {
    const { root, project } = fixture(1000, 'function Unsafe() { LogStep("before"); RunScript("../outside"); }');
    const started = startTestCompleteRun(root, project.id, { kind: 'routine', unit: 'RunScripts', routine: 'Unsafe' });
    const run = await finished(root, started.id);
    expect(run.status).toBe('blocked');
    expect(run.logs.join('\n')).toContain('RunScript requires a bounded job name without a path or traversal.');
    expect(run.logs.join('\n')).not.toContain('mock {"kind":"log"');
  });
});
