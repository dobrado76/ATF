import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readScript } from '@mmg/domain/testing/scriptFiles';
import { commitTestCompleteImport, inspectTestCompleteProject, listTestCompleteInventories, prepareTestCompleteImport } from './testCompleteImport.js';

const roots: string[] = [];
function temp(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-tc-import-'));
  roots.push(dir);
  return dir;
}
function fixture(): { project: string; root: string } {
  const root = temp();
  const project = temp();
  fs.mkdirSync(path.join(project, 'Script'));
  fs.mkdirSync(path.join(project, 'KeywordTests'));
  fs.mkdirSync(path.join(project, 'NameMapping'));
  fs.writeFileSync(path.join(project, 'demo.mds'), `<Root><children>
    <child type="Script" path="Script\\Script.tcScript"/>
    <child type="Keyword Testing" path="KeywordTests\\KeywordTests.tcKDT"/>
    <child type="Name Mapping" path="NameMapping\\NameMapping.tcNM"/>
  </children></Root>`);
  fs.writeFileSync(path.join(project, 'Script', 'Script.tcScript'), `<Root><children><child name="Main" path="Main.js"/></children></Root>`);
  fs.writeFileSync(path.join(project, 'Script', 'Main.js'), `throw new Error('must never execute on import');`);
  fs.writeFileSync(path.join(project, 'KeywordTests', 'KeywordTests.tcKDT'), `<Root><children><child name="Example" path="Example.tcKDTest"/></children></Root>`);
  fs.writeFileSync(path.join(project, 'KeywordTests', 'Example.tcKDTest'), `<Root><TestData><Children>
    <Operation Type="{206B0810-0B42-45AB-90F5-9F8DF0D669D2}"><Data Unit="Main" TestName="Run"/></Operation>
    <Operation Type="{OTHER}"><Data/></Operation></Children></TestData></Root>`);
  fs.writeFileSync(path.join(project, 'NameMapping', 'NameMapping.tcNM'), `<Root><Nodes><Children><Child Name="Sys"><Children><Child Name="App"/></Children></Child></Children></Nodes></Root>`);
  return { root, project };
}
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('TestComplete project import', () => {
  it('reads external inventories and rejects unsafe imported script names', () => {
    const root = temp();
    const directory = path.join(root, 'testing', 'imports', 'testcomplete');
    fs.mkdirSync(directory, { recursive: true });
    const file = path.join(directory, '12345678.project.json');
    const projectDirectory = path.join(root, 'project');
    const scripts = path.join(root, 'testing', 'scripts');
    fs.mkdirSync(scripts);
    fs.writeFileSync(path.join(scripts, 'TC-12345678-Main.js'), 'function Run() {}\n');
    fs.mkdirSync(projectDirectory);
    fs.writeFileSync(path.join(projectDirectory, 'Example.mds'), '<Root><children><child type="Tested Applications" path="Apps.tcTAs"/><child type="Keyword Testing" path="Keywords.tcKDT"/></children></Root>');
    fs.writeFileSync(path.join(projectDirectory, 'Apps.tcTAs'), '<Root><children><child><config nodeName="Example" enabled="True"><runModeParams><param name="Simple" fileName="app.exe" filePath="C:\\App\\" parameters="--test" workFolder="C:\\Work"/></runModeParams></config></child></children></Root>');
    fs.writeFileSync(path.join(projectDirectory, 'Keywords.tcKDT'), '<Root><children><child name="Example" path="Example.tcKDTest"/></children></Root>');
    fs.writeFileSync(path.join(projectDirectory, 'Example.tcKDTest'), '<Root>\n<Children>\n<Operation Type="{206B0810-0B42-45AB-90F5-9F8DF0D669D2}"><Data Unit="Main" TestName="Missing"><Parameters><Parameter Name="job" ValueValue="sample"/></Parameters></Data></Operation>\n</Children></Root>');
    const project = {
      projectName: 'Example',
      source: { path: 'project/Example.mds' },
      units: [{ original: 'Main.js', imported: 'TC-12345678-Main.js' }],
      keywords: [{ name: 'Example', operations: [{ kind: 'run-script', unit: 'Main', routine: 'Run' }] }],
      mappedObjects: [{ name: 'App', path: 'Sys.App', properties: { Name: 'App' } }],
      executionPlan: [{ name: 'Main', enabled: true, unit: 'Main', routine: 'Run' }],
    };
    fs.writeFileSync(file, JSON.stringify(project));
    expect(listTestCompleteInventories(root)).toEqual([{
      id: '12345678.project.json', projectName: project.projectName, units: project.units,
      keywords: [{ name: 'Example', operations: [{
        kind: 'run-script', unit: 'Main', routine: 'Missing', enabled: true, parameters: [{ name: 'job', value: 'sample' }],
        sourceFile: path.join('project', 'Example.tcKDTest'), line: 3,
        diagnostic: 'Routine Main.Missing was not found in the imported script units.',
      }] }], mappedObjects: project.mappedObjects,
      executionPlan: [{
        ...project.executionPlan[0], sourceFile: '12345678.project.json', line: 0,
        routineSourceFile: path.join('testing', 'scripts', 'TC-12345678-Main.js'), routineLine: 1,
      }], events: [], results: [],
      testedApps: [{ name: 'Example', enabled: true, fileName: 'app.exe', filePath: 'C:\\App\\', parameters: '--test', workFolder: 'C:\\Work' }],
    }]);
    const runId = '12345678-1234-1234-1234-123456789abc';
    const runDirectory = path.join(directory, 'runs', runId);
    fs.mkdirSync(runDirectory, { recursive: true });
    fs.writeFileSync(path.join(runDirectory, 'result.json'), JSON.stringify({
      id: runId, projectId: '12345678', status: 'blocked', logs: ['Mock run only.'],
    }));
    expect(listTestCompleteInventories(root)[0]?.results[0]).toMatchObject({
      id: runId, status: 'blocked', mock: true, logs: ['Mock run only.'],
    });
    project.executionPlan.push({ name: 'Missing', enabled: true, unit: 'Main', routine: 'Absent' });
    fs.writeFileSync(file, JSON.stringify(project));
    expect(listTestCompleteInventories(root)[0]?.executionPlan[1]).toMatchObject({
      routineSourceFile: '', routineLine: 0, sourceFile: '12345678.project.json',
    });
    project.units[0]!.imported = '../Main.js';
    fs.writeFileSync(file, JSON.stringify(project));
    expect(() => listTestCompleteInventories(root)).toThrow();
  });

  it('previews and imports scripts and metadata without running them', () => {
    const { root, project } = fixture();
    const preview = prepareTestCompleteImport(root, path.join(project, 'demo.mds'));
    expect(preview.units).toEqual(['Main.js']);
    expect(preview.mappedObjectCount).toBe(2);
    expect(preview.keywords[0]?.operations).toEqual([
      { kind: 'run-script', unit: 'Main', routine: 'Run' },
      { kind: 'unsupported', unit: '', routine: '' },
    ]);
    expect(() => commitTestCompleteImport(temp(), preview.token)).toThrow(/library changed/);
    const imported = commitTestCompleteImport(root, preview.token);
    expect(imported.scripts).toHaveLength(1);
    expect(readScript(root, imported.scripts[0])).toContain('must never execute');
    const manifest = JSON.parse(fs.readFileSync(path.join(root, ...imported.manifest.split('/')), 'utf8'));
    expect(manifest.keywords).toEqual(preview.keywords);
    expect(manifest.nameMappingXml).toContain('Name="App"');
    const inventory = listTestCompleteInventories(root)[0];
    expect(inventory?.units[0]?.imported).toBe(imported.scripts[0]);
    expect(inventory?.mappedObjects.map((item) => item.path)).toEqual(['Sys', 'Sys.App']);
    expect(inventory?.keywords[0]?.operations[0]?.diagnostic).toContain('Main.Run');
    expect(() => commitTestCompleteImport(root, preview.token)).toThrow(/expired/);
  });

  it('rejects external XML entities and project references outside the project', () => {
    const { project } = fixture();
    const file = path.join(project, 'demo.mds');
    fs.writeFileSync(file, '<!DOCTYPE Root [<!ENTITY x SYSTEM "file:///secret">]><Root/>');
    expect(() => inspectTestCompleteProject(file)).toThrow(/document types/);
    fs.writeFileSync(file, '<Root><children></Root>');
    expect(() => inspectTestCompleteProject(file)).toThrow(/Invalid TestComplete XML/);
    fs.writeFileSync(file, `<Root><children><child type="Script" path="..\\escape.tcScript"/></children></Root>`);
    expect(() => inspectTestCompleteProject(file)).toThrow(/Invalid project reference/);
  });

  it('rolls back imported scripts when metadata cannot be saved', () => {
    const { root, project } = fixture();
    fs.mkdirSync(path.join(root, 'testing'));
    fs.writeFileSync(path.join(root, 'testing', 'imports'), 'not a directory');
    const preview = prepareTestCompleteImport(root, path.join(project, 'demo.mds'));
    expect(() => commitTestCompleteImport(root, preview.token)).toThrow(/directory/);
    expect(fs.readdirSync(path.join(root, 'testing', 'scripts'))).toEqual([]);
    expect(fs.readFileSync(path.join(root, 'testing', 'imports'), 'utf8')).toBe('not a directory');
  });

  it('refuses project links rather than following them', () => {
    const { project } = fixture();
    fs.renameSync(path.join(project, 'Script'), path.join(project, 'ActualScript'));
    fs.symlinkSync(path.join(project, 'ActualScript'), path.join(project, 'Script'), 'junction');
    expect(() => inspectTestCompleteProject(path.join(project, 'demo.mds'))).toThrow(/links/);
  });
});
