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

## Approval gate and remaining work

The user approved WP-01/02 and delegated the policy decision; do not proceed to WP-03 or later without authorization. The [execution contract](EXECUTION_CONTRACT.md) records fail-closed case-run completion verdicts, a breaking CLI exit change, JUnit representation and migration guidance. Selected skipped/blocked cases and empty runs do not pass at standard case-run completion; unsupported suite flow references, headless job matrices and ambiguous suite selectors are rejected. **Open exception:** manual-result recording uses different aggregation and can reintroduce a passing status with skipped cases or overwrite stopped status; existing release JSON/JUnit snapshots are not refreshed. This is source-traced, not dynamically reproduced here. Historical runs are not migrated. Verification and a complete consumer inventory remain outstanding; AUDIT-001 is not fully closed. AUDIT-005 flow completeness remains open, including the explicitly partial NX command sweep.

## Next audit tasks

1. Obtain a Git-backed revision, status/diff and supported runtime matrix; do not infer them from this snapshot.
2. Continue tracing HTTP, flow, scheduling/MCP/CI and release-report consumers as authorized.
3. Safely reproduce flow visit cap in isolated fixtures; preserve all user data.
4. Review evidence freshness/self-check, NX assertion semantics, persistence concurrency/recovery, IPC security and no-AI/no-network execution.
5. Measure full test inventory, skipped tests, coverage, dependency cycles and performance only in safe authorized environments.

## Decisions and constraints

Accepted run-directory names contain only existing `safeId` characters and must match the directory entry exactly, including case; safe legacy IDs remain supported. Invalid and unknown IDs both return false to preserve the existing boolean contract. This change does not establish protection from concurrent filesystem replacement or validate other CRUD operations. No ADR has been accepted; record significant future decisions after review.
