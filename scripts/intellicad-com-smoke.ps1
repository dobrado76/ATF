[CmdletBinding()]
param(
  [string] $Drawing,
  [string] $CommandName = '_.REGEN',
  [int] $TimeoutSeconds = 120
)

$ErrorActionPreference = 'Stop'
$workDirectory = $null
$document = $null
$documents = $null
$workspace = $null
$application = $null
$eventSourceIdentifier = $null
$passed = $false

function Normalize-CommandName([string] $Name) {
  return $Name.Trim().TrimStart([char[]]@('_', '.')).ToUpperInvariant()
}

function Release-ComReference($Reference) {
  if ($null -ne $Reference -and [Runtime.InteropServices.Marshal]::IsComObject($Reference)) {
    [void][Runtime.InteropServices.Marshal]::ReleaseComObject($Reference)
  }
}

function Wait-ForCommandEnd([string] $ExpectedName, [int] $Timeout) {
  $deadline = [DateTime]::UtcNow.AddSeconds($Timeout)
  $expected = Normalize-CommandName $ExpectedName
  while ([DateTime]::UtcNow -lt $deadline) {
	$remaining = [Math]::Max(1, [int][Math]::Ceiling(($deadline - [DateTime]::UtcNow).TotalSeconds))
	$eventRecord = Wait-Event -SourceIdentifier $eventSourceIdentifier -Timeout $remaining
	if (-not $eventRecord) { break }
	$actual = Normalize-CommandName ([string]$eventRecord.SourceArgs[0])
	Remove-Event -EventIdentifier $eventRecord.EventIdentifier -ErrorAction SilentlyContinue
	if ($actual -eq $expected) { return }
  }
  throw "Timed out waiting for IntelliCAD EndCommand('$ExpectedName') after $Timeout seconds."
}

try {
  $progId = $env:ATF_INTELLICAD_PROGID
  if ([string]::IsNullOrWhiteSpace($progId)) {
	throw 'Set ATF_INTELLICAD_PROGID to the registered IntelliCAD application ProgID.'
  }
  if ([string]::IsNullOrWhiteSpace($Drawing) -or $Drawing -eq '%ATF_INTELLICAD_TEST_DRAWING%') {
	$Drawing = $env:ATF_INTELLICAD_TEST_DRAWING
  }
  if ([string]::IsNullOrWhiteSpace($Drawing) -or $Drawing -eq '%ATF_INTELLICAD_TEST_DRAWING%') {
	throw 'Set ATF_INTELLICAD_TEST_DRAWING to a valid source DWG path.'
  }
  if ($TimeoutSeconds -lt 1) { throw 'TimeoutSeconds must be positive.' }
  if ($CommandName -notmatch '^[A-Za-z0-9_.-]+$') { throw 'CommandName contains unsupported characters.' }
  if (-not (Test-Path -LiteralPath $Drawing -PathType Leaf)) {
	throw "Drawing fixture must be an existing file: $Drawing"
  }

  $sourcePath = (Resolve-Path -LiteralPath $Drawing).ProviderPath
  $source = Get-Item -LiteralPath $sourcePath
  if ($source.Length -lt 1024) {
	throw "Drawing fixture is too small to be a real DWG: $sourcePath ($($source.Length) bytes)."
  }

  $workDirectory = Join-Path ([IO.Path]::GetTempPath()) "atf-intellicad-$([guid]::NewGuid().ToString('N'))"
  New-Item -ItemType Directory -Path $workDirectory | Out-Null
  $workingDrawing = Join-Path $workDirectory $source.Name
  Copy-Item -LiteralPath $sourcePath -Destination $workingDrawing

  $applicationType = [Type]::GetTypeFromProgID($progId)
  if (-not $applicationType) { throw "IntelliCAD COM ProgID is not registered: $progId" }
  try {
	$application = [Runtime.InteropServices.Marshal]::GetActiveObject($progId)
  } catch {
	$application = [Activator]::CreateInstance($applicationType)
  }
  if (-not $application) { throw "Could not activate IntelliCAD COM ProgID: $progId" }

  $documents = $application.Documents
  $document = $documents.Open($workingDrawing, $false)
  $expectedPath = [IO.Path]::GetFullPath($workingDrawing)
  if (-not [string]::Equals([IO.Path]::GetFullPath([string]$document.FullName), $expectedPath, [StringComparison]::OrdinalIgnoreCase)) {
	throw "IntelliCAD opened an unexpected drawing: $($document.FullName)"
  }

  $workspace = $application.Workspace
  $eventSourceIdentifier = "ATF.EndCommand.$([guid]::NewGuid().ToString('N'))"
  Register-ObjectEvent -InputObject $workspace -EventName EndCommand -SourceIdentifier $eventSourceIdentifier | Out-Null
  $application.RunCommand("$CommandName`r`n")
  Wait-ForCommandEnd -ExpectedName $CommandName -Timeout $TimeoutSeconds

  $document.Save()
  if (-not (Test-Path -LiteralPath $workingDrawing -PathType Leaf)) { throw 'The saved drawing file is missing.' }
  if (-not [bool]$document.Saved) { throw 'IntelliCAD reports the drawing is still modified after Save().' }

  $document.Close($false, '')
  Release-ComReference $document
  $document = $null
  $document = $documents.Open($workingDrawing, $false)
  if (-not [string]::Equals([IO.Path]::GetFullPath([string]$document.FullName), $expectedPath, [StringComparison]::OrdinalIgnoreCase)) {
	throw "Reopen returned an unexpected drawing: $($document.FullName)"
  }
  $saved = [bool]$document.Saved
  if (-not $saved) { throw 'The reopened drawing is not in a saved state.' }
  $document.Close($false, '')
  Release-ComReference $document
  $document = $null
  $passed = $true
  Write-Output (ConvertTo-Json -Compress ([ordered]@{
	status = 'passed'
	progId = $progId
	command = $CommandName
	drawing = $expectedPath
	saved = $saved
	reopened = $true
  }))
} catch {
  $failureMessage = $_.Exception.Message
  [Console]::Error.WriteLine($failureMessage)
} finally {
  if ($eventSourceIdentifier) {
	Unregister-Event -SourceIdentifier $eventSourceIdentifier -ErrorAction SilentlyContinue
	Get-Event -SourceIdentifier $eventSourceIdentifier -ErrorAction SilentlyContinue | Remove-Event -ErrorAction SilentlyContinue
  }
  if ($document) {
	try { $document.Close($false, '') } catch { }
  }
  foreach ($reference in @($document, $workspace, $documents, $application)) {
	try { Release-ComReference $reference } catch {
	  [Console]::Error.WriteLine("COM cleanup failed: $($_.Exception.Message)")
	}
  }
  if ($passed -and $workDirectory) {
	Remove-Item -LiteralPath $workDirectory -Recurse -Force -ErrorAction SilentlyContinue
  } elseif ($workDirectory) {
	[Console]::Error.WriteLine("Failed drawing copy retained for diagnosis: $workDirectory")
  }
}

if (-not $passed) { exit 1 }
