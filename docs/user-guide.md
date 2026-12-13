# User guide — Automated Testing Framework

The window is one library. The sidebar is a flat list: **Tests**, **Flows**, **Workforce**, **Jarvis**, **Wiki**, **AI**, **Skills**. **Settings** is in the top bar, not a sidebar group. There are no Run, Wiki, or Setup headings.

## Tests & Flows

- **Tests (`/tests`)** manages Targets (with live health probes), Cases (HTTP API, Playwright, Vitest, CLI, Visual Flows, NX `.scr` / RPC with CSV data rows, Computer Use, Manual), Suites, Runs & Reports (JUnit XML / Markdown copy, failure classification, flake quarantine, visual baselines), and the **Objects / UIA** Element Spy (**Assert** checkpoint, self-healing repository).
- **Flows (`/flows`)** provides a visual node canvas (`@xyflow/react`) for composing multi-step workflows (HTTP, Browser, CLI, UIA action/checkpoint, Subflow, NX Command, Visual Diff, Accessibility Audit, Perf Budget, Branch, Assertion, HITL Computer Use, and Flowise/Webhook bridge), **Record UIA**, **Load NX examples**, **Run from this step**, and exporting deterministic Playwright TypeScript.
- **Headless CI (`scripts/atf-run.ts`)** runs deterministic HTTP, CLI/Vitest/Playwright, and `nx_adapter` cases (including data-driven drawing rows) with zero LLM calls and outputs JUnit XML and Markdown PR summaries. `--flow <id> [--row <n>]` is an **NX command sweep**: NX command nodes only, labeled as such in the report. It does not run UIA, viewport picks, branches, or subflows.
- **Self-check (`npm run self-check`)** launches that runner against a disposable library and reads the exit code, JUnit file, and saved evidence itself. A planted failure, such as a missing joist, makes the self-check pass when ATF reports it. A report that turns that failure green fails the self-check and writes a repair task for the Software Engineer. The task waits for approval. The script does not edit the product or merge. Both loops are described in [Self-test and improvement loop](self-test-loop.md).
- **Record UIA**, **Assert** (Spy), **NX framing showcase**, and **Load NX examples** produce flows a tester can edit. New libraries already contain the eight NX examples. The NX node can set a known view, an expected diagnostic, save/reopen, unchanged-outside, geometry fields from the model dump, undo/redo, import, and a second drawing. The golden file is the independent check. A UIA step can name an expected dialog and button. A checkpoint can wait until a control is closed. Viewport pick can be a point or a window, with snap, and can store a plot baseline. Edit expected counts before running on NX. IntelliCAD behaviour is **not trialled**.

## Library

Settings → Library Manager opens, creates, renames, or relocates a library. It lists only libraries you open or create — there is no Demo libraries catalogue. A library folder contains `mmg.json` and the records. Creating a library seeds:

- A **Test Desk** department.
- **Test Lead** — plans the pass, splits scripted work from GUI work, and reviews results. Does not drive the product under test.
- **Scripted Tester** — authors and repairs Playwright or other algorithmic tests. No model runs while that suite executes. JEV is used only to write or fix the script.
- **Computer Use Operator** — drives a browser or a Windows desktop for cases scripts cannot cover. The session stays pending until you approve it. JEV picks a local model or a stronger one for that pass.
- **Software Engineer** — after you approve a repair task, adds a regression that fails on the current build and implements the fix on a branch. Does not mark a run passed, and does not change the external harness, baselines, skips, or quarantines unless that repair task names the change.
- **Product Librarian** — keeps `software/overview.md`, `software/user-manual.md`, and `software/ui-map.md` true, and keeps category notes separate from this product’s facts. Does not drive the product under test.

The other roles report to the Test Lead. Each employee is virtual and uses model selection **JEV**. The Software Engineer homes on Cursor. The others home on LM Studio (shown on the chart as Lm Studio · JEV).

## Workforce

Pick a person and write to them. Dispatch is what calls a model. A request that asks to drive the UI, click through a screen, or run a GUI test is routed to the Computer Use Operator when that role is active. A software request sent to someone who cannot write code is routed to the Software Engineer. A request you send to the Scripted Tester stays with the Scripted Tester. The Test Lead plans and reviews. Saving a failed run opens one investigation task for that distinct failure, with the build, fixture, rerun command, and evidence. A repeat updates the same task. An ATF defect with a rerun command also opens a repair task for the Software Engineer and leaves it in **founder review** until you approve it. An NX assertion failure stays with the Test Lead as a reproduction for the NX team. A broken fixture goes to the Scripted Tester. A timeout, a worker problem, or a case that both passes and fails stays open for investigation. The Test Lead also gets a task for each specified workflow the suite does not prove yet. Approving a repair is what allows the branch change. Workforce **Complete** on that repair stays refused until the latest rerun of the case passes, and until the assignment has the test and diff evidence a software task already requires. Completing the repair also closes the investigation. Three unsuccessful repair attempts return the investigation to the Test Lead.

Employees with wiki scope can create, update, move, and remove vault pages. They cannot click the sidebar, open Settings, or start Computer Use.

## Wiki

The vault is Markdown inside the open library. New libraries start with:

- `software/overview.md`
- `software/user-manual.md`
- `software/ui-map.md`
- Category packs under `categories/cad`, `categories/video-editor`, `categories/web-app`, and `categories/desktop-app`

Fill the software pages before you ask anyone to drive the product. The UI map is where selectors and step limits belong. Category packs describe a kind of software. They are not a description of ATF itself.

A product map for ATF can live under `projects/ATF` in the same vault. The sources for that map are `scripts/mcc-wiki/` in this repository.

## Jarvis

Jarvis is the owner dialog. It is not a second workforce and it does not bypass Approve on Computer Use.

## Skills

Skills are written procedures assigned by reference. Installing a skill does not grant a shell, a filesystem, or the right to start Computer Use.

## AI

**Providers & API Keys** holds connections. The default is LM Studio at `http://127.0.0.1:1234/v1`, with no API key. **Models & Routing** is where local-first routing is turned on. Frontier providers stay optional for the small share of passes that need them.

## Computer Use

A session is created in `pending_approval`. Playwright Chromium is not launched, and Windows input is not injected, until you click **Approve** on the live banner. **Emergency Stop** is on the same banner. Browser QA is limited to the loopback allowlist. Forbidden OS hotkeys still apply.

## Settings

Settings holds the library path, the display name, branding, and web access for this desktop app. App preferences live in `%APPDATA%\automated-testing-framework`.
