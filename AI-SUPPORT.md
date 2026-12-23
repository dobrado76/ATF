# Automated Testing Framework — AI support knowledge base

Document version: **0.1.0**
Product: Automated Testing Framework (ATF)
License: Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International (https://creativecommons.org/licenses/by-nc-sa/4.0/).

This file is generated from the support sources in the repository. Do not edit it by hand. Rebuild with `npm run docs:support`.

It is meant to be downloaded and attached to an AI assistant. Ordinary questions should be answerable from this file alone. This product is Automated Testing Framework (ATF), a local-first Windows desktop testing suite.

Links written as `docs/...` are files in this repository. When this file is used by itself, follow the heading in this document instead of opening those links. Absolute `https://` links are external products. If an assistant has no repository checkout, it should still answer from the text below and say when a link cannot be opened.

## Topic index

- Support symptom index
- Instructions for an AI assistant
  - Identity
  - Facts you should keep
  - What you must not do
- Automated Testing Framework
  - What a person can do
  - How coverage is meant to split
  - What this cut does not include
- Getting started — Automated Testing Framework
- User guide — Automated Testing Framework
  - Tests & Flows
  - Library
  - Workforce
  - Wiki
  - Skills
  - AI
  - Computer Use
  - Settings
- Self-test and improvement loop
  - External self-check
  - Where the tasks come from
  - Repair loop
    - 1. Capture and reproduce
    - 2. Route by cause
    - 3. Repair on an isolated branch
    - 4. Review, merge, and rerun
  - Coverage loop
  - End-to-end check
  - Limits
- Configuration — Automated Testing Framework
  - App settings
  - Library
  - LM Studio
  - Frontier models
  - Computer Use
  - Headless CI
  - What is not configured here
- Reference — Automated Testing Framework
  - Names
  - Sidebar and routes
  - Seeded roles
  - Wiki paths inside a library
  - Repository docs
  - Package names
  - Computer Use states
- Troubleshooting — Automated Testing Framework
  - The Test Lead accepted a case but nothing started
  - The self-check failed
  - Complete refuses a repair
  - No library open
  - The window is blank in a browser at localhost:5173
  - LM Studio is selected and chat does nothing
  - Computer Use never starts
  - Approve is clicked and the browser does not open
  - The org chart is still one Test Desk, or still shows Quality Assurance
  - Sidebar groups are still visible
  - CLI skipped my visual flow or Windows UIA case
  - Drawing fixture missing before launch
  - NX_SET_SNAP, NX_UNDO, or NX_IMPORT failed
  - The run does not show the failed drawing
  - Copy Playwright or Promote Trace shows `prompt() is not supported`
  - Record UIA captured nothing
  - There is no Record button for Windows
  - Library Manager still shows Demo libraries
  - A doc still describes phone, marketing, or an IP library
- FAQ — Automated Testing Framework
    - 1. What is Automated Testing Framework?
    - 2. Is ATF a standalone desktop app?
    - 3. What does the sidebar show?
    - 4. Where is Settings?
    - 5. What is a library?
    - 6. Where do app settings live?
    - 7. Are ATF settings isolated from other apps?
    - 8. What organisation does a new library start with?
    - 9. What does the Test Lead do?
    - 10. What does the Scripted Tester do?
    - 11. What does the Computer Use Operator do?
    - 12. What does the Product Librarian do?
    - 13. Who chooses the model?
    - 14. What does JEV mean on the org chart?
    - 15. Why are the seeded roles virtual?
    - 16. What is the 80/15/5 split?
    - 17. Does a scripted test call a model while it runs?
    - 18. When does Computer Use start?
    - 19. What is Emergency Stop?
    - 20. Which browser does Computer Use use?
    - 21. Can Computer Use drive a Windows desktop app?
    - 22. What must I fill in the wiki before a UI test?
    - 23. Where do software pages live?
    - 24. What are the category packs?
    - 25. Can workforce employees edit the wiki?
    - 26. Where is Jarvis?
    - 27. What is the Skills screen?
    - 28. How do I connect LM Studio?
    - 29. Do I need an API key for LM Studio?
    - 30. When should I add a frontier provider?
    - 31. How do I start the app in development?
    - 32. Why did logs say No library open?
    - 32a. Where is the test case form?
    - 33. Are Tests and Flows built?
    - 33a. Can I record a Windows NX session like TestComplete?
    - 33b. Does the CLI replay Windows UIA against NX?
    - 33c. Where is the NX launch checklist?
    - 34. Does ATF include a phone app?
    - 35. Does ATF include marketing, a journal, or an IP explorer?
    - 36. What are the `@mmg/*` package names?
    - 37. Where is the support knowledge base?
    - 38. Can I edit AI-SUPPORT.md by hand?
    - 39. What happens if I uninstall the app?
    - 40. Who approves a Computer Use session?
    - 41. What should the Product Librarian refuse to merge?
    - 42. What must an assistant not invent?
    - 43. How does ATF check itself?
    - 44. What does the QA Engineer do?
- Architecture overview — Automated Testing Framework
- Roadmap — Automated Testing Framework
  - This cut
  - Shipped but not NX-trialled
  - Tester workflow now in this cut (still needs NX trial)
  - NX coverage in this cut (still needs an IntelliCAD trial)
  - Not in this cut
- Development — Automated Testing Framework
  - Documentation
  - Layout
- Human approval — Computer Use
  - States
  - What approval is not

<!-- BEGIN docs/support-symptom-index.md -->

# Support symptom index

Use this index to find a section in this knowledge base.

| Symptom | Where to read |
|---------|----------------|
| Test creation stuck in Engineering, no case appears | Troubleshooting · The Test Lead accepted a case but nothing started. Test requests go to Test Desk first. |
| What is this app? | Product · FAQ 1 |
| Docs look outdated or stale | Product · FAQ 2 · Troubleshooting · FAQ 38 |
| Where did the sidebar groups go? | User guide · FAQ 3 |
| Where is Jarvis? | FAQ 26 · Product |
| Cannot find Tests or Flows | User guide · FAQ 3 · FAQ 33 |
| Where is the NX launch checklist? | FAQ 33c · `docs/specs/nx-launch-checklist.md` |
| Library Manager still shows Demo libraries | Troubleshooting · FAQ 5 |
| Record UIA captured nothing / CLI skipped a flow | Troubleshooting · FAQ 33a · FAQ 33b |
| Copy Playwright or Promote Trace throws | Troubleshooting |
| Drawing fixture missing before NX starts | Troubleshooting · Configuration |
| NX snap, undo, or import failed / retry 1 of 1 | Troubleshooting · Roadmap |
| Cannot find Settings | User guide · FAQ 4 |
| No library open | Troubleshooting · FAQ 32 |
| Blank page at localhost:5173 | Troubleshooting · FAQ 31 |
| New library has the wrong team | User guide · FAQ 8 · FAQ 44 |
| Org chart is still one Test Desk | Troubleshooting · FAQ 8 |
| Self-check failed, or a failure should become a fix | Self-test and improvement loop · Troubleshooting · FAQ 43 · User guide · Configuration |
| Complete refuses a repair | Troubleshooting · FAQ 43 · User guide |
| Chart says GitHub Copilot · auto or JEV | Reference · FAQ 14 |
| Scripted test seems to call a model | User guide · FAQ 17 |
| Computer Use does not start | HITL protocol · FAQ 18 |
| Need Emergency Stop | HITL protocol · FAQ 19 |
| Playwright browser missing | Configuration · FAQ 20 |
| Windows app was not driven | User guide · FAQ 21 |
| Wiki is empty | Getting started · FAQ 22 |
| LM Studio connection fails | Configuration · FAQ 28 |
| Asked for a phone app | Product · FAQ 34 |
| Asked for marketing or an IP explorer | Product · FAQ 35 |
| AI-SUPPORT.md looks stale | Development · FAQ 38 |

<!-- END docs/support-symptom-index.md -->

<!-- BEGIN docs/ai-assistant-instructions.md -->

# Instructions for an AI assistant

Answer from this knowledge base. The product is **Automated Testing Framework (ATF)**, a Windows desktop app for automated testing of web apps and Windows software.

## Identity

- Call it Automated Testing Framework or ATF.
- Describe only the desktop testing suite screens: Tests, Flows, Workforce, Wiki, AI, Skills, and Settings. Do not describe Jarvis as a screen. Do not invent phone clients, marketing tools, journals, or IP catalogues.
- Internal packages are still named `@mmg/*`. That is not the product name.

## Facts you should keep

- Sidebar: Tests, Flows, Workforce, Wiki, AI, Skills. Settings is in the top bar. Jarvis is not a screen. Talk to people on Workforce. An old `/jarvis` address opens Workforce.
- A new library seeds Management (Test Lead, who supervises the whole workforce), Engineering (Software Engineer and QA Engineer), and Test Desk (Scripted Tester, Computer Use Operator, Product Librarian). All virtual employees default to the installed GitHub Copilot CLI. The Test Lead uses the account default; other roles use Model Router constrained to Copilot. Explicitly pinned LM Studio, OpenAI-compatible, and other providers remain pinned. Opening an older library migrates an unpinned or legacy Cursor selection to Copilot without changing explicit non-Copilot pins. There is no QA Lead and no Quality Assurance department. The QA Engineer does not merge unless Approve engineering QA has been granted. There is no Demo libraries catalogue. `npm run self-check` is an external gate. The account of the self-test and both loops is the page Self-test and improvement loop. A planted failure that ATF reports correctly passes that gate and does not open a product fix. A disagreement writes a repair task in founder review. Every other distinct failure saved with a run becomes one investigation task; repeats update it. An NX assertion failure is a reproduction for the NX team, not an ATF code change. Do not say the script merged a change, closed a repair before a passing rerun, or opened a second ATF window. Dispatch on an approved repair queues one GitHub Copilot job. A repeated approval does not start a second job. Workforce Complete refuses a repair until the case passes on the merge commit with the same case revision, fixture, and data row. Do not say a linked case is verified before a run has passed.
- JEV chooses the model. JEV does not approve input. Computer Use stays `pending_approval` until the person clicks Approve. Emergency Stop is on the same banner.
- At standard case-run completion, empty or skipped/blocked selected cases are errors and CLI exit 2. Manual review accepts only passed/failed for blocked results on a finished run and reapplies the same verdict, so a stopped run stays stopped and remaining skipped or blocked results stay an error; release records are rewritten but are evidence snapshots, not approval. Invalid, empty, unknown or ambiguous CLI arguments exit 2 without running tests. The NX command sweep is partial (NX command nodes only); it writes requested JUnit/Markdown and a skipped NX node does not pass. Do not imply a green sweep satisfies full-flow validation.
- Per-push CI is 100% deterministic
- The software wiki (`software/overview.md`, `user-manual.md`, `ui-map.md`) describes the product under test, not ATF, unless the page says so. Category packs are genre notes.

## What you must not do

- Do not invent a phone client, Tailscale home server, Buffer connection, mailing list, audience review board, or a Jarvis screen for ATF.
- Do not say a Computer Use session starts automatically.
- Do not tell the person to edit `AI-SUPPORT.md` by hand. The source files are under `docs/`. Rebuild with `npm run docs:support` whenever behaviour that users can see or recover changes.
- Do not invent screens that are not in the ATF sidebar or top bar. Say when a feature is outside the current cut.
- If the knowledge base and the open library disagree, say both and prefer the library the person has open for their data, and this file for what the product is.

<!-- END docs/ai-assistant-instructions.md -->

<!-- BEGIN docs/product.md -->

# Automated Testing Framework

Automated Testing Framework (ATF) is a Windows desktop app for automating tests against web apps and Windows desktop software. You open one library at a time. That library is a folder of JSON and Markdown on disk. The files are the records.

ATF is a desktop-only testing suite with Tests, Flows, Workforce, Wiki, AI, Skills, and Settings. Jarvis is not a screen. Legacy code for unrelated modules may still exist in the repository; it is not part of the product.

## What a person can do

- Create or open a library, and rename it or point at a folder that moved. Library Manager lists only libraries on this computer (and paired home-server libraries). It does not ship fictional demo organisations.
- Define **Test Targets**, **Test Cases** (HTTP API, Playwright, Vitest, CLI, Visual Flows, NX `.scr` / RPC with data rows, Computer Use, Manual), and **Test Suites** in **Tests (`/tests`)**, inspect runs, export JUnit/Markdown, quarantine flaky cases, and inspect Windows controls with the **UIA Element Spy** (**Assert** for checkpoints).
- Build and run visual test graphs in **Flows (`/flows`)** with Record UIA, UIA checkpoints, subflows, NX framing checks, a drawing matrix, viewport pick, Visual Diff, Accessibility Audit, Perf Budget, and Playwright TypeScript export. **Load NX examples** and **NX framing showcase** draft the NX workflows. IntelliCAD behaviour is **not trialled**.
- Run deterministic regression suites headlessly in CI via `scripts/atf-run.ts` with zero LLM calls. `npm run self-check` launches that runner and checks the exit code, JUnit file, and evidence from outside ATF. The repair loop and the coverage loop are described in [Self-test and improvement loop](self-test-loop.md).
- Staff and talk to the workforce: Test Lead in Management, Software Engineer and QA Engineer in Engineering, and Scripted Tester, Computer Use Operator, and Product Librarian on the Test Desk. The Test Lead supervises everyone.
- Let JEV choose the model for a pass. The home provider is LM Studio. A harder pass can use a stronger model. That choice does not start Computer Use.
- Fill the software wiki (overview, user manual, UI map) and optional category packs.
- Approve or stop a Computer Use session. Nothing clicks, types, or launches Playwright until you approve.

## How coverage is meant to split

Per-push CI suites target **100% deterministic execution** (zero model calls, no silent LLM retries on failed assertions). The **80/15/5** split is the planning estimate for overall QA effort:

| Share | Tier | Engine | Cost |
|------|------|--------|------|
| ~80% | Algorithmic | Playwright, HTTP API, CLI, UIA, or NX `.scr` scripts, no model while the suite runs | ~0 tokens |
| ~15% | Basic computer use | Supervised Computer Use with LM Studio | local GPU; still human-approved |
| ~5% | Advanced computer use | Supervised Computer Use with a frontier model | paid tokens; still human-approved, with a cost warning |

## What this cut does not include

- Jarvis, an owner dialog, or a voice button in the top bar. Talk to people on Workforce. An old `/jarvis` address opens Workforce.
- An Android phone shell, Tailscale home server, or `/#/phone` UI as a supported ATF feature.
- A marketing, news, channel, journal, or IP-catalogue product. The AI tab does not list posting destinations such as Buffer, Bluesky, LinkedIn, X, YouTube, or Spotify.
- A Quality Assurance department or a QA Lead. The QA Engineer sits in Engineering and does not merge unless Approve engineering QA has been granted.
- Computer Use that starts by itself.

<!-- END docs/product.md -->

<!-- BEGIN docs/getting-started.md -->

# Getting started — Automated Testing Framework

1. `cd F:\Sites\ATF` then `npm install`.
2. `npx playwright install chromium` (browser Computer Use).
3. Start LM Studio’s local server at `http://127.0.0.1:1234/v1` if you want zero-token chat / basic Computer Use.
4. `npm run supervisor` (or `npm run dev`).
5. Create or open a library from Settings → Library Manager. There are no shipped demo organisations. A new library seeds Management (Test Lead), Engineering (Software Engineer and QA Engineer), Test Desk (Scripted Tester, Computer Use Operator, Product Librarian), and a software wiki. All roles default to the installed GitHub Copilot CLI; the Test Lead supervises the workforce and uses the account default, while other roles use Copilot-constrained Model Router. Install the `copilot` CLI and run `copilot login` before dispatch. Explicit non-Copilot provider pins are preserved when an older library opens.
6. Open **Wiki** and fill `software/overview.md`, `software/user-manual.md`, and `software/ui-map.md`. Copy a pack under `categories/` when the product is CAD, a video editor, a web app, or a desktop app.
7. Open **Tests** to define targets, cases, and suites (NX cases can use a CSV of drawings; a new library already contains NX examples), or **Flows** to draw a workflow, **Record UIA**, **Load NX examples**, or load **NX framing showcase**. Run a model-free suite with `node --import tsx scripts/atf-run.ts --library <path>`. `--flow <id> --row <n>` is an **NX command sweep**, not a full desktop replay. `npm run self-check` checks a candidate of ATF from outside the runner. IntelliCAD behaviour is **not trialled**. The day-one NX tester audit is `docs/specs/nx-launch-checklist.md`.
8. In **Tests → Cases**, choose **New Test Case**, fill in the dialog and select **Create Case**. Use **Edit** on a row to change it.
   Alternatively, send the Test Lead `Add a test for C:\Apps\Viewer.exe` in Agent mode. Test Desk writes the draft in **Tests → Cases**. This does not run the test. Engineering is used only if Test Desk cannot perform it.
9. Open **AI** to confirm the LM Studio connection, then **Workforce** to assign work that still needs a person or a model. Agents may create, update, move, and remove wiki pages.
10. When a Computer Use session is requested, **Approve** on the live banner. Sessions never auto-start. Per-push CI stays 100% deterministic (zero LLM calls).

<!-- END docs/getting-started.md -->

<!-- BEGIN docs/user-guide.md -->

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

<!-- END docs/user-guide.md -->

<!-- BEGIN docs/self-test-loop.md -->

# Self-test and improvement loop

ATF checks a candidate of itself from outside the runner, then keeps two loops going on the Test Desk.

The **repair loop** turns each distinct saved failure into one investigation. A failure that reproduces on the same build and configuration becomes a repair for the Software Engineer. Approving that repair enqueues one GitHub Copilot job on an isolated branch. Merge stays on the existing approval. The task closes only after the same case passes on the merge commit, or on a descendant of it, with the same case revision, fixture, and data row.

The **coverage loop** gives the Test Lead a task for each specified workflow the current suite does not prove. A new case that fails then enters the repair loop.

Saving a run writes the tasks. The scripts do not edit product code and do not merge. Per-push CI stays model-free. Computer Use stays stopped until Approve.

## External self-check

`npm run self-check` builds a disposable library, launches `scripts/atf-run.ts`, and judges the candidate from the process exit code, `run.json`, the JUnit file, and the retained evidence files. ATF’s own summary is not the verdict. A bug that turns a failed run green fails this command.

A probe whose id starts with `TC-SELF-` is planted. The self-check passes when ATF reports that failure with the expected exit code, category, report text, rerun command, and evidence. A planted failure that ATF reports correctly does not open a task. A green report of a planted failure fails the self-check and writes a repair task.

| Probe | What a correct report shows |
|-------|-----------------------------|
| `TC-SELF-PASS` | Exit 0 and a clean JUnit file |
| `TC-SELF-DETECT` | Exit 1, `product_failure`, text “Exit code 1” |
| `TC-SELF-FIXTURE` | Exit 2, `fixture_error`, text “before launch”. The NX process is not started |
| `TC-SELF-JOIST` | Exit 1, `product_failure`, the report names joist J-03B, and an evidence file and a rerun command are kept. Mock NX is in the buggy mode and returns one joist |
| `TC-SELF-DRIFT` | Exit 1, `product_failure`, the report names J-03B and `cutLengthMm`. Mock NX is in the fixed mode and returns 3600.4 against a golden of 3600 |
| `TC-SELF-STALE` | Exit 2, `infra_failure`, text “mismatched”. The mock completion nonce does not match the attempt |
| `TC-SELF-TIMEOUT` | Exit 2, `timeout`, text “Timed out” |

The joist, drift, and stale probes use the in-process Mock NX server. They do not stand in for a pass on IntelliCAD. IntelliCAD behaviour stays **not trialled**.

On a full pass the disposable library is deleted. On a failure the path is printed and kept, and the repair task is under `tasks/` in that library, status **founder review**.

The command does not call a model. There is no in-app scheduler. Put it on the same CI schedule as the deterministic suite.

## Where the tasks come from

The desktop Tests runner and `scripts/atf-run.ts` both save a run through the same store. After `run.json` is written, the store opens or updates the failure tasks and the coverage tasks. A problem writing a task does not hide the run. A library with no `organization.json` is left unchanged.

An existing library gains the Software Engineer and the QA Engineer on the first capture, and also when you open the library or run a review. Both sit in Engineering, are virtual, use Model Router, and report to the Test Lead in Management. The Test Lead uses GitHub Copilot with the account default.

| Command | What it writes |
|---------|----------------|
| `npm run self-check` | Runs the seven probes. A disagreement becomes a repair in the disposable library |
| `node --import tsx scripts/atf-self-check.ts --proposal-library <path>` | Copies a self-check disagreement into that library as a repair task |
| `node --import tsx scripts/atf-self-check.ts --review-library <path>` | Reads recent runs in that library and refreshes investigations, repairs, and coverage tasks. Planted `TC-SELF-` cases are skipped |

Tasks are canonical JSON under `<library>/tasks/`. Runs stay under `<library>/testing/runs/<runId>/run.json`. App preferences stay in `%APPDATA%\automated-testing-framework`.

## Repair loop

### 1. Capture and reproduce

One open investigation exists per distinct failure. The signature is the case id, the failure category, and the message with paths, durations, and numbers removed. The same failure again updates that task: occurrence count, run ids, build, fixture, rerun command, and evidence. Saving the same run id again does not raise the count.

The investigation is status **backlog**, assignment lifecycle **accepted**, work kind **general**. The description carries the suggested cause, the build, the fixture when one was recorded, the exact rerun command, and the error text.

### 2. Route by cause

The first suggestion is automatic. The Test Lead confirms or overrides it by setting `fields.causeConfirmed` on the investigation file to one of `atf_defect`, `nx_defect`, `broken_test`, `worker_problem`, `flaky`, or `inconclusive`. The next capture follows that value. The assignee chosen at creation stays until an escalation sends the investigation back to the Test Lead.

| Cause | Who holds it | Repair task |
|-------|----------------|-------------|
| `atf_defect` | Software Engineer | Yes, after the same build and configuration fails twice and a rerun command was recorded. A harness disagreement opens it immediately |
| `nx_defect` | Test Lead, as a reproduction for the NX team | No. The task says to hand over the reproduction and leave ATF’s assertion alone |
| `broken_test` | Scripted Tester | No |
| `worker_problem` | Test Lead | No |
| `flaky` | Test Lead | No |
| `inconclusive` | Test Lead | No |

The suggestion is the first match:

- A confirmed cause on the task.
- The same build and configuration has both a pass and a fail: flaky. A pass on an older build and a fail on today’s build stay a regression.
- `timeout`: inconclusive.
- `fixture_error`: broken test.
- `licence_unavailable` or `aborted`: worker problem.
- The message names both a launcher and a modal: ATF defect.
- `infra_failure`: worker problem.
- An `nx_adapter` case with `product_failure` or `modal_blocked`: NX defect.
- `product_failure` on a case whose folder name includes “atf”, or whose tags include `atf-defect`, and whose id is not a planted `TC-SELF-` id: ATF defect.
- Anything else, including a product failure in the software under test: inconclusive.

A harness disagreement is forced to `atf_defect` even when the case id is planted.

### 3. Repair on an isolated branch

The repair is a child of the investigation. Status is **founder review**. Assignment lifecycle is **awaiting_approval**. Work kind is **software**. The Software Engineer is the assignee and the Test Lead is the supervisor. The rerun command is stored on the reproduction. It is not the evidence that closes the task.

A repair opens after two failures of the same case on the same build and configuration, with a rerun command, when the cause is an ATF defect. A harness disagreement is already a reproduction, so it opens the repair immediately. A pass and a fail on different builds stay a regression investigation until the new build fails twice.

The acceptance criteria on the task are:

1. Use the failing case, or add a smaller regression that fails on the current build for this reason.
2. Repair it on an isolated branch.
3. The independent harness must show the original build failing and the candidate passing for the expected reason, then the relevant suite must pass.
4. Merge stays on the existing approval.
5. Changing an expected result, skipping a case, or quarantining it has to be written on this task before it happens.
6. After merge, rerun the case on that commit. Close this task only when that run passes for the same case revision, fixture, and data row.
7. After three unsuccessful repair jobs, the investigation returns to the Test Lead. Repeated runs of one job count once.

**Dispatch.** Workforce **Dispatch** on that repair claims one job. The job id and attempt id are stored in `<library>/testing/repair-dispatch.json`. The repair moves to **accepted**, and one GitHub Copilot job is queued with the reproduction: case, rerun command, fixture, case revision, data row, and the build that failed. The prompt tells the engineer to run the same harness expectations on the original build and on the branch.

A second Dispatch while that job is **queued**, **running**, or **awaiting merge** returns the same job id and does not start another branch. A failed job can be dispatched again, and that creates a new job id. Three distinct failed job ids set the repair to **revision required** and assign the investigation back to the Test Lead.

`npm run self-check` still only writes the task. It does not dispatch.

### 4. Review, merge, and rerun

The engineer brings the diff and the check results back through the existing review. Merge uses the existing approval. For a repair, that approval records the merge commit and leaves the task open. Marking the review complete without merging does not close it.

Workforce **Complete** stays refused until a saved run of the case has passed and its commit is the merge commit, or `buildMetadata.ancestorCommits` contains that commit. When the reproduction recorded a case revision, fixture, or data row, the passing result has to carry the same values. The passing run id is stored as evidence on the assignment. A pass of an older build, or of a different fixture, does not close the task. Completing the repair also closes the investigation. A software assignment still needs test and diff evidence before Complete succeeds.

If the repair changes the case file or a golden file named by that case, merge stays refused until `fields.expectationChangeAccepted` is set to true on the repair task. The harness still requires a planted failure to be reported as that failure. A green report of a planted failure remains a self-check failure.

## Coverage loop

The Test Lead receives one task per gap, status **backlog**, work kind **general**. The title starts with “Add coverage:”. Each gap is tracked as **missing**, **linked**, **executed**, or **verified**. A case file that mentions the catalogue id is **linked** and the task stays open. A saved run of that case is **executed**. A passing run is **verified**, and the task is then completed. Running the review again does not duplicate an open task.

`nx-intellicad` stays short of verified until the passing run’s host version or runner config names IntelliCAD. A mock pass does not verify it.

These items are already proved by the self-check, so they do not open tasks:

- A passing command exits 0.
- A failing command is `product_failure`.
- A missing fixture fails before launch.
- A timed-out command is a timeout.
- A missing joist is named.
- Cut-length drift is named.
- A stale completion nonce is an infrastructure failure.

These items open a Test Lead task until a passing run verifies them:

| Catalogue id | Workflow |
|--------------|----------|
| `nx-unexpected-selection` | A click whose selection is not the expected member fails the step, names the actual member, and keeps the rerun |
| `tester-author-run-rerun` | A second ATF window authors a case, records a flow, inserts a checkpoint, runs it, inspects the failure, and reruns that row |
| `operator-cancel` | Cancellation leaves a usable desk, the right run status, and an intact seed fixture |
| `operator-crash` | A worker crash is visible, the run is not left looking green, and the next job can start |
| `operator-locator` | A drifted locator stays a review item until a person accepts the repair |
| `operator-hitl` | A Computer Use session stays stopped until Approve, and Stop ends it |
| `nx-intellicad` | A small set on real IntelliCAD, kept labeled **not trialled** until that pass has been run |

Those coverage tasks are the request to add the cases. The second ATF window, the operator checks, and the IntelliCAD pass are not executed by `npm run self-check`.

## End-to-end check

The check that shows the workforce can carry a detected defect through to a verified fix:

1. Introduce a harmless reporting defect that turns one planted failure green.
2. `npm run self-check` fails and writes one repair.
3. Dispatch that repair once. A second Dispatch does not start a second job.
4. The GitHub Copilot job runs on an isolated branch. The independent harness shows the original build failing and the candidate passing for the expected reason.
5. Merge stays on the existing approval. The task stays open.
6. The task closes only after the same case passes on the merge commit.

## Limits

The repair loop assigns the Software Engineer and, after approval, queues one GitHub Copilot job. It does not merge, and it does not mark ATF green by itself. A baseline, a skip, a quarantine, or an expected result changes only after that change is written on the repair task.

An NX assertion failure is a reproduction for the NX team. There is no virtual NX employee, and the loop does not change ATF so the assertion passes.

A case that is supposed to fail, and that ATF reports correctly, is a pass of the self-check.

<!-- END docs/self-test-loop.md -->

<!-- BEGIN docs/configuration.md -->

# Configuration — Automated Testing Framework

## App settings

Desktop settings are stored under `%APPDATA%\automated-testing-framework`. That folder is separate from your library folder. Uninstalling the app does not delete a library folder.

## Library

Workforce smoke-test drafts are written by Test Desk into the open library’s `testing/cases` folder. A Windows executable path reuses a matching desktop target or adds one under `testing/targets`. Check the path before running: authoring does not check whether the executable is installed. Engineering work is a separate assignment created only when Test Desk cannot perform the test.

The library root is chosen in Settings → Library Manager. The folder must be the one that contains `mmg.json` after it has been created. **Update location** records a path you already moved. It does not rewrite the files inside. Library Manager does not install fictional demo organisations.

Organisation for a new library is written to `workforce/organization.json`. The running app applies that file onto the chart and aligns an older file: Test Lead in Management, Software Engineer and QA Engineer in Engineering, and every other employee reporting to the Test Lead. Employees are virtual. Every role defaults to `preferredProviderId` `copilot`; the Test Lead has no pinned model and the other roles use `modelSelection` `router` within Copilot. An explicit LM Studio, OpenAI-compatible, or other provider pin is retained during normal alignment. If the Copilot CLI is missing or login fails, dispatch stops with a blocker instead of choosing another provider.

## LM Studio

1. Install LM Studio and start its local server at `http://127.0.0.1:1234/v1`.
2. Load a chat-capable model.
3. In ATF open **AI → Providers & API Keys** and confirm **LM Studio** (`lm_studio`). No API key is required for that connection.
4. Discover models, then enable **local-first** routing under **Models & Routing**.

If the local server is stopped, chat and basic Computer Use have nothing local to call. That does not silently switch every role onto a paid provider.

## Frontier models

OpenAI, Gemini, and OpenRouter are optional. Add a key only when you want JEV to be able to pick a stronger model for a hard pass. A key in settings is not permission to start Computer Use, and it is not permission to commit the key into the repository or the library tree.

## Computer Use

Browser automation uses Playwright Chromium, installed with `npx playwright install chromium`. Native desktop automation is a separate driver and stays behind the same Approve banner. URL allowlists for browser QA are loopback. Do not widen them in order to test an arbitrary public site from this cut.

## Headless CI

From the repo: `node --import tsx scripts/atf-run.ts --library <path>`. Optional `--suite`, `--case`, `--tag`, `--flow <id> --row <index>`, `--junit`, and `--markdown`. Standard case runs can write the requested JUnit and Markdown files. `--flow` is a separate **NX command sweep**: it runs NX command nodes only, not the flow graph, and writes requested `--junit` and `--markdown` files. A skipped, blocked, or errored NX node fails the row. A green sweep is not evidence that UIA, viewport picks, branches, or subflows ran. Options accept `--name value` or `--name=value`. An unknown option, a missing or empty value, `--row` without `--flow`, or `--suite` or `--flow` combined with other selectors exits 2 and runs nothing. Library fixtures live under `<library>/testing/fixtures/`. An actual viewport pick reads selection from the target’s NX JSON-RPC URL (`nx.getSelection`).

NX JSON-RPC accepts only HTTP or HTTPS URLs with the literal host `127.0.0.1` or `[::1]`. Hostnames (including `localhost`), credentials, alternate IP encodings and redirects are rejected; there is no remote-host allowlist.

**CI compatibility change:** standard case runs exit 0 only when at least one selected case passed and all selected cases passed. Empty selections or any skipped/blocked selected cases now exit 2; product failures exit 1 unless an error or incomplete validation also occurred. Skips remain visible in JUnit alongside a synthetic run-level error. All selected cases are required; split manual/HITL cases into an appropriate workflow rather than suppressing exit 2. The CLI rejects suite job matrices, suite flow references, and `--suite` combined with `--case`, `--tag`, or `--flow`; desktop case runs also reject suite flow references. Existing saved results are not migrated. See [execution contract](engineering/EXECUTION_CONTRACT.md) for scope and limitations, including manual-result review.

A suite whose purpose is **sweep** can be run on an external CI schedule; ATF does not schedule it. A completed **release** suite writes a JSON note and JUnit file under `testing/releases/` even when the run did not pass. These are evidence records, not release approval. A later manual-result edit does not refresh them.

The two loops are described in [Self-test and improvement loop](self-test-loop.md). `npm run self-check` builds a disposable library, runs a small set of cases through `scripts/atf-run.ts`, and decides from the process exit code, the JUnit file, and the files under `testing/runs`. Put that command on the same CI schedule. It does not call a model. Saving a run also writes the failure tasks into that library. `node --import tsx scripts/atf-self-check.ts --review-library <path>` reads recent runs and refreshes those tasks, including coverage gaps for workflows the suite does not prove. Planted self-check cases are skipped. There is no in-app scheduler. `--proposal-library <path>` copies a self-check disagreement into that library as a repair task and adds the Software Engineer role if the desk does not have one. The repair waits in **founder review**. The script does not dispatch and does not merge. Workforce Dispatch on that repair queues one GitHub Copilot job.

## What is not configured here

There is no phone home address, Tailscale port, Buffer connection, or mailing-list setting in the ATF desktop cut. Do not document those as ATF settings.

<!-- END docs/configuration.md -->

<!-- BEGIN docs/reference.md -->

# Reference — Automated Testing Framework

## Names

| Name | Meaning |
|------|---------|
| ATF | Automated Testing Framework, this desktop app |
| Library | The folder that holds `mmg.json` and the records |
| JEV | Model Intelligence routing. Chooses a model per pass. Does not approve Computer Use |
| Management | Department of the Test Lead, who supervises the whole workforce |
| Engineering | Department of the Software Engineer and the QA Engineer |
| Test Desk | Department of the Scripted Tester, Computer Use Operator, and Product Librarian |
| `lm_studio` | Optional local provider at `http://127.0.0.1:1234/v1`. Not pinned on the seeded chart |
| `router` | Stored model selection that the chart shows as JEV |

The window title and product name are Automated Testing Framework (ATF).

## Sidebar and routes

| Screen | Route |
|--------|--------|
| Tests | `/tests` |
| Flows | `/flows` |
| Workforce | `/workforce` |
| Wiki | `/wiki` |
| AI | `/ai` |
| Skills | `/skills` |
| Settings | `/settings` (top bar) |

## Seeded roles

| Role | Template | Drives the product under test |
|------|----------|-------------------------------|
| Test Lead | `test_lead` | No. Management. Supervises the workforce, plans, splits scripted vs GUI, reviews |
| Software Engineer | `software_engineer` | No. Engineering. Fixes ATF on a branch after a proposal is approved |
| QA Engineer | `qa_engineer` | No. Engineering. Verifies that branch. Does not merge unless Approve engineering QA has been granted |
| Scripted Tester | `scripted_tester` | No, while a suite runs. Test Desk. Authors and repairs scripts |
| Computer Use Operator | `computer_use_operator` | Yes, after you Approve. Test Desk |
| Product Librarian | `knowledge_curator` | No. Test Desk. Maintains the software wiki |

The Test Lead’s chart line is **GitHub Copilot · auto** (`preferredProviderId` `copilot`, no pinned model). Other default employees use `modelSelection` `router` with `preferredProviderId` `copilot`, shown as **GitHub Copilot · JEV**. Explicitly pinned non-Copilot providers remain visible and route only through that selected provider.

## Wiki paths inside a library

- `software/overview.md`
- `software/user-manual.md`
- `software/ui-map.md`
- `categories/cad/`, `categories/video-editor/`, `categories/web-app/`, `categories/desktop-app/`
- `projects/ATF/` when the product map has been written into that library

## Repository docs

| File | Role |
|------|------|
| `README.md` | How to run this cut |
| `docs/getting-started.md` | First-run steps |
| `AI-SUPPORT.md` | Generated knowledge base. Do not edit by hand |
| `scripts/mcc-wiki/` | Source pages for the in-library product map |
| `CHANGELOG.md` | ATF changes. The 0.1.0 section is inherited fork history |

## Package names

Workspace packages are still imported as `@mmg/*`. That is an internal name. The product name is Automated Testing Framework.

## Computer Use states

`pending_approval` means the session exists and is waiting. Approve is what allows Playwright or Windows input. Emergency Stop ends the live session. A scripted suite is not a Computer Use session and does not spend a model while it runs.

<!-- END docs/reference.md -->

<!-- BEGIN docs/troubleshooting.md -->

# Troubleshooting — Automated Testing Framework

## The Test Lead accepted a case but nothing started

For an accepted assignment, choose **Dispatch** in the lead’s thread or the Test Desk assignment row. The case belongs to Test Desk, not Engineering. If the target is missing, add it in **Tests → Targets** and retry. If Test Desk cannot author the case, an **Enable Test Desk** assignment appears for the Software Engineer — Dispatch that only when you want a capability change. For a new request, use Agent mode and give a full executable path or the unique name of an existing web or desktop target. Check **Tests → Cases** with filters cleared. A draft is not a passed run.

## The self-check failed

The account of the probes, the repair loop, and the coverage loop is [Self-test and improvement loop](self-test-loop.md). `npm run self-check` disagreed with what ATF reported. Read the FAIL lines. The disposable library path is printed and kept. A repair task for the Software Engineer is under `tasks/` in that library, status **founder review**. It has not changed product code. A planted failure that ATF reported correctly is a pass of the self-check and does not open a task. In a library you use for ordinary runs, each distinct failure is an investigation task. A repeat updates that task instead of opening another one.

## Complete refuses a repair

Workforce **Complete** on a repair says the repair stays open until the case passes on the merge commit, with the same case revision, fixture, and data row recorded on the reproduction. A pass of an older build does not close it. Run the case on that commit and save the run. A passing run can still be blocked by the usual software check until test and diff evidence are on the assignment. Completing the repair closes the linked investigation.

## No library open

The shell asked for entities, coverage, findings, or tasks before a library was open. Closed-library reads return an empty list. Mutations still require an open library. Open or create one in Settings → Library Manager. If the main process was started before that fix, restart the desktop app once so the main bundle matches the source.

## The window is blank in a browser at localhost:5173

That address is the Electron renderer. It expects the preload from the desktop app. Use `npm run supervisor` or `npm run dev` and the Electron window. Do not treat the bare Vite page as the product.

## LM Studio is selected and chat does nothing

Confirm the local server is running at `http://127.0.0.1:1234/v1` and that a chat model is loaded. Then discover models under **AI**. A role with no reachable model does not silently pick another provider.

## Computer Use never starts

That is the default. The session stays on `pending_approval` until you click **Approve**. If you expected a scripted Playwright run, assign that to the Scripted Tester. Scripted runs are not Computer Use and do not wait on the banner.

## Approve is clicked and the browser does not open

Install Chromium for Playwright: `npx playwright install chromium`. Browser QA is loopback-only. A public URL outside that allowlist is refused.

## The org chart is still one Test Desk, or still shows Quality Assurance

Open the library again. ATF puts the Test Lead in **Management**, adds **Engineering** (Software Engineer and QA Engineer) when those seats are missing, and makes every other employee report to the Test Lead. A leftover Quality Assurance department is not removed. New libraries seed Management, Engineering, and Test Desk. All unpinned or legacy Cursor employees migrate to GitHub Copilot; the Test Lead reads **GitHub Copilot · auto** and other defaults read **GitHub Copilot · JEV**. Explicit LM Studio and other provider pins remain unchanged.

## Sidebar groups are still visible

Restart the Electron app after pulling the flat sidebar. The list is Tests, Flows, Workforce, Wiki, AI, Skills. Settings stays in the top bar. Jarvis is not in that list. An old `/jarvis` address opens Workforce.

## CLI skipped my visual flow or Windows UIA case

`scripts/atf-run.ts` is model-free. A `flow`, `computer_use`, or manual **case** is skipped in the standard case runner, so the run is an error and exits 2 even if other selected cases passed. Review the saved results and run the required validation in an appropriate desktop workflow rather than ignoring the exit code. `--flow <id> --row <n>` is a separate **NX command sweep**: it does not execute the full graph, a skipped, blocked, or errored NX node fails the row, and requested `--junit` or `--markdown` files are written. If the CLI exits 2 with "No test was run", check the arguments: unknown options, empty values (such as `--suite ""`), and conflicting selectors are rejected. Run UIA and viewport clicks from **Flows**. A viewport click needs `nxRpcUrl` so ATF can read the selection after the click. Projection-only steps say the selection was not queried.

## Drawing fixture missing before launch

The NX step failed with `fixture_error` and the message says the drawing was missing before launch. Put the DWG under `<library>/testing/fixtures/` at the path on the node (for example `drawings/TwoStorey_OffsetGrid.dwg` or `legacy/legacy-floor.dwg`). The seeded files are placeholders. NX was not started. A licence or modal failure still happens only after the process starts. ATF does not probe a Sentinel dongle.

## NX_SET_SNAP, NX_UNDO, or NX_IMPORT failed

The step says the host has no such command, or “the snap was not applied.” That is a real failure. ATF does not pretend the snap, undo, or import happened. A hung command is retried once; the result says **retry 1 of 1**, then it stops.

## The run does not show the failed drawing

Open the case on the run. The rerun command is on that case. Artifact links open files copied under `testing/runs/<runId>/artifacts/`. A blocked modal also stores a PNG beside the flow step. Approve as golden copies a CSV over the golden file and records who approved it on the run.

## Copy Playwright or Promote Trace shows `prompt() is not supported`

That was the browser prompt, which this desktop window does not provide. Copy Playwright writes the spec through the desktop clipboard. Promote Trace and Record UIA open a box in the window. Restart the app if the console still shows that error.

## Record UIA captured nothing

Keep the NX / desktop window focused for the whole countdown. ATF samples the focused UIA element; clicking back into ATF records ATF instead. Review the draft flow locators before promoting.

## There is no Record button for Windows

Use **Flows → Record UIA** (focus polling) or **Tests → Objects / UIA → Assert**. Promote Trace still compiles pasted Computer Use JSON.

## Library Manager still shows Demo libraries

That catalogue was removed. Restart the desktop app so the renderer matches this source. Emberforge, Meridian, and Watershed are not ATF samples.

## A doc still describes phone, marketing, or an IP library

ATF docs live in `README.md`, `docs/`, `AI-SUPPORT.md`, `CHANGELOG.md`, and `scripts/mcc-wiki/`. Rebuild the knowledge base with `npm run docs:support` after editing a support source. Do not paste stale generated text back.

<!-- END docs/troubleshooting.md -->

<!-- BEGIN docs/FAQ.md -->

# FAQ — Automated Testing Framework

**Why does Send wait after I paste a screenshot?** Workforce waits for pending uploads before sending the attachments still on the message. Completed assignments stop raising stale failure and blocker alerts on the next attention scan.

### 1. What is Automated Testing Framework?

A Windows desktop app for automating tests against web apps and Windows software. You work in one library folder at a time. The sidebar is Tests, Flows, Workforce, Wiki, AI, and Skills. There is no Jarvis screen. Talk to people on Workforce.

### 2. Is ATF a standalone desktop app?

Yes. ATF is a standalone Windows desktop testing suite with its own userData directory and local-first library format.

### 3. What does the sidebar show?

Tests, Flows, Workforce, Wiki, AI, and Skills, as a flat list. There are no Run, Wiki, or Setup group headers. Jarvis is not a screen.

### 4. Where is Settings?

In the top bar. It is not a sidebar item.

### 5. What is a library?

A folder of JSON and Markdown that contains `mmg.json`. That folder is the canonical store. The app does not keep a hidden database as the source of truth. You create or open your own library; ATF does not ship Emberforge / Meridian / Watershed demo organisations.

### 6. Where do app settings live?

`%APPDATA%\automated-testing-framework`. That path is not the library folder.

### 7. Are ATF settings isolated from other apps?

Yes. ATF stores its desktop preferences exclusively in `%APPDATA%\automated-testing-framework`.

### 8. What organisation does a new library start with?

Three departments. **Management** holds the Test Lead, who supervises the whole workforce. **Engineering** holds the Software Engineer and the QA Engineer. **Test Desk** holds the Scripted Tester, the Computer Use Operator, and the Product Librarian. Everyone reports to the same operational chart. All roles default to GitHub Copilot; the Test Lead uses **GitHub Copilot · auto**, and other default roles use **GitHub Copilot · JEV**. Explicit LM Studio, OpenAI-compatible, and other provider pins are preserved.

### 9. What does the Test Lead do?

Sits in Management and supervises the whole workforce. Plans the pass, splits scripted work from GUI work, and reviews results. The Test Lead does not drive the product under test.

In **Agent** mode, `Create a test for C:\Apps\Viewer.exe` goes to **Test Desk** (Computer Use Operator for a GUI or `.exe`, Scripted Tester otherwise). Look in **Tests → Cases** for a draft. Engineering is used only when Test Desk cannot perform that test and the product needs a capability change. Ask and Plan do not save the case. For an accepted assignment that did not start, use **Dispatch**.

### 10. What does the Scripted Tester do?

Authors and repairs Playwright or other algorithmic tests. No model runs while that suite executes. JEV is used only to write or fix the script.

### 11. What does the Computer Use Operator do?

Drives a browser or a Windows desktop for cases a script cannot cover. The session waits until you click Approve. JEV picks a local model or a stronger one for that pass.

### 12. What does the Product Librarian do?

Keeps the software overview, user manual, and UI map true, and keeps category notes separate from facts about ATF. The librarian does not drive the product under test.

### 13. Who chooses the model?

JEV (Model Intelligence). The person still chooses whether Computer Use may run.

### 14. What does JEV mean on the org chart?

The Test Lead uses GitHub Copilot's account default. Every other default employee uses Model Router constrained to GitHub Copilot. The chart reads **GitHub Copilot · JEV**. An employee explicitly pinned to LM Studio or an API provider keeps that provider.

### 15. Why are the seeded roles virtual?

Copilot-constrained Model Router can choose among the models advertised by the installed GitHub Copilot CLI for a pass. LM Studio or an API provider is used only when that employee is explicitly pinned to it. An approved repair still queues one GitHub Copilot job for the Software Engineer. If Copilot is missing or unauthenticated, ATF blocks instead of silently switching providers.

### 16. What is the 80/15/5 split?

About 80% of overall QA effort is scripts with no model, about 15% is Computer Use on LM Studio, and about 5% may use a frontier model. All Computer Use is still human-approved. Per-push CI suites are 100% deterministic (zero LLM calls, no silent model retry on a failed assertion).

### 17. Does a scripted test call a model while it runs?

No. The model is for authoring or repairing the script, not for each step of the suite.

### 18. When does Computer Use start?

After you click **Approve** on the live banner. Until then the session is `pending_approval`. Playwright is not launched and Windows input is not injected.

### 19. What is Emergency Stop?

The control on the same banner that ends a live Computer Use session.

### 20. Which browser does Computer Use use?

Playwright Chromium, installed with `npx playwright install chromium`. Browser QA is limited to loopback URLs.

### 21. Can Computer Use drive a Windows desktop app?

Yes, through the native desktop driver, and only after Approve. Forbidden OS hotkeys still apply.

### 22. What must I fill in the wiki before a UI test?

`software/overview.md`, `software/user-manual.md`, and `software/ui-map.md` for the product under test. Selectors and step limits belong on the UI map.

### 23. Where do software pages live?

In the open library’s knowledge vault, under `software/`. Category packs are under `categories/cad`, `video-editor`, `web-app`, and `desktop-app`.

### 24. What are the category packs?

Notes for a kind of software (CAD, video editor, web app, desktop app). They are not a description of ATF.

### 25. Can workforce employees edit the wiki?

Yes, when their knowledge scope allows it. Writes go through the wiki change path. They cannot open Settings or start Computer Use by clicking the shell.

### 26. Where is Jarvis?

Jarvis is not a screen in ATF. Talk to the Test Lead and the rest of the workforce on **Workforce**. There is no owner-dialog row, no voice button, and no Jarvis model or Jarvis connection on **AI Connection Manager**. An old `/jarvis` address opens Workforce.

### 27. What is the Skills screen?

A bank of written procedures assigned by reference. A skill does not grant a shell or permission to drive the UI.

### 28. How do I connect LM Studio?

Start its server at `http://127.0.0.1:1234/v1`, load a chat model, then confirm the LM Studio provider under **AI** and discover models. Turn on local-first routing under Models & Routing.

### 29. Do I need an API key for LM Studio?

No. Frontier providers are the ones that need a key, and they stay optional.

### 30. When should I add a frontier provider?

When you want JEV to be able to pick a stronger model for a hard pass. Adding a key does not start Computer Use and does not make that model the default.

### 31. How do I start the app in development?

From `F:\Sites\ATF`: `npm install`, `npx playwright install chromium`, then `npm run supervisor` (or `npm run dev`). Node 20 or newer.

### 32. Why did logs say No library open?

The shell queried entities, coverage, findings, or tasks before a library was open. Those reads now return an empty list. Open a library in Settings. Restart the desktop app if the main process is still an older bundle.

### 32a. Where is the test case form?

Open **Tests → Cases** and choose **New Test Case** next to the filters. To change a saved case, choose **Edit** on its row. Both open a dialog. **Cancel** or **Escape** closes it without saving.

### 33. Are Tests and Flows built?

Yes. **Tests (`/tests`)** holds targets, cases (including ENDUROCADD NX with data rows, risk, and a Jira key), suites (purpose smoke, sweep, or release), runs, flake quarantine, visual baselines, and the Windows UIA object spy (**Assert** writes a checkpoint draft). A run shows each case’s rerun command and links files under `testing/runs`. **Clone** copies a case with its fixture and data rows. **Flows (`/flows`)** is the visual workflow studio, including `windows_uia_action` (menu, context menu, tree, grid, standard file dialog), `windows_uia_checkpoint` (including closed), `subflow` inputs, `nx_command`, viewport pick, **Run from this step**, **Record UIA**, and **Load NX examples**. Headless CI is `scripts/atf-run.ts` (HTTP, CLI/Vitest/Playwright, and `nx_adapter` with `{{column}}` data rows). Flow and Computer Use cases are skipped in that CLI. 80/15/5 is the planning estimate for overall QA effort, not a reason to put Vision in the per-push suite. IntelliCAD behaviour is **not trialled**.

### 33a. Can I record a Windows NX session like TestComplete?

Partially. **Flows → Record UIA** polls the focused Windows control for a few seconds and writes a **draft** editable flow (invoke/set_value plus object-repository aliases when locators match). **Tests → Objects / UIA → Assert** adds a checkpoint flow (exists, enabled, name, value, selected, closed) from Spy. Menu, context menu, tree, grid, and the standard Windows file dialog (`#32770`) are actions you can add on the node. Locators stay `AutomationId=` first. This is not TestComplete’s full keyword recorder: keep the NX window focused, then review locators before promoting. Promote Trace opens a box in the window and accepts pasted Computer Use JSON. Copy Playwright copies the spec through the desktop clipboard. IntelliCAD menus are **not trialled**.

### 33b. Does the CLI replay Windows UIA against NX?

UIA clicks stay in the desktop **Flows** runner. `scripts/atf-run.ts --flow <id> --row <n>` is an **NX command sweep**. The report title says so. It runs `nx_command` nodes for that row and does not follow branches, subflows, UIA, or viewport picks. A viewport step with click off is projection only. A viewport step with click on reads `nx.getSelection` from the NX JSON-RPC endpoint after the click or window drag. Snap is `NX_SET_SNAP` and fails clearly if the host has no such command. Real IntelliCAD attach still needs a Windows-worker trial. There is no unattended Windows worker that runs the full flow graph. Suite purpose **sweep** is the command you schedule outside ATF. There is no in-app scheduler.

### 33c. Where is the NX launch checklist?

`docs/specs/nx-launch-checklist.md` in this repository. GitHub Copilot can read that file. It is a repository document, not an application screen in ATF.

### 34. Does ATF include a phone app?

No. `apps/phone-shell` is leftover from the fork and is not launched by `npm run supervisor`.

### 35. Does ATF include marketing, a journal, or an IP explorer?

No. Those screens are not in this desktop cut.

### 36. What are the `@mmg/*` package names?

Internal workspace import names kept from the fork. The product name is Automated Testing Framework.

### 37. Where is the support knowledge base?

`AI-SUPPORT.md` at the repository root. Give that file to an assistant. The pages in `docs/` are the source.

### 38. Can I edit AI-SUPPORT.md by hand?

No. Edit the file under `docs/`, then run `npm run docs:support`. `npm run docs:support:check` fails if the generated file has drifted. `npm run check` includes that check.

### 39. What happens if I uninstall the app?

The library folder is not deleted. It lives wherever you created it, outside the app.

### 40. Who approves a Computer Use session?

The person at the desktop, with the Approve button on the banner. There is no remote phone approval in this cut.

### 41. What should the Product Librarian refuse to merge?

Category-pack notes presented as facts about ATF, and any page that describes phone, marketing, or an IP library as part of this app.

### 42. What must an assistant not invent?

A QA Lead, a Quality Assurance department, a Jarvis screen, a Computer Use session that starts itself, a phone client, a self-check that merged its own fix, or any screen that does not exist in ATF. The seeded Software Engineer and QA Engineer are real Engineering roles. A repair waits in **founder review** until a person approves it. The QA Engineer does not merge unless Approve engineering QA has been granted.

### 43. How does ATF check itself?

The full account is [Self-test and improvement loop](self-test-loop.md). `npm run self-check` builds a disposable library and runs `scripts/atf-run.ts` against a passing command, a command that exits 1, a missing drawing, a timeout, a mock framing export with joist J-03B missing, a cut-length drift, and a stale completion signal. The script reads the exit code, the JUnit file, and the saved evidence. Those planted failures make the self-check pass when ATF reports them. A green report of a planted failure fails the self-check and writes a repair task for the Software Engineer. Saving any other failed run opens one investigation for that distinct failure and updates it if the same failure happens again. The Test Lead’s route is an ATF repair, an NX reproduction, a broken test or fixture, or an open investigation for a worker problem or a flaky result. The Test Lead also receives a task for each specified workflow the suite does not prove yet, including an unexpected selection, a second ATF window, cancellation, crash recovery, locator review, and Computer Use approval. Nothing is merged. Dispatch on that repair queues one GitHub Copilot job and will not queue a second while the job is open. Workforce **Complete** stays refused until the case passes on the merge commit with the same case revision, fixture, and data row. A case that only mentions a catalogue id is linked, not verified. A second ATF window driven by Playwright, and a pass on real IntelliCAD, are **not** part of this command.

### 44. What does the QA Engineer do?

During independent review, the engineer’s status can show **QA reviewing** with the reviewer’s name.

Sits in Engineering next to the Software Engineer and reports to the Test Lead. Verifies the branch independently: reads the diff and the checks, and does not edit the branch. Does not merge unless you grant Approve engineering QA. Uses Model Router.

<!-- END docs/FAQ.md -->

<!-- BEGIN docs/architecture-overview.md -->

# Architecture overview — Automated Testing Framework

ATF is an Electron desktop app. The renderer is Vite. Domain rules live in `packages/domain` and must not import Electron or React. Record shapes live in `packages/schemas`. The desktop shell is `apps/desktop`.

The open library is the canonical store: human-readable JSON and Markdown. Generated indexes under `.generated/` can be rebuilt. There is no SQLite database as the source of truth.

Main-process services open the library and answer IPC. A read for entities, coverage, findings, or tasks returns an empty list when no library is open. Writes still require an open library. Renderer queries should also wait until the library status is open.

A new library’s chart is Management (Test Lead, supervising the whole workforce), Engineering (Software Engineer and QA Engineer), and Test Desk (Scripted Tester, Computer Use Operator, Product Librarian). Opening a library aligns an older chart to that reporting line. Workforce routing is in the domain package. Wording that asks for computer use is assigned to the Computer Use Operator when that employee is active, and the dispatch path is a tool loop because the role has the `computer_use` capability. Wording that asks for a Playwright or algorithmic test is assigned to the Scripted Tester. The Test Lead does not hold standing authority to delegate as a separate product mode.

Computer Use has two engines behind one approval gate: Playwright on loopback, and a native Windows driver. Both stay idle until Approve.

Deterministic tests live under `<library>/testing/` (targets, cases, suites, runs, fixtures, flows, object maps). The desktop **Tests** and **Flows** screens and `scripts/atf-run.ts` share that store. Per-push CI does not call a model. `scripts/atf-self-check.ts` launches that runner and decides from the process exit code, the JUnit file, and the retained files. A saved failure becomes an investigation task. A reproduced ATF defect also becomes a repair task that waits for approval. Dispatch queues one GitHub Copilot job. Workforce Complete on that repair stays refused until the case passes on the merge commit with the same case revision, fixture, and data row. The self-check command does not merge. The account of both loops is [Self-test and improvement loop](self-test-loop.md).

The in-app product map is Markdown under `scripts/mcc-wiki/`. Filling it into a library writes `projects/ATF/`. The support knowledge base is generated from `docs/` into `AI-SUPPORT.md`.

`apps/phone-shell` is leftover from the fork. `npm run supervisor` does not build or launch it.

<!-- END docs/architecture-overview.md -->

<!-- BEGIN docs/roadmap.md -->

# Roadmap — Automated Testing Framework

## This cut

- Desktop shell with Tests, Flows, Workforce, Wiki, AI, Skills, and Settings. Jarvis is not a screen.
- Test Targets, cases, suites, runs, headless CI (`scripts/atf-run.ts` for HTTP, CLI/Playwright/Vitest, and `nx_adapter`), visual Flows (desktop UIA/NX nodes), Windows UIA Spy, visual baselines, flake quarantine, and NX adapter (`.scr` batch + optional HTTP JSON-RPC). See **Shipped but not NX-trialled** below.
- Workforce seed and JEV routing use GitHub Copilot by default so all normal roles share one internally available runtime. The Test Lead is in Management and uses Copilot's account default; other roles use Copilot-constrained Model Router. Explicitly pinned LM Studio and API providers remain available for opt-in testing. The Software Engineer and the QA Engineer are in Engineering. `npm run self-check` is the external gate for a candidate build: it reads exit codes, JUnit, and evidence itself. A distinct failure becomes an investigation task. A reproducible ATF defect becomes a repair task in founder review. The Test Lead also gets coverage tasks for workflows the suite does not prove. The script does not merge.

- Computer Use with a human Approve step and Emergency Stop.
- Software wiki stubs and category packs.
- Library Manager for libraries you open or create. No shipped Demo libraries catalogue.

## Shipped but not NX-trialled

These exist in domain, desktop, and CLI code. They are **not** a claim that a tester has replayed a real ENDUROCADD NX ribbon, dropdown, or MFC dialog on a Windows worker, or that a known-bad vs fixed NX build has been compared in IntelliCAD.

- Windows UIA **replay actions** (`invoke`, `set_value`, `select_item`, `send_keys`, `wait_control`, `menu`, `context_menu`, `tree_select`, `grid_select`, and the standard `#32770` file picker) and unexpected-modal polling — executed from **Flows** in the desktop app, not from `scripts/atf-run.ts`. A blocked modal stores the dialog text and a PNG next to the step. **Not trialled** on IntelliCAD.
- NX `.scr` generation with a run-specific completion nonce, optional loopback JSON-RPC, Mock NX server (red-on-buggy / green-on-fixed in unit tests), `AssertionPack` (member counts, unit tolerances, golden CSV/JSON).
- Disposable fixtures, failure categories, visual baselines, flake quarantine, JUnit / Markdown PR reports, rerun CLI copy.

**NX milestone (verify before more authoring UI):** (1) Port one TestComplete case that uses an awkward NX dropdown or modal; add a checkpoint; diagnose a seeded failure from run evidence; rerun model-free. (2) Run a separate engineering regression through the shipped NX adapter against a known-bad and fixed build and confirm the report names the drawing or export difference.

## Tester workflow now in this cut (still needs NX trial)

- **Record UIA** on Flows: polls focused Windows UIA controls and compiles a **draft** editable flow (actions mapped to object-repository aliases when locators match). Not a full Win32 hook / keyword recorder; keep NX focused while recording.
- **Assert** on Spy: creates a draft `windows_uia_checkpoint` flow (exists / enabled / disabled / name / value / selected / closed) without writing code.
- **Subflow** node: call another saved flow by id (no self-recursion). Optional `name={{value}}` lines are passed into the child. **Run from this step** starts the desktop graph at the selected node.
- **Data rows** on `nx_adapter` cases: `dataColumns` / `dataRows` with `{{column}}` interpolation; CLI expands rows independently.
- Checkpoint / UIA action results include `matchedControl`, expected, and actual.

## NX coverage in this cut (still needs an IntelliCAD trial)

- **Reusable framing checks** on an NX node: member count (lists the member ids), section, cut length, `lengthMm`, `angleDeg`, point distance, support relationships, save/reopen, unchanged members outside the filter, an expected diagnostic, and an exported cut list. A missing dump field fails as “model dump has no lengthMm”. The golden file is the independent check. A failure names the member and the value that changed.
- **Known view, undo, redo, import, and a second drawing** are fields on the NX node (`NX_SET_VIEW`, `NX_UNDO`, `NX_REDO`, `NX_IMPORT`). A host without that command fails the step. **Not trialled** on IntelliCAD.
- **Data rows on a flow.** One workflow runs once per DWG/option row in the desktop runner. `scripts/atf-run.ts --flow <id> --row <n>` is an **NX command sweep**: it runs `nx_command` nodes only and labels the report that way. A green sweep does not mean UIA, viewport picks, branches, or subflows ran. A skipped NX node does not count as passing, and requested JUnit/Markdown files are written. Suite purpose **sweep** is what you schedule in CI. There is no in-app scheduler. A completed **release** suite writes `testing/releases/<runId>.json` with the JUnit path and artifact paths whether passing or not; it is an evidence snapshot, not release approval.
- **NX Viewport Pick.** The expected member is resolved from drawing properties, then a world point is projected. Window mode projects two corners and drags. Snap sends `NX_SET_SNAP` and fails if NX has no such command. An ambiguous filter lists the member ids unless you set an entity id inside that set. With click off, the step is **projection only** and says the selection was not queried. With click on, ATF clicks or drags and then calls `nx.getSelection` on the NX JSON-RPC endpoint. Capture plot baseline stores a PNG the same way a browser visual diff does. Approve overwrites that PNG. Supervised Computer Use remains the path for a step that needs visual judgement. **Not trialled** on IntelliCAD.
- **New libraries** include eight NX examples (dropdown, command regression, viewport pick, data-driven framing, cut list, save/reopen, legacy drawing, blocking dialog). **Flows → Load NX examples** writes the same files into a library that already exists. Replace the placeholder DWGs before a trial. The legacy example checks that the file opens and the member count is stable. It is not a migration engine.
- **Tests** shows each case rerun command and links artifact files under `testing/runs`. Approve as golden writes the actual CSV over the golden and records who approved it. Clone copies the case, fixture, and data rows. Case risk and a Jira key sit beside the folder. A second executable on the target runs the case twice and the summary names flipped assertions. A hung command is retried once; the result says **retry 1 of 1**. A missing drawing fails with `fixture_error` before NX starts. ATF does not probe a licence dongle. Profile and template names are printed on the report.

**Flows → Load NX examples** and **NX framing showcase** are the desktop proofs. The command sweep is the separate proof across drawing rows. Edit the expected members before treating either as a regression. Rows that need IntelliCAD stay **not trialled**.

Still not shipped: pause/step-through debugger, CLI replay of UIA clicks, TestExecute-style remote agent farm, an in-app scheduler, a CAD geometry kernel, a second ATF window driven by Playwright, operator-control checks for cancel and crash recovery, and a self-check pass on real IntelliCAD.

## Not in this cut

- A phone client.
- Marketing, news, channel, journal, IP explorer, Daily Checks, or an audience review board as ATF screens.
- Fictional Emberforge / Meridian / Watershed demo organisations.

Do not document those as available. Per-push CI is 100% deterministic. 80/15/5 is the planning estimate for overall QA effort.

<!-- END docs/roadmap.md -->

<!-- BEGIN docs/development.md -->

# Development — Automated Testing Framework

Requires Node 20+.

```powershell
cd F:\Sites\ATF
npm install
npx playwright install chromium
npm run supervisor
```

`npm run dev` starts electron-vite without the supervisor. `npm run typecheck` checks schemas, the domain project, and the desktop app. `npm run test` checks that every test file is collected and that every skip is listed in `tests/quarantine.json`, then runs the whole Vitest suite. The gate parses chained Vitest and Playwright modifiers; each quarantine entry names the environment variable or platform that enables it, for example `JOURNAL_R2_LIVE=1`. `npm run verify` runs the support-doc check, typecheck, lint, tests and build, which is the same gate CI runs on every push and pull request to `main`.

The renderer hot-reloads. Domain and main-process changes often need a restart before the Electron main bundle matches the source. User data for development is `%APPDATA%\automated-testing-framework`.

## Documentation

Support pages live in `docs/`. `AI-SUPPORT.md` is generated. The self-test and the two improvement loops are [Self-test and improvement loop](self-test-loop.md).

```powershell
npm run docs:support
npm run docs:support:check
```

Edit the source file, including `docs/FAQ.md` when the behaviour is something a person would ask, then rebuild. Do not hand-edit `AI-SUPPORT.md`. User-visible changes require those source edits in the same change as the product change. `npm run check` includes `docs:support:check`.

The library product map is `scripts/mcc-wiki/*.md`. Those pages describe ATF and are copied into a library vault as `projects/ATF/` by the architecture fill scripts.

## Layout

| Path | What it is |
|------|------------|
| `apps/desktop` | Electron main, preload, renderer |
| `packages/domain` | Library, workforce, wiki, testing suite, Computer Use rules |
| `packages/schemas` | JSON Schema for records |
| `docs/` | Support sources |
| `scripts/mcc-wiki/` | In-library product map |

Do not add Express, Next.js, Docker, or SQLite-as-canonical for this cut. AI output that would change canonical records stays a proposal until a person applies it. Computer Use stays human-approved even when a proposal is accepted.

<!-- END docs/development.md -->

<!-- BEGIN docs/hitl-protocol.md -->

# Human approval — Computer Use

Computer Use is human-in-the-loop. Creating a session is not permission to inject input.

## States

1. A person or a routed assignment asks the Computer Use Operator to drive a browser or a Windows app.
2. The session is stored as `pending_approval`.
3. Playwright is not launched. Native keyboard and mouse input are not sent.
4. The desktop shows a live banner with **Approve** and **Emergency Stop**.
5. Approve allows that session to run, still inside the URL allowlist and the forbidden-hotkey rules.
6. Emergency Stop ends the live session.

JEV may already have chosen LM Studio or a frontier model before the banner appears. That choice is about cost and quality. It is not approval.

## What approval is not

- Accepting a wiki edit does not approve Computer Use.
- Dispatching the Scripted Tester does not approve Computer Use. A scripted suite runs without a model and without the banner.
- Saving an API key does not approve Computer Use.
- There is no phone button in this cut that approves a session remotely.

If a document from the fork describes publication approvals, Buffer, or a mailing list, that protocol is not this one. ATF’s approval gate is the Computer Use banner.

<!-- END docs/hitl-protocol.md -->
