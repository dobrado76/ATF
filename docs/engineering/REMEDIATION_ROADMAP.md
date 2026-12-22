# Remediation roadmap

**Gate:** WP-00 was the first approved implementation phase; WP-01/02 are now approved and the user delegated policy decisions. Further packages require explicit approval. A complete audit is not claimed; later discoveries may reorder packages. Find evidence and reproductions in the [register](TECHNICAL_DEBT_REGISTER.md). Case-runner false-success fixes, including the pre-merge review findings (manual review, CLI argument parsing, crash handling and the NX sweep's report and aggregation), are implemented with mutation-checked regression tests; desktop flow traversal completeness and other P0 risks remain open. Separate P0 risks must not be used to defer one another indefinitely.

## Sequencing and dependencies

WP-00 (independent) -> WP-01 policy and safety characterization -> WP-02 common result integrity -> WP-03 process hardening and WP-04 flow integrity (can be developed independently once policy exists) -> WP-05 evidence/self-check -> WP-06 persistence and boundaries -> WP-07 quality gates -> WP-08 security/operational review -> WP-09 real Windows/adapters, WP-10 broader domain coverage, WP-11 controlled self-improvement. Discovery, documentation and safety tests can precede their implementation packages. Specific subpackages must be split when evidence and review warrant. Actual sequencing is a proposal, not authorization.

## WP-00 — Prevent invalid-ID run-history deletion

- Findings: AUDIT-009; objective: preserve all unrelated run history when deletion input is invalid. Why: current empty sanitized ID recursively removes the runs root; isolated reproduction confirmed.
- Scope/components: `packages/domain/src/testing/store.ts`, run deletion service/IPC and focused tests. Exclusions: wholesale storage rewrite, unrelated CRUD behavior and migration.
- Dependencies: none; estimated S/M. Status: **IMPLEMENTED — VERIFICATION PENDING**; targeted behavior and typechecking passed, but configured lint and workspace build did not.
- Implementation: `deleteTestRun` rejects empty or lossy IDs and finds an exact case-sensitive directory entry; the IPC handler rejects non-string values. Valid safe legacy IDs remain accepted. No storage migration was performed.
- Risks/compatibility: callers using noncanonical strings or case-insensitive aliases now receive `false`; private library IDs were not inventoried. Filesystem replacement races between lookup and deletion remain outside this change. Returned `false` does not distinguish invalid from unknown IDs.
- Verification: before fix, 13 failed / 3 passed in the two new suites. After fix, 27/27 tests passed across the new suites and neighboring testing/runner suites; `npm run typecheck` and `npm run docs:support:check` passed. Configured ESLint on changed TS files returned four existing no-undef errors in untouched lines; Visual Studio build reported 424 workspace diagnostics. See [handover](SESSION_HANDOVER.md) for exact commands and limitations.
- Acceptance still pending: clean configured lint/build in the supported workspace and any required full real-Electron integration. IPC tests invoke the actual registered handler with a mocked Electron bridge and a real disposable store.
- Rollback: revert isolated code/test/docs changes; restore backups only if a real data migration was separately approved. No destructive migration was performed.

## WP-01 — Execution contract and independent characterization

- Findings: AUDIT-001/002/003/005/006; objective: define required/optional selection, lifecycle, verdict, completeness, release eligibility, reports and exit semantics.
- Scope: current types, desktop/CLI/flow/report behavior and independent negative fixtures. Dependencies: none; complexity M/L; **IN PROGRESS — CONSUMER COVERAGE INCOMPLETE**.
- Approach: document current state versus intended policy, explicit decisions for empty, skipped, blocked, disabled, cancelled, partial and retries. The [contract](EXECUTION_CONTRACT.md) records the delegated case-runner policy, pre-change repros, compatibility changes and remaining limitations; it is not a comprehensive outcome matrix for every entry point.
- Risks/compatibility: existing CI may expect exit 0 for skipped cases; the delegated policy intentionally changes this and preserves visible exclusions.
- Acceptance/verification: agreed outcome matrix covers every entry point, JUnit, release and exit mapping; targeted commands and observed pre-fix results recorded. Rollback: documentation/test-only rollback; no data migration.

## WP-02 — Enforce mandatory result integrity

- Findings: AUDIT-001/002/003; objective: prevent unperformed required validation from becoming green.
- Scope: shared selection/aggregation policy, desktop/CLI/report consumers; excludes unrelated adapters. Dependencies: WP-01; complexity L; **IMPLEMENTED FOR STANDARD CASE RUNS — consumer inventory, lint and build gate pending**.
- Approach: shared case-run verdicts fail closed for empty, skipped, blocked and incomplete results; JUnit retains skips and adds a run-level error. Unsupported suite flow references and CLI job matrices are rejected. Pre-merge review fixes: manual review (`recordManualResult`) uses `getRunVerdict`, accepts only passed/failed for blocked rows on finished runs and rewrites release JSON/JUnit; strict CLI argument parsing exits 2 for missing, empty, unknown or ambiguous selectors; unexpected CLI or per-case exceptions finalise an `error` run with `endedAt` instead of leaving it `running`; Markdown has an incompleteness marker. No new persisted completeness field or historical migration is provided. Broader consumers and flow completeness remain to be verified.
- Risks/compatibility: changed public statuses/exit codes/report parsing; version/document any unavoidable break. Acceptance: contract and integration tests verify equivalent CLI/desktop outcomes, persisted evidence and report/exit consistency. Verify focused suites, no-AI tests, CLI isolated probes, typecheck/lint. Rollback: reversible code changes and compatibility policy; preserve past historical data.

## WP-03 — Process lifecycle and bounded output

- Findings: AUDIT-004/008; scope: CLI/desktop shell process ownership, spawn errors, timeouts, cancellation, bounded streams. Excludes killing user-owned instances. Dependencies: WP-01; complexity L; PROPOSED, NOT STARTED.
- Approach: characterize with harmless child/grandchild fixtures on Windows, then implement scoped ownership and bounded capture with truncation indication. Explore Job Objects only if justified; do not assume immediate-child kill terminates a tree.
- Risks/compatibility: process ownership and shell portability; log truncation changes. Acceptance: injected launch failure, timeout, cancellation, large output and cleanup tests; external process survival checks; independently verify unrelated processes stay alive. Commands: targeted Vitest plus documented real-Windows fixture and typecheck/lint. Rollback: revert per adapter; no data migration.

## WP-04 — Explicit flow completeness and partial modes

- Findings: AUDIT-005; scope: desktop traversal limits, CLI NX subset output/report flags, tests and docs. Dependencies: WP-01; complexity L; **CLI SWEEP PART DONE** (sweep honours `--junit`/`--markdown` and skipped/blocked/error nodes no longer pass); desktop traversal limits NOT STARTED.
- Approach: failing cycle/visit-cap and subset tests; encode partial coverage and fail/inconclusive complete-run verdicts per contract; honor or reject report options explicitly.
- Risks/compatibility: users may rely on partial sweep exit 0; explicit named subset may remain useful, but cannot represent full-flow validation. Acceptance: deterministic traversal and machine-readable coverage; report/exit consistency and no false green. Verify targeted graph/CLI tests and typecheck/lint. Rollback: reversible status/CLI change with migration guidance.

## WP-05 — Evidence and self-check correlation

- Findings: AUDIT-001/005/010 and self-check risks; scope: run identity/revision, fresh artifact and JUnit correlation, independently observed outcomes. Dependencies: WP-02/04; complexity L; PROPOSED, NOT STARTED.
- Approach: failure-injection tests for stale/missing/malformed artifacts, independent exit and result checks; design minimal evidence contract. Do not equate mock NX success with real application validation.
- Risks: historic schemas and artifact privacy. Acceptance: stale or absent evidence cannot validate a current run; negative probes exercise expected exit, result, reports and cleanup. Verify targeted self-check in a disposable isolated library and no-network conditions. Rollback: compatible readers, retain original evidence.

## WP-06 — Persistence integrity and domain boundaries

- Findings: AUDIT-007/009/010; scope: schema validation, corruption visibility, atomicity/locking policy, Workforce event boundary; excludes database migration unless evidence justifies separate approval. Dependencies: WP-00, characterization; complexity XL; PROPOSED, NOT STARTED.
- Approach: characterize concurrent writers, interruption and recovery with temp data; preserve original files and surface parse failures; decouple derived tasks without losing failure capture. Classify inherited components only after importer map and human decision.
- Risks: data loss, lock contention, old formats. Acceptance: corruption is visible, no silent lost writes in documented supported concurrency model, restore tests and independent deterministic run without AI/Workforce availability. Verify isolated persistence/concurrency/recovery tests. Rollback: backups and tested restoration plan before any migration.

## WP-07 — Reproducible quality gates

- Findings: AUDIT-006/011; scope: test discovery, isolation, lint globals/configuration and build gate design. Dependencies: baseline plus policy from WP-01; complexity L.
- Status: **IMPLEMENTED** on branch `dominic-branchaud-bsl-wp-07-quality-gates`.
  - `npm run verify` runs `docs:support:check`, `typecheck`, `lint`, `test` (gate, then the full Vitest suite) and `build`. It exited 0 locally.
  - `.github/workflows/verify.yml` runs `npm run verify` on `windows-latest` for every push and PR to `main`. The workflow has not yet been observed running on GitHub.
  - Quarantined tests are in `tests/quarantine.json`. Residual debt is tracked in AUDIT-030 and AUDIT-032; AUDIT-031 is closed as out of scope rather than treated as an ATF product regression.
- Approach: safe non-destructive test environment; map existing scripts and external CI; design A-D gates, required suite manifest and zero-discovery failure; remove reliance on global implicit stubs in integration tests.
- Risks: CI/runtime differences, existing lint debt; separate configuration defects from real errors. Acceptance: clean documented commands, critical suites verified included, nonzero failures propagate, no undisclosed writes to user state, recorded coverage and skip reasons. Verify on supported Node/Windows and clean environment. Rollback: revert gate changes without suppressing genuine failures.

## WP-08 — Security and trust boundaries

- Findings: AUDIT-011; scope: Electron isolation, IPC validation, shell commands, workspace access, secrets and HITL; no cryptographic analysis. Dependencies: threat model and WP-00; complexity L; PROPOSED, NOT STARTED.
- Approach: inventory sources of untrusted data and exposed privileges; validate inputs and constrain operations without breaking authorized testing. Preserve Computer Use approvals and emergency stop.
- Risks: compatibility and incomplete threat model. Acceptance: reviewed boundary inventory, security regression tests, no secret leakage, no weakened approvals. Verify targeted automated tests and human security review. Rollback: preserve existing restrictions, revert incremental changes only.

## WP-09 — Windows lifecycle and real integrations

- Findings: AUDIT-004/005/008; scope: Windows sessions, real process ownership, UIA, NX/IntelliCAD using disposable assets. Dependencies: WP-03/04 and authorized environment; complexity XL; PROPOSED, NOT STARTED.
- Approach: separately define owned-process, readiness, crash, DPI and isolation protocols; never terminate user applications. Acceptance: documented actual Windows and application versions, reproducible negative cases, cleanup independently verified. Rollback: isolated test fixture cleanup, no production drawing changes.

## WP-10 — Broaden audit, validation and evidence

- Findings: unassessed HTTP/MCP/scheduling, reports, recovery, release, coverage, dependency cycles and performance; scope: phased investigation and independent self-test scenarios. Dependencies: WP-01/07, optional WP-09 for real integration; complexity XL; PROPOSED, NOT STARTED.
- Approach: trace each entry point and capability; measure performance only with approved representative workloads; characterize real AI-offline execution. Acceptance: matrix of verified/unverified paths and independent fault detection, reproducible commands, no invented coverage. Rollback: remove only isolated test fixtures, preserve user assets.

## WP-11 — Controlled self-improvement

- Findings: AUDIT-007/010, self-check correlation risk; scope: evidence-based ATF-only investigation, bounded isolated engineering proposals and human approval. Dependencies: WP-02/05/06/07/08; complexity XL; PROPOSED, NOT STARTED.
- Approach: ensure product-under-test failures never route to ATF fixes; bound attempts and budgets; preserve original test expectations and approval gates. Acceptance: adversarial workflow tests show no automatic edits to external applications, no weakened tests or bypass of approval, and auditable rollback. Verification: isolated integration tests plus human review. Rollback: disable new routing without disabling existing safety controls.

## Required human decisions

1. Approve WP-00 explicitly, including invalid-ID compatibility policy, before code changes.
2. Define required/optional/quarantined test and release-eligibility policies for WP-01, including accepted exit-code changes.
3. Provide a Git-backed source of truth/revision and identify concurrent user work; identify supported Node and Windows versions.
4. Identify external CI and its authority; decide where test artifacts and retention belong.
5. Classify inherited marketing/media/phone/workforce features with product owners before any removal.
6. Authorize isolated real-Windows/NX test machines, licenses, fixture data and process cleanup scope.
7. Approve any storage migration, backup/rollback strategy, and any future breaking contracts separately.
