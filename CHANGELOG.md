# Changelog

All notable changes to **Automated Testing Framework (ATF)** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project aims to follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Development

- `npm run verify` runs the full quality gate: support-doc check, typecheck, lint, tests and build. `.github/workflows/verify.yml` runs it on Windows for every push and pull request to `main`.
- `npm test` discovers every test file through the Vitest config. A gate (`npm run test:gate`) fails if a test file is not collected, if a test is skipped without an entry in `tests/quarantine.json`, or if a test uses `.only`. Real-environment tests (live AI, R2, IntelliCAD, private data and the real renderer build) are listed in `tests/quarantine.json` with the environment that enables each one.
- ESLint now declares Node, browser and Vitest globals and includes the React hooks rules. Lint reports 0 errors.
- Tests no longer write into `node_modules` or the repository. On Windows, atomic file replacements retry briefly when the target is locked by another process.

### Changed

- **Breaking CI change:** standard case runs no longer pass when the selection is empty or selected cases are skipped or blocked. Those runs use status `error` and CLI exit 2; product failures use exit 1 unless an error or incomplete validation also occurs. JUnit retains skipped cases and adds a synthetic run-level error for incomplete runs. Existing saved statuses are not migrated.
- The CLI rejects suite job matrices, suite flow references, and `--suite` combined with `--case`, `--tag`, or `--flow`; the desktop case runner also rejects suite flow references. Review CI selectors before upgrading.
- **Breaking CI change:** `scripts/atf-run.ts` now parses arguments strictly. Unknown options, positional arguments, repeated options, missing, empty or flag-like values (for example `--suite ""` or a trailing `--suite`), `--row` without `--flow`, and `--flow` combined with `--case` or `--tag` exit 2 without running tests. `--flag=value` is supported. An unexpected CLI error exits 2, saves an `error` run where possible and writes the requested JUnit.
- The NX command sweep (`--flow`) writes requested `--junit` and `--markdown` files, and a row with a skipped, blocked or errored NX node no longer counts as passed. It still runs NX command nodes only.
- Manual review (**Mark Passed/Failed**) is offered only for blocked results on a finished run. The run status is recomputed with the standard verdict, so a stopped run stays stopped and remaining blocked or skipped results keep it in error; release JSON and JUnit snapshots are rewritten.
- An unexpected error while running a case (for example, a corrupt target file) records that case as an error, skips the rest and ends the run as `error` instead of leaving it running. Markdown reports mark incomplete runs.
- Jarvis is not an ATF screen. The sidebar is Tests, Flows, Workforce, Wiki, AI, and Skills. An old `/jarvis` address opens Workforce. AI Connection Manager has no Jarvis model or Jarvis connection.
- The Test Lead uses Cursor with the account default (**Cursor · auto**). Every other employee uses Model Router (**JEV**) with no pinned provider. Opening a library applies that choice.
- The AI tab no longer lists posting-destination readiness (Buffer, Bluesky, LinkedIn, and the rest). Providers is the model connection list.

### Added

- **Tests** module (`/tests`): Test Targets (web, API, Windows desktop, Electron, CLI), TestRail-style Test Case Repository, Test Suites, deterministic 0-token runner (HTTP/API, Playwright, Vitest, CLI), HITL Computer Use runner, live Run History & Assertions viewer, JUnit XML & Markdown export, 80/15/5 tier & flake analytics, and headless CLI runner (`scripts/atf-run.ts`).
- **Flows** module (`/flows`): Native `@xyflow/react` Visual Test Flow Studio with HTTP, Browser (Playwright), CLI, Assertion, Branch (`true`/`false`), Set Variable, Wait, Computer Use Charter (HITL), and optional Flowise / Webhook bridge nodes, live node highlighting, and Playwright TypeScript export.
- **Objects / UIA Spy**: Multi-strategy Object Repository (`role → label → testId → uia → text → css`), read-only Windows UI Automation (UIA) Element Spy, human-approved self-healing locator proposals, and one-click sync to `software/ui-map.md`.
- Full Testing, Code Quality, UI/UX, Accessibility, and Framework practice wiki seeded into new and existing libraries.

- The self-test and both improvement loops are documented in `docs/self-test-loop.md`. `npm run self-check` launches `scripts/atf-run.ts` against a disposable library and checks the exit code, JUnit file, and saved evidence from outside ATF. A planted failure passes that gate when ATF reports it. A disagreement becomes a repair task for the Software Engineer and waits in founder review.
- Saving a failed run opens one investigation task per distinct failure (build, fixture, rerun command, evidence). A repeat updates that task. An ATF defect with a rerun command also opens a repair task. An NX assertion failure stays a reproduction for the NX team. A broken fixture goes to the Scripted Tester. Flaky results and worker problems stay open. The Test Lead receives a task for each specified workflow the suite does not prove. Dispatch on an approved repair queues one persisted Cursor job. A repeated approval does not start another. Workforce Complete stays refused until the case passes on the merge commit with the same case revision, fixture, and data row. Coverage stays open while a case is only linked or only executed. Three failed repair jobs return the investigation to the Test Lead. `npm run self-check` does not dispatch or merge.
- NX launch checklist is available to a tester in Tests and Flows: save/reopen, known view, expected diagnostics, unchanged-outside, geometry fields from the model dump, expected dialogs, a closed checkpoint, case rerun commands, artifact links, eight seeded NX examples, clone, subflow inputs, run-from-step, drawing preflight, menu/context menu/tree/grid/standard file dialog, modal screenshots, window selection, snap, undo/redo, import, two drawings, plot and golden approve, two builds, one hung-command retry, suite purpose, and a release note. IntelliCAD behaviour is **not trialled**.
- Viewport pick: click off is reported as **projection only**. Click on queries `nx.getSelection` after the click and compares that selection to the expected member.
- `scripts/atf-run.ts --flow --row` results are labeled **NX command sweep** (NX command nodes only; not the flow graph).
- NX coverage workflow: framing checks that name the member and value, flow data rows with a rerun command per row, an **NX Viewport Pick** node, and **Flows → NX framing showcase**.
- Tester workflow closer to TestComplete/Ranorex authoring: **Record UIA** (focused-control polling → draft flow), Spy **Assert** checkpoints, `windows_uia_checkpoint` + `subflow` nodes, `matchedControl`/expected/actual on UIA steps, and **data-driven `nx_adapter` rows** (`{{column}}`) in `scripts/atf-run.ts`.
- Support docs now distinguish **shipped** NX/UIA/CI code from **unproven on real IntelliCAD** and from remaining gaps (CLI UIA worker replay, step-through debugger, remote agent farm).
- Removed the Library Manager **Demo libraries** catalogue (Emberforge, Meridian, Watershed and the `MMG-Demo-Libraries` / `BCC-Demo-Libraries` home). ATF only lists libraries you open or create.

### Changed

- New libraries seed **Management** (Test Lead), **Engineering** (Software Engineer and QA Engineer), and **Test Desk** (Scripted Tester, Computer Use Operator, Product Librarian). The Test Lead supervises the whole workforce. Engineering is virtual, homes on Cursor, and uses JEV. The Test Lead and the Test Desk home on LM Studio. Opening an older library applies that chart. Computer Use remains HITL-gated. The QA Engineer does not merge unless Approve engineering QA has been granted.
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
