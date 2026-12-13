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
  - Jarvis
  - Skills
  - AI
  - Computer Use
  - Settings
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
  - No library open
  - The window is blank in a browser at localhost:5173
  - LM Studio is selected and chat does nothing
  - Computer Use never starts
  - Approve is clicked and the browser does not open
  - The org chart still shows Quality Assurance
  - Sidebar groups are still visible
  - CLI skipped my visual flow or Windows UIA case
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
    - 15. Why is every seeded role virtual and on LM Studio?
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
    - 26. What is Jarvis?
    - 27. What is the Skills screen?
    - 28. How do I connect LM Studio?
    - 29. Do I need an API key for LM Studio?
    - 30. When should I add a frontier provider?
    - 31. How do I start the app in development?
    - 32. Why did logs say No library open?
    - 33. Are Tests and Flows built?
    - 33a. Can I record a Windows NX session like TestComplete?
    - 33b. Does the CLI replay Windows UIA against NX?
    - 34. Does ATF include a phone app?
    - 35. Does ATF include marketing, a journal, or an IP explorer?
    - 36. What are the `@mmg/*` package names?
    - 37. Where is the support knowledge base?
    - 38. Can I edit AI-SUPPORT.md by hand?
    - 39. What happens if I uninstall the app?
    - 40. Who approves a Computer Use session?
    - 41. What should the Product Librarian refuse to merge?
    - 42. What must an assistant not invent?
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
| What is this app? | Product · FAQ 1 |
| Docs look outdated or stale | Product · FAQ 2 · Troubleshooting · FAQ 38 |
| Where did the sidebar groups go? | User guide · FAQ 3 |
| Cannot find Tests or Flows | User guide · FAQ 3 · FAQ 33 |
| Library Manager still shows Demo libraries | Troubleshooting · FAQ 5 |
| Record UIA captured nothing / CLI skipped a flow | Troubleshooting · FAQ 33a · FAQ 33b |
| Cannot find Settings | User guide · FAQ 4 |
| No library open | Troubleshooting · FAQ 32 |
| Blank page at localhost:5173 | Troubleshooting · FAQ 31 |
| New library has the wrong team | User guide · FAQ 8 |
| Chart says Lm Studio · JEV | Reference · FAQ 14 |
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
- Describe only the desktop testing suite screens: Tests, Flows, Workforce, Jarvis, Wiki, AI, Skills, and Settings. Do not invent phone clients, marketing tools, journals, or IP catalogues.
- Internal packages are still named `@mmg/*`. That is not the product name.

## Facts you should keep

- Sidebar: Tests, Flows, Workforce, Jarvis, Wiki, AI, Skills. Settings is in the top bar.
- A new library seeds a Test Desk: Test Lead, Scripted Tester, Computer Use Operator, Product Librarian. All virtual. Home provider LM Studio. Model selection JEV. There is no Demo libraries catalogue.
- JEV chooses the model. JEV does not approve input. Computer Use stays `pending_approval` until the person clicks Approve. Emergency Stop is on the same banner.
- Per-push CI is 100% deterministic (zero LLM calls). 80/15/5 is the planning estimate for overall QA effort. Tests (`/tests`), Flows (`/flows`), and `scripts/atf-run.ts` are shipped. Record UIA and Spy Assert create **draft** flows. Flow data rows and `--flow --row` replay NX checks across drawings; they do not click UIA. NX framing showcase is a draft to edit before an IntelliCAD trial. Do not claim a real NX trial unless the person has run IntelliCAD.
- The software wiki (`software/overview.md`, `user-manual.md`, `ui-map.md`) describes the product under test, not ATF, unless the page says so. Category packs are genre notes.

## What you must not do

- Do not invent a phone client, Tailscale home server, Buffer connection, mailing list, or audience review board for ATF.
- Do not say a Computer Use session starts automatically.
- Do not tell the person to edit `AI-SUPPORT.md` by hand. The source files are under `docs/`. Rebuild with `npm run docs:support`. Follow `.cursor/rules/support-docs.mdc` whenever behaviour that users can see or recover changes.
- Do not invent screens that are not in the ATF sidebar or top bar. Say when a feature is outside the current cut.
- If the knowledge base and the open library disagree, say both and prefer the library the person has open for their data, and this file for what the product is.

<!-- END docs/ai-assistant-instructions.md -->

<!-- BEGIN docs/product.md -->

# Automated Testing Framework

Automated Testing Framework (ATF) is a Windows desktop app for automating tests against web apps and Windows desktop software. You open one library at a time. That library is a folder of JSON and Markdown on disk. The files are the records.

ATF is a desktop-only testing suite with Tests, Flows, Workforce, Jarvis, Wiki, AI, Skills, and Settings. Legacy code for unrelated modules may still exist in the repository; it is not part of the product.

## What a person can do

- Create or open a library, and rename it or point at a folder that moved. Library Manager lists only libraries on this computer (and paired home-server libraries). It does not ship fictional demo organisations.
- Define **Test Targets**, **Test Cases** (HTTP API, Playwright, Vitest, CLI, Visual Flows, NX `.scr` / RPC with data rows, Computer Use, Manual), and **Test Suites** in **Tests (`/tests`)**, inspect runs, export JUnit/Markdown, quarantine flaky cases, and inspect Windows controls with the **UIA Element Spy** (**Assert** for checkpoints).
- Build and run visual test graphs in **Flows (`/flows`)** with Record UIA, UIA checkpoints, subflows, NX framing checks, a drawing matrix, viewport pick, Visual Diff, Accessibility Audit, Perf Budget, and Playwright TypeScript export. **NX framing showcase** drafts the end-to-end NX workflow.
- Run deterministic regression suites headlessly in CI via `scripts/atf-run.ts` with zero LLM calls.
- Staff and talk to the Test Desk: Test Lead, Scripted Tester, Computer Use Operator, and Product Librarian.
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

- An Android phone shell, Tailscale home server, or `/#/phone` UI as a supported ATF feature.
- A marketing, news, channel, journal, or IP-catalogue product.
- A default organisation of a Quality Assurance department with a QA Lead and a QA Engineer.
- Computer Use that starts by itself.

<!-- END docs/product.md -->

<!-- BEGIN docs/getting-started.md -->

# Getting started — Automated Testing Framework

1. `cd F:\Sites\ATF` then `npm install`.
2. `npx playwright install chromium` (browser Computer Use).
3. Start LM Studio’s local server at `http://127.0.0.1:1234/v1` if you want zero-token chat / basic Computer Use.
4. `npm run supervisor` (or `npm run dev`).
5. Create or open a library from Settings → Library Manager. There are no shipped demo organisations. A Test Desk (Test Lead, Scripted Tester, Computer Use Operator, Product Librarian) and a software wiki are seeded. JEV chooses the model per pass.
6. Open **Wiki** and fill `software/overview.md`, `software/user-manual.md`, and `software/ui-map.md`. Copy a pack under `categories/` when the product is CAD, a video editor, a web app, or a desktop app.
7. Open **Tests** to define targets, cases, and suites (NX cases can use a CSV of drawings), or **Flows** to draw a workflow, **Record UIA**, or load **NX framing showcase**. Run a model-free suite with `node --import tsx scripts/atf-run.ts --library <path>`. Add `--flow <id> --row <n>` to rerun one drawing row’s NX checks.
8. Open **AI** to confirm the LM Studio connection, then **Workforce** to assign work that still needs a person or a model. Agents may create, update, move, and remove wiki pages.
9. When a Computer Use session is requested, **Approve** on the live banner. Sessions never auto-start. Per-push CI stays 100% deterministic (zero LLM calls).

<!-- END docs/getting-started.md -->

<!-- BEGIN docs/user-guide.md -->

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

<!-- END docs/user-guide.md -->

<!-- BEGIN docs/configuration.md -->

# Configuration — Automated Testing Framework

## App settings

Desktop settings are stored under `%APPDATA%\automated-testing-framework`. That folder is separate from your library folder. Uninstalling the app does not delete a library folder.

## Library

The library root is chosen in Settings → Library Manager. The folder must be the one that contains `mmg.json` after it has been created. **Update location** records a path you already moved. It does not rewrite the files inside. Library Manager does not install fictional demo organisations.

Organisation for a new library is written to `workforce/organization.json`. The running app applies that file onto the chart. Employees are virtual. `modelSelection` of `router` means JEV. `preferredProviderId` of `lm_studio` is the home provider.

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

From the repo: `node --import tsx scripts/atf-run.ts --library <path>`. Optional `--suite`, `--case`, `--tag`, `--flow <id> --row <index>`, `--junit`, and `--markdown`. `--flow` replays NX command nodes for that flow’s data rows. It does not click the NX window. Library fixtures live under `<library>/testing/fixtures/`.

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
| Test Desk | The seeded department |
| `lm_studio` | Home provider id for the seeded roles |
| `router` | Stored model selection that the chart shows as JEV |

The window title and product name are Automated Testing Framework (ATF).

## Sidebar and routes

| Screen | Route |
|--------|--------|
| Tests | `/tests` |
| Flows | `/flows` |
| Workforce | `/workforce` |
| Jarvis | `/jarvis` |
| Wiki | `/wiki` |
| AI | `/ai` |
| Skills | `/skills` |
| Settings | `/settings` (top bar) |

## Seeded roles

| Role | Template | Drives the product under test |
|------|----------|-------------------------------|
| Test Lead | `test_lead` | No. Plans, splits scripted vs GUI, reviews |
| Scripted Tester | `scripted_tester` | No, while a suite runs. Authors and repairs scripts |
| Computer Use Operator | `computer_use_operator` | Yes, after you Approve |
| Product Librarian | `knowledge_curator` | No. Maintains the software wiki |

Chart line for a seeded role: **Lm Studio · JEV**.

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

## The org chart still shows Quality Assurance

That was the previous seed. New libraries get a Test Desk. An existing library keeps `workforce/organization.json` until that file is updated. The chart label for JEV is **Lm Studio · JEV**, not a hard-coded model id.

## Sidebar groups are still visible

Restart the Electron app after pulling the flat sidebar. The list is Tests, Flows, Workforce, Jarvis, Wiki, AI, Skills. Settings stays in the top bar.

## CLI skipped my visual flow or Windows UIA case

`scripts/atf-run.ts` is model-free. A `flow` or `computer_use` **case** is skipped. To rerun the engineering half of a flow, use `--flow <id> --row <n>`. That path runs NX command nodes only. UIA, viewport clicks, and Computer Use still run from **Flows** in the desktop app.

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

### 1. What is Automated Testing Framework?

A Windows desktop app for automating tests against web apps and Windows software. You work in one library folder at a time. The sidebar is Tests, Flows, Workforce, Jarvis, Wiki, AI, and Skills.

### 2. Is ATF a standalone desktop app?

Yes. ATF is a standalone Windows desktop testing suite with its own userData directory and local-first library format.

### 3. What does the sidebar show?

Tests, Flows, Workforce, Jarvis, Wiki, AI, and Skills, as a flat list. There are no Run, Wiki, or Setup group headers.

### 4. Where is Settings?

In the top bar. It is not a sidebar item.

### 5. What is a library?

A folder of JSON and Markdown that contains `mmg.json`. That folder is the canonical store. The app does not keep a hidden database as the source of truth. You create or open your own library; ATF does not ship Emberforge / Meridian / Watershed demo organisations.

### 6. Where do app settings live?

`%APPDATA%\automated-testing-framework`. That path is not the library folder.

### 7. Are ATF settings isolated from other apps?

Yes. ATF stores its desktop preferences exclusively in `%APPDATA%\automated-testing-framework`.

### 8. What organisation does a new library start with?

A Test Desk: Test Lead, Scripted Tester, Computer Use Operator, and Product Librarian. The last three report to the Test Lead.

### 9. What does the Test Lead do?

Plans the pass, splits scripted work from GUI work, and reviews results. The Test Lead does not drive the product under test.

### 10. What does the Scripted Tester do?

Authors and repairs Playwright or other algorithmic tests. No model runs while that suite executes. JEV is used only to write or fix the script.

### 11. What does the Computer Use Operator do?

Drives a browser or a Windows desktop for cases a script cannot cover. The session waits until you click Approve. JEV picks a local model or a stronger one for that pass.

### 12. What does the Product Librarian do?

Keeps the software overview, user manual, and UI map true, and keeps category notes separate from facts about ATF. The librarian does not drive the product under test.

### 13. Who chooses the model?

JEV (Model Intelligence). The person still chooses whether Computer Use may run.

### 14. What does JEV mean on the org chart?

The role’s model selection is the router. With LM Studio as the home provider the line reads **Lm Studio · JEV**.

### 15. Why is every seeded role virtual and on LM Studio?

So a new library can run local chat and basic Computer Use without a paid key, and so JEV can still escalate a hard pass.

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

### 26. What is Jarvis?

The owner dialog. It is not a second Test Desk and it does not skip Approve.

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

### 33. Are Tests and Flows built?

Yes. **Tests (`/tests`)** holds targets, cases (including ENDUROCADD NX with data rows), suites, runs, flake quarantine, visual baselines, and the Windows UIA object spy (**Assert** writes a checkpoint draft). **Flows (`/flows`)** is the visual workflow studio, including `windows_uia_action`, `windows_uia_checkpoint`, `subflow`, `nx_command`, and **Record UIA**. Headless CI is `scripts/atf-run.ts` (HTTP, CLI/Vitest/Playwright, and `nx_adapter` with `{{column}}` data rows). Flow and Computer Use cases are skipped in that CLI. 80/15/5 is the planning estimate for overall QA effort, not a reason to put Vision in the per-push suite.

### 33a. Can I record a Windows NX session like TestComplete?

Partially. **Flows → Record UIA** polls the focused Windows control for a few seconds and writes a **draft** editable flow (invoke/set_value plus object-repository aliases when locators match). **Tests → Objects / UIA → Assert** adds a checkpoint flow (exists, enabled, name, value, selected) from Spy. This is not TestComplete’s full keyword recorder: keep the NX window focused, then review locators before promoting. Promote Trace still accepts pasted Computer Use JSON.

### 33b. Does the CLI replay Windows UIA against NX?

UIA clicks stay in the desktop **Flows** runner. `scripts/atf-run.ts --flow <id> --row <n>` replays that flow’s **NX command nodes** for one data row (member checks, cut list, `.scr`) and skips UIA, viewport clicks, and Computer Use. Desktop **Flows** runs the whole graph, including the data-row matrix, and shows a rerun command per row. Real IntelliCAD attach still needs a Windows-worker trial.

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

A default QA Lead / QA Engineer pair, a Computer Use session that starts itself, a phone client, or any screen that does not exist in ATF.

<!-- END docs/FAQ.md -->

<!-- BEGIN docs/architecture-overview.md -->

# Architecture overview — Automated Testing Framework

ATF is an Electron desktop app. The renderer is Vite. Domain rules live in `packages/domain` and must not import Electron or React. Record shapes live in `packages/schemas`. The desktop shell is `apps/desktop`.

The open library is the canonical store: human-readable JSON and Markdown. Generated indexes under `.generated/` can be rebuilt. There is no SQLite database as the source of truth.

Main-process services open the library and answer IPC. A read for entities, coverage, findings, or tasks returns an empty list when no library is open. Writes still require an open library. Renderer queries should also wait until the library status is open.

Workforce routing is in the domain package. Wording that asks for computer use is assigned to the Computer Use Operator when that employee is active, and the dispatch path is a tool loop because the role has the `computer_use` capability. Wording that asks for a Playwright or algorithmic test is assigned to the Scripted Tester. The Test Lead does not hold standing authority to delegate as a separate product mode.

Computer Use has two engines behind one approval gate: Playwright on loopback, and a native Windows driver. Both stay idle until Approve.

Deterministic tests live under `<library>/testing/` (targets, cases, suites, runs, fixtures, flows, object maps). The desktop **Tests** and **Flows** screens and `scripts/atf-run.ts` share that store. Per-push CI does not call a model.

The in-app product map is Markdown under `scripts/mcc-wiki/`. Filling it into a library writes `projects/ATF/`. The support knowledge base is generated from `docs/` into `AI-SUPPORT.md`.

`apps/phone-shell` is leftover from the fork. `npm run supervisor` does not build or launch it.

<!-- END docs/architecture-overview.md -->

<!-- BEGIN docs/roadmap.md -->

# Roadmap — Automated Testing Framework

## This cut

- Desktop shell with Tests, Flows, Workforce, Jarvis, Wiki, AI, Skills, and Settings.
- Test Targets, cases, suites, runs, headless CI (`scripts/atf-run.ts` for HTTP, CLI/Playwright/Vitest, and `nx_adapter`), visual Flows (desktop UIA/NX nodes), Windows UIA Spy, visual baselines, flake quarantine, and NX adapter (`.scr` batch + optional HTTP JSON-RPC). See **Shipped but not NX-trialled** below.
- Test Desk seed and JEV routing so scripted work stays cheap and a hard GUI pass can use a stronger model.
- Computer Use with a human Approve step and Emergency Stop.
- Software wiki stubs and category packs.
- Library Manager for libraries you open or create. No shipped Demo libraries catalogue.

## Shipped but not NX-trialled

These exist in domain, desktop, and CLI code. They are **not** a claim that a tester has replayed a real ENDUROCADD NX ribbon, dropdown, or MFC dialog on a Windows worker, or that a known-bad vs fixed NX build has been compared in IntelliCAD.

- Windows UIA **replay actions** (`invoke`, `set_value`, `select_item`, `send_keys`, `wait_control`) and unexpected-modal polling — executed from **Flows** in the desktop app, not from `scripts/atf-run.ts`.
- NX `.scr` generation with a run-specific completion nonce, optional loopback JSON-RPC, Mock NX server (red-on-buggy / green-on-fixed in unit tests), `AssertionPack` (member counts, unit tolerances, golden CSV/JSON).
- Disposable fixtures, failure categories, visual baselines, flake quarantine, JUnit / Markdown PR reports, rerun CLI copy.

**NX milestone (verify before more authoring UI):** (1) Port one TestComplete case that uses an awkward NX dropdown or modal; add a checkpoint; diagnose a seeded failure from run evidence; rerun model-free. (2) Run a separate engineering regression through the shipped NX adapter against a known-bad and fixed build and confirm the report names the drawing or export difference.

## Tester workflow now in this cut (still needs NX trial)

- **Record UIA** on Flows: polls focused Windows UIA controls and compiles a **draft** editable flow (actions mapped to object-repository aliases when locators match). Not a full Win32 hook / keyword recorder; keep NX focused while recording.
- **Assert** on Spy: creates a draft `windows_uia_checkpoint` flow (exists / enabled / disabled / name / value / selected) without writing code.
- **Subflow** node: call another saved flow by id (no self-recursion).
- **Data rows** on `nx_adapter` cases: `dataColumns` / `dataRows` with `{{column}}` interpolation; CLI expands rows independently.
- Checkpoint / UIA action results include `matchedControl`, expected, and actual.

## NX coverage in this cut (still needs an IntelliCAD trial)

- **Reusable framing checks** on an NX node: member count (lists the member ids), section, cut length, support relationships, save/reopen drift, and an exported cut list. A failure names the member and the value that changed.
- **Data rows on a flow.** One workflow runs once per DWG/option row. Each row has a status and a rerun command. `scripts/atf-run.ts --flow <id> --row <n>` replays the NX command nodes only, so CI can cover many drawings without repeating the UIA steps.
- **NX Viewport Pick.** The expected member is resolved from drawing properties, then a world point is projected into the viewport. Click and selection readback are optional and stay off until you enable them. Supervised Computer Use remains the path for a step that needs visual judgement.

**Flows → NX framing showcase** drafts that sequence: recorded UIA option, NX framing checks, cut list, viewport pick, and two sample rows. Edit the expected members before treating it as a regression.

Still not shipped: pause/step-through debugger, per-step screenshots, CLI replay of UIA clicks, TestExecute-style remote agent farm.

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

`npm run dev` starts electron-vite without the supervisor. `npm run typecheck` checks schemas, the domain project, and the desktop app. `npm run test` runs the Computer Use and navigation smoke set.

The renderer hot-reloads. Domain and main-process changes often need a restart before the Electron main bundle matches the source. User data for development is `%APPDATA%\automated-testing-framework`.

## Documentation

Support pages live in `docs/`. `AI-SUPPORT.md` is generated.

```powershell
npm run docs:support
npm run docs:support:check
```

Edit the source file, including `docs/FAQ.md` when the behaviour is something a person would ask, then rebuild. Do not hand-edit `AI-SUPPORT.md`. The always-on Cursor rule `.cursor/rules/support-docs.mdc` requires those source edits in the same change as the product change. `npm run check` includes `docs:support:check`.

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
