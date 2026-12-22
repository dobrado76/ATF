# Engineering audit — initial evidence-backed tranche

Status: **IN PROGRESS — NOT A COMPLETE REPOSITORY AUDIT**. This document preserves the initial audit observations, which predate subsequent remediation unless explicitly stated; current status is maintained in the [debt register](TECHNICAL_DEBT_REGISTER.md), [roadmap](REMEDIATION_ROADMAP.md), and [handover](SESSION_HANDOVER.md). See also the [baseline](BASELINE.md) and [readiness](PRODUCTION_READINESS.md). Preliminary finding identifiers from the programme are retained in the register; a finding is not established merely because it was proposed.

## Executive assessment

ATF contains useful deterministic test definitions, local persistence, reporting, negative-test infrastructure, and a human-reviewed workforce loop worth preserving. Result integrity remains a release blocker. The run-history deletion defect was subsequently guarded under WP-00, and standard case-run verdicts were partially remediated under WP-01/02; verification and broader flow/consumer coverage remain incomplete. See the register. Existing green focused tests do not establish full result integrity. Current evidence supports **retaining the product while incrementally replacing or extracting specific execution and persistence responsibilities**; it does not support a full rewrite. The scope of eventual restructuring remains subject to further tracing and measurement.

## Scope and evidence

Inspected root/workspace manifests, test setup, CI discovery, desktop runner, CLI runner, flow traversal, reporting, portions of NX execution and self-check, test store, Electron window settings, testing IPC, selected architecture tests and navigation. The source findings reflect the current accessible tree, not an identifiable commit; Git metadata is absent. Full live desktop, real NX/IntelliCAD, crash recovery, concurrency, licence, performance and security threat-model validation were not performed. Architecture references below use repository-relative paths and line numbers as observed; line numbers may move.

## Critical paths traced

- Desktop: `apps/desktop/src/preload/index.ts:1271` / `apps/desktop/src/main/ipc.ts:3731-3750` -> `testRunnerService.runCases` (`apps/desktop/src/main/testing/testRunnerService.ts:786-820,843-915`) -> `summarizeResults` (`packages/domain/src/testing/reports.ts:13-42`) -> final run persistence and renderer progress. Missing explicit suite/case references are rejected; command-review snapshots are compared for single command cases. These checks do not bind external files, inherited environment or all modalities.
- CLI: `scripts/atf-run.ts:52-106` resolves library, suite, case, and tags -> `runCase` -> `scripts/atf-run.ts:626-698` summarizes, persists, exports and maps status to process exit. Zero cases and all-skipped cases can become passed. A nonexistent requested case or a missing suite member is rejected, so preliminary ATF-AUDIT-002 is **not confirmed for these traced paths**.
- Flow: `flowRunnerService.ts:478-488,1059-1087` queues graph nodes, limits visits and determines final status; a queue remaining at the cap is not reflected in the final verdict. CLI `atf-run.ts:541-624` implements a separately named NX-command-only sweep, not the whole graph. Its summary explicitly states exclusions but returns success for the subset and does not generate requested JUnit/Markdown files in that branch.
- Command process: `testRunnerService.ts:238-295` and `atf-run.ts:474-522` spawn a shell; timeout kills the immediate child. CLI accumulates output without bounds before slicing, whereas desktop command collection checks string length before appending. The desktop check can overshoot by one chunk. Real Windows descendant cleanup has not been measured.
- Self-check: `scripts/atf-self-check.ts:81-130` observes exit, JUnit attributes and a recently stored run containing the case ID. The separate observer and negative probes are valuable; run/evidence correlation and strict XML validation need investigation. `docs/self-test-loop.md` is descriptive, not proof of those guarantees.

## Findings and strengths

See the [technical debt register](TECHNICAL_DEBT_REGISTER.md) for stable IDs, severity, confidence, evidence, reproductions, acceptance criteria and verification status. Highest-priority confirmed defects included zero-case green success (AUDIT-001, still open) and invalid-ID recursive history deletion (AUDIT-009, guarded with verification pending). Static evidence also supports incomplete desktop runs passing and incomplete flow traversal passing. No claim is made that every route or modality has been audited.

Existing strengths include typed testing records, a shared result-counting/report module, nonzero missing-reference rejection in the traced desktop and CLI paths, a suite-reference guard on case deletion, a human-review handoff that is explicitly not an authorization boundary, temporary-file rename for individual JSON writes, data-driven tests and the independent self-check concept. Preserve and characterize these rather than redesigning them speculatively.

## Architecture and inherited coupling

The npm workspace has `apps/desktop`, `apps/phone-shell`, `packages/domain`, `packages/schemas` and `packages/ui-tokens`; Electron main provides services and IPC, renderer uses React, domain records are JSON/Markdown in an open library, and CLI has its own execution path. `packages/domain/src/testing/store.ts:3,187-195` imports Workforce failure capture directly and swallows failures from downstream derived task creation, coupling deterministic persistence to an optional workflow. `packages/domain/package.json:12-150` still exports marketing, publishing, media and other inherited surfaces; names do not prove they are unused or safe to remove. `packages/domain/src/libraryProfile/modules.ts:20-29` narrows visible current navigation. `apps/phone-shell` is described as fork heritage by `docs/architecture-overview.md:15`; its actual consumers were not exhaustively traced.

Provisional categories: testing store/definitions/reports = A essential; generic schemas, library support and safe process abstractions = B/D candidate shared infrastructure; Workforce, AI and Computer Use = C optional extensions with explicit contracts, while Test Lead capability remains a product requirement; phone-shell and marketing/media/business exports = F uncertain until dependency and human review. No E obsolete classification is justified solely by names. Classification is a proposal, not a removal authorization.

## Preliminary lead disposition

| Lead | Evidence / status |
|---|---|
| ATF-AUDIT-001 aggregation | Confirmed: isolated CLI zero-case reproduction; static desktop skipped/blocked path. |
| ATF-AUDIT-002 missing references | Traced desktop and CLI paths reject missing explicit cases; focused tests pass. Other selection/storage paths not fully assessed. |
| ATF-AUDIT-003 fragmented execution | Confirmed architectural weakness: CLI and desktop have separate command/orchestration implementations. Equivalence by modality remains untested. |
| ATF-AUDIT-004 lifecycle | Shell child kill and lack of CLI spawn error listener observed; Windows descendants/cancellation require live verification. |
| ATF-AUDIT-005 partial flow | CLI labels NX sweep and warns in summary, but returns pass for subset and ignores report output flags; desktop visit limit may silently truncate. |
| ATF-AUDIT-006 gate coverage | Confirmed root `npm test` lists only five files (`package.json:16`); full tests and CI enforcement not established. Remediated by WP-07: glob discovery, coverage gate, `npm run verify` and a Windows CI workflow. |
| ATF-AUDIT-007 heritage | Confirmed retained exports and test-store Workforce import; necessity of each component remains uncertain. |
| ATF-AUDIT-008 buffering | Confirmed unbounded CLI and NX accumulation; no load or memory measurements performed. |

## Audit continuation

Next inspect HTTP assertion semantics and transport limits; desktop flow graph validation, error and cleanup paths; all result consumers including release notes and JUnit; scheduling/CI/MCP entry points; all IPC authorization and filesystem path constraints; persistence recovery/collisions/concurrent writers; test suite breadth, exclusions, duration and coverage; dependency cycles, complexity, duplication and production packaging; Windows process-tree cancellation and real adapters. Classify live evidence separately from static risk. Validate default test discovery in an isolated environment before assuming it is safe.
