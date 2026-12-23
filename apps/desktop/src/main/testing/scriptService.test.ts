import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { analyzeScript, createScript, listScripts, readScript, saveScript } from './scriptService.js';

const roots: string[] = [];
function library(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-scripts-'));
  roots.push(root);
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('library scripts', () => {
  it('creates, lists, reads and saves exact source without replacing an existing script', () => {
    const root = library();
    expect(listScripts(root)).toEqual([]);
    createScript(root, 'example.test.mjs', 'const value = 1;');
    expect(listScripts(root)).toEqual(['example.test.mjs']);
    expect(readScript(root, 'example.test.mjs')).toBe('const value = 1;');
    expect(() => createScript(root, 'example.test.mjs', 'replace')).toThrow();
    saveScript(root, 'example.test.mjs', 'const value = 2;', 'const value = 1;');
    expect(readScript(root, 'example.test.mjs')).toBe('const value = 2;');
    createScript(root, 'bom.js', '\ufeffconst value = 1;');
    expect(readScript(root, 'bom.js')).toBe('\ufeffconst value = 1;');
  });

  it('rejects traversal, invalid names, stale edits, and non-UTF-8 source', () => {
    const root = library();
    expect(() => createScript(root, '..\\escape.js', '')).toThrow();
    expect(() => createScript(root, 'CON.js', '')).toThrow();
    createScript(root, 'case.ts', 'original');
    expect(() => saveScript(root, 'case.ts', 'draft', 'stale')).toThrow(/changed on disk/);
    expect(readScript(root, 'case.ts')).toBe('original');
    fs.writeFileSync(path.join(root, 'testing', 'scripts', 'case.ts'), Buffer.from([0xff]));
    expect(() => readScript(root, 'case.ts')).toThrow(/UTF-8/);
  });

  it('refuses a linked scripts directory', () => {
    const root = library();
    const other = library();
    fs.mkdirSync(path.join(root, 'testing'));
    fs.symlinkSync(other, path.join(root, 'testing', 'scripts'), 'junction');
    expect(() => createScript(root, 'case.js', '')).toThrow(/must not be a link/);
    expect(fs.readdirSync(other)).toEqual([]);
  });
});

describe('script language service', () => {
  it('provides TypeScript diagnostics, completion and hover for a virtual document', () => {
    const text = 'const message: string = 42;\nmessage.toU';
    const diagnostics = analyzeScript({ fileName: 'example.ts', text, position: 0, kind: 'diagnostics' });
    expect(diagnostics.diagnostics.some((item) => item.message.includes("not assignable to type 'string'"))).toBe(true);
    const completion = analyzeScript({ fileName: 'example.ts', text, position: text.length, kind: 'completions' });
    expect(completion.completions.some((item) => item.label === 'toUpperCase')).toBe(true);
    const hover = analyzeScript({ fileName: 'example.ts', text, position: text.indexOf('message') + 1, kind: 'hover' });
    expect(hover.hover?.text).toContain('message: string');
  });

  it('rejects invalid analysis requests rather than reading arbitrary files', () => {
    expect(() => analyzeScript({ fileName: '..\\other.ts', text: '', position: 0, kind: 'hover' })).toThrow();
    expect(() => analyzeScript({ fileName: 'file.js', text: '', position: 1, kind: 'hover' })).toThrow();
  });

  it('discovers test declarations and exported functions without evaluating source', () => {
    const text = [
      'throw new Error("must not execute");',
      'describe("suite", () => { test("first", () => {}); it.skip("later", () => {}); });',
      'export function helper() {}',
      'export const other = () => 1;',
      'function localRoutine() {}',
    ].join('\n');
    const result = analyzeScript({ fileName: 'case.mjs', text, position: 0, kind: 'discovery' });
    expect(result.discoveries).toEqual([
      { kind: 'suite', name: 'suite', line: 2 },
      { kind: 'test', name: 'first', line: 2 },
      { kind: 'test', name: 'later', line: 2, modifier: 'skip' },
      { kind: 'export', name: 'helper', line: 3 },
      { kind: 'export', name: 'other', line: 4 },
      { kind: 'function', name: 'localRoutine', line: 5 },
    ]);
  });
});
