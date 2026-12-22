import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { evaluateAssertionPack } from './domainDiff.js';
import { fixturesRootDir } from './fixtures.js';
import {
  executeNxHttpRpc,
  generateNxScrScript,
  queryNxActiveSelection,
  searchNxCommandCatalog,
  validateCompletionManifest,
} from './nxAdapter.js';
import { startMockNxServer } from './nxMockServer.js';
import { projectWorldToViewport, reportViewportPick, verifyViewportSelection } from './nxViewportPick.js';
import type { AssertionPack, NxAdapterSpec } from './types.js';

const tempDirs: string[] = [];

afterEach(() => {
  vi.restoreAllMocks();
  for (const d of tempDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('ENDUROCADD NX Dual-Mode Adapter & Viewport Pick', () => {
  it.each([
    'http://127.0.0.1:1234/rpc',
    'https://127.0.0.1/rpc',
    'http://[::1]:1234/rpc',
    'https://[::1]/rpc',
  ])('allows literal loopback RPC address %s without DNS', async (url) => {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-rpc-loopback-'));
    tempDirs.push(work);
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      expect(init?.redirect).toBe('manual');
      const request = JSON.parse(String(init?.body)) as { method: string };
      return new Response(JSON.stringify(request.method === 'nx.getSelection'
        ? { result: { entityIds: ['selection'] } }
        : { result: { manifest: { runId: 'RUN', caseId: 'TC', attemptId: 'ATT', status: 'ok' },
          exportedFiles: { 'nested/output.csv': 'id\n1\n' }, model: { entities: [] } } }));
    });
    expect(await queryNxActiveSelection(url)).toEqual({ ok: true, entityIds: ['selection'] });
    const result = await executeNxHttpRpc(url, { mode: 'http_rpc', drawingFile: 'drawing.dwg', actions: [] },
      { runId: 'RUN', caseId: 'TC', attemptId: 'ATT', workDir: work });
    expect(result.ok).toBe(true);
    expect(fs.readFileSync(path.join(work, 'nested', 'output.csv'), 'utf8')).toBe('id\n1\n');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    'http://localhost/rpc', 'http://example.com/rpc',
    'http://10.0.0.1/rpc', 'http://172.16.0.1/rpc', 'http://172.31.255.255/rpc',
    'http://192.168.1.1/rpc', 'http://169.254.169.254/latest/meta-data',
    'http://100.64.0.1/rpc', 'http://0.0.0.0/rpc', 'http://127.0.0.2/rpc',
    'http://224.0.0.1/rpc', 'http://255.255.255.255/rpc', 'http://[::]/rpc',
    'http://[fe80::1]/rpc', 'http://[ff02::1]/rpc', 'http://[::ffff:127.0.0.1]/rpc',
    'http://user:password@127.0.0.1/rpc', 'http://@127.0.0.1/rpc',
    'ftp://127.0.0.1/rpc', 'file:///etc/passwd',
    'http://127.1/rpc', 'http://2130706433/rpc', 'http://0x7f000001/rpc',
    'http://127.0.0.01/rpc', 'http://%31%32%37.0.0.1/rpc',
    'http://[0:0:0:0:0:0:0:1]/rpc', 'http://127.0.0.1.example.com/rpc',
    'http://127.0.0.1\\@example.com/rpc', 'http://127.0.0.1:99999/rpc',
  ])('rejects unsafe RPC destination %s before fetch', async (url) => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const selection = await queryNxActiveSelection(url);
    const execution = await executeNxHttpRpc(url, { mode: 'http_rpc', drawingFile: 'drawing.dwg', actions: [] },
      { runId: 'RUN', caseId: 'TC', attemptId: 'ATT', workDir: os.tmpdir() });
    expect(selection.ok).toBe(false);
    expect(execution.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([301, 302, 303, 307, 308])('rejects HTTP %i redirects for both RPC operations', async (status) => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      expect(init?.redirect).toBe('manual');
      return new Response(null, { status, headers: { Location: 'http://169.254.169.254/metadata' } });
    });
    const selection = await queryNxActiveSelection('http://127.0.0.1/rpc');
    const execution = await executeNxHttpRpc('http://127.0.0.1/rpc',
      { mode: 'http_rpc', drawingFile: 'drawing.dwg', actions: [] },
      { runId: 'RUN', caseId: 'TC', attemptId: 'ATT', workDir: os.tmpdir() });
    expect(selection.ok).toBe(false);
    expect(execution.ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not follow a real redirect from the loopback bridge', async () => {
    let redirectedRequests = 0;
    const destination = http.createServer((_req, res) => { redirectedRequests++; res.end('{}'); });
    await new Promise<void>((resolve) => destination.listen(0, '127.0.0.1', resolve));
    const destinationAddress = destination.address();
    if (!destinationAddress || typeof destinationAddress === 'string') throw new Error('Missing destination address.');
    const bridge = http.createServer((_req, res) => {
      res.writeHead(302, { Location: `http://127.0.0.1:${destinationAddress.port}/redirected` });
      res.end();
    });
    await new Promise<void>((resolve) => bridge.listen(0, '127.0.0.1', resolve));
    try {
      const address = bridge.address();
      if (!address || typeof address === 'string') throw new Error('Missing bridge address.');
      const url = `http://127.0.0.1:${address.port}/rpc`;
      expect((await queryNxActiveSelection(url)).ok).toBe(false);
      expect((await executeNxHttpRpc(url, { mode: 'http_rpc', drawingFile: 'drawing.dwg', actions: [] },
        { runId: 'RUN', caseId: 'TC', attemptId: 'ATT', workDir: os.tmpdir() })).ok).toBe(false);
      expect(redirectedRequests).toBe(0);
    } finally {
      await Promise.all([
        new Promise<void>((resolve, reject) => bridge.close((error) => error ? reject(error) : resolve())),
        new Promise<void>((resolve, reject) => destination.close((error) => error ? reject(error) : resolve())),
      ]);
    }
  });

  it.each(['../outside.txt', 'C:\\outside.txt', '/outside.txt', 'sub/../../outside.txt'])(
    'rejects RPC export path %s',
    async (exportPath) => {
      const work = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-rpc-contained-'));
      tempDirs.push(work);
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
        result: {
          manifest: { runId: 'RUN', caseId: 'TC', attemptId: 'ATT', status: 'ok' },
          exportedFiles: { [exportPath]: 'untrusted' }, model: { entities: [] },
        },
      }), { status: 200 }));
      const result = await executeNxHttpRpc('http://127.0.0.1', { mode: 'http_rpc', drawingFile: 'drawing.dwg', actions: [] },
        { runId: 'RUN', caseId: 'TC', attemptId: 'ATT', workDir: work });
      expect(result.ok).toBe(false);
      expect(fs.readdirSync(work)).toEqual([]);
    },
  );

  it('rejects RPC exports through a link', async () => {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-rpc-contained-'));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-rpc-outside-'));
    tempDirs.push(work, outside);
    fs.symlinkSync(outside, path.join(work, 'link'), 'junction');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      result: { manifest: { runId: 'RUN', caseId: 'TC', attemptId: 'ATT', status: 'ok' },
        exportedFiles: { 'link/file.txt': 'untrusted' } },
    }), { status: 200 }));
    const result = await executeNxHttpRpc('http://127.0.0.1', { mode: 'http_rpc', drawingFile: 'drawing.dwg', actions: [] },
      { runId: 'RUN', caseId: 'TC', attemptId: 'ATT', workDir: work });
    expect(result.ok).toBe(false);
    expect(fs.readdirSync(outside)).toEqual([]);
  });

  it('rejects injected SCR commands and values', () => {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-scr-safe-'));
    tempDirs.push(work);
    const options = { runId: 'RUN', caseId: 'TC', attemptId: 'ATT', workDir: work,
      manifestFile: 'manifest.json', modelDumpFile: 'model.json' };
    const base: NxAdapterSpec = { mode: 'scr_batch', drawingFile: 'drawing.dwg', actions: [] };
    for (const spec of [
      { ...base, drawingFile: 'drawing.dwg"\nSHELL' },
      { ...base, drawingFile: '../outside.dwg' },
      { ...base, actions: [{ op: 'run_command' as const, command: 'NX_FLOOR_FRAME\nSHELL' }] },
      { ...base, actions: [{ op: 'run_command' as const, command: 'SHELL' }] },
      { ...base, actions: [{ op: 'run_command' as const, command: 'NX_FLOOR_FRAME', args: { level: 'L1"\nSHELL' } }] },
      { ...base, actions: [{ op: 'run_command' as const, command: 'NX_FLOOR_FRAME', args: { unexpected: 'value' } }] },
      { ...base, actions: [{ op: 'run_command' as const, command: 'NX_EXPORT_SCHEDULE', args: { outputFile: '../outside.csv' } }] },
      { ...base, actions: [{ op: 'set_option' as const, optionName: 'name"\nSHELL' }] },
      { ...base, actions: [{ op: 'export_schedule' as const, outputFile: '../outside.csv' }] },
      { ...base, actions: [{ op: 'undo' as const, command: 'SHELL' }] },
    ]) expect(() => generateNxScrScript(spec, options)).toThrow();
    expect(() => generateNxScrScript(base, { ...options, runId: 'RUN\nSHELL' })).toThrow();
  });
  it('proves red-on-buggy and green-on-fixed floor framing regression via Mock NX RPC + shared AssertionPack', async () => {
    const lib = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-nx-test-'));
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-nx-work-'));
    tempDirs.push(lib, work);
    fs.mkdirSync(fixturesRootDir(lib), { recursive: true });
    fs.writeFileSync(
      path.join(fixturesRootDir(lib), 'floor-schedule.golden.csv'),
      'id,memberType,section,cutLengthMm,generatedAt\nB-01,bearer,C150x45x1.6,6000,2026-01-01\nB-02,bearer,C150x45x1.6,6000,2026-01-01\nJ-03A,joist,C90x45x1.2,3600,2026-01-01\nJ-03B,joist,C90x45x1.2,3600,2026-01-01\n',
      'utf8',
    );

    const spec: NxAdapterSpec = {
      mode: 'http_rpc',
      drawingFile: 'TwoStorey_OffsetGrid.dwg',
      actions: [
        { op: 'open_drawing', drawingFile: 'TwoStorey_OffsetGrid.dwg' },
        { op: 'set_option', optionName: 'Floor Framing', optionValue: 'Double joist' },
        { op: 'run_command', command: 'NX_FLOOR_FRAME', args: { level: 'L2' } },
        { op: 'save_reopen' },
        { op: 'export_schedule', outputFile: 'material-schedule.csv' },
      ],
    };

    const pack: AssertionPack = {
      id: 'PACK-FLOOR-O03',
      name: 'Opening O-03 Double Joist Framing',
      domainRules: [
        { id: 'r1', label: 'Opening O-03 has 2 joists', kind: 'entity_count', filter: { memberType: 'joist', openingId: 'O-03' }, expectedCount: 2 },
        { id: 'r2', label: 'Unique member IDs', kind: 'unique_field', field: 'id' },
      ],
      goldenCheckpoints: [
        {
          id: 'g1',
          label: 'Material schedule matches golden',
          format: 'csv',
          goldenRelativePath: 'floor-schedule.golden.csv',
          actualOutputFile: 'material-schedule.csv',
          keyField: 'id',
          numericTolerance: 0.5,
        },
      ],
    };

    const mock = await startMockNxServer('buggy');
    try {
      // Known-bad build -> must fail both entity count and golden schedule checkpoint
      const buggy = await executeNxHttpRpc(mock.url, spec, {
        runId: 'RUN-B',
        caseId: 'TC-O03',
        attemptId: 'ATT-B',
        workDir: work,
      });
      expect(buggy.ok).toBe(true);
      if (buggy.ok) {
        const buggyRes = evaluateAssertionPack(pack, { model: buggy.model, libraryRoot: lib, workDir: work });
        expect(buggyRes.every((r) => r.passed)).toBe(false);
        expect(buggyRes.find((r) => r.label.includes('2 joists'))?.actual).toContain('1 [J-03A]');
      }

      // Fixed build -> must pass all domain rules + golden schedule
      mock.setMode('fixed');
      const fixed = await executeNxHttpRpc(mock.url, spec, {
        runId: 'RUN-F',
        caseId: 'TC-O03',
        attemptId: 'ATT-F',
        workDir: work,
      });
      expect(fixed.ok).toBe(true);
      if (fixed.ok) {
        const fixedRes = evaluateAssertionPack(pack, { model: fixed.model, libraryRoot: lib, workDir: work });
        expect(fixedRes.every((r) => r.passed)).toBe(true);
      }

      // Licence error -> classified as licence_unavailable
      mock.setMode('licence_error');
      const lic = await executeNxHttpRpc(mock.url, spec, {
        runId: 'RUN-L',
        caseId: 'TC-O03',
        attemptId: 'ATT-L',
        workDir: work,
      });
      expect(lic.ok).toBe(false);
      if (!lic.ok) expect(lic.category).toBe('licence_unavailable');
    } finally {
      await mock.close();
    }
  });

  it('generates .scr with run-specific nonce and rejects stale completion manifests', () => {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-scr-test-'));
    tempDirs.push(work);
    const scr = generateNxScrScript(
      {
        mode: 'scr_batch',
        drawingFile: 'TwoStorey_OffsetGrid.dwg',
        actions: [{ op: 'run_command', command: 'NX_FLOOR_FRAME', args: { level: 'L2' } }],
      },
      {
        runId: 'RUN-9',
        caseId: 'TC-9',
        attemptId: 'ATT-NEW',
        workDir: work,
        manifestFile: 'completion-ATT-NEW.json',
        modelDumpFile: 'model-dump.json',
      },
    );
    expect(scr).toContain('attemptId=ATT-NEW');
    expect(scr).toContain('NX_WRITE_MANIFEST');

    const mPath = path.join(work, 'completion-ATT-NEW.json');
    fs.writeFileSync(
      mPath,
      JSON.stringify({ runId: 'RUN-9', caseId: 'TC-9', attemptId: 'ATT-STALE', status: 'ok', completedAt: new Date().toISOString() }),
      'utf8',
    );
    const stale = validateCompletionManifest(mPath, { runId: 'RUN-9', caseId: 'TC-9', attemptId: 'ATT-NEW' });
    expect(stale.ok).toBe(false);
    expect(searchNxCommandCatalog('floor').length).toBeGreaterThan(0);
  });

  it('projects world coordinates to viewport and verifies independent expected entity selection', async () => {
    const pt = projectWorldToViewport(
      { x: 500, y: 250 },
      { worldMinX: 0, worldMinY: 0, worldMaxX: 1000, worldMaxY: 1000, viewportX: 100, viewportY: 50, viewportWidth: 800, viewportHeight: 400 },
    );
    expect(pt).toEqual({ screenX: 500, screenY: 350, inBounds: true });

    expect(verifyViewportSelection('J-03A', ['J-03A']).passed).toBe(true);
    expect(verifyViewportSelection('J-03A', ['J-03A', 'J-03B']).passed).toBe(false);
    expect(verifyViewportSelection('J-03A', []).passed).toBe(false);

    const projection = reportViewportPick({
      performClick: false,
      expectedEntityId: 'J-03A',
      screenX: 500,
      screenY: 350,
    });
    expect(projection.mode).toBe('projection_only');
    expect(projection.actual).toContain('projection only');

    const server = await startMockNxServer('fixed');
    try {
      server.setSelection(['J-03B']);
      const fresh = await queryNxActiveSelection(server.url);
      expect(fresh.ok).toBe(true);
      if (fresh.ok) {
        const verified = reportViewportPick({
          performClick: true,
          expectedEntityId: 'J-03A',
          screenX: 500,
          screenY: 350,
          freshSelectionIds: fresh.entityIds,
        });
        expect(verified.mode).toBe('selection_verified');
        expect(verified.status).toBe('failed');
        expect(verified.actual).toBe('J-03B');
      }
    } finally {
      await server.close();
    }
  });
});
