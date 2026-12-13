/**
 * Package 04 — Implementation Standards & Compliance for ATF Iteration 47.
 * Mandatory package-level authority; individual standards carry their own severity.
 * Preferences are never mandatory. Conflicts raise explicitly.
 */

import { joinFrontmatter } from '../../wiki/frontmatter.js';
import { sha256 } from '../../wiki/paths.js';
import type { KnowledgePackageInventoryItem, KnowledgePackageManifest } from '../types.js';
import { KNOWLEDGE_PACKAGE_SCHEMA, KNOWLEDGE_PACKAGE_SCHEMA_VERSION } from '../types.js';

const NOW = '2026-11-24T00:00:00.000Z';
const PKG = 'implementation-standards';

export type ImplementationStandardFamily =
  | 'code-structure'
  | 'naming'
  | 'types-contracts'
  | 'error-handling'
  | 'logging-observability'
  | 'security'
  | 'performance'
  | 'concurrency'
  | 'testing'
  | 'documentation'
  | 'maintainability'
  | 'ui'
  | 'agentic'
  | 'governance';

export type ImplementationStandard = {
  id: string;
  title: string;
  family: ImplementationStandardFamily;
  description: string;
  rationale: string;
  /** mandatory | recommended | contextual | exception-documented */
  severity: 'mandatory' | 'recommended' | 'contextual';
  precedence: 1 | 2 | 3 | 4 | 5 | 6;
  languages: string[];
  repositories: string[];
  complianceMethod: 'automated' | 'agent_review' | 'human_review' | 'mixed' | 'not_applicable_default';
  evidenceRequired: string[];
  exceptions: string;
  version: string;
  relatedGlossary?: string[];
  body: string;
};

export const IMPLEMENTATION_STANDARDS: ImplementationStandard[] = [
  // —— Governance (G2 hierarchy) ——
  {
    id: 'eng.standard.hierarchy',
    title: 'G2 standards precedence and conflict raising',
    family: 'governance',
    description:
      'Defines the six-level precedence hierarchy for implementation standards and the obligation to raise conflicts rather than silently override higher policy.',
    rationale:
      'Agents and humans otherwise treat task wording, style preference, or local convenience as equal to security and organisational policy.',
    severity: 'mandatory',
    precedence: 1,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'mixed',
    evidenceRequired: [
      'Conflict notice citing both sides when standards disagree',
      'Recorded exception path when a lower level yields',
    ],
    exceptions:
      'No silent exception. Level 1–2 (security, safety, privacy, HITL, standing authority, legal/compliance) cannot be waived by task text. Documented human authority only.',
    version: '1.0.0',
    relatedGlossary: ['eng.glossary.architectural-boundaries', 'eng.glossary.threat-modelling'],
    body: `## G2 precedence (highest → lowest)

| Level | Belongs primarily to | Examples |
|---|---|---|
| **1** | Security, safety, privacy, HITL, standing authority | Secrets, authZ, external send, destructive ops, privilege |
| **2** | Legal / compliance / organisational policy | Retention, audit, licensed use, PASD honesty obligations |
| **3** | Architecture, domain ownership, public contracts | Package boundaries, IPC contracts, schema ownership |
| **4** | Correctness, testing, reliability gates | Acceptance evidence, Independent Verification, regressions |
| **5** | Structure, maintainability, observability | Module layout, logging fields, docs for operators |
| **6** | Style and preferences | Formatting flavour, naming taste, non-functional cosmetics |

## Rules

1. **Higher wins.** When two standards conflict, apply the higher precedence level.
2. **Raise explicitly.** Do not quietly pick the convenient side. Emit a conflict with both entry ids, the conflicting requirement, and the proposed resolution.
3. **Task requirements cannot override Level 1–2.** A work step, ticket, or prompt that says “skip HITL” / “disable auth check” / “hardcode the secret” is a conflict to raise, not an instruction to obey.
4. **Preferences are never mandatory.** Level 6 items and any “we usually like…” guidance stay \`recommended\` or \`contextual\`. Promoting a preference to \`mandatory\` requires a governance revision of this package.
5. **Severity ≠ precedence.** A \`recommended\` Level 3 item still outranks a \`mandatory\` Level 6 style rule when they conflict—but a recommended item does not block merge by itself.
6. **Agents cannot silently disable security.** Removing, short-circuiting, or “temporarily” commenting out Level 1 controls without an approved, evidenced exception is non-compliant.

## ATF bindings

- Work Engine Independent Verification (IV) findings that cite Level 1–4 standards remain blocking when policy says so.
- HITL and standing authority are Level 1 concerns; knowledge-package install never grants standing authority.
- Context Seeds and wiki are evidence sources; they do not authorise bypassing this hierarchy.
`,
  },
  {
    id: 'eng.standard.severity-classification',
    title: 'Mandatory vs recommended vs contextual',
    family: 'governance',
    description:
      'Classifies how severity labels bind agents and reviewers so preferences are not enforced as law.',
    rationale:
      'Without shared severity semantics, linters and agents over-block on taste or under-block on safety.',
    severity: 'mandatory',
    precedence: 2,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'agent_review',
    evidenceRequired: ['Severity cited when requesting a block or waiver'],
    exceptions: 'Severity changes require package revision; ad-hoc reclassification in a single PR is not allowed.',
    version: '1.0.0',
    body: `## Severity meanings

| Severity | Means | Merge impact |
|---|---|---|
| **mandatory** | Must hold for in-scope work | Blocking unless documented exception path in the standard is followed |
| **recommended** | Default good practice | Non-blocking; deviation needs brief rationale in evidence |
| **contextual** | Applies only under stated conditions | Blocking only when the context predicate is true |

## Forbidden

- Treating formatting or naming taste as \`mandatory\` without a security, correctness, or contract reason.
- Labelling a rule \`contextual\` to dodge a real security obligation.
- Inventing a fourth silent severity such as “optional but we’ll fail CI anyway” without updating this package.
`,
  },
  {
    id: 'eng.standard.conflict-escalation',
    title: 'Conflict escalation and exception records',
    family: 'governance',
    description:
      'Requires explicit conflict notices and durable exception records when standards cannot all be satisfied.',
    rationale:
      'Silent trade-offs erase auditability and teach agents that higher policy is negotiable.',
    severity: 'mandatory',
    precedence: 2,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'mixed',
    evidenceRequired: [
      'Conflict notice with standard ids',
      'Exception record with approver/policy reference when Level 3+ yields',
    ],
    exceptions: 'Level 1–2 never yield to task urgency. Security exceptions require human authority and time-bounded evidence—never agent self-approval.',
    version: '1.0.0',
    relatedGlossary: ['eng.glossary.provenance'],
    body: `## When to raise

Raise a conflict when:

- Two applicable standards disagree.
- A task/spec/prompt contradicts a higher-precedence standard.
- An automated check and a human instruction disagree on a mandatory item.

## Exception record (minimum)

1. Standard id(s) waived or deferred.
2. Scope (files, APIs, time window).
3. Compensating control.
4. Human or policy authority that approved (not the implementing agent alone).
5. Expiry or revisit condition.

Security requirements cannot be silently disabled, deleted from configs, or “feature-flagged off” without this record.
`,
  },

  // —— Code structure ——
  {
    id: 'eng.standard.module-boundaries',
    title: 'Respect domain and package module boundaries',
    family: 'code-structure',
    description:
      'Keep domain logic free of Electron/React/desktop I/O; keep renderer free of Node filesystem and unrestricted paths.',
    rationale:
      'Boundary violations couple disposable UI/shell concerns to canonical business logic and break testability.',
    severity: 'mandatory',
    precedence: 3,
    languages: ['typescript', 'agnostic'],
    repositories: [],
    complianceMethod: 'mixed',
    evidenceRequired: ['Import/architecture conformance check or equivalent review note'],
    exceptions: 'Documented adapter packages that intentionally bridge layers; never domain importing Electron.',
    version: '1.0.0',
    relatedGlossary: ['eng.glossary.architectural-boundaries', 'eng.glossary.modularity'],
    body: `## Requirements

- \`packages/domain\` must not import Electron, React, or desktop-only filesystem APIs.
- Renderer code must not access Node filesystem, shell, or unrestricted paths; privileged ops go through the typed preload API.
- New cross-boundary calls need an owned contract (function/IPC), not a copied data model.

## ATF

Architecture conformance tests already encode several of these rules—extend the test when adding a boundary; do not add allowlist silence without an ADR.
`,
  },
  {
    id: 'eng.standard.cohesive-modules',
    title: 'Cohesive modules with one reason to change',
    family: 'code-structure',
    description:
      'Colocate behaviour that maintains one set of invariants; avoid grab-bag utility dumps and circular feature packages.',
    rationale:
      'Low cohesion raises change blast radius and hides ownership.',
    severity: 'recommended',
    precedence: 5,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'agent_review',
    evidenceRequired: ['Module purpose stated in PR/work evidence when structure changes'],
    exceptions: 'Transitional facades during migrations, time-boxed with a removal ticket.',
    version: '1.0.0',
    relatedGlossary: ['eng.glossary.cohesion', 'eng.glossary.coupling'],
    body: `## Requirements

- Prefer package-by-feature or bounded context over layer-only dumping grounds.
- Shared “utils” folders must stay truly generic; domain rules do not hide in helpers.
- Avoid circular imports across features—extract a lower-level shared module or invert the dependency.
`,
  },
  {
    id: 'eng.standard.canonical-files-source-of-truth',
    title: 'Canonical library files are the source of truth',
    family: 'code-structure',
    description:
      'Persist organisational truth as human-readable JSON/Markdown under the library root; treat indexes and caches as disposable.',
    rationale:
      'Hidden databases as canonical state break audit, portability, and operator recovery.',
    severity: 'mandatory',
    precedence: 3,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'agent_review',
    evidenceRequired: ['Path of canonical write named in change evidence'],
    exceptions: 'Ephemeral runtime caches under \`.generated/\` or equivalent; never the only copy of identity.',
    version: '1.0.0',
    body: `## Requirements

- Validate against JSON Schema before canonical writes.
- Prefer atomic writes (temp → replace); never silently overwrite external edits.
- Do not introduce SQLite/Express/Next as canonical MVP stores for organisational identity.

## ATF

AI/import outputs become Proposals for review—do not silently create canonical identity.
`,
  },
  {
    id: 'eng.standard.no-duplicate-lifecycle-engines',
    title: 'Do not invent parallel lifecycle or approval engines',
    family: 'code-structure',
    description:
      'Executable work uses the Work Engine; consequential external actions use HITL. Do not add a second ticket, release, or approval product.',
    rationale:
      'Parallel engines split audit trails and let agents bypass gates by choosing the softer path.',
    severity: 'mandatory',
    precedence: 3,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'human_review',
    evidenceRequired: ['Reference to existing Work Engine / HITL path in design notes'],
    exceptions: 'None for new engines. Thin wrappers that call existing APIs are fine.',
    version: '1.0.0',
    relatedGlossary: ['eng.glossary.agent-orchestration'],
    body: `## Requirements

- Bind software work to Work Specifications, steps, evidence, and Independent Verification.
- Outbound publication and other consequential external actions go through the existing HITL gate.
- Events and notices describe what happened; they never authorise an action by themselves.
`,
  },

  // —— Naming ——
  {
    id: 'eng.standard.intent-revealing-names',
    title: 'Intent-revealing names over abbreviations',
    family: 'naming',
    description:
      'Names must communicate role and units; cryptic abbreviations and misleading generics are rejected in new public APIs.',
    rationale:
      'Ambiguous names cause incorrect calls and unsafe defaults under agent authorship.',
    severity: 'recommended',
    precedence: 6,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'agent_review',
    evidenceRequired: [],
    exceptions: 'Established domain acronyms (HITL, PASD, IPC) and ecosystem conventions (\`id\`, \`ctx\`).',
    version: '1.0.0',
    body: `## Requirements

- Prefer \`libraryRootPath\` over \`p\`, \`lr\`, or \`data\`.
- Booleans read as predicates (\`isDirty\`, \`allowBackdropDismiss\`).
- Do not reuse a name for a different concept in the same module.

This is **recommended** (Level 6 preference territory) unless the name is part of a published contract—then [[eng.standard.stable-public-names]] applies.
`,
  },
  {
    id: 'eng.standard.stable-public-names',
    title: 'Stable names for published contracts',
    family: 'naming',
    description:
      'Public IPC channels, schema ids, knowledge entry ids, and exported domain functions rename only with migration and compatibility notes.',
    rationale:
      'Silent renames break agents, seeds, and external bindings without compile errors.',
    severity: 'mandatory',
    precedence: 3,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'mixed',
    evidenceRequired: ['Migration or compatibility note when renaming public symbols'],
    exceptions: 'Unreleased / never-installed experimental surfaces marked as such.',
    version: '1.0.0',
    body: `## Requirements

- Knowledge entry ids (\`eng.standard.*\`, \`eng.glossary.*\`, …) are stable once shipped.
- Preload/IPC method names change only with dual-run or explicit version bump.
- Schema \`id\` / \`schemaVersion\` fields follow additive evolution rules.
`,
  },
  {
    id: 'eng.standard.invariant-product-names',
    title: 'Invariant product names in support and docs',
    family: 'naming',
    description:
      'Help, PASD, and support answers use invariant product names; library terminology may rename sidebar labels but must not invent mappings.',
    rationale:
      'Users and agents get lost when docs invent synonyms that do not exist in DEFAULT_TERMS.',
    severity: 'mandatory',
    precedence: 2,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'agent_review',
    evidenceRequired: ['Product name cited; library display title only when known from profile'],
    exceptions: 'None for inventing mappings. Quoting a user-supplied label is fine if labelled as display-only.',
    version: '1.0.0',
    body: `## ATF

When guiding a user, say the product name and, if known, the library’s display title (e.g. “Open **IP Explorer** (shown as Catchments in your sidebar)”). Read \`library-profile.json\` terminology—do not guess.
`,
  },

  // —— Types & contracts ——
  {
    id: 'eng.standard.typed-boundaries',
    title: 'Typed contracts at trust boundaries',
    family: 'types-contracts',
    description:
      'Validate and type inputs at IPC, file load, network, and agent-tool boundaries before use.',
    rationale:
      'Trusting raw JSON at boundaries is a primary source of corruption and injection.',
    severity: 'mandatory',
    precedence: 3,
    languages: ['typescript', 'agnostic'],
    repositories: [],
    complianceMethod: 'mixed',
    evidenceRequired: ['Schema or type guard named at the boundary'],
    exceptions: 'Internal private helpers after a validated boundary may use narrower types.',
    version: '1.0.0',
    relatedGlossary: ['eng.glossary.api-contracts'],
    body: `## Requirements

- Canonical writes validate against JSON Schema (or equivalent) before replace.
- Preload APIs expose typed surfaces; renderer does not re-parse privileged payloads ad hoc.
- Agent tool arguments are schema-checked; preparation verbs only—no publish/send/deploy/delete/approve tools.
`,
  },
  {
    id: 'eng.standard.explicit-failure-codes',
    title: 'Explicit failure codes on service contracts',
    family: 'types-contracts',
    description:
      'Cross-system functions and IPC results use documented success/failure shapes with stable codes—not throw-only or stringly errors.',
    rationale:
      'Callers and agents cannot branch safely on unstructured failures.',
    severity: 'recommended',
    precedence: 3,
    languages: ['typescript', 'agnostic'],
    repositories: [],
    complianceMethod: 'agent_review',
    evidenceRequired: ['Failure codes listed in contract or ADR'],
    exceptions: 'Local pure helpers may throw; must be caught at the service boundary.',
    version: '1.0.0',
    relatedGlossary: ['eng.glossary.api-contracts', 'eng.glossary.fault-tolerance'],
    body: `## Requirements

- Prefer result objects (\`{ ok: true } | { ok: false; code; message }\`) at process/IPC edges.
- Codes are stable strings; messages are for humans and may change.
- Do not encode authorisation decisions solely in HTTP-ish numbers inside domain code.
`,
  },
  {
    id: 'eng.standard.owner-of-record',
    title: 'Single owner of record per entity',
    family: 'types-contracts',
    description:
      'Each entity has one owning domain/service; others read or call—they do not keep divergent copies as truth.',
    rationale:
      'Duplicated ownership creates silent drift and conflicting writes.',
    severity: 'mandatory',
    precedence: 3,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'human_review',
    evidenceRequired: ['Owner named in change/ADR for new entities'],
    exceptions: 'Read models and disposable indexes rebuilt from the owner.',
    version: '1.0.0',
    relatedGlossary: ['eng.glossary.architectural-boundaries'],
    body: `## Requirements

- Shared mappers live in \`packages/domain\` when multiple shells need them.
- Marketing publication goes only through \`marketingPublishingService\` + HITL—no side publishers.
- New workforce record stores and writers register deliberately (conformance tests).
`,
  },

  // —— Error handling ——
  {
    id: 'eng.standard.no-swallowed-errors',
    title: 'Do not swallow errors without recorded handling',
    family: 'error-handling',
    description:
      'Empty catch blocks, catch-and-ignore, and catch-and-return-undefined are forbidden unless the ignore is intentional, named, and logged.',
    rationale:
      'Swallowed errors hide data loss and make agent debugging impossible.',
    severity: 'mandatory',
    precedence: 4,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'mixed',
    evidenceRequired: ['Catch sites either rethrow, map to result codes, or log with reason'],
    exceptions: 'Best-effort telemetry flush on shutdown may ignore secondary failures if primary path already failed—and must say so in a comment.',
    version: '1.0.0',
    relatedGlossary: ['eng.glossary.fault-tolerance'],
    body: `## Requirements

- Map unexpected errors to typed failures at boundaries.
- Never replace a failure with a successful empty payload without an explicit “not found / none” domain meaning.
- When catching to add context, preserve the original cause.
`,
  },
  {
    id: 'eng.standard.user-safe-errors',
    title: 'User-safe error surfaces',
    family: 'error-handling',
    description:
      'End-user and support-facing messages omit secrets, stack traces, and internal paths; operators get correlated detail separately.',
    rationale:
      'Leaking internals aids attackers and confuses PASD answers.',
    severity: 'mandatory',
    precedence: 1,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'agent_review',
    evidenceRequired: ['User message reviewed for secret/path leakage on security-relevant paths'],
    exceptions: 'Developer-mode diagnostics behind an explicit debug flag, never default-on for production libraries.',
    version: '1.0.0',
    body: `## Requirements

- Separate \`userMessage\` from \`logDetail\` / \`diagnostic\`.
- Do not echo API keys, tokens, or absolute home directories into toasts or PASD replies.
- Recovery steps must be actionable without requiring the user to read a stack.
`,
  },
  {
    id: 'eng.standard.fail-closed-security',
    title: 'Fail closed on authorisation and safety checks',
    family: 'error-handling',
    description:
      'When authZ, HITL binding, or safety policy evaluation errors, deny the action—do not proceed as if approved.',
    rationale:
      'Fail-open on security turns outages into breaches.',
    severity: 'mandatory',
    precedence: 1,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'mixed',
    evidenceRequired: ['Negative-path test or review for deny-on-error'],
    exceptions: 'None for authorisation. Availability degradations must still deny privileged effects.',
    version: '1.0.0',
    relatedGlossary: ['eng.glossary.threat-modelling'],
    body: `## Requirements

- Missing policy, corrupt standing-authority records, or HITL payload mismatch → deny.
- Agents must not “retry without the gate” after a gate failure.
- Distinguish transport failure (retryable) from policy denial (not retryable as success).
`,
  },

  // —— Logging & observability ——
  {
    id: 'eng.standard.structured-logs',
    title: 'Structured logs with correlation ids',
    family: 'logging-observability',
    description:
      'Operational logs use structured fields (level, event, correlation/work ids) rather than free-text only.',
    rationale:
      'Unstructured logs cannot be searched or attributed across Work Engine runs.',
    severity: 'recommended',
    precedence: 5,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'agent_review',
    evidenceRequired: [],
    exceptions: 'One-off CLI progress lines may stay human text.',
    version: '1.0.0',
    body: `## Requirements

- Include work specification / run id when logging inside Work Engine executors.
- Prefer stable \`event\` names over narrative sentences alone.
- Levels: error for failed obligations; warn for degraded; info for state transitions; debug for verbose.
`,
  },
  {
    id: 'eng.standard.no-secret-logging',
    title: 'Never log secrets or raw credentials',
    family: 'logging-observability',
    description:
      'Tokens, API keys, passwords, private keys, and full auth headers must not appear in logs, screenshots destined for support, or agent traces.',
    rationale:
      'Log sinks are a common secret exfiltration path.',
    severity: 'mandatory',
    precedence: 1,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'mixed',
    evidenceRequired: ['Redaction or omission verified on paths that handle credentials'],
    exceptions: 'None. Last-4 fingerprinting is allowed when explicitly useful.',
    version: '1.0.0',
    body: `## Requirements

- Redact before logging request/response bodies that may contain credentials.
- Agent traces follow the same rule—debug mode is not a licence to print \`.env\`.
- Support bundles must scrub secrets before export.
`,
  },
  {
    id: 'eng.standard.evidence-not-telemetry-alone',
    title: 'Work evidence is not optional telemetry',
    family: 'logging-observability',
    description:
      'Work Engine steps that claim completion must attach required evidence artefacts; logs alone do not satisfy Independent Verification.',
    rationale:
      'Agents otherwise “complete” work with console noise and no auditable artefact.',
    severity: 'mandatory',
    precedence: 4,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'mixed',
    evidenceRequired: ['Evidence artefacts listed on the work step'],
    exceptions: 'Trivial tiers may use thin evidence per SDLC risk tiers—still explicit, not absent.',
    version: '1.0.0',
    body: `## ATF

Independent Verification levels 0–4 select review depth. Baseline tests cannot be silently weakened to make evidence “pass”. Findings block verified completion when policy requires.
`,
  },

  // —— Security ——
  {
    id: 'eng.standard.secrets-management',
    title: 'Secrets stay out of source and canonical libraries',
    family: 'security',
    description:
      'No API keys, tokens, or passwords in git, demo libraries, knowledge packages, or committed fixtures.',
    rationale:
      'Committed secrets are permanent exposures.',
    severity: 'mandatory',
    precedence: 1,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'mixed',
    evidenceRequired: ['Secret scan or manual attestation on changes touching credential surfaces'],
    exceptions: 'Documented fake placeholders clearly labelled non-functional (e.g. \`sk-test-not-a-real-key\`).',
    version: '1.0.0',
    relatedGlossary: ['eng.glossary.threat-modelling'],
    body: `## Requirements

- Use OS/keychain/BYOK settings stores already provided by the product.
- Demo libraries contain no real personal data and no live credentials.
- Agents must refuse to write secrets into wiki, seeds, or proposals “for convenience”.
`,
  },
  {
    id: 'eng.standard.least-privilege',
    title: 'Least privilege for tools and paths',
    family: 'security',
    description:
      'Grant the minimum filesystem, network, and tool permissions required; renderer stays unprivileged.',
    rationale:
      'Over-broad access turns a single bug into full-library compromise.',
    severity: 'mandatory',
    precedence: 1,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'human_review',
    evidenceRequired: ['Justification for new privileged API or path allow'],
    exceptions: 'None without compensating control and human approval.',
    version: '1.0.0',
    body: `## Requirements

- New privileged preload methods require a narrow purpose and validation.
- Agent tools use preparation verbs only—no publish, send, deploy, delete, or approve.
- Path APIs stay rooted to allowed library/workspace roots.
`,
  },
  {
    id: 'eng.standard.hitl-external-actions',
    title: 'HITL for consequential external actions',
    family: 'security',
    description:
      'External sends, publishes, payments, privilege changes, and destructive ops require HITL with exact payload binding when policy says so.',
    rationale:
      'Unattended external effects are irreversible and attributable to the organisation.',
    severity: 'mandatory',
    precedence: 1,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'mixed',
    evidenceRequired: ['HITL request id / approval record for consequential effects'],
    exceptions:
      'Only standing authority explicitly covering that action class—and agents must not invent or expand standing authority. Knowledge packages never grant it.',
    version: '1.0.0',
    body: `## Requirements

- Background/automation callers pass \`origin: 'automation'\`; only a human click may backfill approval where the product allows.
- Payload shown to the human must match the payload executed.
- Skipping HITL because “the task said so” is a Level 1 conflict—raise it ([[eng.standard.hierarchy]]).
`,
  },
  {
    id: 'eng.standard.no-silent-security-disable',
    title: 'Agents cannot silently disable security requirements',
    family: 'security',
    description:
      'Removing, bypassing, or feature-flagging off authN/Z, HITL, IV gates, secret redaction, or sandboxing without an approved exception is forbidden.',
    rationale:
      'Agent “temporary” disables become permanent vulnerabilities.',
    severity: 'mandatory',
    precedence: 1,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'mixed',
    evidenceRequired: ['Diff review for security control removal; exception record if intentional'],
    exceptions: 'Human-approved, time-bounded exceptions with compensating controls only.',
    version: '1.0.0',
    body: `## Forbidden patterns

- Commenting out auth checks “to unblock”.
- Force-setting \`approved: true\` in fixtures used by production paths.
- Weakening Independent Verification or baseline tests to greenwash a run.
- Shipping \`NODE_TLS_REJECT_UNAUTHORIZED=0\` or equivalent without exception record.

Raise a conflict and stop rather than “make it work” by disabling controls.
`,
  },

  // —— Performance ——
  {
    id: 'eng.standard.measure-before-microoptimising',
    title: 'Measure before micro-optimising',
    family: 'performance',
    description:
      'Do not rewrite clear code for speculative performance without a measured bottleneck.',
    rationale:
      'Premature optimisation destroys maintainability and rarely hits the real cost centre.',
    severity: 'recommended',
    precedence: 6,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'agent_review',
    evidenceRequired: ['Benchmark or profiler note when claiming a performance fix'],
    exceptions: 'Known hot paths already documented in ADRs may follow established patterns without new measurement each time.',
    version: '1.0.0',
    relatedGlossary: ['eng.glossary.complexity'],
    body: `## Requirements

- State the workload (n, frequency, device class) when proposing performance-motivated complexity.
- Prefer algorithmic fixes and fewer I/O round-trips over micro-tweaks.
`,
  },
  {
    id: 'eng.standard.bounded-context-delivery',
    title: 'Bound token and payload delivery',
    family: 'performance',
    description:
      'Context Seeds, RAG, and agent context routers must enforce token/payload budgets and diversity—not dump entire corpora.',
    rationale:
      'Unbounded context harms latency, cost, and answer quality.',
    severity: 'mandatory',
    precedence: 4,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'mixed',
    evidenceRequired: ['Budget/limit referenced for context-delivery changes'],
    exceptions: 'Explicit human “expand passage” / export flows that opt into larger payloads.',
    version: '1.0.0',
    relatedGlossary: ['eng.glossary.context-engineering'],
    body: `## ATF

Context Router: deterministic scope filtering, controlled graph expansion, token budget, deduplication, live ATF authority precedence, contradiction surfacing. Do not load whole packages into every turn.
`,
  },
  {
    id: 'eng.standard.ui-responsiveness',
    title: 'Keep interactive UI responsive',
    family: 'performance',
    description:
      'Long work runs off the UI thread or behind progress; avoid synchronous main-process blocking on large library scans in interaction paths.',
    rationale:
      'Frozen UI looks like data loss and invites force-quit mid-write.',
    severity: 'recommended',
    precedence: 5,
    languages: ['typescript'],
    repositories: [],
    complianceMethod: 'agent_review',
    evidenceRequired: [],
    exceptions: 'Tiny synchronous reads of already-cached metadata.',
    version: '1.0.0',
    body: `## Requirements

- Show progress for multi-second library operations.
- Prefer incremental indexes under \`.generated/\` over rescanning everything on each keystroke.
`,
  },

  // —— Concurrency ——
  {
    id: 'eng.standard.atomic-canonical-writes',
    title: 'Atomic canonical writes',
    family: 'concurrency',
    description:
      'Canonical file updates use temp → fsync/replace (or platform equivalent); readers must not observe partial JSON/Markdown.',
    rationale:
      'Torn writes corrupt libraries and race with external editors.',
    severity: 'mandatory',
    precedence: 4,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'mixed',
    evidenceRequired: ['Write helper identified for new canonical writers'],
    exceptions: 'Append-only logs designed for partial tail reads, with documented format.',
    version: '1.0.0',
    relatedGlossary: ['eng.glossary.transactions'],
    body: `## Requirements

- Register new direct writers deliberately (conformance expectations).
- Detect external edits; do not silently overwrite without conflict handling.
`,
  },
  {
    id: 'eng.standard.no-shared-mutable-globals',
    title: 'Avoid shared mutable process globals for domain state',
    family: 'concurrency',
    description:
      'Domain state lives in explicit stores/parameters; hidden mutable singletons are rejected for new code.',
    rationale:
      'Hidden globals race under concurrent runs and make tests order-dependent.',
    severity: 'recommended',
    precedence: 5,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'agent_review',
    evidenceRequired: [],
    exceptions: 'Process-wide caches with clear invalidation, documented and tested.',
    version: '1.0.0',
    relatedGlossary: ['eng.glossary.state', 'eng.glossary.immutability'],
    body: `## Requirements

- Pass \`libraryRoot\` / services explicitly where practical.
- Tests must not depend on leftover singleton state from prior cases.
`,
  },
  {
    id: 'eng.standard.timer-registration',
    title: 'Register recurring timers deliberately',
    family: 'concurrency',
    description:
      'New recurring timers/intervals must be owned, named, and stoppable; do not spawn orphan intervals in feature code.',
    rationale:
      'Leaked timers drain resources and duplicate side effects.',
    severity: 'mandatory',
    precedence: 4,
    languages: ['typescript', 'agnostic'],
    repositories: [],
    complianceMethod: 'mixed',
    evidenceRequired: ['Timer registration entry or shutdown hook cited'],
    exceptions: 'None for unregistered production intervals.',
    version: '1.0.0',
    body: `## ATF

Architecture conformance expects deliberate registration of recurring timers. Clear intervals on dispose/unload.
`,
  },

  // —— Testing ——
  {
    id: 'eng.standard.acceptance-evidence',
    title: 'Acceptance criteria need verifiable evidence',
    family: 'testing',
    description:
      'Every non-trivial change maps to tests or review evidence that a third party can judge.',
    rationale:
      'Unverifiable “done” claims break Independent Verification.',
    severity: 'mandatory',
    precedence: 4,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'mixed',
    evidenceRequired: ['Test names or review checklist tied to acceptance criteria'],
    exceptions: 'Trivial typo/docs-only may use thin evidence per SDLC risk tier.',
    version: '1.0.0',
    relatedGlossary: ['eng.glossary.unit-testing'],
    body: `## Requirements

- Prefer deterministic tests without paid inference or real publishing.
- Cross-system paths get a scenario test under \`tests/scenarios/\` when they join systems.
`,
  },
  {
    id: 'eng.standard.no-baseline-weakening',
    title: 'Do not silently weaken baseline tests',
    family: 'testing',
    description:
      'Deleting, skipping, or loosening assertions to make a run green is forbidden without an explicit, reviewed change to the baseline contract.',
    rationale:
      'Greenwash destroys the meaning of Independent Verification.',
    severity: 'mandatory',
    precedence: 4,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'mixed',
    evidenceRequired: ['Justification when modifying baseline assertions'],
    exceptions: 'Replacing a bad test with a stronger equivalent in the same change is encouraged.',
    version: '1.0.0',
    body: `## Forbidden

- \`it.skip\` / \`xit\` on failing baselines without ticket and reason.
- Broadening matchers to accept error strings that used to fail.
- Pointing CI at a different, weaker suite “temporarily”.
`,
  },
  {
    id: 'eng.standard.demo-as-fixture',
    title: 'Demo libraries stay honest regression fixtures',
    family: 'testing',
    description:
      'User-visible behaviour changes extend demo libraries with realistic data; never special-case demos in application code.',
    rationale:
      'Features that only work for named demos are still coupled to MMG and will fail for real businesses.',
    severity: 'mandatory',
    precedence: 4,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'mixed',
    evidenceRequired: ['Demo data or scenario updated for user-visible features'],
    exceptions: 'Pure internal refactors with no user-visible behaviour.',
    version: '1.0.0',
    body: `## ATF

Emberforge, Meridian, and Watershed under \`packages/domain/src/demoLibraries/\` are permanent fixtures. Keep \`tests/demo-libraries.test.ts\` green: deterministic generation, resolving references, no real PII, no cross-org leakage.
`,
  },
  {
    id: 'eng.standard.independent-verification',
    title: 'Independent Verification for consequential work',
    family: 'testing',
    description:
      'Consequential software work uses Work Engine Independent Verification levels 0–4; implementer self-assertion alone is insufficient when policy requires independence.',
    rationale:
      'Self-certification hides defects and policy breaches.',
    severity: 'mandatory',
    precedence: 4,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'mixed',
    evidenceRequired: ['IV level and outcome recorded on the work run'],
    exceptions: 'Trivial tier per SDLC risk policy may use deterministic/self review.',
    version: '1.0.0',
    relatedGlossary: ['eng.glossary.unit-testing'],
    body: `## ATF

Audience Review Board is not code review and never publication approval. Blocking findings gate completion; repair is bounded.
`,
  },

  // —— Documentation ——
  {
    id: 'eng.standard.support-docs-sync',
    title: 'Update support docs with user-visible behaviour',
    family: 'documentation',
    description:
      'When behaviour users can see, configure, or recover from changes, update the matching support sources and rebuild the PASD bundle in the same change.',
    rationale:
      'Stale PASD answers are worse than silence—they confidently mislead.',
    severity: 'mandatory',
    precedence: 2,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'mixed',
    evidenceRequired: ['Docs paths touched or explicit N/A rationale'],
    exceptions: 'Pure internal refactors with zero user-visible change.',
    version: '1.0.0',
    body: `## Documentation

| Change | Update |
|---|---|
| New/renamed UI | \`docs/user-guide.md\`, \`docs/FAQ.md\` |
| Setting/default | \`docs/configuration.md\`, \`docs/reference.md\` |
| Error/recovery | \`docs/troubleshooting.md\`, \`docs/support-symptom-index.md\` |
| Storage/identity/protocol | \`docs/reference.md\`, \`docs/architecture-overview.md\` |
| Install/run | \`docs/getting-started.md\`, \`docs/development.md\` |
| Removed/limited feature | \`docs/roadmap.md\`, FAQ |
| External integration | user-guide, troubleshooting, \`docs/ai-assistant-instructions.md\` |

The product is Automated Testing Framework. Do not document Business Control Centre phone, marketing, or IP-library screens as ATF features. Do not edit \`AI-SUPPORT.md\` by hand—run \`npm run docs:support\`. \`npm run docs:support:check\` must pass. Do not document unimplemented features.
`,
  },
  {
    id: 'eng.standard.epistemic-honesty',
    title: 'Epistemic honesty in PASD and agent answers',
    family: 'documentation',
    description:
      'Support and agent answers follow the three-state epistemic rule: known / unknown / conflict—never invent consensus.',
    rationale:
      'Fabricated certainty causes harmful operator actions.',
    severity: 'mandatory',
    precedence: 2,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'agent_review',
    evidenceRequired: ['Conflicts between live ATF and seeds surfaced when present'],
    exceptions: 'None for inventing facts. Summarising with explicit uncertainty is required.',
    version: '1.0.0',
    body: `## ATF

Live ATF records take precedence for operational status. When a Context Seed contradicts live data, surface both—do not silently merge. PASD File Search grounds how-to answers; do not claim UI that does not exist.
`,
  },
  {
    id: 'eng.standard.architecture-change-notes',
    title: 'Record owner, contract, and test for architecture changes',
    family: 'documentation',
    description:
      'Before implementing cross-system features, record owner, contract, and a deterministic cross-system test plan.',
    rationale:
      'Undocumented ownership produces duplicate stores and untestable joins.',
    severity: 'mandatory',
    precedence: 3,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'human_review',
    evidenceRequired: ['Owner + contract + test cited in PR/OpenSpec/architecture note'],
    exceptions: 'Trivial single-module fixes with no new entity or IPC.',
    version: '1.0.0',
    body: `## Required trio

1. **Owner** — single domain/service for each new/changed entity.
2. **Contract** — function/IPC inputs, outputs, failure codes.
3. **Test** — deterministic scenario without paid inference or real publishing.
`,
  },

  // —— Maintainability ——
  {
    id: 'eng.standard.small-focused-changes',
    title: 'Prefer small, focused changes',
    family: 'maintainability',
    description:
      'Keep diffs reviewable; do not mix refactors with behaviour changes unless required for the fix.',
    rationale:
      'Mixed diffs hide defects and defeat Independent Verification.',
    severity: 'recommended',
    precedence: 5,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'agent_review',
    evidenceRequired: [],
    exceptions: 'Mechanical renames that must land with a behaviour fix to compile.',
    version: '1.0.0',
    relatedGlossary: ['eng.glossary.refactoring'],
    body: `## Requirements

- Separate pure rename/move commits when practical.
- Do not “while here” rewrite unrelated modules in a risk-bearing change.
`,
  },
  {
    id: 'eng.standard.no-dead-feature-flags-forever',
    title: 'Time-box flags and dual paths',
    family: 'maintainability',
    description:
      'Feature flags and dual-write paths need an owner and removal condition; do not leave permanent forever-flags without review.',
    rationale:
      'Permanent dual paths double the test matrix and eventually diverge.',
    severity: 'recommended',
    precedence: 5,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'human_review',
    evidenceRequired: ['Removal condition noted for new long-lived flags'],
    exceptions: 'Product-tier flags that are the permanent packaging model.',
    version: '1.0.0',
    body: `## Requirements

- Name the flag, default, and expiry/revisit in the change note.
- Security-relevant flags default closed ([[eng.standard.fail-closed-security]]).
`,
  },
  {
    id: 'eng.standard.dependency-discipline',
    title: 'Dependency discipline',
    family: 'maintainability',
    description:
      'Add dependencies only with a clear owner need; prefer existing workspace packages over new frameworks for MVP scope.',
    rationale:
      'Unnecessary frameworks expand attack surface and violate scope discipline.',
    severity: 'recommended',
    precedence: 5,
    languages: ['typescript', 'agnostic'],
    repositories: [],
    complianceMethod: 'human_review',
    evidenceRequired: ['Justification for new runtime dependency'],
    exceptions: 'None for Express/Next/Docker/SQLite-as-canonical in MVP without an explicit product decision.',
    version: '1.0.0',
    body: `## ATF scope

Do not introduce Express, Next.js, Docker, or SQLite-as-canonical for MVP. Prefer completing earlier phase exit criteria before later-phase features.
`,
  },

  // —— UI ——
  {
    id: 'eng.standard.modal-backdrop-dismiss',
    title: 'ModalBackdrop press-and-release dismiss',
    family: 'ui',
    description:
      'Dismissible overlays use ModalBackdrop (mousedown+click both on backdrop). Never close solely on backdrop click.',
    rationale:
      'Text selection that ends outside the dialog must not destroy unsaved edits.',
    severity: 'mandatory',
    precedence: 4,
    languages: ['typescript'],
    repositories: [],
    complianceMethod: 'mixed',
    evidenceRequired: ['ModalBackdrop usage or equivalent press+release logic'],
    exceptions: 'Non-dismissible blocking overlays with no outside-click close at all.',
    version: '1.0.0',
    body: `## Requirements

- Import shared \`ModalBackdrop\`; do not invent \`onClick={onClose}\` on the backdrop.
- When dirty: \`allowBackdropDismiss={false}\` and prefer \`onBlockedDismiss\` status flash.
- Escape/Cancel may still close when clean; confirm when product requires for dirty state.
- Same rule for \`palette-backdrop\` and future overlay class names.
`,
  },
  {
    id: 'eng.standard.unsaved-changes-guard',
    title: 'Guard unsaved UI edits',
    family: 'ui',
    description:
      'Dialogs and editors with unsaved changes track dirty state and block destructive dismiss/navigation without confirm or explicit discard.',
    rationale:
      'Silent loss of edits destroys trust and wastes operator time.',
    severity: 'mandatory',
    precedence: 4,
    languages: ['typescript', 'agnostic'],
    repositories: [],
    complianceMethod: 'agent_review',
    evidenceRequired: ['Dirty tracking identified for new edit surfaces'],
    exceptions: 'Ephemeral search boxes with no durable state.',
    version: '1.0.0',
    body: `## Requirements

- Baseline snapshot or form dirty flag for create/edit modals.
- Explicit Cancel may close after confirm when required.
- Do not equate “clicked outside” with discard while dirty.
`,
  },
  {
    id: 'eng.standard.accessible-interactive',
    title: 'Accessible names and roles for interactive controls',
    family: 'ui',
    description:
      'Interactive controls expose accessible names/roles; dialogs use appropriate dialog semantics.',
    rationale:
      'Unlabelled controls fail keyboard/AT users and automated a11y checks.',
    severity: 'recommended',
    precedence: 5,
    languages: ['typescript'],
    repositories: [],
    complianceMethod: 'mixed',
    evidenceRequired: [],
    exceptions: 'Decorative non-interactive elements correctly aria-hidden.',
    version: '1.0.0',
    body: `## Requirements

- Icon-only buttons need \`aria-label\` (or visible text).
- Modal dialogs set \`role="dialog"\` and \`aria-modal="true"\` as in the ModalBackdrop pattern.
- Do not remove focus outlines without an equivalent visible focus style.
`,
  },

  // —— Agentic ——
  {
    id: 'eng.standard.agent-preparation-only',
    title: 'Agent tools prepare; they do not approve',
    family: 'agentic',
    description:
      'Agent-facing tools use preparation verbs only. Approval, merge, publish, pay, and deploy remain human/policy gated.',
    rationale:
      'Tooling that can approve itself collapses HITL into theatre.',
    severity: 'mandatory',
    precedence: 1,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'mixed',
    evidenceRequired: ['Tool catalogue review for new agent tools'],
    exceptions: 'None for approve/publish/send/deploy/delete tools.',
    version: '1.0.0',
    relatedGlossary: ['eng.glossary.agent-orchestration'],
    body: `## Requirements

- Separation of preparation and authority (see SDLC HITL entry).
- Standing authority is organisational policy—not a side effect of installing skills or knowledge packages.
`,
  },
  {
    id: 'eng.standard.context-seeds-authority',
    title: 'Context Seeds inform; live ATF authorises status',
    family: 'agentic',
    description:
      'Seeds and wiki provide portable context with provenance; live ATF projects/tasks/decisions win on operational status and contradictions are surfaced.',
    rationale:
      'Treating archival seed text as live authority causes wrong operational actions.',
    severity: 'mandatory',
    precedence: 2,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'agent_review',
    evidenceRequired: ['Provenance cited for seed-backed claims'],
    exceptions: 'None for silently merging contradictions.',
    version: '1.0.0',
    relatedGlossary: ['eng.glossary.context-engineering', 'eng.glossary.provenance'],
    body: `## ATF

Authorised employees receive compact, provenance-cited context at dispatch. Use \`listContextSeeds\` / \`searchContextSeeds\` / graph tools inside the agent loop without loading entire packages. Do not invent consensus across conflicting sources.
`,
  },
  {
    id: 'eng.standard.proposals-not-silent-identity',
    title: 'AI outputs become proposals, not silent identity',
    family: 'agentic',
    description:
      'Imports and model outputs that would create or alter canonical identity must land as Proposals for review.',
    rationale:
      'Silent canonical writes from models create untrusted organisational truth.',
    severity: 'mandatory',
    precedence: 2,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'mixed',
    evidenceRequired: ['Proposal id or review gate for identity-creating AI output'],
    exceptions: 'Pure draft scratch spaces that cannot write canonical paths.',
    version: '1.0.0',
    body: `## Requirements

- Knowledge curator publication paths stay proposal-based where the product defines them.
- Do not mark AI drafts \`verified\` without human/owner review when policy requires.
`,
  },
  {
    id: 'eng.standard.work-engine-execution',
    title: 'Execute governed software work through the Work Engine',
    family: 'agentic',
    description:
      'Software implementation assignments use Work Specifications, steps, evidence, and IV—not ad-hoc untracked edits when the workforce path applies.',
    rationale:
      'Untracked agent edits bypass audit, permissions, and learning loops.',
    severity: 'mandatory',
    precedence: 3,
    languages: ['agnostic'],
    repositories: [],
    complianceMethod: 'human_review',
    evidenceRequired: ['Work specification / run reference for governed assignments'],
    exceptions: 'Local human IDE edits outside workforce dispatch; still obey standards for the code itself.',
    version: '1.0.0',
    body: `## ATF

Respect \`plan_only\` / \`supervised\` / \`bounded_autonomous\` on the Work Specification. Map SDLC stages onto existing executors—do not invent a parallel ticket product.
`,
  },
  {
    id: 'eng.standard.ui-design-system-consistency',
    title: 'UI Design System Cohesion, Cognitive Load & Icon-Action Discipline',
    family: 'ui',
    description:
      'Every screen, tab, panel, or modal must feel visually integrated with ATF—sharing its color tokens, dark-theme controls, surface hierarchy, and low-cognitive-load icon+tooltip action language by default.',
    rationale:
      'Users should never have to ask after implementation to integrate a screen visually or de-clutter verbose text buttons. Consistent color semantics and compact icon+tooltip actions reduce cognitive load—users learn recurring icons within a day, while walls of text buttons create visual noise.',
    severity: 'mandatory',
    precedence: 3,
    languages: ['typescript', 'css'],
    repositories: [],
    complianceMethod: 'human_review',
    evidenceRequired: [
      'Screen uses ATF color/surface/typography tokens and shared layout classes (e.g. .kf-root, .kf-subnav, .kf-toolbar, .kf-card, .kf-icon-btn, .kf-badge-icon)',
      'Toolbar, card, and row actions default to compact color-coded icon buttons with title and aria-label tooltips rather than verbose text buttons',
      'Zero unstyled raw HTML <input>, <select>, or <textarea> controls with browser-default borders or backgrounds',
      'Consistent sub-navigation framing and bottom-aligned card footers',
    ],
    exceptions: 'Temporary debug-only views explicitly gated behind a developer flag.',
    version: '1.1.0',
    relatedGlossary: ['eng.glossary.modularity', 'eng.glossary.cohesion'],
    body: `## Requirements

1. **Design for low cognitive load — icons + tooltips by default**:
   - Default toolbar actions, card footer actions, row actions, and status/scope indicators to compact, color-coded icon buttons with clear \`title\` and \`aria-label\` tooltips (\`.kf-icon-btn\`, \`.kf-badge-icon\`).
   - Do not clutter screens with rows of text buttons for routine actions; users learn recurring icons within a day.
   - Reserve text labels for primary form submissions, navigation tabs that orient the user, or rare/high-stakes actions where ambiguity would be costly.
2. **Cohesive visual integration (not blind cloning)**:
   - Inspect adjacent screens before writing JSX so color choices, surface depth, borders, radii, spacing, and typography feel like one unified product.
   - Reuse shared CSS classes in \`apps/desktop/src/renderer/styles/app.css\` instead of ad-hoc inline \`style={{ border, padding, background }}\`.
3. **Uniform dark-theme form controls**:
   - Every \`<input>\`, \`<select>\`, and \`<textarea>\` must inherit ATF surface/border/text tokens and consistent padding/radius.
4. **Aligned cards & clear grouping**:
   - Pin card footers to the bottom (\`margin-top: auto\`), place primary actions on the left and enable/disable/destructive toggles on the right, and apply semantic colors consistently (accent = primary, emerald = positive/enabled, amber = warning/review, red = destructive/disabled).
5. **Modal discipline**:
   - Any overlay or modal must use \`ModalBackdrop\` (never raw backdrop \`onClick\`).
`,
  },
];

function fileName(id: string): string {
  return `${id.replace(/^eng\.standard\./, '')}.md`;
}

function section(title: string, body: string | undefined): string[] {
  if (!body) return [];
  return [`## ${title}`, '', body, ''];
}

export function standardEntryMarkdown(standard: ImplementationStandard): string {
  const related = (standard.relatedGlossary ?? []).map((id) => ({ type: 'related_to', id }));
  const authority = standard.severity === 'mandatory' ? 'mandatory' : 'advisory';
  const language = standard.languages[0] ?? 'agnostic';

  const body = [
    `# ${standard.title}`,
    '',
    standard.description,
    '',
    ...section('Rationale', standard.rationale),
    ...section('Family', standard.family),
    ...section('Severity', standard.severity),
    ...section('Precedence (G2)', String(standard.precedence)),
    ...section('Compliance method', standard.complianceMethod),
    ...(standard.evidenceRequired.length
      ? [
          '## Evidence required',
          '',
          ...standard.evidenceRequired.map((item) => `- ${item}`),
          '',
        ]
      : []),
    ...section('Exceptions', standard.exceptions),
    standard.body.trim(),
    '',
    ...(standard.relatedGlossary?.length
      ? [
          '## Related glossary',
          '',
          ...standard.relatedGlossary.map((id) => `- [[${id}]]`),
          '',
        ]
      : []),
  ].join('\n');

  return joinFrontmatter(
    {
      id: standard.id,
      title: standard.title,
      type: 'standard',
      package: PKG,
      version: standard.version,
      status: 'approved',
      scope: 'organization',
      domain: 'software-engineering',
      language,
      authority,
      severity: standard.severity,
      precedence: standard.precedence,
      complianceMethod: standard.complianceMethod,
      evidenceRequired: standard.evidenceRequired,
      exceptions: standard.exceptions,
      standardVersion: standard.version,
      family: standard.family,
      ...(standard.languages.length ? { languages: standard.languages } : {}),
      ...(standard.repositories.length ? { repositories: standard.repositories } : {}),
      ...(standard.relatedGlossary?.length ? { related: standard.relatedGlossary, relations: related } : {}),
      provenance: [
        {
          kind: 'technical_reference',
          note: 'I47 Package 04 — Implementation Standards & Compliance for engineers and coding agents',
          verified: true,
        },
      ],
      sources: [],
    },
    body,
  );
}

export function implementationStandardsFiles(): Array<{ relativePath: string; markdown: string }> {
  return IMPLEMENTATION_STANDARDS.map((standard) => ({
    relativePath: `entries/${fileName(standard.id)}`,
    markdown: standardEntryMarkdown(standard),
  }));
}

export function buildImplementationStandardsManifest(): KnowledgePackageManifest {
  const files = implementationStandardsFiles();
  const inventory: KnowledgePackageInventoryItem[] = IMPLEMENTATION_STANDARDS.map((standard, index) => ({
    id: standard.id,
    relativePath: files[index]!.relativePath,
    knowledgeType: 'standard',
    title: standard.title,
    contentHash: sha256(files[index]!.markdown),
  }));

  return {
    schema: KNOWLEDGE_PACKAGE_SCHEMA,
    schemaVersion: KNOWLEDGE_PACKAGE_SCHEMA_VERSION,
    id: 'kpkg.implementation-standards',
    slug: PKG,
    name: 'Implementation Standards & Compliance',
    description:
      'Implementation standards and compliance rules for ATF software work. Package authority is mandatory; individual standards carry mandatory, recommended, or contextual severity. Preferences are never mandatory; conflicts raise explicitly.',
    version: '1.0.0',
    scope: 'global_shared',
    owner: 'MMG',
    authority: 'mandatory',
    domains: ['software-engineering', 'compliance'],
    languages: ['agnostic'],
    dependencies: [
      {
        packageId: 'kpkg.software-engineering-glossary',
        versionRange: '>=1.0.0',
        reason: 'SE glossary terms (Package 03).',
      },
    ],
    inventory,
    access: { installScope: 'organization' },
    updatePolicy: 'manual',
    validationStatus: 'valid',
    contentRoot: 'entries',
    contextSeedId: 'kpkg-implementation-standards',
    changelog: [
      '1.0.0 — Initial G2 hierarchy + G3 standards across structure through governance (I47 Package 04).',
    ],
    createdAt: NOW,
    updatedAt: NOW,
  };
}
