# Automated Testing Framework — Testing Suite Design & Specification

Status: Active specification  
Version: 1.0  
Product: Automated Testing Framework (ATF)

Implemented: Agent-mode case requests go to Test Desk. A Windows executable or named desktop/web target saves a Computer Use smoke-test draft. Engineering is used only when Test Desk cannot perform that test. Dispatch can recover accepted requests. Trial needed: live application behavior and window matching after human approval. Authoring alone does not verify the product.

## 1. Goals

Upgrade ATF from a Workforce + Computer Use shell into a complete, local-first testing suite that combines:

- **Test management** (targets, cases, suites, milestones, run history, pass/fail matrices, defect links, JUnit/HTML/JSON export).
- **Visual workflow automation** (native `@xyflow/react` node-graph editor stored as canonical JSON, plus an optional Flowise / Webhook bridge node).
- **Web + Windows desktop automation** (Playwright for web/Electron, Windows UI Automation (UIA) + Win32 for native desktop, Element Spy / Recorder, multi-strategy Object Repository synced with `software/ui-map.md`, and self-healing locator proposals).
- **80/15/5 hybrid execution** (~80% deterministic scripts & flows at 0 tokens, ~15% Computer Use on local LM Studio, ~5% Computer Use on frontier models via JEV — with all Computer Use strictly HITL-gated behind Approve / Emergency Stop).
- **Non-functional & intelligence layer** (visual diff with golden baselines, accessibility checks via `axe-core`, performance budgets, flake scoring & quarantine, and Test Desk agent tools).

All canonical data stays human-readable JSON and Markdown inside the user's open library folder.

---

## 2. Canonical Library Layout

```text
<library>/
  testing/
    targets/      <id>.json       # TestTarget (web | electron | windows_desktop | api | cli)
    objects/      <id>.json       # UiObject (ranked locators + UI map link)
    cases/        <id>.json       # TestCase (steps, kind, tier, target, assertions, dataSet)
    scripts/      *.js, *.mjs, *.cjs, *.ts  # Library-owned script source
    suites/       <id>.json       # TestSuite (ordered case/flow refs, tags, budget, concurrency)
    flows/        <id>.json       # TestFlow (visual graph: nodes[], edges[], variables)
    baselines/    <id>/*.png      # Approved visual baselines + mask metadata
    runs/         <runId>/
      run.json                    # TestRun summary (counts, duration, tier split, token cost)
      results/    <caseId>.json   # Per-step status, assertions, timing, errors, artifacts
      artifacts/                  # Screenshots, Playwright traces, visual diffs
```

### 2.1 Core Types (`packages/domain/src/testing/types.ts`)

- **`TestTarget`**:
  - `id`, `name`, `kind` (`web` | `electron` | `windows_desktop` | `api` | `cli`), `description`
  - `baseUrl` (loopback default for browser QA), `executablePath`, `workingDirectory`, `launchArgs`, `windowTitlePattern`
  - `healthCheckUrl`, `env` (non-secret key/value pairs), `tags`, `createdAt`, `updatedAt`
- **`TestCase`**:
  - `id`, `title`, `folder` (hierarchical section path, e.g. `Auth / Login`), `description`
  - `kind` (`playwright` | `vitest` | `javascript` | `http_api` | `cli` | `flow` | `computer_use` | `manual`)
  - `tier` (`algorithmic` | `computer_use_local` | `computer_use_frontier`)
  - `priority` (`critical` | `high` | `medium` | `low`), `status` (`draft` | `active` | `quarantined` | `deprecated`)
  - `targetId`, `flowId`, `command`, `workingDirectory`, `httpRequest` (method, path, headers, body, expectedStatus, jsonAssertions), `charter` (for Computer Use: goal, maxSteps, maxDurationMs), `manualSteps` (action, expected)
  - `requirements`, `tags`, `wikiRefs`, `createdAt`, `updatedAt`
- **`TestSuite`**:
  - `id`, `name`, `description`, `targetId`, `caseIds`, `flowIds`, `tags`, `stopOnFailure`, `timeoutMs`, `createdAt`, `updatedAt`
- **`TestRun` & `TestCaseResult`**:
  - `TestRun`: `id`, `suiteId`, `suiteName`, `targetId`, `status` (`queued` | `running` | `passed` | `failed` | `stopped` | `error`), `startedAt`, `endedAt`, `durationMs`, `counts` (`total`, `passed`, `failed`, `skipped`, `blocked`), `tierBreakdown` (`algorithmic`, `computerUseLocal`, `computerUseFrontier`), `estimatedTokens`, `results`
  - `TestCaseResult`: `caseId`, `caseTitle`, `kind`, `tier`, `status` (`passed` | `failed` | `skipped` | `blocked` | `error`), `startedAt`, `endedAt`, `durationMs`, `summary`, `stdout`, `stderr`, `errorMessage`, `assertions` (`label`, `passed`, `expected`, `actual`), `artifacts` (`kind`, `label`, `relativePath`), `computerUseSessionId`
- **`TestFlow`** (shipped):
  - `id`, `name`, `description`, `targetId`, `variables`, `nodes[]`, `edges[]`, `subflowInputs`, `subflowOutputs`, `createdAt`, `updatedAt`
- **`UiObject`** (Phase 3):
  - `id`, `name`, `screen`, `targetId`, `locators[]` (ranked: `role`, `label`, `testId`, `uia`, `css`, `image`), `uiMapRef`, `lastVerifiedAt`, `healProposals[]`

---

## 3. Navigation & UI Surface

**Shipped:** Tests → Cases uses a full-width list. **New Test Case** and row **Edit** share a modal editor. Save errors leave the draft open. No runner or approval changes.

Sidebar modules (`packages/domain/src/libraryProfile/modules.ts`):
- `tests` (`/tests`) — **Tests** (Targets, Repository, Runs & Reports, Objects)
- `flows` (`/flows`) — **Flows** (Visual Test Flow Studio)
- `workforce` (`/workforce`) — **Workforce**
- `wiki` (`/wiki`) — **Wiki**
- `ai` (`/ai`) — **AI**
- `skills` (`/skills`) — **Skills**
- Top bar chrome: `settings` (`/settings`)

---

## 4. Visual Workflow Engine

Native visual editor in React using `@xyflow/react`, saving directly to `<library>/testing/flows/<id>.json`.

### Node Types
1. **Control & Data**: `start`, `data_loop`, `branch`, `retry`, `wait`, `subflow`, `set_variable`
2. **Deterministic (80% tier — 0 tokens)**: `http_request`, `cli_command`, `browser_action` (Playwright), `desktop_action` (Windows UIA / Win32), `assertion` (DOM, JSONPath, exit code, regex)
3. **Quality**: `visual_diff`, `a11y_audit` (`axe-core`), `perf_budget`
4. **AI & External (15% / 5% tiers)**:
   - `computer_use_charter` (strictly HITL-gated; JEV selects local vs frontier model)
   - `ai_evaluator` (semantic rubric assertion via JEV)
   - `workforce_delegate` (hands failure/finding to Test Desk employee)
   - `flowise_bridge` (invokes an external Flowise chatflow/agentflow or HTTP webhook with variables and captures JSON output)

---

## 5. Safety & Governance Rules

- `packages/domain` stays pure TypeScript with no Electron or React imports.
- Renderer privileged I/O flows exclusively through the typed preload API (`window.mmg`).
- All canonical JSON writes are validated before atomic write.
- Deterministic tests (Vitest, Playwright, HTTP/API, CLI) execute at 0 tokens and without blocking on Computer Use approval.
- Computer Use sessions and `computer_use_charter` flow nodes always start in `pending_approval` until a human clicks **Approve**; **Emergency Stop** halts any running flow or Computer Use session immediately.
- Self-healing locator updates and agent-created test cases are persisted as reviewable proposals or explicit user-confirmed writes.

---

## 6. Phased Delivery Plan

| Phase | Scope | Exit Criteria |
|-------|-------|---------------|
| **Phase 1** | Core Test Management & Deterministic Runner: `TestTarget`, `TestCase`, `TestSuite`, `TestRun` domain + storage + IPC; **Tests** module (Targets, Case Repository, Suite Runner, Run History & Results Viewer, JUnit XML & Markdown export); headless CLI runner (`scripts/atf-run.ts`). **Shipped.** | Create targets, cases (HTTP API, CLI, Vitest, Playwright, Computer Use, Manual), and suites; run suites live in ATF or via CLI; inspect per-step assertions/output; export JUnit XML; unit tests green. |
| **Phase 2** | Visual Test Flow Studio (`@xyflow/react`): **Flows** module, canonical `TestFlow` graph validator & runner, Browser/API/CLI/Assertion/Branch/Loop/Sub-flow/Computer Use Charter/Flowise Bridge nodes, live node highlighting, Playwright export. **Shipped.** | Build, save, and execute multi-node visual test flows with live node status and optional Flowise webhook integration. |
| **Phase 3** | Object Repository, Recorder & Windows UIA: `windowsUiaDriver.ts` (Windows UI Automation tree), Element Spy, Playwright browser recorder, `UiObject` repository synced to `software/ui-map.md`, self-healing locator proposals. **Shipped.** | Inspect/record web & Windows UIA controls into `testing/objects/`, run flows by object reference, propose locator heals on drift. |
| **Phase 4** | Visual Diff, A11y, Perf & Flake Intelligence: golden baselines with masks, `axe-core` audit, perf budgets, flake scoring & quarantine, Test Desk agent tools (`testingTools.ts`). **Shipped.** | Visual diff viewer, flake dashboard, and Workforce agents reading failures / proposing regression tests. |
| **Phases 5–8** | Enterprise runner, dual-mode NX adapter, UIA replay + modal watchdog, trace-to-flow, **Record UIA** (focus polling), Spy **Assert**, `windows_uia_checkpoint` / `subflow`, data-driven `nx_adapter` rows, NX launch-checklist forms (save/reopen, diagnostics, geometry, unchanged-outside, expected dialogs, clone, run-from-step, eight seeded examples, menu/tree/grid/file dialog, window pick, snap, undo/import/two drawings, plot and golden approve, two builds, one hung retry, suite purpose, release notes). **Shipped in domain/CLI/desktop.** Real IntelliCAD/NX trial still required. Day-one tester audit: [NX launch checklist](nx-launch-checklist.md). | Headless NX mock proves red-on-buggy / green-on-fixed; Library Manager has no Demo libraries catalogue. Rows that need IntelliCAD stay **not trialled**. |
| **Self-check** | `scripts/atf-self-check.ts` launches `scripts/atf-run.ts` and checks exit code, JUnit, and evidence from outside ATF. Each distinct saved failure becomes one investigation task. A reproducible ATF defect becomes a repair task for the Software Engineer and waits for approval. Dispatch on that repair queues one GitHub Copilot job. Workforce Complete stays refused until the case passes on the merge commit with the same case revision, fixture, and data row. Coverage gaps become Test Lead tasks. **Shipped as tasks written when a run is saved.** The account is `docs/self-test-loop.md`. Playwright driving a second ATF window is not included. | A planted missing joist, cut-length drift, stale completion, missing fixture, and timeout pass the harness only when ATF reports them. A green report of a planted failure fails the harness. |
