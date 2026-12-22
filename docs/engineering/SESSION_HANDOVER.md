# Session handover

## Current state

The approved first phase was treated as **WP-00 only**. WP-00 is **IMPLEMENTED — VERIFICATION PENDING**: exact run-directory identity is enforced in the domain store; the IPC handler rejects non-string IDs. The user then approved WP-01/02 and delegated policy decisions. Case-runner result integrity changes are implemented with verification in progress; the audit remains incomplete. No unrelated packages, dependencies, configuration or CI were changed. Git metadata is still absent at `C:\Dev\ATF` and `C:\Dev`; exact revision and pre-existing changes remain unknown. Do not overwrite or reset work. Read [baseline](BASELINE.md) before running tests: Vitest setup can write to node_modules and the temp directory.

## Verification evidence

- Before remediation, the two new suites reported **13 failed, 3 passed** of 16; failures included empty IDs, lossy aliases, non-string IPC values and Windows case-folded aliases.
- After remediation, `npx vitest run packages/domain/src/testing/runDeletion.test.ts apps/desktop/src/main/testing/runDeletion.ipc.test.ts packages/domain/src/testing/testing.test.ts packages/domain/src/testing/headlessMissingCases.test.ts apps/desktop/src/main/testing/testRunnerService.missingCases.test.ts --no-file-parallelism --reporter=default` passed **27/27 tests across 5 files**. TEMP/TMP were set to a fresh temporary directory and removed afterward; dependency setup prerequisites were checked first.
- `npm run typecheck` passed; `npm run docs:support` and `npm run docs:support:check` passed. The root typecheck includes `tsc -b` and may update build outputs.
- `npx eslint packages/domain/src/testing/store.ts packages/domain/src/testing/runDeletion.test.ts apps/desktop/src/main/ipc.ts apps/desktop/src/main/testing/runDeletion.ipc.test.ts --quiet` exited 1: four no-undef errors in untouched lines (`process`, `console`, `URL`), plus the existing ESLint config module-type warning. No ESLint suppression or configuration change was made.
- Visual Studio workspace build failed with 424 reported diagnostics including pre-existing no-undef and TS1192/TS2792 module configuration errors. Only 50 diagnostics were returned; no claim that all 424 are unrelated can be made.
- The IPC test invokes the actual registered handler with mocked Electron and a real disposable store; it is not a packaged Electron end-to-end test. Historical private-library IDs and concurrent directory replacement races were not assessed.

## WP-01/02 verification

- Direct Vitest run of result-integrity, CLI, desktop, reports, self-check unit and WP-00 deletion regressions printed **8 files / 50 tests passed**. The terminal then reported the session canceled, so no successful process exit was captured. Test setup prerequisites were checked and TEMP/TMP were set to a disposable directory; desktop tests mock Electron.
- `npm run typecheck` exited 0. The root build-mode check can update TypeScript build outputs.
- Disposable `node --import tsx scripts/atf-self-check.ts` printed seven passing probes and `Self-check passed`; the terminal then reported cancellation, so process exit was not captured. The command used local loopback mock servers and no model.
- After the final selector guard, focused Vitest printed **3 files / 25 tests passed**; the terminal again reported cancellation without a captured exit.
- Direct support bundle regeneration and checking completed successfully and reported `AI-SUPPORT.md matches 14 sources`.
- The latest Visual Studio workspace build reported 383 diagnostics, only 50 shown, including module-resolution problems and lint errors; a prior invocation reported 441. Focused configured ESLint on six touched TS files exited 1 with 26 `no-undef` diagnostics in existing Node/global references plus the module-type warning; full clean build/lint is not established.
- The first pre-implementation Vitest attempt and retry did not return results. A later direct invocation worked. No claim is made that the new tests were observed failing before the fix.

## Pre-merge review fixes (F1–F8)

Branch `dominic-branchaud-bsl-result-integrity-review-fixes`, based on main `3db2460`. TEMP/TMP pointed at a disposable directory under `%LOCALAPPDATA%` and removed afterward.

- `npx vitest run apps/desktop/src/main/testing/testRunnerService.verdict.test.ts apps/desktop/src/main/testing/testRunnerService.missingCases.test.ts apps/desktop/src/main/testing/runDeletion.ipc.test.ts packages/domain/src/testing/resultIntegrity.test.ts packages/domain/src/testing/headlessResultIntegrity.test.ts packages/domain/src/testing/headlessMissingCases.test.ts --no-file-parallelism` → **6 files / 74 tests passed, exit 0** (after the finalisation correction below).
- `npx tsc -p apps/desktop/tsconfig.json --noEmit` → exit 0. `npx tsc -p packages/domain/tsconfig.json --noEmit` → exit 0 after `npx tsc -b packages/schemas` (exit 0); in a fresh worktree without `packages/schemas/dist` it fails with TS6305 plus cascading type errors.
- Mutation check: each fix was reverted in turn, the target test file was run and the source was restored. All 16 mutations failed (vitest exit 1): M1 old `getRunVerdict` rule (5 desktop tests failed); M2 no JUnit incompleteness testcase (2); M3 old safeId+rmSync `deleteTestRun` (5 in `runDeletion.ipc.test.ts`); M4 old manual status rule (5); M5 no eligibility check (2); M6 no status validation (1); M7 release note not rewritten (2); M8 desktop per-case catch removed (1); M9 no suite+caseIds rejection (1); M10 empty CLI values accepted (3 CLI tests); M11 unknown CLI options accepted (1); M12 `void main()` (18); M13 CLI per-case catch removed (1); M14 sweep aggregation ignores skipped/blocked (1); M15 no Markdown marker (1); M16 sweep skips JUnit (1).
- Finalisation correction (coordinator review of `e269947`): removed the catches that silently treated a corrupt report/suite target as undefined. The desktop outer catch now appends one `ATF-RUN` error row and recomputes counts instead of leaving passing counts under an `error` status; a failed save of that error is logged with both messages. New tests: corrupt run-level target and unwritable release-note directory (desktop), corrupt suite target (CLI), and total 1 for a pre-execution CLI crash. Mutations: M17 restore desktop report-target catch → 1 failed; M18 drop the synthetic row/recount → 2 failed; M19 restore CLI suite-target catch → 1 failed. `node --import tsx scripts/atf-self-check.ts` → exit 0.
- Not run here: lint, workspace build and `npm test` (WP-07 owns their configuration), packaged Electron, `npm run self-check`.
- Limitations: a manual result can be marked only once and only on a finished run; a pre-run exception (for example, corrupt case JSON during desktop selection) rejects before any run record exists; process-tree kill on Stop is WP-03.

## WP-07 quality gates

On branch `dominic-branchaud-bsl-wp-07-quality-gates`, `npm run verify` is the single local and CI gate. It covers `docs:support:check`, `typecheck`, `lint`, `test` and `build`, and the post-rebase correction run exited **0**.

- `npm test` runs the coverage gate (`scripts/check-test-gate.mjs`) and then every Vitest file matched by the config. The final standalone run exited 0: 2,542 passed and 15 skipped. The 12 quarantines in `tests/quarantine.json` cover genuine real-environment cases and legacy out-of-project surfaces.
- The gate parses TypeScript syntax, so it rejects chained Vitest or Playwright modifiers such as `test.concurrent.skip`, `describe.sequential.only` and `it.concurrent.skipIf(...)`. Planted Vitest and Playwright files each failed the gate; internal planted cases also cover whitespace, bracket access and `ctx.skip`.
- Phone is outside the supported ATF project scope. Existing phone source files are retained, but `PhoneApp` is not wired into the ATF renderer entry and the optional real-build diagnostic is quarantined under AUDIT-031; the normal quality gate does not require phone UI markers.
- Lint has 0 errors; the 184 warnings are tracked in AUDIT-030. `tsc -b` and the build exit 0.
- Test setup no longer writes into `node_modules`. Run tests with TEMP and TMP pointed at a disposable directory.
- To add a skip-capable test, give it a quarantine entry; the gate rejects any unlisted skip. Never use `.only`.

Details are in [baseline](BASELINE.md#wp-07-quality-gate-baseline-git-backed-worktree) and in [register](TECHNICAL_DEBT_REGISTER.md) entries AUDIT-006, 011 and 030 to 032.

## Approval gate and remaining work

The user approved WP-01/02 and delegated the policy decision; do not proceed to WP-03 or later without authorization. The [execution contract](EXECUTION_CONTRACT.md) records fail-closed case-run completion verdicts, a breaking CLI exit change, JUnit representation and migration guidance. Selected skipped/blocked cases and empty runs do not pass at standard case-run completion; unsupported suite flow references, headless job matrices and ambiguous suite selectors are rejected. The pre-merge review findings (manual-review aggregation, CLI argument parsing, CLI/desktop crash finalisation, sweep reports and aggregation, Markdown marker, desktop suite+case ambiguity) are fixed; see below. Historical runs are not migrated. Verification and a complete consumer inventory remain outstanding; AUDIT-001 is not fully closed. AUDIT-005 flow completeness remains open, including the explicitly partial NX command sweep.

## Next audit tasks

1. Obtain a Git-backed revision, status/diff and supported runtime matrix; do not infer them from this snapshot.
2. Continue tracing HTTP, flow, scheduling/MCP/CI and release-report consumers as authorized.
3. Safely reproduce flow visit cap in isolated fixtures; preserve all user data.
4. Review evidence freshness/self-check, NX assertion semantics, persistence concurrency/recovery, IPC security and no-AI/no-network execution.
5. Measure full test inventory, skipped tests, coverage, dependency cycles and performance only in safe authorized environments.

## Decisions and constraints

Accepted run-directory names contain only existing `safeId` characters and must match the directory entry exactly, including case; safe legacy IDs remain supported. Invalid and unknown IDs both return false to preserve the existing boolean contract. This change does not establish protection from concurrent filesystem replacement or validate other CRUD operations. No ADR has been accepted; record significant future decisions after review.
