import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const repoRoot = path.resolve(import.meta.dirname, '..');
const smokeScript = path.join(repoRoot, 'scripts/intellicad-com-smoke.ps1');

// These checks never reach COM activation and do not require IntelliCAD.
describe.skipIf(process.platform !== 'win32')('IntelliCAD COM smoke script', () => {
  let fixtureDirectory: string;
  let placeholderDrawing: string;

  beforeAll(() => {
    fixtureDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-smoke-tests-'));
    placeholderDrawing = path.join(fixtureDirectory, 'placeholder drawing.dwg');
    fs.writeFileSync(placeholderDrawing, 'Not a real DWG');
  });

  afterAll(() => {
    fs.rmSync(fixtureDirectory, { recursive: true, force: true });
  });

  function runScript(args: string[] = [], env: Record<string, string | undefined> = {}) {
    return spawnSync('powershell.exe', [
      '-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', smokeScript, ...args,
    ], {
      encoding: 'utf8',
      timeout: 15_000,
      env: {
        ...process.env,
        ATF_INTELLICAD_PROGID: 'ATF.Tests.Unused',
        ATF_INTELLICAD_TEST_DRAWING: '',
        ...env,
      },
    });
  }

  function expectFailure(result: ReturnType<typeof runScript>, message: string) {
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(message);
    expect(result.stdout).not.toContain('"status":"passed"');
    expect(result.stderr).not.toContain('Failed drawing copy retained');
  }

  it('requires an explicitly configured ProgID', () => {
    expectFailure(runScript([], { ATF_INTELLICAD_PROGID: '' }), 'Set ATF_INTELLICAD_PROGID');
  });

  it('requires a drawing when neither the argument nor environment supplies one', () => {
    expectFailure(runScript(), 'Set ATF_INTELLICAD_TEST_DRAWING');
  });

  it('diagnoses an unexpanded cmd.exe drawing placeholder', () => {
    expectFailure(runScript(['-Drawing', '%ATF_INTELLICAD_TEST_DRAWING%']), 'Set ATF_INTELLICAD_TEST_DRAWING');
  });

  it('uses the environment drawing when an unexpanded placeholder is supplied', () => {
    expectFailure(runScript(['-Drawing', '%ATF_INTELLICAD_TEST_DRAWING%'], {
      ATF_INTELLICAD_TEST_DRAWING: placeholderDrawing,
    }), 'Drawing fixture is too small');
  });

  it('uses the environment drawing when no drawing argument is supplied', () => {
    expectFailure(runScript([], { ATF_INTELLICAD_TEST_DRAWING: placeholderDrawing }), 'Drawing fixture is too small');
  });

  it('rejects a missing drawing file before making a copy', () => {
    expectFailure(runScript(['-Drawing', path.join(fixtureDirectory, 'missing.dwg')]), 'Drawing fixture must be an existing file');
  });

  it('rejects a directory as a drawing fixture', () => {
    expectFailure(runScript(['-Drawing', fixtureDirectory]), 'Drawing fixture must be an existing file');
  });

  it('rejects placeholder drawings and preserves the source', () => {
    expectFailure(runScript(['-Drawing', placeholderDrawing]), 'Drawing fixture is too small');
    expect(fs.readFileSync(placeholderDrawing, 'utf8')).toBe('Not a real DWG');
  });

  it('rejects a nonpositive command timeout', () => {
    expectFailure(runScript(['-Drawing', placeholderDrawing, '-TimeoutSeconds', '0']), 'TimeoutSeconds must be positive');
  });

  it('rejects command separators', () => {
    expectFailure(runScript(['-Drawing', placeholderDrawing, '-CommandName', 'REGEN;QUIT']), 'CommandName contains unsupported characters');
  });

  function runEventChecks(checks: string) {
    const source = [
      '$ErrorActionPreference = "Stop"',
      '$ProgressPreference = "SilentlyContinue"',
      '$tokens = $null; $parseErrors = $null',
      `$ast = [System.Management.Automation.Language.Parser]::ParseFile('${smokeScript.replaceAll("'", "''")}', [ref]$tokens, [ref]$parseErrors)`,
      'if ($parseErrors.Count) { throw ($parseErrors | Out-String) }',
      '$functions = $ast.FindAll({ param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -in @("Normalize-CommandName", "Wait-ForCommandEnd") }, $false)',
      'if ($functions.Count -ne 2) { throw "Expected both command-wait functions" }',
      '$functions | ForEach-Object { Invoke-Expression $_.Extent.Text }',
      '$eventSourceIdentifier = "ATF.Test.EndCommand"',
      checks,
    ].join('\n');
    const result = spawnSync('powershell.exe', [
      '-NoProfile', '-STA', '-EncodedCommand', Buffer.from(source, 'utf16le').toString('base64'),
    ], { encoding: 'utf8', timeout: 15_000 });
    expect(result.error).toBeUndefined();
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  }

  it('parses the script and waits past unrelated events for the normalized command', () => {
    runEventChecks([
      '$script:events = [System.Collections.Queue]::new()',
      '$script:events.Enqueue([pscustomobject]@{ SourceArgs = @("ZOOM"); EventIdentifier = 1 })',
      '$script:events.Enqueue([pscustomobject]@{ SourceArgs = @("ReGeN"); EventIdentifier = 2 })',
      '$script:removed = @()',
      'function Wait-Event { param($SourceIdentifier, $Timeout) if ($script:events.Count) { $script:events.Dequeue() } }',
      'function Remove-Event { param($EventIdentifier, $ErrorAction) $script:removed += $EventIdentifier }',
      'Wait-ForCommandEnd -ExpectedName "_.REGEN" -Timeout 1',
      'if (($script:removed -join ",") -ne "1,2") { throw "Expected both events to be removed" }',
    ].join('\n'));
  });

  it('fails when no matching EndCommand arrives', () => {
    runEventChecks([
      'function Wait-Event { param($SourceIdentifier, $Timeout) return $null }',
      '$timedOut = $false',
      'try { Wait-ForCommandEnd -ExpectedName "_.REGEN" -Timeout 1 } catch {',
      '  if ($_.Exception.Message -notlike "Timed out waiting for IntelliCAD EndCommand*") { throw }',
      '  $timedOut = $true',
      '}',
      'if (-not $timedOut) { throw "Expected a timeout failure" }',
    ].join('\n'));
  });
});
