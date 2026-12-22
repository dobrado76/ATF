import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { afterEach, describe, expect, it } from 'vitest';
import { getRunVerdict, parseNxImportedScript, saveTestCase, summarizeResults, type AssertionPack } from '@mmg/domain/testing';
import { runNxAdapterCase } from './nxAdapterService.js';

let root = '';
afterEach(() => {
  if (root) fs.rmSync(root, { recursive: true, force: true });
  root = '';
});

function setupCase(source: string, assertionPack?: AssertionPack, bomOutputFile?: string, produceBom = false) {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-nx-verification-'));
  const fixtures = path.join(root, 'testing', 'fixtures');
  fs.mkdirSync(path.join(fixtures, 'golden'), { recursive: true });
  fs.writeFileSync(path.join(fixtures, 'golden', 'bom.csv'), 'id,qty\nitem,1\n');
  fs.writeFileSync(path.join(fixtures, 'mock.dwg'), `
const fs = require('node:fs');
fs.writeFileSync(process.env.ATF_MANIFEST_PATH, JSON.stringify({
  runId: process.env.ATF_RUN_ID, caseId: process.env.ATF_CASE_ID,
  attemptId: process.env.ATF_ATTEMPT_ID, status: 'ok', completedAt: new Date().toISOString()
}));
fs.writeFileSync(process.env.ATF_MODEL_DUMP_PATH, JSON.stringify({entities:[{id:'one',memberType:'joist'}]}));
${produceBom ? "fs.writeFileSync('bom.csv', 'id,qty\\nitem,1\\n');" : ''}
`);
  const saved = saveTestCase(root, {
    id: 'TC-NX', title: 'Mock NX', kind: 'nx_adapter',
    nxSpec: {
      mode: 'scr_batch', executablePath: process.execPath, drawingFile: 'mock.dwg',
      importedScript: source, actions: parseNxImportedScript(source).actions, bomOutputFile,
    },
    assertionPack,
  });
  if (!saved.ok) throw new Error(saved.errors.join(' '));
  return saved.testCase;
}

const domainPack: AssertionPack = {
  id: 'PACK', name: 'Model assertion',
  domainRules: [{ id: 'count', label: 'One joist', kind: 'entity_count', filter: { memberType: 'joist' }, expectedCount: 1 }],
};

describe('imported NX verification', () => {
  it.each([undefined, { id: 'empty', name: 'Empty' }])('does not pass without an actual assertion', async (pack) => {
    const tc = setupCase('BUILDROOFTIEDOWNS\n', pack);
    const result = await runNxAdapterCase(root, 'RUN', tc, undefined);
    expect(result).toMatchObject({ status: 'error', failureCategory: 'fixture_error', assertions: [] });
    expect(getRunVerdict(summarizeResults([result]).counts)).toBe('error');
  });

  it('rejects EXPORTBOM with no BOM comparison even if another assertion exists', async () => {
    const tc = setupCase('EXPORTBOM\nEXPORTTOCMD\n', domainPack);
    const result = await runNxAdapterCase(root, 'RUN', tc, undefined);
    expect(result).toMatchObject({ status: 'error', failureCategory: 'fixture_error' });
    expect(result.errorMessage).toContain('EXPORTBOM');
  });

  it('treats a missing configured BOM artifact as incomplete after a successful manifest', async () => {
    const pack: AssertionPack = {
      ...domainPack,
      goldenCheckpoints: [{ id: 'bom', label: 'BOM', format: 'csv', actualOutputFile: 'bom.csv', goldenRelativePath: 'golden/bom.csv' }],
    };
    const tc = setupCase('EXPORTBOM\nEXPORTTOCMD\n', pack, 'bom.csv');
    const result = await runNxAdapterCase(root, 'RUN', tc, undefined);
    expect(result).toMatchObject({ status: 'error', failureCategory: 'infra_failure' });
    expect(result.errorMessage).toContain('did not produce');
    expect(getRunVerdict(summarizeResults([result]).counts)).toBe('error');
  });

  it('rejects a missing golden BOM fixture before execution', async () => {
    const pack: AssertionPack = {
      id: 'BOM', name: 'BOM comparison',
      goldenCheckpoints: [{ id: 'bom', label: 'BOM', format: 'csv', actualOutputFile: 'bom.csv', goldenRelativePath: 'golden/bom.csv' }],
    };
    const tc = setupCase('EXPORTBOM\nEXPORTTOCMD\n', pack, 'bom.csv');
    fs.unlinkSync(path.join(root, 'testing', 'fixtures', 'golden', 'bom.csv'));
    const result = await runNxAdapterCase(root, 'RUN', tc, undefined);
    expect(result).toMatchObject({ status: 'error', failureCategory: 'fixture_error' });
    expect(result.errorMessage).toContain('golden BOM fixture');
  });

  it('passes a real assertion with a successful mock NX manifest and model', async () => {
    const tc = setupCase('BUILDROOFTIEDOWNS\n', domainPack);
    const result = await runNxAdapterCase(root, 'RUN', tc, undefined);
    expect(result.status).toBe('passed');
    expect(result.assertions).toEqual([expect.objectContaining({ label: 'One joist', passed: true })]);
  });

  it('passes an imported BOM only when the produced artifact matches its golden', async () => {
    const pack: AssertionPack = {
      id: 'BOM', name: 'BOM comparison',
      goldenCheckpoints: [{ id: 'bom', label: 'BOM', format: 'csv', actualOutputFile: 'bom.csv', goldenRelativePath: 'golden/bom.csv' }],
    };
    const tc = setupCase('EXPORTBOM\nEXPORTTOCMD\n', pack, 'bom.csv', true);
    const result = await runNxAdapterCase(root, 'RUN', tc, undefined);
    expect(result.status).toBe('passed');
    expect(result.assertions).toEqual([expect.objectContaining({ label: 'BOM', passed: true })]);
  });
});
