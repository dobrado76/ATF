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
