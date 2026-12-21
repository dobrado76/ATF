# NX launch checklist

Historical audit of the ATF repository against a day-one tester checklist. No IntelliCAD run. Nothing in this review was added to the product. The counts, capability rows, and example descriptions below are a snapshot of the December 2026 audit, not a current feature inventory; later releases added suite purposes, release records, and seeded NX examples. See [configuration](../configuration.md#headless-ci), [user guide](../user-guide.md#tests--flows), and the [roadmap](../roadmap.md) for current descriptions and limitations.

This file is the git copy of the Cursor Canvas `nx-launch-checklist`. GitHub and GitHub Copilot can read it. The Canvas is Cursor-only and is not in the repository.

**Source:** ATF source, December 2026. Not a count of NX scenarios proven on IntelliCAD.

## Status words

| Status | Meaning |
|--------|---------|
| Tester | A person can do it from Tests or Flows. |
| Partial | A narrower version is there. |
| Code only | The behaviour exists in the runner or domain and is not on a form. |
| Missing | It is not in the repository. |

## Counts

Day one is thinner than the feature list. A tester can already record a focused control, assert it, bind drawing rows, run member and cut-list checks, stop a run, and read an NX command sweep. They cannot open a stock library of NX examples, follow a menu path, check geometry, migrate an old drawing, or compare two builds from the screen.

| Available to a tester | Partial | Code only | Missing |
|----------------------:|--------:|----------:|--------:|
| 18 | 25 | 5 | 12 |

60 capabilities below. Eight seed examples are listed separately.

### Where the gaps sit

| Area | Tester | Partial | Code only | Missing |
|------|-------:|--------:|----------:|--------:|
| Authoring | 1 | 4 | 0 | 1 |
| Windows UI | 2 | 4 | 1 | 4 |
| CAD interaction | 1 | 3 | 1 | 3 |
| Engineering assertions | 4 | 2 | 1 | 1 |
| Drawing and output | 1 | 3 | 1 | 3 |
| Execution and recovery | 4 | 2 | 0 | 0 |
| Failure investigation | 4 | 4 | 1 | 0 |
| Coverage and release | 1 | 3 | 0 | 0 |

## Each capability

### Authoring

| Capability | Status | What the code does today |
|------------|--------|--------------------------|
| Clone a case with its fixture references | Missing | Cases are created or edited in place. There is no duplicate action. |
| Parameterise a reusable subflow | Partial | A subflow node calls another flow by id and refuses self-calls. It does not pass inputs. |
| Bind data rows | Tester | NX cases and flows accept a CSV. `{{column}}` fills the drawing, option, and command. Each row has a rerun command. |
| Validate required inputs before launch | Partial | Save rejects a blank title or an NX case with no drawing file. Nothing checks that the DWG, profile, template, or licence is present before the run starts. |
| Run a selected case, step sequence, or row | Partial | A tester can run one case, a suite, or one data row. There is no run-from-this-step. |
| Starter cases for a UI workflow, a command regression, and an export comparison | Partial | Flows can load one NX framing showcase and an HTTP starter. A new library does not seed those cases. |

### Windows UI

| Capability | Status | What the code does today |
|------------|--------|--------------------------|
| Menus | Partial | invoke or send_keys can hit a named control. There is no menu-path action. |
| Context menus | Missing | No right-click or context-menu action. Viewport click is a left click. |
| Dropdowns | Partial | select_item uses SelectionItemPattern, or SendKeys if that pattern is missing. The showcase targets one combo box. |
| Trees | Missing | No expand or tree-item action. |
| Grids | Missing | No grid or cell action. |
| Shortcuts | Tester | send_keys focuses a control and sends Windows SendKeys. |
| File pickers | Missing | No file-dialog action. |
| Expected dialogs | Code only | The modal watchdog can click a button on an expected title. The flow runner calls it with an empty config. |
| Wait for visible, enabled, selected, or closed | Partial | wait_control waits until a locator exists. Checkpoints cover exists, enabled, disabled, name, value, and selected. Nothing waits for closed. |
| Capture an unexpected modal and the step that hit it | Partial | Before a UIA action, the watchdog records dialog title and text on that step. It does not save a screenshot. |
| Stable automation IDs for controls you own | Tester | Spy stores AutomationId locators. Record UIA and Assert use them. |

### CAD interaction

| Capability | Status | What the code does today |
|------------|--------|--------------------------|
| Query and select entities by domain properties | Partial | Assertions and the viewport pick filter the model snapshot by type, opening, and section. There is no in-drawing select-by-property command. |
| Set a known view | Code only | NX_SET_VIEW is in the command catalogue. The flow form has no view field. |
| Real viewport click, then read the selection | Partial | Click off is labeled projection only. Click on calls nx.getSelection after the click. It needs a JSON-RPC URL and has not been tried on IntelliCAD. |
| Window selection | Missing | No window or crossing selection. |
| Snaps | Missing | No snap mode on the pick. |
| Overlapping candidates | Partial | If several members match the property filter, the pick stops and lists their ids. There is no overlap or snap policy. |
| Cancel and Escape inside the drawing | Missing | Stop cancels the ATF run. It does not send Escape to NX. |
| Supervised Vision for a step that needs visual judgement | Tester | A Computer Use node stays blocked until Approve. It is not a silent retry. |

### Engineering assertions

| Capability | Status | What the code does today |
|------------|--------|--------------------------|
| Geometry | Missing | No geometry check beyond fields on the dumped entity. |
| Dimensions with explicit units and tolerances | Tester | The NX node can require a cut length in millimetres plus a tolerance, and names the member that misses. |
| Member counts and properties | Tester | The NX node checks count and section. A count failure lists the member ids. |
| Supports and connectivity | Tester | The NX node checks connectedTo against a list of ids. |
| Validation messages | Code only | expected_diagnostic matches a code or message on the model snapshot. It is not on the flow form. |
| Unchanged entities outside the affected area | Partial | save_reopen compares the whole snapshot when a reopened dump exists. It cannot limit the check to members outside one opening. |
| Identifiers and expected versus actual | Tester | A failed NX step shows the member and both values. The run screen shows the assertion and the actual value. |
| Independently verified expectations for critical calculations | Partial | A golden CSV or JSON is compared with the export. Nothing recomputes the schedule. |

### Drawing and output

| Capability | Status | What the code does today |
|------------|--------|--------------------------|
| Save and reopen | Code only | The .scr compiler has save_reopen, and the assertion pack can compare the reopened snapshot. The flow form does not expose that check. |
| Undo and redo | Missing | No NX undo or redo action. |
| Old drawing migration | Missing | No migration step or legacy-drawing fixture. |
| Import and export round trip | Partial | export_schedule writes a cut list. There is no import, and no check that a round trip matches. |
| Multi-document isolation | Partial | Each case gets a disposable workspace. Nothing opens two drawings in one session and checks they do not leak. |
| Compare schedules and cut lists by meaningful fields | Tester | The NX node can point at a cut-list file and a golden CSV. The diff names the row and the field. |
| Compare plots of fixed views or named regions | Missing | Visual baselines are browser screenshots, not CAD plots. |
| Review and approve an expected-output change | Partial | The first browser baseline is saved automatically. A cut-list golden is a file a person edits. There is no approve step. |

### Execution and recovery

| Capability | Status | What the code does today |
|------------|--------|--------------------------|
| Check build, profile, template, licence, and Windows session before start | Partial | Targets have an HTTP health probe. Licence and timeout are classified after a failure. Build metadata is copied from CI environment variables. |
| Isolate each drawing and its outputs | Tester | An NX run copies the drawing into a disposable workspace and cleans it up, or quarantines it on timeout. |
| Cancellation | Tester | Stop cancels the desktop case run or flow run. |
| Bounded waits | Tester | NX commands and UIA lookups use a timeout. |
| Cleanup or restart after a hung command | Partial | Timeout kills the process and quarantines the workspace. The run does not restart that command. |
| Label a full desktop flow separately from an NX command sweep | Tester | `scripts/atf-run.ts --flow --row` titles the report NX command sweep and says UIA, viewport picks, branches, and subflows did not run. |

### Failure investigation

| Capability | Status | What the code does today |
|------------|--------|--------------------------|
| Show the failed step | Tester | The flow inspector lists each node. Clicking a result selects that node. |
| Show the matched UI control | Tester | UIA action and checkpoint results include the matched control name. |
| Show recent commands | Partial | Case results keep a slice of stdout and stderr. A flow step does not keep an NX command transcript. |
| Screenshot of the failure | Partial | Browser visual diff stores a screenshot. UIA and NX failures do not. |
| Model or export diff | Tester | Domain and golden checks report the member or row and the expected and actual values. |
| Exact rerun command | Partial | The run screen copies a suite rerun command. A flow row shows its own command. A single case command is stored and not shown. |
| Retain the failing DWG | Partial | Failure files are copied under testing/runs, and a timeout quarantines the workspace. The run screen does not link those files. |
| Compare with the last passing run | Tester | A suite run shows newly failing, newly passing, and still failing against the last pass. |
| Run the same case against two builds | Code only | The mock NX server can be fixed or buggy. A tester cannot choose two NX executables for one case. |

### Coverage and release

| Capability | Status | What the code does today |
|------------|--------|--------------------------|
| Group cases by subsystem, risk, and Jira issue | Partial | The case list groups by folder and can filter by kind. Tags and a Jira link field exist. The form edits the folder, not risk or Jira. |
| Per-push smoke, a scheduled drawing sweep, and a release suite | Partial | Any suite can be run, and the CLI can filter by tag. There is no suite purpose and no scheduler. |
| Show what ran, what was blocked, and what is quarantined | Tester | Run results show passed, failed, skipped, blocked, and error. Quarantined cases are badged and can be restored. |
| Keep the evidence behind a release result | Partial | Runs can be copied as JUnit or Markdown. Artifacts sit on disk and are not attached to a release record. |

## Example library to copy

None of these eight examples is saved into a new library. The framing showcase is one unsaved draft a tester can load from Flows.

| Example | Status | What exists |
|---------|--------|-------------|
| Ribbon or dropdown workflow | Partial | The showcase has one select_item step. It is not saved into a new library. |
| Native command regression | Partial | An NX node can run NX_FLOOR_FRAME through .scr or JSON-RPC. No example case is seeded. |
| Viewport pick | Partial | The showcase includes a pick with click off, so it is projection only. |
| Data-driven framing case | Partial | The showcase CSV has two option rows. A tester must save it and edit the expected members. |
| Cut-list comparison | Partial | The showcase names cut-list.csv. It does not ship a golden file. |
| Save and reopen | Code only | The action and the persistence rule exist. The showcase does not include them. |
| Legacy drawing | Missing | No legacy fixture or migration example. |
| Blocking dialog | Code only | The watchdog can see an MFC dialog. There is no example flow a tester can open. |
