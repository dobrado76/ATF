# Registers a current-user logon task that starts the BCC keep-alive supervisor.
# Run from an elevated or normal PowerShell in the repo (no admin required for current-user tasks):
#   powershell -ExecutionPolicy Bypass -File scripts/register-supervisor-autostart.ps1
#
# Unregister:
#   powershell -ExecutionPolicy Bypass -File scripts/register-supervisor-autostart.ps1 -Unregister

param(
  [switch]$Unregister
)

$ErrorActionPreference = 'Stop'
$taskName = 'MMG-BCC-Supervisor'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$npmCmd = (Get-Command npm.cmd -ErrorAction SilentlyContinue)?.Source
if (-not $npmCmd) { $npmCmd = (Get-Command npm -ErrorAction Stop).Source }

if ($Unregister) {
  Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue
  Write-Host "Removed scheduled task '$taskName'."
  exit 0
}

$action = New-ScheduledTaskAction `
  -Execute $npmCmd `
  -Argument 'run supervisor' `
  -WorkingDirectory $repoRoot

$trigger = New-ScheduledTaskTrigger -AtLogOn
$settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -StartWhenAvailable `
  -RestartCount 3 `
  -RestartInterval (New-TimeSpan -Minutes 1) `
  -ExecutionTimeLimit ([TimeSpan]::Zero)

$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited

Register-ScheduledTask `
  -TaskName $taskName `
  -Action $action `
  -Trigger $trigger `
  -Settings $settings `
  -Principal $principal `
  -Force | Out-Null

Write-Host "Registered '$taskName' to run 'npm run supervisor' at logon from:"
Write-Host "  $repoRoot"
Write-Host "Also: keep the PC awake (no sleep), leave Tailscale up, and do not close that supervisor terminal unless you mean to stop home BCC."
