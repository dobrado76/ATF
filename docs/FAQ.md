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
