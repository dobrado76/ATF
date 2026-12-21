import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import type { UiaRecordedEvent } from '@mmg/domain/testing';

/**
 * Live Windows recorder. A helper PowerShell process installs low-level mouse + keyboard hooks,
 * resolves each left click to a UI Automation control and streams JSON lines back. Typed text is
 * grouped into one step per control; special keys become SendKeys tokens such as {ENTER}.
 */

const RECORDER_SCRIPT = String.raw`
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName WindowsBase
Add-Type -TypeDefinition @"
using System;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
public static class Rec {
  delegate IntPtr Proc(int n, IntPtr w, IntPtr l);
  [StructLayout(LayoutKind.Sequential)] struct MSLL { public int x; public int y; public uint data; public uint flags; public uint time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] struct KBLL { public uint vk; public uint scan; public uint flags; public uint time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr h; public uint m; public IntPtr w; public IntPtr l; public uint t; public int x; public int y; }
  [DllImport("user32.dll")] static extern IntPtr SetWindowsHookEx(int id, Proc p, IntPtr mod, uint tid);
  [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr h, int n, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern int GetMessage(out MSG m, IntPtr h, uint a, uint b);
  [DllImport("user32.dll")] static extern short GetKeyState(int vk);
  [DllImport("user32.dll")] static extern int ToUnicode(uint vk, uint scan, byte[] state, StringBuilder buf, int cch, uint flags);
  [DllImport("kernel32.dll")] static extern IntPtr GetModuleHandle(string name);
  public static ConcurrentQueue<string> Q = new ConcurrentQueue<string>();
  static Proc mp; static Proc kp;
  public static void Start() {
    Thread t = new Thread(Loop); t.IsBackground = true; t.Start();
  }
  static void Loop() {
    mp = MouseProc; kp = KeyProc;
    IntPtr h = GetModuleHandle(Process.GetCurrentProcess().MainModule.ModuleName);
    SetWindowsHookEx(14, mp, h, 0);
    SetWindowsHookEx(13, kp, h, 0);
    MSG m;
    while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) { }
  }
  static IntPtr MouseProc(int n, IntPtr w, IntPtr l) {
    if (n >= 0 && (int)w == 0x0201) {
      MSLL s = (MSLL)Marshal.PtrToStructure(l, typeof(MSLL));
      Q.Enqueue("M|" + s.x + "|" + s.y);
    }
    return CallNextHookEx(IntPtr.Zero, n, w, l);
  }
  static string Special(uint vk) {
    switch (vk) {
      case 0x0D: return "{ENTER}"; case 0x09: return "{TAB}"; case 0x1B: return "{ESC}";
      case 0x08: return "{BACKSPACE}"; case 0x2E: return "{DELETE}";
      case 0x25: return "{LEFT}"; case 0x26: return "{UP}"; case 0x27: return "{RIGHT}"; case 0x28: return "{DOWN}";
      case 0x24: return "{HOME}"; case 0x23: return "{END}"; case 0x21: return "{PGUP}"; case 0x22: return "{PGDN}";
    }
    if (vk >= 0x70 && vk <= 0x7B) return "{F" + (vk - 0x6F) + "}";
    return null;
  }
  static IntPtr KeyProc(int n, IntPtr w, IntPtr l) {
    if (n >= 0 && ((int)w == 0x100 || (int)w == 0x104)) {
      KBLL k = (KBLL)Marshal.PtrToStructure(l, typeof(KBLL));
      uint vk = k.vk;
      bool isMod = vk == 0x10 || vk == 0x11 || vk == 0x12 || (vk >= 0xA0 && vk <= 0xA5) || vk == 0x5B || vk == 0x5C || vk == 0x14;
      if (!isMod) {
        bool ctrl = (GetKeyState(0x11) & 0x8000) != 0;
        bool alt = (GetKeyState(0x12) & 0x8000) != 0;
        bool shift = (GetKeyState(0x10) & 0x8000) != 0;
        string sp = Special(vk);
        string prefix = (ctrl ? "^" : "") + (alt ? "%" : "") + ((shift && sp != null) ? "+" : "");
        if (sp != null) {
          Q.Enqueue("S|" + prefix + sp);
        } else {
          byte[] st = new byte[256];
          if (shift) st[0x10] = 0x80;
          if ((GetKeyState(0x14) & 1) != 0) st[0x14] = 1;
          StringBuilder sb = new StringBuilder(8);
          int r = ToUnicode(vk, k.scan, st, sb, 8, 0);
          if (r > 0) {
            string c = sb.ToString(0, 1);
            if (ctrl || alt) {
              Q.Enqueue("S|" + prefix + c.ToLowerInvariant());
            } else if ("+^%~(){}[]".IndexOf(c) >= 0) {
              Q.Enqueue("T|{" + c + "}");
            } else {
              Q.Enqueue("T|" + c);
            }
          }
        }
      }
    }
    return CallNextHookEx(IntPtr.Zero, n, w, l);
  }
}
"@
[Rec]::Start()
$root = [System.Windows.Automation.AutomationElement]::RootElement
$walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
function Emit($obj) { [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress)); [Console]::Out.Flush() }
Emit @{ type = 'ready' }
while ($true) {
  $item = $null
  if (-not [Rec]::Q.TryDequeue([ref]$item)) { Start-Sleep -Milliseconds 25; continue }
  $kind = $item.Substring(0, 1)
  if ($kind -eq 'T') { Emit @{ type = 'text'; keys = $item.Substring(2) }; continue }
  if ($kind -eq 'S') { Emit @{ type = 'special'; keys = $item.Substring(2) }; continue }
  try {
    $parts = $item.Split('|')
    $pt = New-Object System.Windows.Point ([double]$parts[1]), ([double]$parts[2])
    $el = [System.Windows.Automation.AutomationElement]::FromPoint($pt)
    if ($el -eq $null) { continue }
    $hops = 0
    while ($hops -lt 2) {
      $ctn = ($el.Current.ControlType.ProgrammaticName -replace '^ControlType\.', '')
      if ($ctn -ne 'Text' -and $ctn -ne 'Image') { break }
      $par = $walker.GetParent($el)
      if ($par -eq $null -or $par -eq $root) { break }
      $el = $par
      $hops++
    }
    $c = $el.Current
    $ct = ($c.ControlType.ProgrammaticName -replace '^ControlType\.', '')
    $name = if ($c.Name) { $c.Name.Trim() } else { '' }
    $aid = if ($c.AutomationId) { $c.AutomationId.Trim() } else { '' }
    $top = $el
    while ($true) {
      $p = $walker.GetParent($top)
      if ($p -eq $null -or $p -eq $root) { break }
      $top = $p
    }
    $sel = if ($aid -ne '') { "AutomationId=$aid" } else { "ControlType=$ct,Name=$name" }
    Emit @{
      type = 'click'
      windowTitle = $top.Current.Name
      name = $name
      automationId = $aid
      controlType = $ct
      className = if ($c.ClassName) { $c.ClassName } else { '' }
      isEnabled = [bool]$c.IsEnabled
      uiaSelector = $sel
    }
  } catch { }
}
`;

type RecorderSession = {
  child: ChildProcess;
  scriptPath: string;
  events: UiaRecordedEvent[];
  textBuffer: string;
  last?: UiaRecordedEvent;
  onEvent: (event: UiaRecordedEvent) => void;
};

let session: RecorderSession | undefined;

const OWN_WINDOW_MARKER = 'Automated Testing Framework';

function push(s: RecorderSession, event: UiaRecordedEvent): void {
  if (event.windowTitle.includes(OWN_WINDOW_MARKER)) return;
  s.events.push(event);
  s.onEvent(event);
}

function flushText(s: RecorderSession): void {
  if (!s.textBuffer) return;
  const text = s.textBuffer;
  s.textBuffer = '';
  const target = s.last;
  push(s, {
    at: new Date().toISOString(),
    kind: 'send_keys',
    windowTitle: target?.windowTitle ?? '',
    name: target?.name ?? '',
    automationId: target?.automationId ?? '',
    controlType: target?.controlType ?? '',
    uiaSelector: target?.uiaSelector ?? '',
    value: text,
  });
}

function handleLine(s: RecorderSession, line: string): void {
  let msg: Record<string, unknown>;
  try {
    msg = JSON.parse(line) as Record<string, unknown>;
  } catch {
    return;
  }
  const type = msg.type;
  if (type === 'text') {
    s.textBuffer += String(msg.keys ?? '');
    return;
  }
  if (type === 'special') {
    flushText(s);
    const target = s.last;
    push(s, {
      at: new Date().toISOString(),
      kind: 'send_keys',
      windowTitle: target?.windowTitle ?? '',
      name: target?.name ?? '',
      automationId: target?.automationId ?? '',
      controlType: target?.controlType ?? '',
      uiaSelector: target?.uiaSelector ?? '',
      value: String(msg.keys ?? ''),
    });
    return;
  }
  if (type === 'click') {
    flushText(s);
    const windowTitle = String(msg.windowTitle ?? '');
    if (windowTitle.includes(OWN_WINDOW_MARKER)) return;
    const event: UiaRecordedEvent = {
      at: new Date().toISOString(),
      kind: 'invoke',
      windowTitle,
      name: String(msg.name ?? ''),
      automationId: String(msg.automationId ?? ''),
      controlType: String(msg.controlType ?? ''),
      className: String(msg.className ?? ''),
      isEnabled: msg.isEnabled === true,
      uiaSelector: String(msg.uiaSelector ?? ''),
    };
    s.last = event;
    push(s, event);
  }
}

export function startUiaRecorder(onEvent: (event: UiaRecordedEvent) => void): Promise<{ ok: boolean; message: string }> {
  if (process.platform !== 'win32') {
    return Promise.resolve({ ok: false, message: 'Recording is supported on Windows only.' });
  }
  if (session) return Promise.resolve({ ok: false, message: 'A recording is already running.' });
  const scriptPath = path.join(os.tmpdir(), `atf-uia-recorder-${process.pid}.ps1`);
  fs.writeFileSync(scriptPath, RECORDER_SCRIPT, 'utf8');
  const child = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
    { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  const s: RecorderSession = { child, scriptPath, events: [], textBuffer: '', onEvent };
  session = s;
  return new Promise((resolve) => {
    let settled = false;
    let stderr = '';
    const finish = (result: { ok: boolean; message: string }) => {
      if (settled) return;
      settled = true;
      if (!result.ok) cleanup(s);
      resolve(result);
    };
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    readline.createInterface({ input: child.stdout! }).on('line', (line) => {
      if (line.includes('"type":"ready"')) {
        finish({ ok: true, message: 'Recording. Use the target application; click Stop when finished.' });
        return;
      }
      handleLine(s, line);
    });
    child.once('error', (err) => finish({ ok: false, message: `Could not start recorder: ${err.message}` }));
    child.once('exit', () => finish({ ok: false, message: stderr.trim() || 'Recorder exited unexpectedly.' }));
    setTimeout(() => finish({ ok: false, message: 'Recorder did not start within 15s.' }), 15_000);
  });
}

function cleanup(s: RecorderSession): void {
  if (s.child.pid && s.child.exitCode === null) {
    try {
      s.child.kill();
    } catch {
      /* already gone */
    }
  }
  try {
    fs.unlinkSync(s.scriptPath);
  } catch {
    /* ignore */
  }
  if (session === s) session = undefined;
}

export function stopUiaRecorder(): { ok: boolean; events: UiaRecordedEvent[]; message: string } {
  const s = session;
  if (!s) return { ok: false, events: [], message: 'No recording is running.' };
  flushText(s);
  const events = [...s.events];
  cleanup(s);
  return { ok: true, events, message: `Captured ${events.length} step(s).` };
}

export function isUiaRecording(): boolean {
  return session !== undefined;
}
