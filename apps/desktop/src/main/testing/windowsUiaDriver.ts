import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export type UiaControlInfo = {
  name: string;
  automationId: string;
  controlType: string;
  className: string;
  isEnabled: boolean;
  bounds: { x: number; y: number; width: number; height: number };
  uiaSelector: string;
};

export type UiaWindowSnapshot = {
  ok: true;
  windowTitle: string;
  controls: UiaControlInfo[];
} | {
  ok: false;
  message: string;
};

function escapePsSingle(value: string): string {
  return value.replace(/'/g, "''");
}

/**
 * Inspect Windows UI Automation (UIA) controls for a window matching `windowTitlePattern`
 * (or the foreground window when omitted). Read-only element spy — sends no input.
 */
export async function inspectWindowsUia(input?: {
  windowTitlePattern?: string;
  maxElements?: number;
}): Promise<UiaWindowSnapshot> {
  if (process.platform !== 'win32') {
    return { ok: false, message: 'Windows UI Automation (UIA) inspection is supported on Windows only.' };
  }
  const pattern = escapePsSingle(input?.windowTitlePattern?.trim() ?? '');
  const limit = Math.max(5, Math.min(120, input?.maxElements ?? 50));

  const ps = `
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$root = [System.Windows.Automation.AutomationElement]::RootElement
$target = $null
$pattern = '${pattern}'
if ($pattern -ne '') {
  $wins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)
  foreach ($w in $wins) {
    if ($w.Current.Name -and $w.Current.Name -imatch $pattern) {
      $target = $w
      break
    }
  }
} else {
  $target = [System.Windows.Automation.AutomationElement]::FocusedElement
  while ($target -ne $null -and $target.Current.ControlType -ne [System.Windows.Automation.ControlType]::Window) {
    $parent = [System.Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($target)
    if ($parent -eq $null -or $parent -eq $root) { break }
    $target = $parent
  }
}
if ($target -eq $null) {
  @{ ok = $false; message = 'No matching Windows UIA window found.' } | ConvertTo-Json -Compress
  exit 0
}
$all = $target.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
$list = New-Object System.Collections.Generic.List[object]
foreach ($el in $all) {
  if ($list.Count -ge ${limit}) { break }
  $c = $el.Current
  $ct = ($c.ControlType.ProgrammaticName -replace '^ControlType\\.', '')
  $name = if ($c.Name) { $c.Name.Trim() } else { '' }
  $aid = if ($c.AutomationId) { $c.AutomationId.Trim() } else { '' }
  if ($name -eq '' -and $aid -eq '') { continue }
  $rect = $c.BoundingRectangle
  $bx = if ([double]::IsInfinity($rect.X) -or [double]::IsNaN($rect.X)) { 0 } else { [int]$rect.X }
  $by = if ([double]::IsInfinity($rect.Y) -or [double]::IsNaN($rect.Y)) { 0 } else { [int]$rect.Y }
  $bw = if ([double]::IsInfinity($rect.Width) -or [double]::IsNaN($rect.Width)) { 0 } else { [int]$rect.Width }
  $bh = if ([double]::IsInfinity($rect.Height) -or [double]::IsNaN($rect.Height)) { 0 } else { [int]$rect.Height }
  $sel = if ($aid -ne '') { "AutomationId=$aid" } else { "ControlType=$ct,Name=$name" }
  $list.Add(@{
    name = $name
    automationId = $aid
    controlType = $ct
    className = if ($c.ClassName) { $c.ClassName } else { '' }
    isEnabled = [bool]$c.IsEnabled
    bounds = @{ x = $bx; y = $by; width = $bw; height = $bh }
    uiaSelector = $sel
  })
}
@{ ok = $true; windowTitle = $target.Current.Name; controls = $list } | ConvertTo-Json -Depth 5 -Compress
`;

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps],
      { timeout: 20_000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
    );
    const parsed = JSON.parse(stdout.trim()) as UiaWindowSnapshot;
    return parsed;
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

export type UiaActionKind =
  | 'invoke'
  | 'set_value'
  | 'select_item'
  | 'send_keys'
  | 'wait_control'
  | 'menu'
  | 'context_menu'
  | 'tree_select'
  | 'grid_select'
  | 'file_picker';

export type UiaActionResult = {
  ok: boolean;
  message: string;
  matchedControl?: string;
};

/**
 * Deterministic model-free Windows UIA action replay via PowerShell + .NET UIAutomationClient.
 * Supports `AutomationId=<id>` or `ControlType=<type>,Name=<name>` selectors.
 */
export async function executeWindowsUiaAction(input: {
  windowTitlePattern?: string;
  locator: string;
  action: UiaActionKind;
  value?: string;
  timeoutMs?: number;
}): Promise<UiaActionResult> {
  if (process.platform !== 'win32') {
    return { ok: false, message: 'Windows UIA actions are supported on Windows only.' };
  }
  const winPat = escapePsSingle(input.windowTitlePattern?.trim() ?? '');
  const loc = escapePsSingle(input.locator.trim());
  const act = escapePsSingle(input.action);
  const val = escapePsSingle(input.value ?? '');
  const timeoutSec = Math.max(1, Math.min(60, Math.ceil((input.timeoutMs ?? 10_000) / 1000)));

  const ps = `
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Windows.Forms
$root = [System.Windows.Automation.AutomationElement]::RootElement
$winPat = '${winPat}'
$loc = '${loc}'
$act = '${act}'
$val = '${val}'
$deadline = (Get-Date).AddSeconds(${timeoutSec})

if ($act -eq 'file_picker') {
  $dlg = $null
  $dlgWins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)
  foreach ($w in $dlgWins) {
    if ($w.Current.ClassName -eq '#32770') { $dlg = $w; break }
  }
  if ($dlg -eq $null) {
    @{ ok = $false; message = 'Standard file dialog (#32770) was not found.' } | ConvertTo-Json -Compress
    exit 0
  }
  $editCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)
  $edit = $dlg.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $editCond)
  if ($edit -eq $null) {
    @{ ok = $false; message = 'Standard file dialog has no file-name field.' } | ConvertTo-Json -Compress
    exit 0
  }
  $vpat = $null
  if (-not $edit.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$vpat)) {
    @{ ok = $false; message = 'File-name field does not accept a value.' } | ConvertTo-Json -Compress
    exit 0
  }
  $vpat.SetValue($val)
  $open = $null
  foreach ($label in @('Open', '&Open', 'OK')) {
    $btnCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, $label)
    $open = $dlg.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $btnCond)
    if ($open -ne $null) { break }
  }
  if ($open -eq $null) {
    @{ ok = $false; message = 'Standard file dialog has no Open button.' } | ConvertTo-Json -Compress
    exit 0
  }
  $ipat = $null
  if ($open.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$ipat)) { $ipat.Invoke() }
  else { $open.SetFocus(); [System.Windows.Forms.SendKeys]::SendWait('{ENTER}') }
  @{ ok = $true; message = 'Set the file name and invoked Open on the standard file dialog.'; matchedControl = '#32770' } | ConvertTo-Json -Compress
  exit 0
}

function Find-TargetWindow {
  if ($winPat -ne '') {
    $wins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)
    foreach ($w in $wins) {
      if ($w.Current.Name -and $w.Current.Name -imatch $winPat) { return $w }
    }
    return $null
  }
  $el = [System.Windows.Automation.AutomationElement]::FocusedElement
  while ($el -ne $null -and $el.Current.ControlType -ne [System.Windows.Automation.ControlType]::Window) {
    $p = [System.Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($el)
    if ($p -eq $null -or $p -eq $root) { break }
    $el = $p
  }
  return $el
}

function Find-Control($win) {
  if ($loc -match '^AutomationId=(.+)$') {
    $aid = $Matches[1].Trim()
    $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::AutomationIdProperty, $aid)
    return $win.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
  }
  if ($loc -match 'Name=(.+)$') {
    $nm = $Matches[1].Trim()
    $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, $nm)
    return $win.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
  }
  $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, $loc)
  return $win.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
}

$ctrl = $null
while ((Get-Date) -lt $deadline) {
  $win = Find-TargetWindow
  if ($win -ne $null) {
    $ctrl = Find-Control $win
    if ($ctrl -ne $null) { break }
  }
  Start-Sleep -Milliseconds 200
}

if ($ctrl -eq $null) {
  @{ ok = $false; message = "Control not found for locator '$loc' within ${timeoutSec}s." } | ConvertTo-Json -Compress
  exit 0
}

try {
  if ($act -eq 'wait_control') {
    @{ ok = $true; message = 'Control located.'; matchedControl = $ctrl.Current.Name } | ConvertTo-Json -Compress
    exit 0
  }
  if ($act -eq 'invoke') {
    $pat = $null
    if ($ctrl.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$pat)) {
      $pat.Invoke()
    } else {
      $ctrl.SetFocus()
      [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
    }
  } elseif ($act -eq 'set_value') {
    $pat = $null
    if ($ctrl.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$pat)) {
      $pat.SetValue($val)
    } else {
      $ctrl.SetFocus()
      [System.Windows.Forms.SendKeys]::SendWait('^a')
      [System.Windows.Forms.SendKeys]::SendWait($val)
    }
  } elseif ($act -eq 'select_item') {
    $pat = $null
    if ($ctrl.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$pat)) {
      $pat.Select()
    } else {
      $ctrl.SetFocus()
      [System.Windows.Forms.SendKeys]::SendWait($val)
    }
  } elseif ($act -eq 'send_keys') {
    $ctrl.SetFocus()
    [System.Windows.Forms.SendKeys]::SendWait($val)
  } elseif ($act -eq 'menu') {
    $exp = $null
    if ($ctrl.TryGetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$exp)) {
      $exp.Expand()
      Start-Sleep -Milliseconds 250
    }
    $itemCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, $val)
    $item = $ctrl.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $itemCond)
    if ($item -eq $null) { $item = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $itemCond) }
    if ($item -eq $null) { throw "Menu item not found: $val" }
    $ipat = $null
    if ($item.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$ipat)) { $ipat.Invoke() }
    else { throw "Menu item cannot be invoked: $val" }
  } elseif ($act -eq 'context_menu') {
    Add-Type @"
using System.Runtime.InteropServices;
public static class AtfUiaMouse {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, uint dx, uint dy, int dwData, int dwExtraInfo);
}
"@
    $rect = $ctrl.Current.BoundingRectangle
    $cx = [int]($rect.X + ($rect.Width / 2))
    $cy = [int]($rect.Y + ($rect.Height / 2))
    [void][AtfUiaMouse]::SetCursorPos($cx, $cy)
    [AtfUiaMouse]::mouse_event(0x0008, 0, 0, 0, 0)
    [AtfUiaMouse]::mouse_event(0x0010, 0, 0, 0, 0)
    Start-Sleep -Milliseconds 300
    $itemCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, $val)
    $item = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $itemCond)
    if ($item -eq $null) { throw "Context menu item not found: $val" }
    $ipat = $null
    if ($item.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$ipat)) { $ipat.Invoke() }
    else { throw "Context menu item cannot be invoked: $val" }
  } elseif ($act -eq 'tree_select') {
    $exp = $null
    if ($ctrl.TryGetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$exp)) {
      $exp.Expand()
      Start-Sleep -Milliseconds 200
    }
    $itemCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, $val)
    $item = $ctrl.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $itemCond)
    if ($item -eq $null) { throw "Tree item not found: $val" }
    $spat = $null
    if ($item.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$spat)) { $spat.Select() }
    else { throw "Tree item cannot be selected: $val" }
  } elseif ($act -eq 'grid_select') {
    $all = $ctrl.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
    $item = $null
    foreach ($el in $all) {
      $nm = if ($el.Current.Name) { $el.Current.Name } else { '' }
      if ($val -ne '' -and ($nm -eq $val -or $nm.Contains($val))) { $item = $el; break }
    }
    if ($item -eq $null) { throw "Grid row not found: $val" }
    $spat = $null
    if ($item.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$spat)) { $spat.Select() }
    else { $item.SetFocus() }
  }
  @{ ok = $true; message = "Executed $act on '$($ctrl.Current.Name)'."; matchedControl = $ctrl.Current.Name } | ConvertTo-Json -Compress
} catch {
  @{ ok = $false; message = $_.Exception.Message } | ConvertTo-Json -Compress
}
`;

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps],
      { timeout: (timeoutSec + 10) * 1000, windowsHide: true, maxBuffer: 2 * 1024 * 1024 },
    );
    return JSON.parse(stdout.trim()) as UiaActionResult;
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

export type UnexpectedModalCheck = {
  blocked: boolean;
  handledExpected?: boolean;
  dialogTitle?: string;
  dialogText?: string;
};

/**
 * Unexpected Modal Dialog Watchdog (onUnexpectedWindow parity for MFC Assert / #32770 / Error modals).
 * Detects blocking modal dialogs owned by the target process, captures title & static text,
 * handles explicitly expected dialogs if configured, or reports `blocked: true` so the runner fails
 * cleanly with FailureCategory = 'modal_blocked'.
 */
export async function checkUnexpectedWindowsModal(input?: {
  processName?: string;
  expectedDialog?: { titlePattern: string; clickButton: string };
}): Promise<UnexpectedModalCheck> {
  if (process.platform !== 'win32') return { blocked: false };
  const procPat = escapePsSingle(input?.processName?.trim() ?? '');
  const expTitle = escapePsSingle(input?.expectedDialog?.titlePattern?.trim() ?? '');
  const expBtn = escapePsSingle(input?.expectedDialog?.clickButton?.trim() ?? '');

  const ps = `
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$root = [System.Windows.Automation.AutomationElement]::RootElement
$procPat = '${procPat}'
$expTitle = '${expTitle}'
$expBtn = '${expBtn}'

$wins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)
foreach ($w in $wins) {
  $cls = $w.Current.ClassName
  $title = $w.Current.Name
  $isModalClass = ($cls -eq '#32770') -or ($title -imatch 'Assert|Debug Assertion|Error|Warning|Exception')
  if (-not $isModalClass) { continue }
  if ($procPat -ne '') {
    try {
      $p = Get-Process -Id $w.Current.ProcessId -ErrorAction SilentlyContinue
      if ($p -eq $null -or ($p.ProcessName -notmatch $procPat)) { continue }
    } catch { continue }
  }
  $texts = @()
  $statics = $w.FindAll([System.Windows.Automation.TreeScope]::Descendants, (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Text)))
  foreach ($s in $statics) {
    if ($s.Current.Name) { $texts += $s.Current.Name.Trim() }
  }
  $body = ($texts -join ' | ')
  if ($expTitle -ne '' -and $title -imatch $expTitle -and $expBtn -ne '') {
    $btnCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, $expBtn)
    $btn = $w.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $btnCond)
    if ($btn -ne $null) {
      $pat = $null
      if ($btn.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$pat)) {
        $pat.Invoke()
        @{ blocked = $false; handledExpected = $true; dialogTitle = $title; dialogText = $body } | ConvertTo-Json -Compress
        exit 0
      }
    }
  }
  @{ blocked = $true; dialogTitle = $title; dialogText = $body } | ConvertTo-Json -Compress
  exit 0
}
@{ blocked = $false } | ConvertTo-Json -Compress
`;

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps],
      { timeout: 10_000, windowsHide: true, maxBuffer: 2 * 1024 * 1024 },
    );
    return JSON.parse(stdout.trim()) as UnexpectedModalCheck;
  } catch {
    return { blocked: false };
  }
}

export type UiaPropertySnapshot = {
  ok: boolean;
  message?: string;
  exists: boolean;
  name: string;
  automationId: string;
  isEnabled: boolean;
  isSelected?: boolean;
  value?: string;
  matchedControl?: string;
};

export async function readWindowsUiaProperties(input: {
  windowTitlePattern?: string;
  locator: string;
}): Promise<UiaPropertySnapshot> {
  if (process.platform !== 'win32') {
    return { ok: false, exists: false, name: '', automationId: '', isEnabled: false, message: 'Windows only.' };
  }
  const winPat = escapePsSingle(input.windowTitlePattern?.trim() ?? '');
  const loc = escapePsSingle(input.locator.trim());
  const ps = `
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$root = [System.Windows.Automation.AutomationElement]::RootElement
$winPat = '${winPat}'
$loc = '${loc}'
$win = $null
if ($winPat -ne '') {
  $wins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)
  foreach ($w in $wins) { if ($w.Current.Name -and $w.Current.Name -imatch $winPat) { $win = $w; break } }
} else {
  $win = [System.Windows.Automation.AutomationElement]::FocusedElement
  while ($win -ne $null -and $win.Current.ControlType -ne [System.Windows.Automation.ControlType]::Window) {
    $p = [System.Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($win)
    if ($p -eq $null -or $p -eq $root) { break }
    $win = $p
  }
}
if ($win -eq $null) { @{ ok = $false; exists = $false; name = ''; automationId = ''; isEnabled = $false; message = 'Window not found' } | ConvertTo-Json -Compress; exit 0 }
$ctrl = $null
if ($loc -match '^AutomationId=(.+)$') {
  $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::AutomationIdProperty, $Matches[1].Trim())
  $ctrl = $win.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
} elseif ($loc -match 'Name=(.+)$') {
  $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, $Matches[1].Trim())
  $ctrl = $win.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
} else {
  $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, $loc)
  $ctrl = $win.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
}
if ($ctrl -eq $null) { @{ ok = $true; exists = $false; name = ''; automationId = ''; isEnabled = $false; matchedControl = '' } | ConvertTo-Json -Compress; exit 0 }
$val = ''
$vpat = $null
if ($ctrl.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$vpat)) { $val = $vpat.Current.Value }
$sel = $false
$spat = $null
if ($ctrl.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$spat)) { $sel = [bool]$spat.Current.IsSelected }
@{
  ok = $true
  exists = $true
  name = $ctrl.Current.Name
  automationId = $ctrl.Current.AutomationId
  isEnabled = [bool]$ctrl.Current.IsEnabled
  isSelected = $sel
  value = $val
  matchedControl = $ctrl.Current.Name
} | ConvertTo-Json -Compress
`;
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps],
      { timeout: 15_000, windowsHide: true, maxBuffer: 1 * 1024 * 1024 },
    );
    return JSON.parse(stdout.trim()) as UiaPropertySnapshot;
  } catch (err) {
    return {
      ok: false,
      exists: false,
      name: '',
      automationId: '',
      isEnabled: false,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function sampleFocusedUiaControl(): Promise<UiaRecordSample | { ok: false; message: string }> {
  if (process.platform !== 'win32') {
    return { ok: false, message: 'Windows UIA recording is supported on Windows only.' };
  }
  const ps = `
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$el = [System.Windows.Automation.AutomationElement]::FocusedElement
if ($el -eq $null) { @{ ok = $false; message = 'No focused UIA element.' } | ConvertTo-Json -Compress; exit 0 }
$win = $el
$root = [System.Windows.Automation.AutomationElement]::RootElement
while ($win -ne $null -and $win.Current.ControlType -ne [System.Windows.Automation.ControlType]::Window) {
  $p = [System.Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($win)
  if ($p -eq $null -or $p -eq $root) { break }
  $win = $p
}
$c = $el.Current
$aid = if ($c.AutomationId) { $c.AutomationId.Trim() } else { '' }
$name = if ($c.Name) { $c.Name.Trim() } else { '' }
$ct = ($c.ControlType.ProgrammaticName -replace '^ControlType\\.', '')
$sel = if ($aid -ne '') { "AutomationId=$aid" } else { "ControlType=$ct,Name=$name" }
$val = ''
$vpat = $null
if ($el.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$vpat)) { $val = $vpat.Current.Value }
@{
  ok = $true
  windowTitle = if ($win -ne $null) { $win.Current.Name } else { '' }
  name = $name
  automationId = $aid
  controlType = $ct
  className = if ($c.ClassName) { $c.ClassName } else { '' }
  isEnabled = [bool]$c.IsEnabled
  uiaSelector = $sel
  value = $val
} | ConvertTo-Json -Compress
`;
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps],
      { timeout: 8_000, windowsHide: true, maxBuffer: 512 * 1024 },
    );
    return JSON.parse(stdout.trim()) as UiaRecordSample;
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

/** Left-click a projected viewport point. Used by NX viewport pick, not by Spy. */
export async function clickScreenPoint(x: number, y: number): Promise<{ ok: true } | { ok: false; message: string }> {
  if (process.platform !== 'win32') {
    return { ok: false, message: 'Viewport click is supported on Windows only.' };
  }
  const sx = Math.round(x);
  const sy = Math.round(y);
  if (!Number.isFinite(sx) || !Number.isFinite(sy)) {
    return { ok: false, message: 'Viewport click coordinates are not finite.' };
  }
  const ps = `
Add-Type @"
using System.Runtime.InteropServices;
public static class AtfPick {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, uint dx, uint dy, int dwData, int dwExtraInfo);
}
"@
[void][AtfPick]::SetCursorPos(${sx}, ${sy})
[AtfPick]::mouse_event(0x0002, 0, 0, 0, 0)
[AtfPick]::mouse_event(0x0004, 0, 0, 0, 0)
`;
  try {
    await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps],
      { timeout: 8_000, windowsHide: true },
    );
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

/** Drag between two projected viewport corners. */
export async function dragScreenPoints(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (process.platform !== 'win32') {
    return { ok: false, message: 'Window selection is supported on Windows only.' };
  }
  const ax = Math.round(x1);
  const ay = Math.round(y1);
  const bx = Math.round(x2);
  const by = Math.round(y2);
  const ps = `
Add-Type @"
using System.Runtime.InteropServices;
public static class AtfDrag {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, uint dx, uint dy, int dwData, int dwExtraInfo);
}
"@
[void][AtfDrag]::SetCursorPos(${ax}, ${ay})
[AtfDrag]::mouse_event(0x0002, 0, 0, 0, 0)
[void][AtfDrag]::SetCursorPos(${bx}, ${by})
[AtfDrag]::mouse_event(0x0001, 0, 0, 0, 0)
[AtfDrag]::mouse_event(0x0004, 0, 0, 0, 0)
`;
  try {
    await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps],
      { timeout: 8_000, windowsHide: true },
    );
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

/** PNG of the primary screen, used when a modal blocks a step or a plot baseline is requested. */
export async function capturePrimaryScreenPng(): Promise<{ ok: true; png: Buffer } | { ok: false; message: string }> {
  if (process.platform !== 'win32') {
    return { ok: false, message: 'Screen capture is supported on Windows only.' };
  }
  const os = await import('node:os');
  const fs = await import('node:fs');
  const path = await import('node:path');
  const file = path.join(os.tmpdir(), `atf-screen-${Date.now()}.png`);
  const ps = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$bmp.Save('${file.replace(/'/g, "''")}', [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose()
$bmp.Dispose()
`;
  try {
    await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps],
      { timeout: 15_000, windowsHide: true },
    );
    const png = fs.readFileSync(file);
    fs.rmSync(file, { force: true });
    return { ok: true, png };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

export type UiaRecordSample = {
  ok: true;
  windowTitle: string;
  name: string;
  automationId: string;
  controlType: string;
  className: string;
  isEnabled: boolean;
  uiaSelector: string;
  value: string;
};
