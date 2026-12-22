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
