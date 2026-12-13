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
