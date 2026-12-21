import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  defaultComputerUsePolicy,
  validateComputerUseAction,
  type ComputerUseAction,
  type ComputerUseActionResult,
  type ComputerUseBackend,
  type ComputerUsePolicy,
  type ComputerUseSessionSummary,
  type ComputerUseWindowBounds,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';

const execFileAsync = promisify(execFile);

type PlaywrightBrowser = {
  newContext: (opts?: Record<string, unknown>) => Promise<PlaywrightContext>;
  close: () => Promise<void>;
};

type PlaywrightContext = {
  newPage: () => Promise<PlaywrightPage>;
  close: () => Promise<void>;
};

type PlaywrightPage = {
  goto: (url: string, opts?: Record<string, unknown>) => Promise<unknown>;
  click: (selector: string, opts?: Record<string, unknown>) => Promise<void>;
  dblclick: (selector: string, opts?: Record<string, unknown>) => Promise<void>;
  fill: (selector: string, value: string, opts?: Record<string, unknown>) => Promise<void>;
  keyboard: {
    type: (text: string) => Promise<void>;
    press: (key: string) => Promise<void>;
  };
  mouse: {
    click: (x: number, y: number, opts?: Record<string, unknown>) => Promise<void>;
    dblclick: (x: number, y: number, opts?: Record<string, unknown>) => Promise<void>;
    wheel: (dx: number, dy: number) => Promise<void>;
    move: (x: number, y: number) => Promise<void>;
  };
  screenshot: (opts: { path: string; fullPage?: boolean }) => Promise<Buffer>;
  evaluate: <T>(fn: () => T) => Promise<T>;
  url: () => string;
  on: (event: string, listener: (...args: unknown[]) => void) => void;
};

type LiveSession = {
  summary: ComputerUseSessionSummary;
  startedAtMs: number;
  emergencyStopped: boolean;
  browser?: PlaywrightBrowser;
  context?: PlaywrightContext;
  page?: PlaywrightPage;
};

const sessions = new Map<string, LiveSession>();

function makeSessionId(): string {
  return `CU-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`.toUpperCase();
}

function screenshotOutputPath(sessionId: string, step: number, label?: string): { abs: string; rel: string } {
  const root = libraryService.getRoot() ?? process.cwd();
  const safeLabel = (label ?? `step-${step}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
  const rel = path.join('workforce', 'computer-use', sessionId, `${String(step).padStart(3, '0')}-${safeLabel}.png`);
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  return { abs, rel: rel.replace(/\\/g, '/') };
}

async function loadPlaywrightChromium(): Promise<{ launch: (opts?: Record<string, unknown>) => Promise<PlaywrightBrowser> }> {
  try {
    const mod = await import('@playwright/test');
    if (mod?.chromium) return mod.chromium as unknown as { launch: (opts?: Record<string, unknown>) => Promise<PlaywrightBrowser> };
  } catch {
    // Fallback below
  }
  throw new Error('Playwright Chromium is not installed. Run `npx playwright install chromium` in apps/desktop.');
}

async function runPowerShell(script: string): Promise<string> {
  if (process.platform !== 'win32') {
    throw new Error('Native desktop Computer Use driver is currently implemented for Windows (win32) only.');
  }
  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
    { timeout: 15_000, windowsHide: true },
  );
  return stdout.trim();
}

async function getWindowsForegroundBounds(): Promise<ComputerUseWindowBounds | undefined> {
  if (process.platform !== 'win32') return undefined;
  const ps = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class MmgWin32 {
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
}
"@
$h = [MmgWin32]::GetForegroundWindow()
$r = New-Object MmgWin32+RECT
[void][MmgWin32]::GetWindowRect($h, [ref]$r)
$sb = New-Object System.Text.StringBuilder 256
[void][MmgWin32]::GetWindowText($h, $sb, $sb.Capacity)
@{ x = $r.Left; y = $r.Top; width = ($r.Right - $r.Left); height = ($r.Bottom - $r.Top); title = $sb.ToString() } | ConvertTo-Json -Compress
`;
  try {
    const raw = await runPowerShell(ps);
    const parsed = JSON.parse(raw) as ComputerUseWindowBounds;
    if (typeof parsed.x === 'number' && typeof parsed.width === 'number') return parsed;
  } catch {
    return undefined;
  }
  return undefined;
}

async function captureWindowsScreen(absPath: string): Promise<void> {
  const escaped = absPath.replace(/'/g, "''");
  const ps = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$bmp.Save('${escaped}', [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose()
$bmp.Dispose()
`;
  await runPowerShell(ps);
}

async function injectWindowsClick(x: number, y: number, button: 'left' | 'right' | 'middle', doubleClick?: boolean): Promise<void> {
  const downFlag = button === 'right' ? '0x0008' : button === 'middle' ? '0x0020' : '0x0002';
  const upFlag = button === 'right' ? '0x0010' : button === 'middle' ? '0x0040' : '0x0004';
  const clicks = doubleClick ? 2 : 1;
  const ps = `
Add-Type @"
using System.Runtime.InteropServices;
public static class MmgInput {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, uint dx, uint dy, int dwData, int dwExtraInfo);
}
"@
[void][MmgInput]::SetCursorPos(${Math.round(x)}, ${Math.round(y)})
for ($i = 0; $i -lt ${clicks}; $i++) {
  [MmgInput]::mouse_event(${downFlag}, 0, 0, 0, 0)
  [MmgInput]::mouse_event(${upFlag}, 0, 0, 0, 0)
  Start-Sleep -Milliseconds 40
}
`;
  await runPowerShell(ps);
}

async function injectWindowsScroll(deltaY: number, x?: number, y?: number): Promise<void> {
  const wheelDelta = Math.round(-deltaY);
  const moveCmd = x !== undefined && y !== undefined
    ? `[void][MmgScroll]::SetCursorPos(${Math.round(x)}, ${Math.round(y)})`
    : '';
  const ps = `
Add-Type @"
using System.Runtime.InteropServices;
public static class MmgScroll {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, uint dx, uint dy, int dwData, int dwExtraInfo);
}
"@
${moveCmd}
[MmgScroll]::mouse_event(0x0800, 0, 0, ${wheelDelta}, 0)
`;
  await runPowerShell(ps);
}

async function injectWindowsTextOrKey(text: string): Promise<void> {
  const escaped = text.replace(/'/g, "''");
  const ps = `
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.SendKeys]::SendWait('${escaped}')
`;
  await runPowerShell(ps);
}

export const computerUseService = {
  async startSession(input: {
    backend: ComputerUseBackend;
    employeeId?: string;
    employeeName?: string;
    taskId?: string;
    reason?: string;
    headless?: boolean;
    initialUrl?: string;
    policy?: Partial<ComputerUsePolicy>;
  }): Promise<{ ok: true; session: ComputerUseSessionSummary } | { ok: false; message: string }> {
    // Enforce mandatory HITL approval for ALL Computer Use sessions (browser_playwright and native_desktop).
    // No browser launches and no desktop input happens until a human explicitly calls approveSession().
    const policy = defaultComputerUsePolicy(input.backend, {
      ...input.policy,
      approvedByHuman: false,
      allowReadOnlyWithoutApproval: false,
    });
    const id = makeSessionId();
    const now = new Date().toISOString();

    const summary: ComputerUseSessionSummary = {
      id,
      backend: input.backend,
      employeeId: input.employeeId,
      employeeName: input.employeeName,
      taskId: input.taskId,
      reason: input.reason,
      initialUrl: input.initialUrl,
      headless: input.headless !== false,
      status: 'pending_approval',
      policy,
      startedAt: now,
      stepCount: 0,
      screenshots: [],
      consoleErrors: [],
    };

    const live: LiveSession = {
      summary,
      startedAtMs: Date.now(),
      emergencyStopped: false,
    };

    sessions.set(id, live);
    return { ok: true, session: { ...summary } };
  },

  async requestSession(input: {
    backend: ComputerUseBackend;
    employeeId?: string;
    employeeName?: string;
    taskId?: string;
    reason?: string;
    headless?: boolean;
    initialUrl?: string;
    policy?: Partial<ComputerUsePolicy>;
  }): Promise<{ ok: true; session: ComputerUseSessionSummary } | { ok: false; message: string }> {
    return this.startSession(input);
  },

  async approveSession(sessionId: string): Promise<{ ok: true; session: ComputerUseSessionSummary } | { ok: false; message: string }> {
    const live = sessions.get(sessionId);
    if (!live) return { ok: false, message: `Unknown Computer Use session ${sessionId}.` };
    if (live.emergencyStopped) return { ok: false, message: 'Session was halted by emergency stop.' };
    if (live.summary.status !== 'pending_approval') {
      return { ok: true, session: { ...live.summary } };
    }

    live.summary.policy = { ...live.summary.policy, approvedByHuman: true };
    live.summary.approvedAt = new Date().toISOString();
    live.startedAtMs = Date.now();
    live.summary.status = 'running';

    if (live.summary.backend === 'browser_playwright' && !live.browser) {
      try {
        const chromium = await loadPlaywrightChromium();
        const browser = await chromium.launch({ headless: live.summary.headless !== false });
        const context = await browser.newContext({ viewport: { width: 1366, height: 840 } });
        const page = await context.newPage();
        page.on('console', (msg: unknown) => {
          const typed = msg as { type?: () => string; text?: () => string };
          if (typed.type?.() === 'error') {
            live.summary.consoleErrors.push(String(typed.text?.() ?? 'console.error').slice(0, 400));
          }
        });
        page.on('pageerror', (err: unknown) => {
          live.summary.consoleErrors.push(String(err instanceof Error ? err.message : err).slice(0, 400));
        });
        live.browser = browser;
        live.context = context;
        live.page = page;

        if (live.summary.initialUrl) {
          const nav = await this.executeAction(sessionId, { kind: 'navigate', url: live.summary.initialUrl });
          if (!nav.ok) {
            await this.closeSession(sessionId, nav.message);
            live.summary.status = 'failed';
            return { ok: false, message: nav.message ?? 'Initial navigation failed.' };
          }
        }
      } catch (error) {
        live.summary.status = 'failed';
        live.summary.stopReason = error instanceof Error ? error.message : 'Failed to start Playwright browser session.';
        return {
          ok: false,
          message: live.summary.stopReason,
        };
      }
    }

    return { ok: true, session: { ...live.summary } };
  },

  async rejectSession(sessionId: string, reason?: string): Promise<{ ok: true; session: ComputerUseSessionSummary } | { ok: false; message: string }> {
    const live = sessions.get(sessionId);
    if (!live) return { ok: false, message: `Unknown Computer Use session ${sessionId}.` };
    if (live.summary.status === 'pending_approval') {
      live.summary.status = 'rejected';
      live.summary.endedAt = new Date().toISOString();
      live.summary.stopReason = reason?.trim() || 'Rejected by human reviewer';
    }
    return { ok: true, session: { ...live.summary } };
  },

  async performAction(sessionId: string, action: ComputerUseAction): Promise<ComputerUseActionResult> {
    return this.executeAction(sessionId, action);
  },

  async executeAction(sessionId: string, action: ComputerUseAction): Promise<ComputerUseActionResult> {
    const started = Date.now();
    const live = sessions.get(sessionId);
    if (!live) {
      return { ok: false, code: 'NOT_FOUND', message: `Unknown Computer Use session ${sessionId}.`, durationMs: 0 };
    }

    const inactiveResult = (): ComputerUseActionResult | undefined => {
      if (live.summary.status === 'running' && !live.emergencyStopped) return undefined;
      return {
        ok: false,
        code: live.summary.status === 'pending_approval' ? 'HITL_APPROVAL_REQUIRED' : 'SESSION_STOPPED',
        message: live.summary.status === 'pending_approval'
          ? 'Computer Use requires human approval before any action.'
          : 'Computer Use session is no longer running.',
        durationMs: Date.now() - started,
      };
    };
    const inactive = inactiveResult();
    if (inactive) return inactive;

    const activeWindowBounds = live.summary.backend === 'native_desktop'
      ? await getWindowsForegroundBounds()
      : undefined;

    const stoppedWhileChecking = inactiveResult();
    if (stoppedWhileChecking) return stoppedWhileChecking;

    const gate = validateComputerUseAction({
      policy: live.summary.policy,
      action,
      stepCount: live.summary.stepCount,
      elapsedMs: Date.now() - live.startedAtMs,
      emergencyStopped: live.emergencyStopped,
      activeWindowBounds,
    });

    if (!gate.ok) {
      return {
        ok: false,
        code: gate.code,
        message: gate.reason,
        windowBounds: activeWindowBounds,
        durationMs: Date.now() - started,
      };
    }

    live.summary.stepCount += 1;
    live.summary.lastAction = action.kind;

    try {
      if (action.kind === 'wait') {
        await new Promise((resolve) => setTimeout(resolve, action.ms));
        return { ok: true, durationMs: Date.now() - started };
      }

      if (live.summary.backend === 'browser_playwright') {
        const page = live.page;
        if (!page) {
          return { ok: false, code: 'NO_PAGE', message: 'Playwright page is not active.', durationMs: Date.now() - started };
        }
        if (action.kind === 'navigate') {
          await page.goto(action.url, { waitUntil: 'domcontentloaded', timeout: 20_000 });
          return { ok: true, url: page.url(), consoleErrors: [...live.summary.consoleErrors], durationMs: Date.now() - started };
        }
        if (action.kind === 'click') {
          if (action.selector) {
            if (action.doubleClick) await page.dblclick(action.selector, { button: action.button ?? 'left', timeout: 10_000 });
            else await page.click(action.selector, { button: action.button ?? 'left', timeout: 10_000 });
          } else if (action.x !== undefined && action.y !== undefined) {
            if (action.doubleClick) await page.mouse.dblclick(action.x, action.y, { button: action.button ?? 'left' });
            else await page.mouse.click(action.x, action.y, { button: action.button ?? 'left' });
          } else {
            return { ok: false, code: 'INVALID_ACTION', message: 'click requires selector or (x, y).', durationMs: Date.now() - started };
          }
          return { ok: true, url: page.url(), consoleErrors: [...live.summary.consoleErrors], durationMs: Date.now() - started };
        }
        if (action.kind === 'type') {
          if (action.selector) {
            await page.fill(action.selector, action.text, { timeout: 10_000 });
          } else {
            await page.keyboard.type(action.text);
          }
          return { ok: true, url: page.url(), durationMs: Date.now() - started };
        }
        if (action.kind === 'press_key') {
          await page.keyboard.press(action.key);
          return { ok: true, url: page.url(), durationMs: Date.now() - started };
        }
        if (action.kind === 'scroll') {
          if (action.x !== undefined && action.y !== undefined) await page.mouse.move(action.x, action.y);
          await page.mouse.wheel(action.deltaX ?? 0, action.deltaY);
          return { ok: true, url: page.url(), durationMs: Date.now() - started };
        }
        if (action.kind === 'screenshot') {
          const out = screenshotOutputPath(sessionId, live.summary.stepCount, action.label);
          await page.screenshot({ path: out.abs, fullPage: false });
          live.summary.screenshots.push(out.rel);
          return {
            ok: true,
            screenshotRelativePath: out.rel,
            url: page.url(),
            consoleErrors: [...live.summary.consoleErrors],
            durationMs: Date.now() - started,
          };
        }
        if (action.kind === 'snapshot_dom') {
          const domSnapshot = await page.evaluate(() => {
            const items: string[] = [];
            const nodes = document.querySelectorAll('h1,h2,h3,button,a,input,select,textarea,[role="tab"],[role="button"],[data-testid]');
            let count = 0;
            for (const el of Array.from(nodes)) {
              if (count >= 120) break;
              const tag = el.tagName.toLowerCase();
              const testId = el.getAttribute('data-testid');
              const label = (el.getAttribute('aria-label') || el.textContent || (el as HTMLInputElement).placeholder || '').trim().slice(0, 80);
              if (!label && !testId) continue;
              items.push(`<${tag}${testId ? ` data-testid="${testId}"` : ''}> ${label}`);
              count += 1;
            }
            return items.join('\n');
          });
          return {
            ok: true,
            domSnapshot,
            url: page.url(),
            consoleErrors: [...live.summary.consoleErrors],
            durationMs: Date.now() - started,
          };
        }
      } else {
        // Native Windows desktop backend (already HITL & window-bounds validated above).
        if (action.kind === 'screenshot') {
          const out = screenshotOutputPath(sessionId, live.summary.stepCount, action.label);
          await captureWindowsScreen(out.abs);
          live.summary.screenshots.push(out.rel);
          return {
            ok: true,
            screenshotRelativePath: out.rel,
            windowBounds: activeWindowBounds,
            durationMs: Date.now() - started,
          };
        }
        if (action.kind === 'click') {
          if (action.x === undefined || action.y === undefined) {
            return { ok: false, code: 'INVALID_ACTION', message: 'Native desktop click requires (x, y) coordinates.', durationMs: Date.now() - started };
          }
          await injectWindowsClick(action.x, action.y, action.button ?? 'left', action.doubleClick);
          return { ok: true, windowBounds: activeWindowBounds, durationMs: Date.now() - started };
        }
        if (action.kind === 'scroll') {
          await injectWindowsScroll(action.deltaY, action.x, action.y);
          return { ok: true, windowBounds: activeWindowBounds, durationMs: Date.now() - started };
        }
        if (action.kind === 'type') {
          await injectWindowsTextOrKey(action.text);
          return { ok: true, windowBounds: activeWindowBounds, durationMs: Date.now() - started };
        }
        if (action.kind === 'press_key') {
          await injectWindowsTextOrKey(action.key);
          return { ok: true, windowBounds: activeWindowBounds, durationMs: Date.now() - started };
        }
        return { ok: false, code: 'INVALID_ACTION', message: `Action "${action.kind}" is not supported on native_desktop.`, durationMs: Date.now() - started };
      }

      return { ok: false, code: 'INVALID_ACTION', message: 'Unsupported action.', durationMs: Date.now() - started };
    } catch (error) {
      return {
        ok: false,
        code: 'EXECUTION_ERROR',
        message: error instanceof Error ? error.message : String(error),
        durationMs: Date.now() - started,
      };
    }
  },

  async closeSession(sessionId: string, stopReason?: string): Promise<void> {
    const live = sessions.get(sessionId);
    if (!live) return;
    live.summary.endedAt = new Date().toISOString();
    if (live.summary.status === 'running' || live.summary.status === 'pending_approval') {
      live.summary.status = live.emergencyStopped ? 'stopped_emergency' : 'completed';
    }
    if (stopReason) live.summary.stopReason = stopReason;
    try {
      await live.context?.close();
      await live.browser?.close();
    } catch {
      // Ignore cleanup errors.
    }
    live.context = undefined;
    live.browser = undefined;
    live.page = undefined;
  },

  async emergencyStop(sessionId?: string): Promise<{ stoppedCount: number }> {
    const targets = sessionId ? [sessions.get(sessionId)].filter((s): s is LiveSession => Boolean(s)) : [...sessions.values()];
    let stoppedCount = 0;
    for (const live of targets) {
      if (live.summary.status === 'running' || live.summary.status === 'pending_approval') {
        live.emergencyStopped = true;
        live.summary.status = 'stopped_emergency';
        live.summary.stopReason = 'Emergency stop triggered';
        await this.closeSession(live.summary.id, 'Emergency stop triggered');
        stoppedCount += 1;
      }
    }
    return { stoppedCount };
  },

  getSession(sessionId: string): ComputerUseSessionSummary | undefined {
    const live = sessions.get(sessionId);
    return live ? { ...live.summary } : undefined;
  },

  listSessions(): ComputerUseSessionSummary[] {
    return [...sessions.values()].map((live) => ({ ...live.summary }));
  },
};
