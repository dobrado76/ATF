# Baseline and repository inventory

Captured during the initial audit. Repository path: `C:\Dev\ATF`. **Revision and dirty state unavailable:** `git rev-parse --show-toplevel`, `git rev-parse HEAD`, `git status --short` and `git -C C:\Dev rev-parse --show-toplevel` reported no Git repository. The audit therefore reflects the accessible working tree, which may contain uncommitted changes; it cannot establish a clean baseline or attribute changes to a revision. Preserve it. Obtain a real revision and working-tree diff before implementation.

## Inventory

- Root npm workspace (`package.json:1-44`): `apps/*`, `packages/*`; Node requirement >=20. Installed Node v26.15.0, npm 11.21.3; compatibility with supported releases is not established.
- `apps/desktop`: Electron 36, electron-vite, React 19, TypeScript, Playwright, Windows NSIS packaging (`apps/desktop/package.json`). Its `dist` scripts bump/write build metadata and/or clean releases; not run.
- `apps/phone-shell`: Android/Kotlin heritage; actual usage not fully assessed.
- `packages/domain`: testing, workforce, agent surfaces, library and inherited modules; exports source TypeScript (`packages/domain/package.json`). `packages/schemas`: JSON schemas and generated TS; `packages/ui-tokens`: shared UI assets.
- Desktop entry points: `apps/desktop/src/main/index.ts`, `apps/desktop/src/main/ipc.ts`, `apps/desktop/src/preload/index.ts`, renderer `App.tsx`. CLI: `scripts/atf-run.ts`. Supervisor: `scripts/mmg-supervisor.ts`. Self-check: `scripts/atf-self-check.ts`. HTTP in tests/flows is an execution adapter, not evidence that an external ATF HTTP service was audited.
- Persistence: library JSON/Markdown (`docs/architecture-overview.md` and `packages/domain/src/testing/store.ts`); workspace app preferences separately. AI/workforce, native Windows automation, Playwright, HTTP and NX integration are present; complete runtime dependency mapping remains open.
- Existing docs: `docs/architecture-overview.md`, `docs/development.md`, `docs/self-test-loop.md`, `docs/specs/`, `docs/architecture/`; generated `AI-SUPPORT.md` comes from the explicit list in `scripts/build-ai-support.mjs`. No existing `docs/engineering` directory was found.
- `.github` contained only `copilot-instructions.md` at inspection; no GitHub workflows were found there. Other external CI, Git hooks or organisational pipelines are **not assessed**.

## Measurements

PowerShell recursively enumerated `.ts`, `.tsx`, `.js`, `.mjs` files under `apps,packages,scripts,tests`, excluding paths with `node_modules`, `dist`, `out`, `coverage`, `.generated`: **1,993 files**, including **483 filenames** ending `.test`/`.spec` with those extensions. `Measure-Object -Line` produced **454,590 lines** for this method; it counts nonblank lines, is not a semantic LOC measure, and may include generated or otherwise excluded-from-build files. Largest measured files (same method): `apps/desktop/src/main/workforce/workforceService.ts` 9,399; `apps/desktop/src/shared/contracts.ts` 5,398; `apps/desktop/src/main/ipc.ts` 3,747; `apps/desktop/src/renderer/debug/browserMock.ts` 3,564. Counts are not test cases or coverage.

Unavailable/not measured: exact Git revision/diff, production versus generated source classification, function complexity, dependency cycles, duplication, full discovered/passed/skipped test count, coverage, full suite duration, full lint/build baseline, unused/outdated dependencies, performance and memory. No numerical readiness scores are inferred.

## Commands and observed results

| Command / check | Observed result and qualification |
|---|---|
| `npm run check:types -w @mmg/schemas` | Passed; generated types current. |
| `npx tsc -p apps/desktop/tsconfig.json --noEmit --pretty false` | Exit 0; desktop config only. Root `npm run typecheck` includes `tsc -b` which can emit build outputs and was not run in this baseline. |
| `npm run docs:support:check` | Passed: bundle matches 14 sources. Checker may create a temp comparison on failure. |
| `npx eslint scripts/atf-run.ts packages/domain/src/testing/store.ts packages/domain/src/testing/reports.ts apps/desktop/src/main/testing/testRunnerService.ts --quiet` | Exit 1; 60 errors, many `no-undef` for Node globals; ESLint module-type warning. This is a four-file sample, not the full lint baseline. An earlier attempt with `--format compact` exited 2 because the formatter is not installed; no dependencies were installed. |
| `npx vitest run packages/domain/src/testing/headlessMissingCases.test.ts apps/desktop/src/main/testing/testRunnerService.missingCases.test.ts apps/desktop/src/renderer/modules/testing/CaseExecutionReview.test.tsx --no-file-parallelism --reporter=default` | 3 files, 11 tests passed, duration 9.05 s reported by Vitest. TEMP/TMP pointed at a newly created disposable directory, removed after completion. Setup preconditions were checked first. Vitest config aliases `@aws-sdk/client-s3` and `@img/colour` to stubs; this is not live integration coverage. |
| CLI isolated empty-library repro | `node --import tsx scripts/atf-run.ts --library <fresh-temp> --tag NO_MATCH`: exit 0, persisted `passed`, total 0. Temporary library removed. |
| CLI isolated skipped-case repro | A saved manual case run by `--case` in a fresh temporary library returned exit 0, persisted `passed`, with 0 passed and 1 skipped. Temporary library removed. |
| Isolated delete repro | `deleteTestRun(<fresh-temp>, '')`: returned true, and `testing/runs` no longer existed. Only a disposable directory was used and removed. |

Tests use `tests/setup/ensureSharpStubs.ts`. At this baseline the setup file could write stubs into `node_modules`. WP-07 made it read-only; see below.

## WP-07 quality-gate baseline (Git-backed worktree)

This baseline was captured in the WP-07 worktree, branch `dominic-branchaud-bsl-wp-07-quality-gates`, based on `3db2460`. Environment: Windows, `npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`. For every test run, TEMP and TMP pointed at a fresh disposable directory.

### Before WP-07

| Command | Result |
|---|---|
| `npm test` | Ran only the 5 files hardcoded in `package.json`. |
| `npx vitest run` (all discovered files) | 2,513 tests, **34 failed**. Causes: stale assertions, Windows `EPERM` on atomic rename, writes outside temp directories, a dependency on the live Model Router catalog, and real-environment tests that are not gated. |
| `npx eslint .` | **5,163 errors**, mostly `no-undef`, because the config declared no Node, browser or Vitest globals. |
| `npm run build` | Failed. The renderer bundle pulled `node:fs` through `@mmg/domain` `atomicWrite`. |
| Workspace or VS diagnostics | 383 to 441 reported. These come mostly from the lint configuration and module resolution. |

### After WP-07

| Command | Exit | Result |
|---|---|---|
| `npm run verify` | **0** | Post-rebase correction run: `docs:support:check`, `typecheck`, `lint`, `test` and `build`, in that order. |
| `npm test` | **0** | 439 Vitest files passed and 3 skipped (442); 2,542 tests passed and 15 skipped (2,557). The legacy phone build diagnostic is skipped because Phone is outside project scope. |
| `npm run test:gate` | 0 | `ok — 442 Vitest files collected, 47 Playwright specs, 12 quarantined`. The TypeScript-AST detector rejects chained `skip`/`skipIf`/`runIf`/`todo` and `.only` forms in Vitest tests and Playwright specs. |
| `npx eslint .` / `npm run lint` | 0 | 0 errors and 184 warnings: 91 `react-hooks/exhaustive-deps`, 87 `@typescript-eslint/no-unused-vars` and 6 unused disable directives. All are tracked as debt in AUDIT-030. |
| `npx tsc -b`; `npm run typecheck` | 0 | |
| `npm run build` | 0 | electron-vite builds main, preload and renderer. |
| `git status --porcelain --ignored`, before and after a full `npm test` | identical | The suite wrote nothing into the repository, `node_modules` or ignored directories. |

The 15 skipped tests are governed by the 12 entries in `tests/quarantine.json`. The extra skip is the legacy Phone renderer diagnostic, which is explicitly outside ATF project scope rather than a release blocker. See AUDIT-011 and AUDIT-031.
