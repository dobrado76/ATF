import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readScript } from '@mmg/domain/testing/scriptFiles';
import { commitTestCompleteImport, inspectTestCompleteProject, prepareTestCompleteImport } from './testCompleteImport.js';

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
