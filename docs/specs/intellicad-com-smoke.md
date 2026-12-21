# IntelliCAD COM smoke test

ATF includes a PowerShell COM smoke test for unattended Windows-session validation. It copies a configured DWG to a temporary directory, opens the copy through IntelliCAD's COM document collection, runs `REGEN`, waits for the matching `EndCommand` event, saves the drawing, closes it, and reopens it. The original drawing is never opened for writing.

This test validates basic application activation, drawing lifecycle, command dispatch, command completion, and save/reopen behavior. It does not validate ENDUROCADD NX framing results or prove that an `EndCommand` event indicates command success.

## Prerequisites

- Windows PowerShell 5.1 and a logged-in desktop session.
- IntelliCAD installed and its COM application ProgID registered.
- A valid, writable DWG suitable for opening without additional dependencies or modal prompts.
- No separate IntelliCAD instance is required; the script attaches to an active COM instance when available and otherwise activates the registered server.

Set these environment variables in the same session that starts ATF:

- `ATF_INTELLICAD_PROGID`: the installed IntelliCAD application's registered ProgID.
- `ATF_INTELLICAD_TEST_DRAWING`: an absolute path to a real source DWG. ATF tests a temporary copy.

## Run from the repository root

```powershell
Set-Location C:\Dev\ATF
$env:ATF_WORKSPACE_ROOT = (Get-Location).Path
$env:ATF_INTELLICAD_PROGID = 'your registered ProgID'
$env:ATF_INTELLICAD_TEST_DRAWING = 'C:\CAD\Fixtures\smoke.dwg'
node --import tsx scripts/atf-run.ts --library C:\Dev\ATF-Library --case TC-INTELLICAD-COM-SMOKE
# Or run the suite:
node --import tsx scripts/atf-run.ts --library C:\Dev\ATF-Library --suite SUITE-INTELLICAD-COM-SMOKE
```

The case is also available in the ATF Tests page when `C:\Dev\ATF-Library` is open. Set `ATF_WORKSPACE_ROOT` to the ATF repository containing `scripts\intellicad-com-smoke.ps1`, not the library or IntelliCAD source directory. The CLI and desktop runners otherwise default it to their current working directory. When using the desktop app, set these variables before starting ATF so its process inherits them. This is a repository-based test; it does not depend on the script being bundled with an installed ATF application.

Run it in a dedicated IntelliCAD session because it will use the active COM instance if one is registered. The script closes only its own temporary drawing, removes its event subscription and queued events, and releases its COM references. It intentionally does not quit IntelliCAD, including when COM activation started the application. Successful runs remove the temporary drawing directory; failures after copying retain it under the user's temporary directory and print its path to stderr.

The seeded `TwoStorey_OffsetGrid.dwg` in the sample library is a placeholder, not a valid drawing; do not use it as the smoke-test input. Missing settings, unexpanded drawing placeholders, missing files, directories, and fixtures smaller than 1 KB are rejected before COM activation. The size check only catches obvious placeholders; it does not validate DWG contents.

## Results and limitations

- Exit code `0` and a compact JSON stdout record indicate that the drawing lifecycle checks passed. Errors go to stderr and exit with code `1`. ATF's generic CLI runner uses the exit code, not the JSON record, to determine pass/fail; configuration errors are therefore also shown as failed CLI cases.
- `EndCommand` confirms that the named command ended, not that it succeeded. Save/reopen checks provide separate lifecycle assertions, not domain-specific result verification.
- The script's default 120-second timeout applies only to waiting for the matching `EndCommand`. The library case has a 180-second overall runner timeout, including startup, open, save, and reopen. A blocked COM call or modal dialog cannot be interrupted by the event wait. The generic runner's shell timeout does not guarantee termination of descendant processes or IntelliCAD; use a dedicated VM/session and inspect it after a timeout.
- Runtime activation, workspace event subscription, and the installed build's document member signatures still need validation against a real IntelliCAD installation and a real DWG. No IntelliCAD source changes are required or included.

## Regression checks without IntelliCAD

Run `npx vitest run tests/intellicad-com-smoke.test.ts` from the ATF repository root. These Windows-only tests exercise configuration and fixture failures before COM activation, parse the PowerShell script, and test command-event matching and timeout handling with fake events. They do not prove that the installed product exposes the expected COM events or that a real drawing can be opened.
