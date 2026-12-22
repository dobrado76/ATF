import { describe, expect, it } from 'vitest';
import os from 'node:os';
import { generateNxScrScript } from './nxAdapter.js';
import { parseNxImportedScript, validateImportedNxScript } from './nxScriptImport.js';
import type { NxAdapterSpec } from './types.js';

const scripts = [
  'DELETETRUSSES\na\ny\nEXPORTBOM\n_STOPSCRIPT\n',
  'BUILDWALLPANEL\na\nEXPORTBOM\n',
  'EXPORTBOM\nEXPORTTOCMD\n',
];

describe('bounded NX macro import', () => {
  it.each(scripts)('retains the command and prompt sequence in the generated batch', (source) => {
    const parsed = parseNxImportedScript(source);
    const spec: NxAdapterSpec = {
      mode: 'scr_batch', drawingFile: 'drawings/example.dwg', importedScript: source, actions: parsed.actions,
    };
    expect(() => validateImportedNxScript(spec)).not.toThrow();
    const generated = generateNxScrScript(spec, {
      runId: 'RUN', caseId: 'TC', attemptId: 'ATT', workDir: os.tmpdir(),
      manifestFile: 'manifest.json', modelDumpFile: 'model.json',
    });
    const sequence = source.trim().split('\n').filter((line) => line !== '_STOPSCRIPT').join('\r\n');
    expect(generated).toContain(`${sequence}\r\nNX_QUERY_MODEL`);
    expect(generated).not.toContain('_STOPSCRIPT');
    expect(parsed.hadStopScript).toBe(source.includes('_STOPSCRIPT'));
  });

  it.each([
    'DELETETRUSSES\na\n', 'DELETETRUSSES\na\nn\n', 'EXPORTBOM\n_STOPSCRIPT\nEXPORTTOCMD',
    'EXPORTBOM\n\nEXPORTTOCMD', 'SHELL\n', 'EXPORTBOM\n(command)', 'EXPORTBOM\u0000',
  ])('rejects unsupported, incomplete, or unsafe input', (source) => {
    expect(() => parseNxImportedScript(source)).toThrow();
  });

  it('rejects altered actions, mode, and unsafe drawing paths', () => {
    const source = scripts[2]!;
    const spec: NxAdapterSpec = {
      mode: 'scr_batch', drawingFile: 'example.dwg', importedScript: source,
      actions: parseNxImportedScript(source).actions,
    };
    expect(() => validateImportedNxScript({ ...spec, actions: [{ op: 'run_command', command: 'SHELL' }] })).toThrow();
    expect(() => validateImportedNxScript({ ...spec, mode: 'http_rpc' })).toThrow();
    for (const drawingFile of ['../outside.dwg', 'C:\\outside.dwg', '/outside.dwg', 'x"\nSHELL.dwg']) {
      expect(() => validateImportedNxScript({ ...spec, drawingFile })).toThrow();
    }
  });
});
