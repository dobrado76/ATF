import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { executeTestingTool } from '../agentSurfaces/testingTools.js';
import { compileTraceToFlow } from './traceCompiler.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const d of tempDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('Computer Use Trace Compiler & Agent Surface Tools', () => {
  it('compiles an approved trace into a draft deterministic TestFlow with Playwright export', () => {
    const compiled = compileTraceToFlow({
      name: 'Floor Framing Dialog',
      steps: [
        { action: 'goto', url: 'http://127.0.0.1:3000/framing' },
        { action: 'uia_invoke', uiaLocator: 'AutomationId=btnDoubleJoist', label: 'Select Double Joist' },
        { action: 'wait', waitMs: 500 },
      ],
    });
    expect(compiled.flow.name).toContain('(Draft)');
    expect(compiled.flow.nodes.some((n) => n.kind === 'windows_uia_action')).toBe(true);
    expect(compiled.flow.nodes.some((n) => n.kind === 'assertion')).toBe(true);
    expect(compiled.playwrightCode).toContain('http://127.0.0.1:3000/framing');
    expect(compiled.warnings.length).toBeGreaterThan(0);
  });

  it('exposes listNxCommands and prepareFlowFromTrace via executeTestingTool', () => {
    const lib = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-trace-tool-'));
    tempDirs.push(lib);

    const cmds = executeTestingTool({ tool: 'listNxCommands', libraryRoot: lib, args: { query: 'floor' } });
    expect(cmds.ok).toBe(true);
    expect(Array.isArray(cmds.output?.commands)).toBe(true);

    const promoted = executeTestingTool({
      tool: 'prepareFlowFromTrace',
      libraryRoot: lib,
      args: {
        name: 'Smoke Trace',
        steps: [{ action: 'goto', url: 'http://127.0.0.1:3000' }],
      },
    });
    expect(promoted.ok).toBe(true);
    expect(promoted.output?.flow).toBeDefined();
  });
});
