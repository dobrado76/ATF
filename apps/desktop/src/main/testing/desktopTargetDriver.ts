import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export type OpenWindowInfo = { title: string; processName: string; processId: number };

/** Lists visible top-level windows (title + process) so testers can pick one instead of typing a title. */
export async function listOpenWindows(): Promise<
  { ok: true; windows: OpenWindowInfo[] } | { ok: false; message: string }
> {
  if (process.platform !== 'win32') {
    return { ok: false, message: 'Listing windows is supported on Windows only.' };
  }
  const ps = `
$list = @(Get-Process | Where-Object { $_.MainWindowTitle -ne '' } | ForEach-Object {
  @{ title = $_.MainWindowTitle; processName = $_.ProcessName; processId = $_.Id }
})
ConvertTo-Json -InputObject $list -Compress
`;
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps],
      { timeout: 15_000, windowsHide: true, maxBuffer: 2 * 1024 * 1024 },
    );
    const parsed = JSON.parse(stdout.trim() || '[]') as OpenWindowInfo[];
    return { ok: true, windows: parsed.sort((a, b) => a.title.localeCompare(b.title)) };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Launches a desktop target, waits for a window whose title matches the pattern (or the started
 * process's own window when no pattern is set), then closes the process it started.
 * Used by the Targets "Test launch" button.
 */
export async function testLaunchDesktopTarget(input: {
  executablePath: string;
  launchArgs?: string[];
  workingDirectory?: string;
  windowTitlePattern?: string;
  timeoutMs?: number;
}): Promise<{ ok: boolean; message: string; windowTitle?: string }> {
  if (process.platform !== 'win32') {
    return { ok: false, message: 'Launching desktop targets is supported on Windows only.' };
  }
  if (!input.executablePath || !fs.existsSync(input.executablePath)) {
    return { ok: false, message: `Executable not found: ${input.executablePath || '(not set)'}` };
  }
  const timeoutMs = Math.max(2_000, Math.min(120_000, input.timeoutMs ?? 30_000));
  let pattern: RegExp | undefined;
  if (input.windowTitlePattern?.trim()) {
    try {
      pattern = new RegExp(input.windowTitlePattern.trim(), 'i');
    } catch {
      return { ok: false, message: 'Window title pattern is not a valid expression.' };
    }
  }
  const child = spawn(input.executablePath, input.launchArgs ?? [], {
    cwd: input.workingDirectory || undefined,
    stdio: 'ignore',
  });
  let spawnError: string | undefined;
  child.once('error', (err) => {
    spawnError = err.message;
  });
  const deadline = Date.now() + timeoutMs;
  try {
    while (Date.now() < deadline) {
      if (spawnError) return { ok: false, message: `Could not start: ${spawnError}` };
      if (child.exitCode !== null) {
        return { ok: false, message: `The application exited early with code ${child.exitCode}.` };
      }
      const windows = await listOpenWindows();
      if (windows.ok) {
        const match = windows.windows.find((w) => (pattern ? pattern.test(w.title) : w.processId === child.pid));
        if (match) return { ok: true, message: `Window appeared: "${match.title}".`, windowTitle: match.title };
      }
      await new Promise((resolve) => setTimeout(resolve, 750));
    }
    return { ok: false, message: `No matching window appeared within ${Math.round(timeoutMs / 1000)}s.` };
  } finally {
    if (child.pid && child.exitCode === null) {
      await execFileAsync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }).catch(
        () => undefined,
      );
    }
  }
}
