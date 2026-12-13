# Changelog

All notable changes to **Automated Testing Framework (ATF)** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project aims to follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- **Tests** module (`/tests`): Test Targets (web, API, Windows desktop, Electron, CLI), TestRail-style Test Case Repository, Test Suites, deterministic 0-token runner (HTTP/API, Playwright, Vitest, CLI), HITL Computer Use runner, live Run History & Assertions viewer, JUnit XML & Markdown export, 80/15/5 tier & flake analytics, and headless CLI runner (`scripts/atf-run.ts`).
- **Flows** module (`/flows`): Native `@xyflow/react` Visual Test Flow Studio with HTTP, Browser (Playwright), CLI, Assertion, Branch (`true`/`false`), Set Variable, Wait, Computer Use Charter (HITL), and optional Flowise / Webhook bridge nodes, live node highlighting, and Playwright TypeScript export.
- **Objects / UIA Spy**: Multi-strategy Object Repository (`role → label → testId → uia → text → css`), read-only Windows UI Automation (UIA) Element Spy, human-approved self-healing locator proposals, and one-click sync to `software/ui-map.md`.
- Full Testing, Code Quality, UI/UX, Accessibility, and Framework practice wiki seeded into new and existing libraries.

- The self-test and both improvement loops are documented in `docs/self-test-loop.md`. `npm run self-check` launches `scripts/atf-run.ts` against a disposable library and checks the exit code, JUnit file, and saved evidence from outside ATF. A planted failure passes that gate when ATF reports it. A disagreement becomes a repair task for the Software Engineer and waits in founder review.
- Saving a failed run opens one investigation task per distinct failure (build, fixture, rerun command, evidence). A repeat updates that task. An ATF defect with a rerun command also opens a repair task. An NX assertion failure stays a reproduction for the NX team. A broken fixture goes to the Scripted Tester. Flaky results and worker problems stay open. The Test Lead receives a task for each specified workflow the suite does not prove. Workforce Complete on a repair stays refused until the latest rerun of that case passes. Three unsuccessful attempts return the investigation to the Test Lead. No command edits product code or merges.
- NX launch checklist is available to a tester in Tests and Flows: save/reopen, known view, expected diagnostics, unchanged-outside, geometry fields from the model dump, expected dialogs, a closed checkpoint, case rerun commands, artifact links, eight seeded NX examples, clone, subflow inputs, run-from-step, drawing preflight, menu/context menu/tree/grid/standard file dialog, modal screenshots, window selection, snap, undo/redo, import, two drawings, plot and golden approve, two builds, one hung-command retry, suite purpose, and a release note. IntelliCAD behaviour is **not trialled**.
- Viewport pick: click off is reported as **projection only**. Click on queries `nx.getSelection` after the click and compares that selection to the expected member.
- `scripts/atf-run.ts --flow --row` results are labeled **NX command sweep** (NX command nodes only; not the flow graph).
- NX coverage workflow: framing checks that name the member and value, flow data rows with a rerun command per row, an **NX Viewport Pick** node, and **Flows → NX framing showcase**.
- Tester workflow closer to TestComplete/Ranorex authoring: **Record UIA** (focused-control polling → draft flow), Spy **Assert** checkpoints, `windows_uia_checkpoint` + `subflow` nodes, `matchedControl`/expected/actual on UIA steps, and **data-driven `nx_adapter` rows** (`{{column}}`) in `scripts/atf-run.ts`.
- Support docs now distinguish **shipped** NX/UIA/CI code from **unproven on real IntelliCAD** and from remaining gaps (CLI UIA worker replay, step-through debugger, remote agent farm).
- Removed the Library Manager **Demo libraries** catalogue (Emberforge, Meridian, Watershed and the `MMG-Demo-Libraries` / `BCC-Demo-Libraries` home). ATF only lists libraries you open or create.

### Changed

- New libraries seed a **Test Desk**: Test Lead, Scripted Tester, Software Engineer, Computer Use Operator, and Product Librarian. The Software Engineer is virtual, homes on Cursor, and uses JEV. The other roles home on LM Studio. Computer Use remains HITL-gated. An existing library gains the Software Engineer when you run `scripts/atf-self-check.ts --review-library <path>` or `--proposal-library <path>`.
- Flat desktop sidebar with larger type and spacing; Settings stays in the top bar.
- Closed-library reads for entities, coverage, findings, and tasks return an empty list instead of throwing “No library open”.
- All product documentation and `AI-SUPPORT.md` describe Automated Testing Framework exclusively.

## [0.1.0]

### Added

- Local-first Electron desktop application with canonical JSON and Markdown library storage
- JSON Schema validation and rebuildable `.generated/index.json`
- Workforce, Jarvis, Wiki, Skills, AI Control Center, and HITL-gated Computer Use (Playwright + Windows native desktop)
- Windows x64 NSIS installer via `npm run dist`

### Safety

- Uninstall does **not** delete the library folder (canonical data lives outside the app)
- Computer Use sessions start in `pending_approval` and require explicit human approval
