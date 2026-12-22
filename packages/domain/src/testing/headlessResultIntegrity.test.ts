import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { afterEach, expect, it } from 'vitest';
import { createStarterFlow, listTestRuns, parseNxImportedScript, saveTestCase, saveTestFlow, saveTestSuite, saveTestTarget } from './index.js';

let root = '';
afterEach(() => {
  if (root) fs.rmSync(root, { recursive: true, force: true });
  root = '';
});
function setup(): void { root = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-cli-verdict-')); }
function cli(...args: string[]) {
  const script = path.resolve(import.meta.dirname, '../../../../scripts/atf-run.ts');
  return spawnSync(process.execPath, ['--import', 'tsx', script, '--library', root, ...args], { encoding: 'utf8' });
}
function addCase(input: Parameters<typeof saveTestCase>[1]): void {
  const saved = saveTestCase(root, input);
  if (!saved.ok) throw new Error(saved.errors.join(' '));
}

it('returns exit 2 for an unverified imported NX macro, but passes a real model assertion', () => {
  setup();
  const fixtures = path.join(root, 'testing', 'fixtures');
  fs.mkdirSync(fixtures, { recursive: true });
  fs.writeFileSync(path.join(fixtures, 'mock.dwg'), `
const fs = require('node:fs');
fs.writeFileSync(process.env.ATF_MANIFEST_PATH, JSON.stringify({
  runId: process.env.ATF_RUN_ID, caseId: process.env.ATF_CASE_ID,
  attemptId: process.env.ATF_ATTEMPT_ID, status:'ok', completedAt:new Date().toISOString()
}));
fs.writeFileSync(process.env.ATF_MODEL_DUMP_PATH, JSON.stringify({entities:[{id:'one',memberType:'joist'}]}));
`);
  const source = 'BUILDROOFTIEDOWNS\n';
  const nxSpec = { mode: 'scr_batch' as const, drawingFile: 'mock.dwg', executablePath: process.execPath,
    importedScript: source, actions: parseNxImportedScript(source).actions };
  addCase({ id: 'TC-UNVERIFIED', title: 'Unverified', kind: 'nx_adapter', nxSpec });
  const missing = cli('--case', 'TC-UNVERIFIED');
  expect(missing.status).toBe(2);
  expect(listTestRuns(root)[0]).toMatchObject({ status: 'error', results: [{ status: 'error', failureCategory: 'fixture_error' }] });
  addCase({
    id: 'TC-VERIFIED', title: 'Verified', kind: 'nx_adapter', nxSpec,
    assertionPack: {
      id: 'PACK', name: 'Model assertion',
      domainRules: [{ id: 'count', label: 'One joist', kind: 'entity_count', filter: { memberType: 'joist' }, expectedCount: 1 }],
    },
  });
  expect(cli('--case', 'TC-VERIFIED').status).toBe(0);
});

it('returns exit 2 for imported EXPORTBOM without a BOM comparison or produced artifact', () => {
  setup();
  const fixtures = path.join(root, 'testing', 'fixtures');
  fs.mkdirSync(path.join(fixtures, 'golden'), { recursive: true });
  fs.writeFileSync(path.join(fixtures, 'golden', 'bom.csv'), 'id,qty\nitem,1\n');
  fs.writeFileSync(path.join(fixtures, 'mock.dwg'), `
const fs = require('node:fs');
fs.writeFileSync(process.env.ATF_MANIFEST_PATH, JSON.stringify({
  runId: process.env.ATF_RUN_ID, caseId: process.env.ATF_CASE_ID,
  attemptId: process.env.ATF_ATTEMPT_ID, status:'ok', completedAt:new Date().toISOString()
}));
`);
  const source = 'EXPORTBOM\nEXPORTTOCMD\n';
  const nxSpec = { mode: 'scr_batch' as const, drawingFile: 'mock.dwg', executablePath: process.execPath,
    importedScript: source, actions: parseNxImportedScript(source).actions };
  addCase({ id: 'TC-BOM-NONE', title: 'No BOM comparison', kind: 'nx_adapter', nxSpec });
  expect(cli('--case', 'TC-BOM-NONE').status).toBe(2);
  addCase({
    id: 'TC-BOM-MISSING', title: 'Missing BOM', kind: 'nx_adapter', nxSpec: { ...nxSpec, bomOutputFile: 'bom.csv' },
    assertionPack: { id: 'PACK', name: 'BOM', goldenCheckpoints: [
      { id: 'bom', label: 'BOM', format: 'csv', actualOutputFile: 'bom.csv', goldenRelativePath: 'golden/bom.csv' },
    ] },
  });
  expect(cli('--case', 'TC-BOM-MISSING').status).toBe(2);
  expect(listTestRuns(root).find((run) => run.results[0]?.caseId === 'TC-BOM-MISSING'))
    .toMatchObject({ status: 'error', results: [{ failureCategory: 'infra_failure', errorMessage: expect.stringContaining('did not produce') }] });
});

it('rejects a tampered imported NX macro before launch and reports exit 2', () => {
  setup();
  addCase({
    id: 'TC-TAMPERED', title: 'Tampered NX macro', kind: 'nx_adapter',
    nxSpec: {
      mode: 'scr_batch', drawingFile: 'drawing.dwg', importedScript: 'EXPORTBOM\nEXPORTTOCMD\n',
      actions: [{ op: 'run_command', command: 'SHELL' }],
    },
  });
  const result = cli('--case', 'TC-TAMPERED');
  expect(result.status).toBe(2);
  expect(listTestRuns(root)[0]).toMatchObject({
    status: 'error',
    results: [{ status: 'error', failureCategory: 'fixture_error', errorMessage: expect.stringContaining('do not match') }],
  });
});

it('persists and reports an error for an empty selection', () => {
  setup();
  const xml = path.join(root, 'report.xml');
  const exit = cli('--tag', 'NO_MATCH', '--junit', xml);
  expect(exit.status).toBe(2);
  expect(listTestRuns(root)[0]).toMatchObject({ status: 'error', counts: { total: 0 } });
  expect(fs.readFileSync(xml, 'utf8')).toContain('tests="1" failures="0" errors="1"');
});

it('does not pass skipped-only or mixed selections and preserves skipped evidence', () => {
  setup();
  addCase({ id: 'TC-MANUAL', title: 'Manual', kind: 'manual' });
  addCase({ id: 'TC-PASS', title: 'Pass', kind: 'cli', command: 'echo pass' });
  const skipped = cli('--case', 'TC-MANUAL');
  expect(skipped.status).toBe(2);
  expect(listTestRuns(root)[0]).toMatchObject({ status: 'error', counts: { skipped: 1 } });
  const suite = saveTestSuite(root, { id: 'TS-MIXED', name: 'Mixed', caseIds: ['TC-MANUAL', 'TC-PASS'] });
  if (!suite.ok) throw new Error(suite.errors.join(' '));
  const mixed = cli('--suite', 'TS-MIXED', '--junit', path.join(root, 'mixed.xml'));
  expect(mixed.status).toBe(2);
  expect(listTestRuns(root).find((run) => run.suiteId === 'TS-MIXED')).toMatchObject({ status: 'error', counts: { passed: 1, skipped: 1 } });
  expect(fs.readFileSync(path.join(root, 'mixed.xml'), 'utf8')).toContain('<skipped ');
});

it('keeps a successful run green and a product failure at exit 1', () => {
  setup();
  addCase({ id: 'TC-PASS', title: 'Pass', kind: 'cli', command: 'echo pass' });
  addCase({ id: 'TC-FAIL', title: 'Fail', kind: 'cli', command: `${JSON.stringify(process.execPath)} -e "process.exit(1)"` });
  expect(cli('--case', 'TC-PASS').status).toBe(0);
  expect(cli('--case', 'TC-FAIL').status).toBe(1);
});

it('keeps failure evidence while incomplete validation takes exit-code precedence', () => {
  setup();
  addCase({ id: 'TC-FAIL', title: 'Fail', kind: 'cli', command: `${JSON.stringify(process.execPath)} -e "process.exit(1)"` });
  addCase({ id: 'TC-MANUAL', title: 'Manual', kind: 'manual' });
  const suite = saveTestSuite(root, { id: 'TS-FAIL-SKIP', name: 'Mixed', caseIds: ['TC-FAIL', 'TC-MANUAL'] });
  if (!suite.ok) throw new Error(suite.errors.join(' '));
  const exit = cli('--suite', suite.suite.id, '--junit', path.join(root, 'report.xml'));
  expect(exit.status).toBe(2);
  expect(listTestRuns(root)[0]).toMatchObject({ status: 'error', counts: { failed: 1, skipped: 1 } });
  expect(fs.readFileSync(path.join(root, 'report.xml'), 'utf8')).toContain('failures="1" errors="1" skipped="1"');
});

it('rejects suite flow references and CLI job matrices before execution', () => {
  setup();
  addCase({ id: 'TC-PASS', title: 'Pass', kind: 'cli', command: 'echo pass' });
  for (const extra of [{ flowIds: ['FLW-1'] }, { jobs: [{ id: 'JOB-1', name: 'Job', variables: {} }] }]) {
    const suite = saveTestSuite(root, { id: extra.flowIds ? 'TS-FLOW' : 'TS-JOBS', name: 'Unsupported', caseIds: ['TC-PASS'], ...extra });
    if (!suite.ok) throw new Error(suite.errors.join(' '));
    const output = cli('--suite', suite.suite.id);
    expect(output.status).toBe(2);
    expect(output.stderr).toMatch(/not supported/i);
  }
  expect(listTestRuns(root)).toHaveLength(0);
});

it('rejects suite filters that would label a subset as the complete suite', () => {
  setup();
  addCase({ id: 'TC-PASS', title: 'Pass', kind: 'cli', command: 'echo pass', tags: ['chosen'] });
  const suite = saveTestSuite(root, { id: 'TS-RELEASE', name: 'Release', purpose: 'release', caseIds: ['TC-PASS', 'TC-MISSING'] });
  if (!suite.ok) throw new Error(suite.errors.join(' '));
  for (const selector of [['--case', 'TC-PASS'], ['--tag', 'chosen'], ['--flow', 'FLW-1']]) {
    const output = cli('--suite', suite.suite.id, ...selector);
    expect(output.status).toBe(2);
    expect(output.stderr).toMatch(/combining --suite/i);
  }
  expect(listTestRuns(root)).toHaveLength(0);
  expect(fs.existsSync(path.join(root, 'testing', 'releases'))).toBe(false);
});

it.each([
  [['--suite', '']],
  [['--suite']],
  [['--suite', '--junit', 'report.xml']],
  [['--suite=']],
  [['--case', '']],
  [['--case=  ']],
  [['--tag']],
  [['--bogus', 'x']],
  [['stray']],
  [['--suite', 'TS-ONE', '--suite', 'TS-ONE']],
  [['--deterministic-only=yes']],
  [['--row', '0']],
  [['--flow', 'FLW-1', '--row', 'x']],
  [['--case', 'TC-PASS', '--flow', 'FLW-1']],
  [['--tag', 'chosen', '--flow', 'FLW-1']],
])('rejects invalid arguments %j with exit 2 instead of running the library', (args) => {
  setup();
  addCase({ id: 'TC-PASS', title: 'Pass', kind: 'cli', command: 'echo pass', tags: ['chosen'] });
  const output = cli(...args);
  expect(output.status).toBe(2);
  expect(output.stderr).toMatch(/No test was run/);
  expect(listTestRuns(root)).toHaveLength(0);
});

it('honours --flag=value selectors and the compatibility --deterministic-only flag', () => {
  setup();
  addCase({ id: 'TC-PASS', title: 'Pass', kind: 'cli', command: 'echo pass' });
  addCase({ id: 'TC-FAIL', title: 'Fail', kind: 'cli', command: `${JSON.stringify(process.execPath)} -e "process.exit(1)"` });
  const suite = saveTestSuite(root, { id: 'TS-ONE', name: 'One', caseIds: ['TC-PASS'] });
  if (!suite.ok) throw new Error(suite.errors.join(' '));
  const xml = path.join(root, 'eq.xml');
  expect(cli(`--suite=${suite.suite.id}`, `--junit=${xml}`, '--deterministic-only').status).toBe(0);
  expect(listTestRuns(root)[0]).toMatchObject({ suiteId: 'TS-ONE', status: 'passed', counts: { total: 1 } });
  expect(fs.existsSync(xml)).toBe(true);
  expect(cli('--case=TC-FAIL').status).toBe(1);
});

it('exits 2 with a persisted error run and JUnit when a case file is corrupt', () => {
  setup();
  addCase({ id: 'TC-BAD', title: 'Bad', kind: 'cli', command: 'echo bad' });
  fs.writeFileSync(path.join(root, 'testing', 'cases', 'TC-BAD.json'), '{ corrupt', 'utf8');
  const xml = path.join(root, 'corrupt.xml');
  const output = cli('--case', 'TC-BAD', '--junit', xml);
  expect(output.status).toBe(2);
  expect(output.stderr).toMatch(/unexpected error/i);
  expect(listTestRuns(root)[0]).toMatchObject({ status: 'error', counts: { total: 1, passed: 0, error: 1 } });
  expect(listTestRuns(root)[0]?.results.map((r) => r.caseId)).toEqual(['ATF-RUN']);
  expect(fs.readFileSync(xml, 'utf8')).toMatch(/tests="1"[^>]*errors="1"[\s\S]*<error message="[^"]*JSON/);
});

it('does not hide a corrupt suite target at finalisation behind passing case results', () => {
  setup();
  for (const id of ['TGT-OK', 'TGT-SUITE']) {
    const target = saveTestTarget(root, { id, name: id, kind: 'cli' });
    if (!target.ok) throw new Error(target.errors.join(' '));
  }
  addCase({ id: 'TC-1', title: 'One', kind: 'cli', command: 'echo one', targetId: 'TGT-OK' });
  addCase({ id: 'TC-2', title: 'Two', kind: 'cli', command: 'echo two', targetId: 'TGT-OK' });
  const suite = saveTestSuite(root, { id: 'TS-SUITE', name: 'Suite target', caseIds: ['TC-1', 'TC-2'], targetId: 'TGT-SUITE' });
  if (!suite.ok) throw new Error(suite.errors.join(' '));
  fs.writeFileSync(path.join(root, 'testing', 'targets', 'TGT-SUITE.json'), '{ corrupt', 'utf8');
  const xml = path.join(root, 'suite-target.xml');
  expect(cli('--suite', 'TS-SUITE', '--junit', xml).status).toBe(2);
  const run = listTestRuns(root)[0];
  expect(run).toMatchObject({ status: 'error', counts: { total: 3, passed: 2, error: 1 } });
  expect(run?.results.map((r) => r.caseId)).toEqual(['TC-1', 'TC-2', 'ATF-RUN']);
  expect(run?.endedAt).toBeTruthy();
  expect(fs.readFileSync(xml, 'utf8')).toMatch(/tests="3"[^>]*errors="1"/);
});
it('records an execution error and marks later cases not run when a target file is corrupt', () => {
  setup();
  const target = saveTestTarget(root, { id: 'TGT-BAD', name: 'Bad', kind: 'cli' });
  if (!target.ok) throw new Error(target.errors.join(' '));
  addCase({ id: 'TC-1', title: 'One', kind: 'cli', command: 'echo one' });
  addCase({ id: 'TC-2', title: 'Two', kind: 'cli', command: 'echo two', targetId: 'TGT-BAD' });
  addCase({ id: 'TC-3', title: 'Three', kind: 'cli', command: 'echo three' });
  const suite = saveTestSuite(root, { id: 'TS-BAD', name: 'Bad target', caseIds: ['TC-1', 'TC-2', 'TC-3'] });
  if (!suite.ok) throw new Error(suite.errors.join(' '));
  fs.writeFileSync(path.join(root, 'testing', 'targets', 'TGT-BAD.json'), '{ corrupt', 'utf8');
  const xml = path.join(root, 'target.xml');
  expect(cli('--suite', 'TS-BAD', '--junit', xml).status).toBe(2);
  const run = listTestRuns(root)[0];
  expect(run).toMatchObject({ status: 'error', counts: { total: 3, passed: 1, error: 1, skipped: 1 } });
  expect(run?.endedAt).toBeTruthy();
  expect(fs.readFileSync(xml, 'utf8')).toContain('Unexpected execution error');
});

it('writes requested JUnit and Markdown files for an NX command sweep and uses the fail-closed verdict', () => {
  setup();
  const flow = saveTestFlow(root, createStarterFlow('No NX commands'));
  if (!flow.ok) throw new Error(flow.errors.join(' '));
  const xml = path.join(root, 'sweep.xml');
  const md = path.join(root, 'sweep.md');
  expect(cli('--flow', flow.flow.id, '--junit', xml, '--markdown', md).status).toBe(2);
  expect(listTestRuns(root)[0]).toMatchObject({ status: 'error', buildMetadata: { runnerConfig: 'nx-command-sweep' } });
  expect(fs.readFileSync(xml, 'utf8')).toContain('Flow has no ENDUROCADD NX command to replay.');
  expect(fs.readFileSync(md, 'utf8')).toContain('NX command sweep');
});
