import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readScript } from '@mmg/domain/testing/scriptFiles';
import { commitTestCompleteImport, inspectTestCompleteProject, listTestCompleteProjects, prepareTestCompleteImport } from './testCompleteImport.js';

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
  fs.mkdirSync(path.join(project, 'TestedApps'));
  fs.writeFileSync(path.join(project, 'demo.mds'), `<Root><children>
    <child type="Script" path="Script\\Script.tcScript"/>
    <child type="Keyword Testing" path="KeywordTests\\KeywordTests.tcKDT"/>
    <child type="Name Mapping" path="NameMapping\\NameMapping.tcNM"/>
    <child type="Tested Applications" path="TestedApps\\TestedApps.tcTAs"/>
  </children></Root>`);
  fs.writeFileSync(path.join(project, 'Script', 'Script.tcScript'), `<Root><children><child name="Main" path="Main.js"/></children></Root>`);
  fs.writeFileSync(path.join(project, 'Script', 'Main.js'), `function Run() { throw new Error('must never execute on import'); }`);
  fs.writeFileSync(path.join(project, 'KeywordTests', 'KeywordTests.tcKDT'), `<Root><children><child name="Example" path="Example.tcKDTest"/></children></Root>`);
  fs.writeFileSync(path.join(project, 'KeywordTests', 'Example.tcKDTest'), `<Root><TestData><Children>
    <Operation Type="{206B0810-0B42-45AB-90F5-9F8DF0D669D2}"><Data Unit="Main" TestName="Run"/></Operation>
    <Operation Type="{OTHER}"><Data/></Operation></Children></TestData></Root>`);
  fs.writeFileSync(path.join(project, 'NameMapping', 'NameMapping.tcNM'), `<Root><Nodes><Children><Child Name="Sys"><Children><Child Name="App"/></Children></Child></Children></Nodes></Root>`);
  fs.writeFileSync(path.join(project, 'TestedApps', 'TestedApps.tcTAs'), `<Root><children><child><config nodeName="ExampleApp" enabled="True">
    <runModeParams activeRunMode="Simple"><param name="RunAs" password="not-retained"/>
      <param name="Simple" fileName="example.exe" filePath="C:\\Example" parameters="not-retained"/></runModeParams>
  </config></child></children></Root>`);
  return { root, project };
}
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('TestComplete project import', () => {
  it('previews and imports scripts and metadata without running them', () => {
    const { root, project } = fixture();
    const preview = prepareTestCompleteImport(root, path.join(project, 'demo.mds'));
    expect(preview.units).toEqual(['Main.js']);
    expect(preview.mappedObjectCount).toBe(2);
    expect(preview.testedApps).toEqual([{ name: 'ExampleApp', enabled: true, runMode: 'Simple', executableName: 'example.exe', executableDirectory: 'C:\\Example' }]);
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
    expect(JSON.stringify(manifest)).not.toContain('not-retained');
    expect(manifest.testedApps).toEqual(preview.testedApps);
    const records = listTestCompleteProjects(root);
    expect(records[0]?.units[0]).toMatchObject({ original: 'Main.js', imported: imported.scripts[0], state: 'current' });
    fs.writeFileSync(path.join(root, 'testing', 'scripts', imported.scripts[0]!), 'changed');
    expect(listTestCompleteProjects(root)[0]?.units[0]?.state).toBe('changed');
    fs.unlinkSync(path.join(root, 'testing', 'scripts', imported.scripts[0]!));
    expect(listTestCompleteProjects(root)[0]?.units[0]?.state).toBe('missing');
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

  it('identifies missing keyword routines and mapped object properties', () => {
    const { project } = fixture();
    const keyword = path.join(project, 'KeywordTests', 'Example.tcKDTest');
    fs.writeFileSync(keyword, `<Root><TestData><Children>
      <Operation Type="{206B0810-0B42-45AB-90F5-9F8DF0D669D2}"><Data Unit="Main" TestName="Missing"/></Operation>
    </Children></TestData></Root>`);
    const parsed = inspectTestCompleteProject(path.join(project, 'demo.mds'));
    expect(parsed.routines.Main).toEqual(['Run']);
    expect(parsed.keywords[0]?.operations[0]).toMatchObject({ missing: true, routine: 'Missing' });
    expect(parsed.mappedObjects.map((item) => item.path)).toEqual(['Sys', 'Sys.App']);
  });

  it('resolves keyword routines using the descriptor unit name', () => {
    const { project } = fixture();
    fs.writeFileSync(path.join(project, 'Script', 'Script.tcScript'), '<Root><children><child name="Alias" path="Main.js"/></children></Root>');
    fs.writeFileSync(path.join(project, 'Script', 'Main.js'), 'const Run = () => true;');
    fs.writeFileSync(path.join(project, 'KeywordTests', 'Example.tcKDTest'), `<Root><TestData><Children>
      <Operation Type="{206B0810-0B42-45AB-90F5-9F8DF0D669D2}"><Data Unit="Alias" TestName="Run"/></Operation>
    </Children></TestData></Root>`);
    const parsed = inspectTestCompleteProject(path.join(project, 'demo.mds'));
    expect(parsed.routines.Alias).toEqual(['Run']);
    expect(parsed.keywords[0]?.operations[0]?.missing).toBeUndefined();
  });

  it('records a library project source and reports when it changes or disappears', () => {
    const { root, project } = fixture();
    const destination = path.join(root, 'project');
    fs.cpSync(project, destination, { recursive: true });
    const file = path.join(destination, 'demo.mds');
    const preview = prepareTestCompleteImport(root, file);
    commitTestCompleteImport(root, preview.token);
    expect(listTestCompleteProjects(root)[0]?.source?.state).toBe('current');
    const script = path.join(destination, 'Script', 'Main.js');
    expect(listTestCompleteProjects(root)[0]?.units[0]?.sourceState).toBe('current');
    fs.appendFileSync(script, '\n');
    expect(listTestCompleteProjects(root)[0]?.units[0]?.sourceState).toBe('changed');
    fs.unlinkSync(script);
    expect(listTestCompleteProjects(root)[0]?.units[0]?.sourceState).toBe('missing');
    fs.appendFileSync(file, '\n');
    expect(listTestCompleteProjects(root)[0]?.source?.state).toBe('changed');
    fs.unlinkSync(file);
    expect(listTestCompleteProjects(root)[0]?.source?.state).toBe('missing');
  });

  it('shows live TestedApps metadata for older records with a current library source', () => {
    const { root, project } = fixture();
    const destination = path.join(root, 'project');
    fs.cpSync(project, destination, { recursive: true });
    const imported = commitTestCompleteImport(root, prepareTestCompleteImport(root, path.join(destination, 'demo.mds')).token);
    const manifestFile = path.join(root, ...imported.manifest.split('/'));
    const data = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
    delete data.testedApps;
    delete data.testedAppsFingerprint;
    fs.writeFileSync(manifestFile, JSON.stringify(data));
    const record = listTestCompleteProjects(root)[0]!;
    expect(record.testedAppsState).toBe('live');
    expect(record.testedApps[0]?.name).toBe('ExampleApp');
  });

  it('rejects TestedApps changes between preview and import', () => {
    const { root, project } = fixture();
    const destination = path.join(root, 'project');
    fs.cpSync(project, destination, { recursive: true });
    const preview = prepareTestCompleteImport(root, path.join(destination, 'demo.mds'));
    const descriptor = path.join(destination, 'TestedApps', 'TestedApps.tcTAs');
    fs.writeFileSync(descriptor, fs.readFileSync(descriptor, 'utf8').replace('example.exe', 'changed.exe'));
    expect(() => commitTestCompleteImport(root, preview.token)).toThrow(/testedApps changed after preview/);
  });

  it('rejects changes to unretained TestedApps parameters between preview and import', () => {
    const { root, project } = fixture();
    const preview = prepareTestCompleteImport(root, path.join(project, 'demo.mds'));
    const descriptor = path.join(project, 'TestedApps', 'TestedApps.tcTAs');
    fs.writeFileSync(descriptor, fs.readFileSync(descriptor, 'utf8').replace('password="not-retained"', 'password="changed"'));
    expect(() => commitTestCompleteImport(root, preview.token)).toThrow(/testedAppsFingerprint changed after preview/);
  });

  it('marks a changed or missing TestedApps descriptor without replacing its imported snapshot', () => {
    const { root, project } = fixture();
    const destination = path.join(root, 'project');
    fs.cpSync(project, destination, { recursive: true });
    commitTestCompleteImport(root, prepareTestCompleteImport(root, path.join(destination, 'demo.mds')).token);
    const descriptor = path.join(destination, 'TestedApps', 'TestedApps.tcTAs');
    expect(listTestCompleteProjects(root)[0]?.testedAppsState).toBe('snapshot');
    fs.writeFileSync(descriptor, fs.readFileSync(descriptor, 'utf8').replace('parameters="not-retained"', 'parameters="changed"'));
    const changed = listTestCompleteProjects(root)[0]!;
    expect(changed.testedAppsState).toBe('changed');
    expect(changed.testedApps[0]?.executableName).toBe('example.exe');
    fs.unlinkSync(descriptor);
    const missing = listTestCompleteProjects(root)[0]!;
    expect(missing.testedAppsState).toBe('unavailable');
    expect(missing.testedAppsIssue).toContain('ENOENT');
  });

  it('refuses to import a library project changed after preview', () => {
    const { root, project } = fixture();
    const destination = path.join(root, 'project');
    fs.cpSync(project, destination, { recursive: true });
    const file = path.join(destination, 'demo.mds');
    const preview = prepareTestCompleteImport(root, file);
    fs.appendFileSync(file, '\n');
    expect(() => commitTestCompleteImport(root, preview.token)).toThrow(/changed after preview/);
    expect(fs.existsSync(path.join(root, 'testing', 'scripts'))).toBe(false);
  });

  it('refuses to import a library script changed after preview', () => {
    const { root, project } = fixture();
    const destination = path.join(root, 'project');
    fs.cpSync(project, destination, { recursive: true });
    const preview = prepareTestCompleteImport(root, path.join(destination, 'demo.mds'));
    fs.appendFileSync(path.join(destination, 'Script', 'Main.js'), '\n');
    expect(() => commitTestCompleteImport(root, preview.token)).toThrow(/changed after preview/);
    expect(fs.existsSync(path.join(root, 'testing', 'scripts'))).toBe(false);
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
