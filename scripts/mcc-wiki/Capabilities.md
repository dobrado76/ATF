# What ATF can do

If it is in the sidebar or the top bar, a person at the keyboard can use it.

## Surfaces

- Open, create, rename, and relocate a library. No Demo libraries catalogue.
- Tests: targets, cases, suites, runs, UIA object spy, flake quarantine, visual baselines. **New Test Case** and **Edit** open a dialog from the Cases list.
- Flows: visual test graphs (Windows UIA action/checkpoint, including menu, tree, grid, file dialog, and closed; subflow inputs; NX command; viewport point or window pick), Record UIA, Load NX examples, Run from this step, NX framing showcase, flow data rows, and Playwright export. IntelliCAD is not trialled. Day-one NX tester audit: `docs/specs/nx-launch-checklist.md`.
- Headless CI: `scripts/atf-run.ts` for HTTP, CLI/Playwright/Vitest, NX adapter, and `--flow --row` (**NX command sweep**, labeled in the report). UIA and viewport clicks stay in the desktop Flows runner.
- Workforce: Management (Test Lead), Engineering (Software Engineer and QA Engineer on GitHub Copilot), Test Desk, chat, and dispatch. The Test Lead supervises the workforce. `npm run self-check` is the external gate for a candidate build. The support page Self-test and improvement loop is the account of the repair loop and the coverage loop. A distinct failure becomes an investigation task. An ATF defect becomes a repair task that waits for approval. Dispatch on that repair queues one GitHub Copilot job. Complete stays refused until the case passes on the merge commit with the same case revision, fixture, and data row. The self-check command does not merge.
- Wiki: software manuals, UI maps, category packs, and this map under `projects/ATF`.
- Skills: procedures by reference.
- AI: LM Studio, optional frontier providers, JEV routing.
- Settings: library, branding, web access.
- Computer Use: Playwright on loopback and a native Windows driver, only after Approve, with Emergency Stop.

## How the work splits

The Test Lead dispatches a smoke-test draft to Test Desk in Agent mode. The output is a library case in **Tests → Cases**, not a source change. Engineering is used only when Test Desk cannot perform that test.

| Share | What runs | Model |
|------|-----------|--------|
| ~80% | Scripts | None while the suite runs |
| ~15% | Computer Use | LM Studio, after Approve |
| ~5% | Computer Use | A frontier model, after Approve |

Per-push CI is 100% deterministic. 80/15/5 is the planning estimate for overall QA effort.

## Not surfaces

Phone, marketing, news, channels, journal, IP explorer, Daily Checks, creative studio, and an audience review board. Code from the fork may remain in the repository. It is not a screen.

## For an agent

An agent can read this wiki and propose a page change, which a person approves. An agent cannot click Settings or start Computer Use. A missing agent tool for a screen a person can already use is not a reason to rebuild that screen.
