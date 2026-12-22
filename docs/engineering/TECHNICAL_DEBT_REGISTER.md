# Technical debt and findings register

Evidence is from the accessible working tree, whose Git revision is unavailable. Reproduction must use an isolated temporary library, never the user's library. Findings are **OPEN** unless explicitly marked otherwise. P0/P1/P2 definitions follow the programme; confidence indicates evidence, not remediation completeness.

## ATF-AUDIT-001 — Incomplete test selection can report success

- Severity P0; confidence high; type confirmed defect; components CLI/desktop/report consumers.
- Pre-change evidence: standard CLI and desktop runners determined pass from absence of failures/errors; skipped and blocked cases were separately counted but did not prevent a passing run.
- Pre-change reproduction: a disposable empty library with `--tag NO_MATCH` produced exit 0, persisted passed and total 0; a disposable manual-only case produced exit 0, passed with 1 skipped.
- Current status: **REMEDIATED FOR STANDARD CASE RUNS AND MANUAL REVIEW — consumer inventory pending**. Shared verdicts now fail closed for empty, skipped, blocked and missing results in standard case runners; JUnit adds a run-level error while preserving case skips. The user delegated the compatibility decision. Focused disposable CLI and mocked-Electron desktop tests cover representative paths; see [contract](EXECUTION_CONTRACT.md) and [handover](SESSION_HANDOVER.md).
- Pre-merge review (F1–F8), reproduced then fixed: `recordManualResult` used separate aggregation (stopped release run with 3 skipped became passed; two manual cases became `running`; stop-on-failure lost `stopped`; manual `skipped` became passed) and did not refresh release snapshots; CLI selector values were parsed loosely (`--suite ""`, `--suite=ID` and a trailing `--suite` ran the whole library and exited 0); corrupt case/target JSON crashed the CLI with exit 1 and no run/JUnit; a desktop per-case exception left the run `running` with no `endedAt`. All are fixed per the [contract](EXECUTION_CONTRACT.md) with regression tests in `testRunnerService.verdict.test.ts`, `headlessResultIntegrity.test.ts` and `resultIntegrity.test.ts`; 16 code mutations each fail at least one test (see [handover](SESSION_HANDOVER.md)).
- Remaining risk: full flow traversal, untraced consumers, optional-exclusion support, historical status migration and independent release eligibility are not established.
- Acceptance: all entry points, including manual-result updates, and reports are characterized against the selected contract; release snapshots cannot misrepresent their relationship to later edits; incomplete mandatory coverage cannot be represented as release-eligible; broader verification is complete.
- Dependencies: WP-01, WP-02 and separately gated flow work. Complexity L.

## ATF-AUDIT-002 — Missing suite references

- Severity P1 as an investigation lead, not a confirmed current defect; confidence high for traced paths only.
- Evidence: `scripts/atf-run.ts:85-99` and `testRunnerService.ts:796-808` reject missing cases before execution; `headlessMissingCases.test.ts` and `testRunnerService.missingCases.test.ts` passed in baseline.
- Risk: untraced selection or malformed storage paths may still hide records; no blanket conclusion.
- Remedy/acceptance: enumerate other entry paths and add tests for corruption, missing references and empty filters. Dependency WP-02. Complexity M. Status OPEN investigation, traced-path safeguard verified.

## ATF-AUDIT-003 — Fragmented execution semantics

- Severity P1; confidence high; confirmed architectural weakness.
- Evidence: command implementations in `scripts/atf-run.ts` and `apps/desktop/src/main/testing/testRunnerService.ts` differ in spawn error handling and buffering. Standard case-run final verdicts now use shared `getRunVerdict`; flow and process execution remain separate.
- Consequence: behavior and safety can diverge across entry points. Full modality equivalence not tested.
- Remedy: characterize contracts, extract only verified shared policy/adapter boundaries incrementally. Acceptance: contract tests compare equivalent execution, failures, reports and cancellation. Dependencies WP-02/03. Complexity XL. Verification: case verdict sharing implemented; broader issue remains open.

## ATF-AUDIT-004 — Incomplete process lifecycle control

- Severity P1; confidence high for source behavior, medium for real-world orphan consequences; risk requiring platform verification.
- Evidence: `testRunnerService.ts:272-288`, `scripts/atf-run.ts:477-503` spawn through shell and kill immediate child on timeout; headless command has no `child.on('error')` in that block. NX spawn uses its own process (`nxAdapterService.ts:184-225`); cancellation propagation not established.
- Consequence: descendants may survive; spawn failures may be unhandled; precise Windows behavior unverified.
- Remedy: characterize launch errors, cancellation, ownership, deadlines and bounded process-tree cleanup; Windows Job Objects only if justified.
- Acceptance: independent Windows tests prove owned descendants terminate, unrelated processes remain, no run reports success after timeout; launch errors are classified and resources released. Dependency WP-03. Complexity L. Verification: static only, no live Windows process-tree test.

## ATF-AUDIT-005 — Partial flows can be mistaken for complete validation

- Severity P0 for silent traversal limit; confidence high statically; type confirmed source defect, dynamic repro pending. CLI subset/report issue P1.
- Evidence: `flowRunnerService.ts:478-488,1059-1087` caps visits but has no incomplete-queue condition in verdict. `scripts/atf-run.ts:541-624` explicitly labels NX-only sweep and returns 0 when that subset passes; it bypassed normal requested JUnit/Markdown writes. **Update:** the sweep now writes requested JUnit/Markdown, aggregates each row with `aggregateNodeStatuses` (skipped/blocked/error nodes do not pass) and uses `getRunVerdict`; the desktop visit cap remains open.
- Consequence: a bounded incomplete graph can report pass; a caller treating sweep exit as full-flow evidence may overclaim coverage, despite explicit summary.
- Remedy: make truncation explicit/error and require partial mode/capabilities/coverage in machine-readable outputs; reject unsupported report options or implement them.
- Acceptance: cyclic/visit-limited flow cannot pass as full; partial sweep never claims complete graph and report/exit semantics are tested. Dependencies WP-02/04. Complexity L. Verification: static, live repro pending.

## ATF-AUDIT-006 — Default quality gate omits critical tests

- Severity P1; confidence high; confirmed test-coverage gap.
- Evidence: `package.json:16` hardcodes five test files, none the audited runner regressions; `test:unit` covers `packages apps/desktop/src` but omits root `tests` unless separately run. `vitest.config.ts:21-29` includes root tests for unrestricted discovery.
- Consequence: `npm test` can pass without running core runner checks; external CI not assessed.
- Remedy/acceptance: define fast and PR gates with explicit critical-suite inclusion and missing-test detection; document test harness side effects. Dependency WP-07. Complexity M.
- Status: **REMEDIATED (WP-07)**.
  - `npm test` now runs `scripts/check-test-gate.mjs` and then `vitest run`. Vitest uses its configured include globs, so there is no longer a hardcoded file list.
  - The gate fails in these cases:
    - a tracked or untracked `*.test`/`*.spec` file that Vitest does not collect;
    - a Playwright spec outside `apps/desktop/e2e/*.electron.spec.ts` that is not quarantined;
    - any `.skip`, `.skipIf`, `.runIf`, `.todo` or `ctx.skip` in a file without a `tests/quarantine.json` entry;
    - any `.only`;
    - a malformed or stale quarantine entry.
  - Negative cases were checked by planting an uncollected file, an unlisted skip and a `.only`; the gate failed on each.
  - `npm run verify` and `.github/workflows/verify.yml` run the gate on Windows for every push and PR to `main`.
  - Evidence is in [baseline](BASELINE.md#wp-07-quality-gate-baseline-git-backed-worktree). The new workflow has not yet run on GitHub.

## ATF-AUDIT-007 — Inherited and cross-domain coupling

- Severity P2; confidence high for coupling, low for obsolescence; architectural weakness.
- Evidence: `packages/domain/src/testing/store.ts:3,187-195` invokes Workforce processing during persistence; `packages/domain/package.json:12-150` exports inherited marketing/media/business surfaces; `libraryProfile/modules.ts:20-29` presents a narrower UI.
- Consequence: changed workforce behavior can affect deterministic store behavior; swallowed task failures obscure the derived workflow. Whether any inherited module is unused is unproven.
- Remedy/acceptance: map actual importers and essential capabilities; define event/application boundary preserving failure capture and independent deterministic operation; no removal without human decision. Dependencies WP-06. Complexity L. Verification: static.

## ATF-AUDIT-008 — Process output accumulated without bound

- Severity P1; confidence high for implementation, unmeasured runtime impact.
- Evidence: `scripts/atf-run.ts:503-517` and `nxAdapterService.ts:207-212,309-318` append all output then slice. Desktop command path `testRunnerService.ts:288-295` bounds approximately but may overshoot by a chunk.
- Consequence: noisy processes may exhaust memory before final truncation.
- Remedy/acceptance: bounded streaming capture with explicit truncation metadata, bounded disk/evidence policy and stress tests. Dependency WP-03. Complexity M. Verification: static; no memory measurement.

## ATF-AUDIT-009 — Invalid run identifier removes entire run history

- Severity P0; confidence high; confirmed historical defect, reproduced safely. Status: **IMPLEMENTED — VERIFICATION PENDING**.
- Before fix: `store.ts` sanitized `''` or punctuation-only IDs to empty before recursive removal; IPC coerced missing inputs to empty. A disposable run directory was removed by `deleteTestRun(root, '')`.
- After fix: `packages/domain/src/testing/store.ts` rejects empty or lossy IDs and requires an exact directory name; `apps/desktop/src/main/ipc.ts` rejects non-string inputs. Run deletion returns false for invalid or unknown IDs. Related save/read APIs and concurrent replacement races were not changed.
- Verification: two new domain/registered-IPC suites failed 13 of 16 tests before the fix; after fix, 27/27 tests passed across five suites, including sibling artifacts, Windows case folding, malformed IPC values and a safe legacy ID. `npm run typecheck` passed. Configured lint and workspace build remain failing on existing unrelated diagnostics; real Electron transport was mocked. See [handover](SESSION_HANDOVER.md).
- Compatibility: noncanonical or differently capitalized aliases that previously resolved via sanitization or filesystem case folding no longer delete. Existing private library IDs were not inspected and no migration was performed.
- Pre-merge review note: the claim that `runDeletion.ipc.test.ts` passes with the old safeId+rmSync store did not reproduce; reverting `deleteTestRun` failed tests in that file. Its invalid-ID list was still widened with case/whitespace aliases (`run-a`, `RUN-A `, `RUN-C`).
- Dependency: WP-00; complexity S/M. Completion pending clean lint/build and any required real-Electron validation.

## ATF-AUDIT-010 — Persistence durability and missing visibility

- Severity P1 for corruption/data-loss risk; confidence medium, implementation facts high.
- Evidence: `store.ts:11-16,22-35,90-122,187-216` uses temp+rename, no version check/lock/fsync, skips malformed list entries and swallows derived Workforce processing errors. Concurrent-writer and crash behavior not experimentally established.
- Consequence: invisible records, lost updates or missing follow-up tasks are plausible; do not claim measured corruption.
- Remedy/acceptance: characterize filesystem semantics, surface malformed records, design concurrency/recovery policy, test interruption and corruption while preserving data and backups. Dependency WP-06. Complexity L. Verification static.

## ATF-AUDIT-011 — Security boundary and test harness require review

- Severity P1 risk, confidence high for configuration and low for exploitability; no exploit claimed.
- Evidence: Electron main window `apps/desktop/src/main/index.ts:127-135` has context isolation and no node integration but `sandbox:false` and `webviewTag:true`; `ipc.ts:3731-3750` casts testing inputs and forwards command execution; test suite aliases dependencies to stubs (`vitest.config.ts:7-22`) and setup may write into `node_modules` and temp (`tests/setup/ensureSharpStubs.ts`, `installAuth.ts`).
- Consequence: trust boundary and fidelity need explicit review; no evidence here of a successful attack.
- Remedy/acceptance: threat model untrusted content, path/IPC validation, user approvals and stub isolation; run real integrations separately; preserve existing safety gates. Dependency WP-08. Complexity L. Verification static.
- **Test-harness part:** REMEDIATED in WP-07. The Electron and IPC security part remains OPEN under WP-08.
  - `tests/setup/ensureSharpStubs.ts` is now read-only. It warns once if the native sharp binding is missing and never writes into `node_modules`.
  - Tests that wrote into the repository or relied on shared state now use `os.tmpdir()` directories.
  - Real-environment and out-of-project tests are quarantined explicitly in `tests/quarantine.json`, with 12 entries:
    - live OpenAI work-engine, attention and research suites;
    - live Journal R2;
    - IntelliCAD COM smoke and NTFS ADS (Windows only);
    - the legacy Phone renderer diagnostic, because Phone is outside this project's supported scope;
    - four suites that need a private library or a hard-coded data path;
    - the `intelligence-spine.live` Playwright placeholder.
  - Each entry records the requirement, the environment that enables it, the reason and this finding.
  - `scripts/check-test-gate.mjs` parses TypeScript syntax rather than matching only direct modifiers. It rejects chained forms such as `test.concurrent.skip`, `describe.sequential.only` and `it.concurrent.skipIf(...)` in Vitest tests and Playwright specs, including whitespace and string-literal property access. Internal planted cases exercise every conditional bypass and `.only`.
  - Vitest dependency aliases to stubs remain. They are test doubles, not live integration coverage.

## ATF-AUDIT-030 — Residual lint warnings and untyped tooling

- Severity P2; confidence high; quality debt.
- Evidence:
  - `npx eslint .` reports 0 errors and 184 warnings: 91 `react-hooks/exhaustive-deps`, 87 `@typescript-eslint/no-unused-vars` and 6 unused disable directives.
  - `scripts/`, `tests/` and domain `*.test.ts` files are not in any `tsconfig` project. A trial project over them reported about 115 type errors, and it was removed.
- Remedy/acceptance:
  - Fix the hook dependencies and unused symbols file by file, with behaviour review.
  - Then promote these rules to errors.
  - Add a tooling `tsconfig` to `typecheck` once its errors are fixed.
- Complexity M.

## ATF-AUDIT-031 — Phone UI is outside this project's scope

- Status: **OUT OF SCOPE / NOT SUPPORTED for this ATF project**.
- Existing files under `apps/desktop/src/renderer/phone/` are retained for reference but are not wired into `apps/desktop/src/renderer/main.tsx`. The normal desktop renderer intentionally continues to load only `App`.
- The legacy phone real-build diagnostic is `ATF_REAL_BUILD=1`-only and remains explicitly listed in `tests/quarantine.json`. When enabled, it writes into a disposable directory, but its marker assertions are not ATF acceptance criteria and may fail because the Phone entry is intentionally excluded.
- This is not a quality-gate product regression or a request to restore Phone. Future phone support requires a separate product decision and work package.

## ATF-AUDIT-032 — Remaining rename and EOL robustness gaps

- Severity P2; confidence medium.
- Evidence:
  - WP-07 introduced `renameSyncWithRetry` (`packages/domain/src/atomicWriteText.ts`). It retries `EPERM`, `EACCES` and `EBUSY` on Windows for about 0.8 s.
  - The retry now covers about 55 temporary-file-to-target renames. The following were not converted:
    - directory and move renames in `demoLibraries/lifecycle.ts` (3), `wiki/vault.ts`, `attention/records.ts`, `journalLibrary`, `journalLayout` (2), `documentsFsOps` (3) and `documentsService` (directory move);
    - `scripts/`;
    - the non-atomic writes in `packages/domain/src/testing/reports.ts`, which WP-01/02 owns.
  - The repository has no `.gitattributes`, and its files mix CRLF and LF line endings. The schemas generator check was made EOL-insensitive.
- Remedy: review each directory rename separately, because retrying a directory move has different semantics; add `.gitattributes` in a dedicated whitespace-only change.
- Complexity S/M.
