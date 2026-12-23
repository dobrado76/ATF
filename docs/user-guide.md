# User guide — Automated Testing Framework

The window is one library. The sidebar is a flat list: **Tests**, **Flows**, **Workforce**, **Wiki**, **AI**, **Skills**. **Settings** is in the top bar, not a sidebar group. There are no Run, Wiki, or Setup headings. Jarvis is not a screen. Talk to people on Workforce. An old `/jarvis` address opens Workforce.

## Tests & Flows

The **Tests → Scripts** tab creates, opens, edits, and saves `.js`, `.mjs`,
`.cjs`, and `.ts` files in the open library's `testing/scripts` directory.
The editor offers syntax highlighting, folding, search/replace, completion,
hover information, and JavaScript/TypeScript diagnostics. Language analysis
is isolated to the open file and bundled standard libraries; imported project
types are not resolved. Use **Save** or Ctrl+S; a changed file on disk is not
overwritten. Unsaved drafts survive navigation within the running application,
but should be saved before closing it. **Discover** lists static `describe`,
`test`, `it`, and exported function declarations without executing them; it
does not prove they will run.

To run a JavaScript module, save it and create a **JavaScript node:test
module** case using its file name. Use Node's `node:test` and `node:assert`
APIs. Before a case or suite runs, ATF shows each script for approval and
checks the displayed source and case again. ATF executes a temporary copy of the
reviewed file beside the original, so relative imports work but the script's
own file name and `import.meta.url` differ. Scripts are not sandboxed:
dependencies, the environment, and other files are not included in the review
and may change. Run only trusted code. Logs are retained as run artifacts.
Skipped, cancelled, empty, or incomplete test runs are errors, not passes.
The headless runner requires `--approve-library-scripts` to run these cases;
the flag confirms consent to run the selected library scripts. A `.ts` test
module is transpiled as an isolated ES module after review; this is not a
project-wide type check or a TypeScript dependency loader. Imported dependencies
must be executable by the installed Node runtime. Vitest-style modules are not
supported by the node:test runner.
An optional exact test name filters a case to matching
tests; a missing selection or skipped result is incomplete.
Alternatively, select a single exported zero-argument function. ATF awaits it;
an exception or a `false` return fails the case. The function must not register
additional tests.
These cases run in `testing/scripts`; target settings are not applied.
On timeout, ATF terminates the test process tree; on Windows this uses forced
tree termination, while other platforms first request termination and then
escalate.
The Scripts tab can show a VS Code launch configuration for a saved file.
VS Code runs the original file outside ATF's review controls; the integration
has not been trialled and does not apply ATF's TypeScript transpilation.
Imported TestComplete script copies do not offer this launch configuration or
run as Node tests. The `TC-` plus eight hexadecimal digits filename prefix is
reserved for these imports; this safeguard does not track renamed copies.

In **Tests → Scripts**, **Import TestComplete project** previews a selected
`.mds` project and imports its JavaScript units into the open library only
after confirmation. The project explorer groups the imported units, execution
plan, keyword operations, mapped names, tested applications and events; missing script routines are
marked blocked. A project selected inside the library retains a link to its
source `.mds` and reports if it changes or disappears. Imported script copies
also show when they change or disappear. The importer records keyword
operations and name-mapping XML as library metadata. **Run mock** on a routine,
keyword test or project compiles a limited set of supported statements into
declarative steps; unsupported statements and missing routines are blocked
with a file and line diagnostic. The original JavaScript is never executed.
TestedApps displays read-only executable names and directories; arguments,
usernames and passwords are not imported, and these entries are not launched.
Older imports display live TestedApps metadata when the project source is
available; reimport to snapshot it.
You can change a keyword RunScript target to another routine in the imported
project; ATF stores that change as a library override and leaves the original
keyword file untouched. Choose **Use original target** to remove the override.
Compiled JavaScript `RunScript` calls accept a bounded job name, not a path or
traversal; the routine itself resolves only within the imported project.
The mock resolves the mapped NX window and accepts only the allowlisted
Script1–3 macro vocabulary from the project's sibling `macros` folder; it does
not launch NX, COM, UIA, executables or batch files. Progress, cancellation,
rerun and JSON, Markdown and JUnit report paths appear in the results section.
The results tab also lists the 50 most recently saved mock runs in the library;
rerunning one uses the current project and keyword overrides. Incomplete runs
are marked in the list. Results over 8 MiB are not saved and report an error.
Mock runs remain blocked without real target, drawing and BOM golden evidence;
no real-host execution or BOM comparison has been verified. Reimport changed
project sources before running. Project references must stay inside the
project, cannot use links, and are limited to bounded UTF-8 files.

Scripts shows a resizable Project Explorer beside the tabbed source editor.
Select a unit to edit it; use Save or Discard, Find / replace, Diagnostics,
and the outline to navigate source. The lower dock searches the current script,
lists TODO/FIXME comments and stores line bookmarks per library. Bookmarks do
not move when source lines are edited. The explorer remembers its expansion
and selection; the live Object Browser and TestComplete debugger are unavailable.
Keyword rows show missing routine diagnostics. Name Mapping, Tested
Applications, Events and the execution plan are inspection panels.
The toolbar's **Run mock** uses the same restricted mock service described above;
it never runs imported JavaScript or NX. TestComplete debugging is unavailable.

NX fixture, output, golden and capture paths must remain inside their respective
library or disposable-workspace roots and cannot traverse links. Generated
`.scr` actions accept only supported NX commands and safe argument values;
unsupported commands are rejected rather than sent to CAD.

In **Tests → Cases**, select **New Test Case** beside the filters or **Edit** on a case. The same dialog opens with defaults or the saved values. Choose **Create Case** or **Save Changes** to save. **Cancel**, **×**, and **Escape** discard unsaved changes. The list keeps its filters, so a saved case may be hidden until you clear them.

When deleting a run through the testing API, use its exact stored run ID, including capitalization. Empty, malformed, differently capitalized, or unknown IDs are rejected; no run is deleted. This check does not migrate historical records.

Standard case-run completion treats every selected case as required: an empty run or a skipped or blocked case is not a pass. Review individual results and evidence, not just the run status. **Known limitation:** recording a manual result recalculates the status differently and can show `passed` while other cases are skipped; it can also replace a stopped status. A release note is a snapshot and is not refreshed by that edit. Do not treat either the status or the existence of a release note as release approval.

- **Tests (`/tests`)** manages Targets
- **Flows (`/flows`)** provides a visual node canvas (`@xyflow/react`) for composing multi-step workflows (HTTP, Browser, CLI, UIA action/checkpoint, Subflow, NX Command, Visual Diff, Accessibility Audit, Perf Budget, Branch, Assertion, HITL Computer Use, and Flowise/Webhook bridge), **Record UIA**, **Load NX examples**, **Run from this step**, **Copy Playwright**, and **Promote Trace**. Copy Playwright puts the generated spec on the clipboard. Promote Trace opens a box in the window for Computer Use step JSON. Record UIA asks for a length in seconds in that same window.
- **Headless CI (`scripts/atf-run.ts`)** runs deterministic HTTP, CLI/Vitest/Playwright, and `nx_adapter` cases (including data-driven drawing rows) with zero LLM calls; standard case runs can write JUnit XML and Markdown. Empty or skipped/blocked selected cases exit 2. `--flow <id> [--row <n>]` is a separate **NX command sweep**: it does not run UIA, viewport picks, branches, or subflows, does not pass a row with a skipped NX node, and writes requested JUnit or Markdown files. Invalid or ambiguous arguments exit 2 without running tests. See [Headless CI](configuration.md#headless-ci) before configuring CI.
- **Self-check (`npm run self-check`)**
- **Record UIA**, **Assert** (Spy), **NX framing showcase**, and **Load NX examples** produce flows a tester can edit. New libraries already contain the eight NX examples. The NX node can set a known view, an expected diagnostic, save/reopen, unchanged-outside, geometry fields from the model dump, undo/redo, import, and a second drawing. The golden file is the independent check. A UIA step can name an expected dialog and button. A checkpoint can wait until a control is closed. Viewport pick can be a point or a window, with snap, and can store a plot baseline. Edit expected counts before running on NX. IntelliCAD behaviour is **not trialled**. The day-one NX tester audit is [NX launch checklist](specs/nx-launch-checklist.md).

## Library

Settings → Library Manager opens, creates, renames, or relocates a library. It lists only libraries you open or create — there is no Demo libraries catalogue. A library folder contains `mmg.json` and the records. Creating a library seeds three departments:

- **Management** — **Test Lead** supervises the whole workforce. Plans the pass, splits scripted work from GUI work, and reviews results. Does not drive the product under test.
- **Engineering** — **Software Engineer** implements an approved repair on a branch and does not merge. **QA Engineer** independently verifies that branch, reads the diff and the checks, and does not edit the branch. The QA Engineer does not merge unless you grant Approve engineering QA.
- **Test Desk** — **Scripted Tester** authors and repairs Playwright or other algorithmic tests. No model runs while that suite executes. **Computer Use Operator** drives a browser or a Windows desktop for cases scripts cannot cover. The session stays pending until you approve it. **Product Librarian** keeps `software/overview.md`, `software/user-manual.md`, and `software/ui-map.md` true, and keeps category notes separate from this product’s facts.

Everyone else reports to the Test Lead. Each employee is virtual. All default roles use GitHub Copilot: the Test Lead shows **GitHub Copilot · auto**, while other roles show **GitHub Copilot · JEV** for Copilot-constrained Model Router. Opening an older library migrates unpinned and legacy Cursor defaults but preserves explicit LM Studio, OpenAI-compatible, and other provider pins. A missing or unauthenticated Copilot CLI blocks dispatch rather than selecting another provider.

## Workforce

In **Agent** mode, tell the Test Lead `Add a test for Viewer.exe in C:\Apps\Viewer` or name an existing desktop or web target. Test Desk saves a smoke-test draft in **Tests → Cases → Smoke**. Engineering is asked only if Test Desk cannot perform that test. Review the goal and target before running. For desktop tests, open the product yourself. A session requires **Approve**. Creating the case does not launch anything.

On desktop and phone, the engineering status pill shows Coding, Committing, Running checks, QA reviewing or Auto-merging while that phase is active. A phase is not an approval.

Assignment blocks accept the existing line format or a fenced `assignment json` block with a title, assignee and instructions.

Pick a person and write to them. Dispatch is what calls a model. A request that asks to drive the UI, click through a screen, or run a GUI test is routed to the Computer Use Operator when that role is active. A software request sent to someone who cannot write code is routed to the Software Engineer. A request you send to the Scripted Tester stays with the Scripted Tester. The Test Lead plans and reviews. Saving a failed run opens one investigation task for that distinct failure, with the build, fixture, rerun command, and evidence. A repeat updates the same task. An ATF defect that fails twice on the same build and configuration, and has a rerun command, also opens a repair task for the Software Engineer and leaves it in **founder review** until you approve it. An NX assertion failure stays with the Test Lead as a reproduction for the NX team. A broken fixture goes to the Scripted Tester. A timeout, a worker problem, or a case that passes and fails on the same build stays open for investigation. A pass on an older build and a fail on a new build stays a regression. The Test Lead also gets a task for each specified workflow the suite does not prove yet. A linked case stays open until a run executes it and a passing run verifies it. **Dispatch** on an approved repair queues one GitHub Copilot job and does not queue a second while that job is open. Merge stays on the existing approval and leaves the repair open. Workforce **Complete** stays refused until the case passes on the merge commit with the same case revision, fixture, and data row, and until the assignment has the test and diff evidence a software task already requires. Completing the repair also closes the investigation. Three failed repair jobs return the investigation to the Test Lead.

Employees with wiki scope can create, update, move, and remove vault pages. They cannot click the sidebar, open Settings, or start Computer Use.

## Wiki

The vault is Markdown inside the open library. New libraries start with:

- `software/overview.md`
- `software/user-manual.md`
- `software/ui-map.md`
- Category packs under `categories/cad`, `categories/video-editor`, `categories/web-app`, and `categories/desktop-app`

Fill the software pages before you ask anyone to drive the product. The UI map is where selectors and step limits belong. Category packs describe a kind of software. They are not a description of ATF itself.

A product map for ATF can live under `projects/ATF` in the same vault. The sources for that map are `scripts/mcc-wiki/` in this repository.

## Skills

Skills are written procedures assigned by reference. Installing a skill does not grant a shell, a filesystem, or the right to start Computer Use.

## AI

**Providers & API Keys** holds model connections. The default is LM Studio at `http://127.0.0.1:1234/v1`, with no API key. **AI Connection Manager** has the active connection and its model. It does not list posting destinations (Buffer, Bluesky, LinkedIn, X, YouTube, Spotify) and it does not have a Jarvis model or a Jarvis connection. **Models & Routing** is where local-first routing is turned on. Frontier providers stay optional for the small share of passes that need them.

## Computer Use

A session is created in `pending_approval`. Playwright Chromium is not launched, and Windows input is not injected, until you click **Approve** on the live banner. **Emergency Stop** is on the same banner. Browser QA is limited to the loopback allowlist. Forbidden OS hotkeys still apply.

## Settings

Settings holds the library path, the display name, branding, and web access for this desktop app. App preferences live in `%APPDATA%\automated-testing-framework`.
