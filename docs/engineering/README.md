# ATF engineering programme index

Status: initial audit **in progress**. WP-00 is implemented with verification pending because configured lint and workspace build remain blocked. WP-01/02 are the current approved phase; the user delegated policy decisions, including the breaking case-runner exit change. Repository revision is unavailable in this environment. Do not equate this evidence tranche with a completed audit or a production-readiness certification.

1. [Baseline and inventory](BASELINE.md) — environment, commands, measurements and limitations.
2. [Engineering audit](ENGINEERING_AUDIT.md) — actual traces, strengths, scope and unassessed areas.
3. [Technical debt register](TECHNICAL_DEBT_REGISTER.md) — stable IDs, evidence and acceptance criteria.
4. [Remediation roadmap](REMEDIATION_ROADMAP.md) — work packages, dependencies, verification and human decisions.
5. [Production readiness](PRODUCTION_READINESS.md) — evidence-linked provisional classifications.
6. [Session handover](SESSION_HANDOVER.md) — progress, safe resumption and approval gate.
7. [Execution contract](EXECUTION_CONTRACT.md) — historical behavior, selected policy, compatibility changes and limitations.

Existing product documentation remains under `docs/`; do not present this programme as shipped functionality.

## Product vision and guardrails

ATF is an application-agnostic deterministic testing platform that must test itself before relying on integrations. AI and Computer Use remain optional, supervised extensions; a successful product test reporting an external product defect is not an ATF engineering defect. Required validation must never be reported as passed when it did not occur. Preserve user data, approvals and existing useful infrastructure.

## Candidate target architecture

Presentation (desktop/CLI/other transports) -> application orchestration -> framework-independent testing domain and shared execution policies -> capability-specific adapters -> infrastructure. AI/Workforce consumes explicit interfaces rather than being required by deterministic execution. This is a hypothesis, not a package-creation mandate. Introduce seams only where characterization demonstrates a need; preserve compatibility, make partial execution explicit, and add ADRs for significant approved choices.

## Governance

Each future ADR must record ID, status, context/problem, considered alternatives, decision and justification, consequences/trade-offs, migration and validation. Each work package in the roadmap specifies scope, exclusions, risks, compatibility, tests, acceptance, verification, rollback, complexity and status. At session start read repository instructions, this index, the handover and the approved package; inspect actual working tree and relevant evidence. Update handover and verification after work. Never claim a test or capability passed without observed evidence.
