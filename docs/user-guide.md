# User guide — Automated Testing Framework

The window is one library. The sidebar is a flat list: **Tests**, **Flows**, **Workforce**, **Jarvis**, **Wiki**, **AI**, **Skills**. **Settings** is in the top bar, not a sidebar group. There are no Run, Wiki, or Setup headings.

## Tests & Flows

- **Tests (`/tests`)** manages Targets (with live health probes), Cases (HTTP API, Playwright, Vitest, CLI, Visual Flows, NX `.scr` / RPC with CSV data rows, Computer Use, Manual), Suites, Runs & Reports (JUnit XML / Markdown copy, failure classification, flake quarantine, visual baselines), and the **Objects / UIA** Element Spy (**Assert** checkpoint, self-healing repository).
- **Flows (`/flows`)** provides a visual node canvas (`@xyflow/react`) for composing multi-step workflows (HTTP, Browser, CLI, UIA action/checkpoint, Subflow, NX Command, Visual Diff, Accessibility Audit, Perf Budget, Branch, Assertion, HITL Computer Use, and Flowise/Webhook bridge), **Record UIA**, and exporting deterministic Playwright TypeScript.
- **Headless CI (`scripts/atf-run.ts`)** runs deterministic HTTP, CLI/Vitest/Playwright, and `nx_adapter` cases (including data-driven drawing rows) with zero LLM calls and outputs JUnit XML and Markdown PR summaries. `--flow <id> [--row <n>]` replays the **NX command nodes** in a saved flow, one result and rerun command per data row. It does not click UIA or the viewport.
- **Record UIA**, **Assert** (Spy), and **NX framing showcase** produce draft flows. The showcase opens a fixture, sets a framing option, checks members, and compares a cut list. Edit expected counts and sections before running it on NX. A flow CSV runs that same workflow across drawings.

## Library

Settings → Library Manager opens, creates, renames, or relocates a library. It lists only libraries you open or create — there is no Demo libraries catalogue. A library folder contains `mmg.json` and the records. Creating a library seeds:

- A **Test Desk** department.
- **Test Lead** — plans the pass, splits scripted work from GUI work, and reviews results. Does not drive the product under test.
- **Scripted Tester** — authors and repairs Playwright or other algorithmic tests. No model runs while that suite executes. JEV is used only to write or fix the script.
- **Computer Use Operator** — drives a browser or a Windows desktop for cases scripts cannot cover. The session stays pending until you approve it. JEV picks a local model or a stronger one for that pass.
- **Product Librarian** — keeps `software/overview.md`, `software/user-manual.md`, and `software/ui-map.md` true, and keeps category notes separate from this product’s facts. Does not drive the product under test.

The other three roles report to the Test Lead. Each employee is virtual, homes on LM Studio, and uses model selection **JEV** (shown on the chart as Lm Studio · JEV).

## Workforce

Pick a person and write to them. Dispatch is what calls a model. A request that asks to drive the UI, click through a screen, or run a GUI test is routed to the Computer Use Operator when that role is active. A request to add or repair a Playwright test is routed to the Scripted Tester. The Test Lead plans and reviews.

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
