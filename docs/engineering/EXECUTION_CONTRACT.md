# Execution contract — case-runner policy and historical behavior

Status: **POLICY SELECTED — IMPLEMENTATION UNDER VERIFICATION**. The user authorized proceeding with assistant-selected policy, including compatibility changes. This contract covers standard desktop and CLI case runs; it does not certify complete flow execution or implement an independent release-eligibility decision.

## Model and pre-change behavior

`packages/domain/src/testing/types.ts` distinguishes case result status (`passed`, `failed`, `skipped`, `blocked`, `error`) from run status (`queued`, `running`, `passed`, `failed`, `stopped`, `error`), but does not independently encode completeness, release eligibility or whether a case is mandatory. A suite contains case IDs and optional matrix jobs; no reviewed mandatory/optional exclusion contract is established.

| Scenario | Previous CLI | Previous desktop | Previous JUnit |
|---|---|---|---|
| Empty selection | `passed`, exit 0; reproduced in disposable library | `passed` for an empty matrix, source-traced | `tests=0`, no failure/error |
| All skipped | `passed`, exit 0; reproduced with a manual case | `passed` if no other failure/error/cancellation, source-traced | Case marked skipped |
| Blocked only | Not all modalities are supported headlessly; behavior requires further characterization | `passed` if no other failure/error/cancellation, source-traced | Case marked skipped |
| Passed and skipped/blocked | `passed` absent failed/error, source-traced | `passed` absent failed/error/cancellation, source-traced | Passed cases and skipped cases; no run-completeness indicator |
| Failed or error | Failed/error status; exit 1 for product failure, 2 for recorded infrastructure category | Failed unless cancellation/stop-on-failure sets stopped | Case failures/errors emitted |
| Cancellation | Not assessed as a CLI lifecycle | `stopped`; remaining entries skipped | Skipped case elements; no run-level cancellation marker |
| Missing explicit case/suite member | Rejected before execution, exit 2 | Rejected before execution | No report guaranteed |
| NX `--flow` sweep | Explicitly named partial NX command sweep, exit may be 0 for subset | Separate graph executor | CLI sweep bypasses normal requested JUnit/Markdown generation |

Pre-change observations and repros are recorded in the [audit register](TECHNICAL_DEBT_REGISTER.md). Current implementation references: `scripts/atf-run.ts` selection, `runFlowEngineeringCli` and `main`; `testRunnerService.runCases` and `recordManualResult`; `reports.ts` verdict and JUnit functions. The existing suite-selection rules do not make explicit-case, suite and library-wide status filtering equivalent. No assertion here establishes full-path equivalence.

## Selected policy and compatibility notice

Each selected case is required; there is no optional-case mechanism. Library-wide CLI selection still includes only active cases, whereas explicit cases and suite references are selected regardless of case lifecycle status. Filtering with `--tag` changes the selected set; a resulting empty set is not a pass. Quarantine or draft status is not an implicit waiver when a case is explicitly selected. This selection policy does not prove that the selected set covers a product or release.

A standard case run passes only if at least one result exists and every selected result passed. Empty, skipped, blocked, missing-result and case-error outcomes produce run `error`; case failure without incompleteness or errors produces `failed`. Explicit cancellation and stop-on-failure remain `stopped`, even when a case failed. Original case outcomes and failure categories remain visible. Missing suite members and unsupported suite flow references are rejected before execution. CLI suite jobs are also rejected because that runner does not expand them; desktop still expands case jobs. The CLI rejects `--suite` combined with `--case`, `--tag` or `--flow` rather than labeling a subset as the full suite.

The standard CLI exits 0 for a complete pass, 1 for product failure without an infrastructure/incompleteness condition, and 2 for error or incomplete validation. Error/incompleteness takes precedence when mixed with failures. **Breaking change:** CI jobs previously green for zero selected cases or skipped cases now exit 2. Update selection filters and move manual/HITL cases into an appropriate separately reviewed workflow; do not ignore exit 2. Existing persisted runs are not migrated and may retain historical `passed` status despite incomplete results.

JUnit preserves case-level skipped/blocked elements and adds one synthetic run-level error testcase for empty, incomplete, stopped, queued or running runs. Consumers must account for the additional test and error. Historical incomplete runs exported with the new reporter also get that marker; their persisted statuses do not change. Completed release-suite runs write evidence records whether passing or not; the JSON includes the status at write time and JUnit path. Their existence is not approval or release eligibility. A release decision requires separate policy and evidence.

**Known exception — manual review:** `testRunnerService.recordManualResult` uses a different aggregation rule and can set a run to `passed` when other results are skipped, set it to `running` when blocked results remain, or overwrite `stopped`. It also does not rewrite a previously generated release JSON or JUnit snapshot. Therefore the standard completion rule above is not a guarantee after a manual edit; inspect the individual cases and evidence. This is a source-traced open defect, not a validated fix.

The CLI `--flow` NX command sweep remains a deliberately partial mode outside this case-runner change; green is not full-flow validation. Its aggregation can treat skipped NX node results as passed, and it does not write requested JUnit/Markdown files. Flow traversal completeness, process lifecycle, exception recovery, consumer inventory and persisted historical migration remain open and separately gated. Do not equate this work with full WP-01/02 acceptance or overall production readiness.
