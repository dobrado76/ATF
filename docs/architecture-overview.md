# Architecture overview — Automated Testing Framework

ATF is an Electron desktop app. The renderer is Vite. Domain rules live in `packages/domain` and must not import Electron or React. Record shapes live in `packages/schemas`. The desktop shell is `apps/desktop`.

The open library is the canonical store: human-readable JSON and Markdown. Generated indexes under `.generated/` can be rebuilt. There is no SQLite database as the source of truth.

Main-process services open the library and answer IPC. A read for entities, coverage, findings, or tasks returns an empty list when no library is open. Writes still require an open library. Renderer queries should also wait until the library status is open.

A new library’s chart is Management (Test Lead, supervising the whole workforce), Engineering (Software Engineer and QA Engineer), and Test Desk (Scripted Tester, Computer Use Operator, Product Librarian). Opening a library aligns an older chart to that reporting line. Workforce routing is in the domain package. Wording that asks for computer use is assigned to the Computer Use Operator when that employee is active, and the dispatch path is a tool loop because the role has the `computer_use` capability. Wording that asks for a Playwright or algorithmic test is assigned to the Scripted Tester. The Test Lead does not hold standing authority to delegate as a separate product mode.

Computer Use has two engines behind one approval gate: Playwright on loopback, and a native Windows driver. Both stay idle until Approve.

Deterministic tests live under `<library>/testing/` (targets, cases, suites, runs, fixtures, flows, object maps). The desktop **Tests** and **Flows** screens and `scripts/atf-run.ts` share that store. Per-push CI does not call a model. `scripts/atf-self-check.ts` launches that runner and decides from the process exit code, the JUnit file, and the retained files. A saved failure becomes an investigation task. A reproduced ATF defect also becomes a repair task that waits for approval. Dispatch queues one GitHub Copilot job. Workforce Complete on that repair stays refused until the case passes on the merge commit with the same case revision, fixture, and data row. The self-check command does not merge. The account of both loops is [Self-test and improvement loop](self-test-loop.md).

The in-app product map is Markdown under `scripts/mcc-wiki/`. Filling it into a library writes `projects/ATF/`. The support knowledge base is generated from `docs/` into `AI-SUPPORT.md`.

`apps/phone-shell` is leftover from the fork. `npm run supervisor` does not build or launch it.
