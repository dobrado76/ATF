/**
 * Package 02 — Software Development Lifecycle.
 * Agent-executable procedures bound to the Work Engine — not a second workflow, ticket, or release engine.
 */

import { joinFrontmatter } from '../../wiki/frontmatter.js';
import { sha256 } from '../../wiki/paths.js';
import type { KnowledgePackageInventoryItem, KnowledgePackageManifest } from '../types.js';
import { KNOWLEDGE_PACKAGE_SCHEMA, KNOWLEDGE_PACKAGE_SCHEMA_VERSION } from '../types.js';

const NOW = '2026-11-24T00:00:00.000Z';
const PKG = 'software-development-lifecycle';

type SdlcEntry = {
  id: string;
  title: string;
  type: 'procedure' | 'standard' | 'reference';
  authority: 'advisory' | 'mandatory';
  related?: string[];
  body: string;
};

const ENTRIES: SdlcEntry[] = [
  {
    id: 'eng.sdlc.overview',
    title: 'Software development lifecycle overview',
    type: 'procedure',
    authority: 'mandatory',
    related: [
      'eng.sdlc.idea-interrogation',
      'eng.sdlc.specification',
      'eng.sdlc.specification-quality-gate',
      'eng.sdlc.ticket-decomposition',
      'eng.sdlc.dependency-graph',
      'eng.sdlc.implementation',
      'eng.sdlc.repository-context',
      'eng.sdlc.testing',
      'eng.sdlc.runtime-verification',
      'eng.sdlc.independent-review',
      'eng.sdlc.review-findings',
      'eng.sdlc.approval-merge',
      'eng.sdlc.release',
      'eng.sdlc.learning',
      'eng.sdlc.workflow-execution',
      'eng.sdlc.human-in-the-loop',
      'eng.sdlc.iteration',
    ],
    body: `# Software development lifecycle overview

Governed sequence for software work in ATF. Execute through the **Work Engine** (\`specifyWork\` / work specifications, steps, evidence, audit). Do **not** invent a parallel lifecycle, ticket product, or release engine.

Operator controls: [[eng.sdlc.workflow-execution]]. Permissions: [[eng.sdlc.human-in-the-loop]].

## Sequence

IDEA → INTERROGATION → SPECIFICATION → TICKET DECOMPOSITION → IMPLEMENTATION → TESTING → INDEPENDENT REVIEW → APPROVAL / MERGE → RELEASE → LEARNING.

## Iteration

Failed tests, rejected specs, or new constraints **return** to an earlier stage ([[eng.sdlc.iteration]]).

## Binding (existing systems)

| Concern | Use |
|---|---|
| Spec + steps | Work Specification (\`workforce/work-specifications/\`) |
| Tickets | Work steps + library Tasks (idempotent materialisation) |
| Dependencies | \`WorkStep.dependsOn\` + cycle detection in advance |
| Implementation | \`engineer_worktree\` executor / Development Supervisor |
| Review | Independent Verification levels 0–4 |
| Merge on Approve | \`approveRun\` merges the engineer \`wf/…\` branch + HITL when consequential |
| Release | Existing CI/CD + supervisor deploy checks |
| Learning | Organisational Learning + Decisions/Lessons packs |

Do not generate tickets until the specification passes [[eng.sdlc.specification-quality-gate]] and existing approval policy allows proceed.
`,
  },
  {
    id: 'eng.sdlc.risk-tiers',
    title: 'Interrogation and specification depth by risk',
    type: 'standard',
    authority: 'mandatory',
    related: ['eng.sdlc.idea-interrogation', 'eng.sdlc.specification', 'eng.sdlc.independent-review'],
    body: `# Interrogation and specification depth by risk

Scale ceremony to risk. Do not apply a massive specification process to a one-line repair.

| Tier | Examples | Interrogation | Spec | Review |
|---|---|---|---|---|
| **Trivial** | One bounded defect, existing pattern, obvious acceptance test | Short; context first | Thin | Deterministic / self |
| **Moderate** | Several components, behaviour change, integration | Full; human only for decisions | Standard | Independent as policy |
| **Major** | New subsystem, architecture, persistent data, security-relevant | Full + alternatives | Full + migration | Independent + adversarial when policy says |
| **Critical** | Auth, financial, destructive migrations, secrets, release infra, privacy | Full + human authority gates | Full | Human review required |

Map Work Engine risk signals (deploy, delete, pay, privilege, external send) to **Major** or **Critical**.
`,
  },
  {
    id: 'eng.sdlc.idea-interrogation',
    title: 'Stage 1 — Idea interrogation',
    type: 'procedure',
    authority: 'mandatory',
    related: ['eng.sdlc.risk-tiers', 'eng.sdlc.specification', 'eng.sdlc.overview'],
    body: `# Stage 1 — Idea interrogation

Challenge an incoming idea, bug, or change request **before** a full specification. Use library context, wiki, and Context Seeds first. Ask the human only for genuine decisions or ambiguities requiring human authority.

## Clarify

1. What problem is being solved?
2. Who experiences it?
3. Why does it matter?
4. What is the expected outcome?
5. What existing functionality might already solve it?
6. What assumptions are being made?
7. What alternative solutions exist?
8. What is explicitly out of scope?
9. What could fail?
10. What are the security implications?
11. What data is involved?
12. What must remain compatible?
13. How will success be verified?
14. What happens if nothing is done?
15. Does the proposal justify its complexity?

## Depth

Follow [[eng.sdlc.risk-tiers]]. Trivial changes may answer most items from context in a short report.

## Output

**Interrogation report** (Markdown): tier; answers or “answered from context”; open human decisions; recommendation (proceed / thin-spec / full-spec / reject / defer).

Interrogation is not an excuse for unnecessary questioning.
`,
  },
  {
    id: 'eng.sdlc.specification',
    title: 'Stage 2 — Engineering specification',
    type: 'procedure',
    authority: 'mandatory',
    related: ['eng.sdlc.idea-interrogation', 'eng.sdlc.specification-quality-gate', 'eng.sdlc.ticket-decomposition'],
    body: `# Stage 2 — Engineering specification

Generate a proper engineering specification. Distinguish **verified current implementation** from **proposed behaviour**.

## Include where relevant

- Problem statement; objectives; stakeholders; assumptions
- Functional and nonfunctional requirements; constraints
- Current-state analysis; proposed architecture; data model; interfaces
- UI behaviour; state transitions
- Security; performance; accessibility; error handling
- Migration; compatibility
- Testing strategy; acceptance criteria; exclusions
- Risks; dependencies; open decisions

## Quality

Thin specs are valid for **Trivial** tier. Major/Critical require the full set. Never invent current-state behaviour — cite code, wiki, or seed evidence, or mark unknown.

Do **not** decompose into tickets until [[eng.sdlc.specification-quality-gate]] passes under existing approval policy.
`,
  },
  {
    id: 'eng.sdlc.specification-quality-gate',
    title: 'Specification quality gate',
    type: 'standard',
    authority: 'mandatory',
    related: ['eng.sdlc.specification', 'eng.sdlc.ticket-decomposition'],
    body: `# Specification quality gate

A specification may not proceed to ticket decomposition until reviewed for:

| Check | Fail if |
|---|---|
| **Completeness** | Missing problem, outcome, or acceptance criteria for the risk tier |
| **Internal consistency** | Requirements contradict each other or the stated out-of-scope |
| **Testability** | Acceptance criteria cannot be verified with evidence |
| **Feasibility** | Depends on unavailable tools, people, or impossible timelines without saying so |
| **Architecture alignment** | Conflicts with ADRs / domain ownership without an explicit decision |
| **Hidden dependencies** | Relies on unstated services, secrets, or cross-library coupling |
| **Duplicated functionality** | Reimplements an existing ATF capability without justification |
| **Scope creep** | Unrelated “while we’re here” work without new approval |
| **Security** | Auth, data, secrets, or external send ignored when relevant |
| **Failure handling** | No error/rollback/migration story when state changes |
| **Unclear acceptance** | Success cannot be judged by a third party |

Also required:

1. Current vs proposed behaviour labelled.
2. Risk tier recorded.
3. Open human decisions listed (or none).
4. For Major/Critical: security and compatibility sections present.

Use **existing** Work Engine / HITL approval policies — do not invent a second gate product.

Failed gate → return to interrogation or revise specification ([[eng.sdlc.iteration]]). **No tickets until approved.**
`,
  },
  {
    id: 'eng.sdlc.ticket-decomposition',
    title: 'Stage 3 — Ticket decomposition',
    type: 'procedure',
    authority: 'mandatory',
    related: ['eng.sdlc.specification-quality-gate', 'eng.sdlc.dependency-graph', 'eng.sdlc.implementation'],
    body: `# Stage 3 — Ticket decomposition

Only after an **approved** specification. Decompose into actionable Work Engine **steps** (and library Tasks via materialisation). Do not create a separate ticket database.

## Each ticket / step must include

| Field | Binding |
|---|---|
| Stable ticket ID | \`WorkStep.id\` (stable for the spec) |
| Parent specification | Work Specification id |
| Objective | \`title\` + \`description\` |
| Scope | Description + expected artefacts; out-of-scope stays on the parent spec |
| Relevant requirements | Links / ids in description; acceptanceCriterionIds |
| Affected components | Named in description; cite paths from [[eng.sdlc.repository-context]] |
| Dependencies | \`dependsOn\` — see [[eng.sdlc.dependency-graph]] |
| Acceptance criteria | \`acceptanceCriterionIds\` on the step |
| Tests required | Verification methods / evidence kinds |
| Applicable standards | Knowledge package ids / wiki ids when installed |
| Relevant patterns | Knowledge package / ADR refs |
| Estimated complexity | \`estimatedCostUsd\` / tier note |
| Risk level | Inherited + step-local risks |
| Assigned role | \`role\` (template key) + optional \`employeeId\` |
| Status | \`WorkStep.state\` |
| Review requirements | Review purpose steps + Independent Review plan |

## Sizing

Small enough to verify independently; not so fragmented that orchestration overhead dominates. Prefer vertical slices over “implement everything”.

No step may publish, deploy, or merge without the approval / release stages.
`,
  },
  {
    id: 'eng.sdlc.dependency-graph',
    title: 'Ticket dependency graph',
    type: 'standard',
    authority: 'mandatory',
    related: ['eng.sdlc.ticket-decomposition', 'eng.sdlc.implementation'],
    body: `# Ticket dependency graph

Represent dependencies with \`WorkStep.dependsOn\` (existing Work Engine). Support:

- **Parallel execution** — steps with empty or already-satisfied \`dependsOn\`
- **Blocking dependencies** — advance waits until deps are \`done\` (broken if dep \`failed\`/\`canceled\`)
- **Shared infrastructure** — explicit early steps others depend on
- **Integration / verification** — later steps depending on implement + test evidence

## Cycles

Work Engine \`dependencyState\` / advance must not run a cyclic graph. Detect cycles when planning steps; refuse or repair the plan before execution.

Do not build a separate graph database for tickets.
`,
  },
  {
    id: 'eng.sdlc.repository-context',
    title: 'Repository context before coding',
    type: 'procedure',
    authority: 'mandatory',
    related: ['eng.sdlc.implementation', 'eng.sdlc.testing'],
    body: `# Repository context before coding

Before implementation, identify (and cite):

- Relevant components and dependency boundaries
- Existing analogous implementations
- Relevant tests
- Applicable standards, abstractions, ADRs, lessons
- Relevant code annotations / inventory docs

## Retrieval

Use Context Seeds, wiki search, library search, and engineer workspace inspection. **Do not** retrieve unrelated code merely because it exists.

Prefer high-signal passages via existing hybrid retrieval — not dumping the monorepo into the prompt.
`,
  },
  {
    id: 'eng.sdlc.implementation',
    title: 'Stage 4 — Implementation',
    type: 'procedure',
    authority: 'mandatory',
    related: [
      'eng.sdlc.repository-context',
      'eng.sdlc.testing',
      'eng.sdlc.ticket-decomposition',
    ],
    body: `# Stage 4 — Implementation

Use existing **Development Supervisor** / engineer worktree infrastructure (\`engineer_worktree\` executor).

## Requirements

- Isolated branch or worktree — **never** edit production / protected main directly from the agent loop
- Approved scope only
- Repository context from [[eng.sdlc.repository-context]]
- Architecture conventions, applicable standards, patterns, ADRs, lessons (when packs installed)
- Suitable model/tool selection; bounded execution; change tracking; progress reporting via Work Spec audit / step evidence

## Forbidden

- Direct commits to protected main
- Expanding scope without returning to specification approval
- Silent weakening of baseline acceptance criteria
`,
  },
  {
    id: 'eng.sdlc.testing',
    title: 'Stage 5 — Testing',
    type: 'procedure',
    authority: 'mandatory',
    related: ['eng.sdlc.implementation', 'eng.sdlc.runtime-verification', 'eng.sdlc.independent-review'],
    body: `# Stage 5 — Testing

Require tests appropriate to the change. Categories (select as relevant):

- Unit; Integration; Contract; Regression
- UI/E2E; Security; Performance; Migration; Compatibility
- Accessibility where relevant
- Packaging/startup where relevant

## Evidence rule

Tests must **execute against real code**. Work Engine verification consumes producer evidence (\`tests_pass\`, \`build_passes\`, …).

**Do not** accept textual claims of successful tests without command/output evidence on the Work Specification.
`,
  },
  {
    id: 'eng.sdlc.runtime-verification',
    title: 'Actual runtime verification',
    type: 'procedure',
    authority: 'mandatory',
    related: ['eng.sdlc.testing', 'eng.sdlc.independent-review'],
    body: `# Actual runtime verification

Where the task changes a running application:

1. Build it
2. Start the relevant service
3. Exercise the affected functionality
4. Verify expected behaviour
5. Check relevant logs
6. Verify no obvious regressions

## ATF itself

Retain real **Supervisor** startup and **Electron UI / e2e** testing requirements when the change affects the desktop shell. Smoke supervisor and e2e specs in CI remain authoritative — do not replace them with narrative claims.
`,
  },
  {
    id: 'eng.sdlc.independent-review',
    title: 'Stage 6 — Independent review',
    type: 'procedure',
    authority: 'mandatory',
    related: ['eng.sdlc.testing', 'eng.sdlc.review-findings', 'eng.sdlc.approval-merge'],
    body: `# Stage 6 — Independent review

Use a reviewer **distinct from the implementer** where risk policy requires (Work Engine Independent Verification levels 0–4). Audience Review Board is **not** code review and never publication approval.

## Review for

- Specification adherence; correctness; architecture consistency
- Standards compliance; security; error handling; maintainability
- Test adequacy; scope control; unexpected side effects; documentation changes

Produce actionable findings with **file references** and severity ([[eng.sdlc.review-findings]]).
`,
  },
  {
    id: 'eng.sdlc.review-findings',
    title: 'Review finding classification',
    type: 'standard',
    authority: 'mandatory',
    related: ['eng.sdlc.independent-review', 'eng.sdlc.approval-merge'],
    body: `# Review finding classification

Map onto Work Engine \`ReviewFinding\` (\`severity\` + \`blocking\`):

| Class | Meaning | Engine binding |
|---|---|---|
| **Blocking** | Must prevent approval / verified completion | \`blocking: true\` (typically high/critical) |
| **Major** | Serious defect; normally blocking until fixed or explicitly waived by human | high / medium + blocking as policy |
| **Minor** | Should fix; may defer with note | low / medium, \`blocking: false\` |
| **Advisory** | Improvement idea — must **not** force unnecessary refactoring | info / low, non-blocking |

Open **blocking** findings prevent completion (\`openBlockingFindings\` / disposition \`failed_blocked\` or escalate to human).

Do not treat advisory recommendations as automatic rewrite mandates.
`,
  },
  {
    id: 'eng.sdlc.approval-merge',
    title: 'Stage 7 — Approval and merge',
    type: 'procedure',
    authority: 'mandatory',
    related: ['eng.sdlc.review-findings', 'eng.sdlc.release'],
    body: `# Stage 7 — Approval and merge

Integrate with existing approval paths:

- \`approveRun\` for merging engineer worktree branches (merge commit when clean; working-copy merge when dirty)
- HITL for consequential external actions
- Work Engine step approvals where policy requires

Agents **prepare**; humans **approve** when required. Blocking review findings must be clear first.

Rejected review → [[eng.sdlc.iteration]] to implementation or specification.
`,
  },
  {
    id: 'eng.sdlc.release',
    title: 'Stage 8 — Merge and release',
    type: 'procedure',
    authority: 'mandatory',
    related: ['eng.sdlc.approval-merge', 'eng.sdlc.learning'],
    body: `# Stage 8 — Merge and release

Use the **existing** CI/CD and release process. Do **not** implement a separate release engine.

## Require as relevant

- Tests and reviews complete
- Approval gates satisfied
- Compatibility checks; migration validation
- Release notes; version changes; packaging
- Deployment verification (supervisor health where deploy steps exist)

Tag packaging and docs workflows already in GitHub Actions remain the release spine.
`,
  },
  {
    id: 'eng.sdlc.learning',
    title: 'Stage 9 — Learning',
    type: 'procedure',
    authority: 'advisory',
    related: ['eng.sdlc.release', 'eng.sdlc.overview'],
    body: `# Stage 9 — Learning

After completion:

- Record significant decisions (Decisions pack / wiki decisions)
- Identify reusable patterns (Patterns pack proposals)
- Record important failures
- Update standards or glossary only when justified
- Update documentation (wiki proposals)
- Link work spec id, commits, and PRs in the lesson / decision note
- Preserve lessons via Organisational Learning rules (sample size, no quiet revive of rejected lessons)

**Do not** generate low-value lessons for every trivial change. Do not mark AI drafts as verified.
`,
  },
  {
    id: 'eng.sdlc.workflow-execution',
    title: 'Workflow execution on the Work Engine',
    type: 'procedure',
    authority: 'mandatory',
    related: ['eng.sdlc.overview', 'eng.sdlc.human-in-the-loop', 'eng.sdlc.iteration'],
    body: `# Workflow execution on the Work Engine

The lifecycle is **executable only** through ATF’s Work Engine. Do not construct another isolated workflow engine.

## Operations → existing APIs

| Need | Use |
|---|---|
| Start from idea / change request | \`specifyWork\` / preview → submit (work kind \`software\`) after interrogation when required |
| Start from bug | Same intake; classify risk tier; thin or full path per [[eng.sdlc.risk-tiers]] |
| Resume interrupted work | \`advanceWork\` / \`resumeBrief\`; recover leases; do not fork a second spec |
| Inspect current stage | Read Work Specification \`state\`, step states, Independent Review disposition |
| Inspect generated artifacts | Step \`artefacts\` / \`evidence\` on the spec |
| Approve transition | Existing Work approvals + \`decideApproval\`; HITL when consequential ([[eng.sdlc.human-in-the-loop]]) |
| Reject and return | Deny approval or record blocking finding; apply [[eng.sdlc.iteration]]; revise/reassign — do not silently skip gates |
| Assign / reassign agents | \`reassignStep\` (role + employee); hire/map via workforce — never invent permissions |
| Track dependencies | \`WorkStep.dependsOn\` ([[eng.sdlc.dependency-graph]]) |
| Inspect evidence | Acceptance criteria ↔ evidence pool; refuse narrative-only “tests passed” |
| Complete and archive | Terminal states \`delivered\` / \`failed\` / \`canceled\`; retain spec under \`workforce/work-specifications/\` |

## Rules

- One Work Specification owns the thread of work.
- Cancel via \`cancelWorkNow\` / cancel request — do not orphan running worktrees.
- Parallelism only where dependencies allow.
`,
  },
  {
    id: 'eng.sdlc.human-in-the-loop',
    title: 'Human-in-the-loop and organisational permissions',
    type: 'standard',
    authority: 'mandatory',
    related: ['eng.sdlc.workflow-execution', 'eng.sdlc.approval-merge', 'eng.sdlc.release'],
    body: `# Human-in-the-loop and organisational permissions

Respect **actual** organisational permissions (standing authority, Work Engine policy, HITL gateway). Approval requirements are **policy-driven**, not hardcoded to named people.

## Separation of preparation and authority

| Actor can… | Does **not** imply… |
|---|---|
| Prepare a specification / draft steps | Permission to approve the specification or merge |
| Report a bug / request work | Permission to initiate deployment or release |
| Implement in a worktree | Permission to \`approveRun\` (merge the \`wf/…\` branch) |
| Request HITL | Permission to decide the HITL payload |

## Policy

- \`plan_only\` / \`supervised\` / \`bounded_autonomous\` on the Work Specification still apply.
- Consequential external actions still require HITL with exact payload binding.
- Independent Review human level and open **blocking** findings still gate completion.
- Agents prepare; humans approve when policy or risk tier requires.

Do not grant standing authority as a side effect of installing a knowledge package.
`,
  },
  {
    id: 'eng.sdlc.iteration',
    title: 'Lifecycle iteration and return paths',
    type: 'procedure',
    authority: 'mandatory',
    related: ['eng.sdlc.overview', 'eng.sdlc.workflow-execution'],
    body: `# Lifecycle iteration and return paths

| Trigger | Return to |
|---|---|
| Ambiguous problem / unjustified complexity | Interrogation |
| Failed specification quality gate | Specification or Interrogation |
| Failed tests / missing evidence | Implementation (or Specification if criteria wrong) |
| Runtime verification failure | Implementation |
| Blocking independent review | Implementation or Specification |
| Discover incompatible constraint | Specification |
| Release failure | Approval/Merge or Implementation |
| Human rejects transition | Prior stage named in the denial |

Record the return reason on the Work Specification audit trail.
`,
  },
];

function fileName(id: string): string {
  return `${id.replace(/^eng\.sdlc\./, '')}.md`;
}

export function sdlcEntryMarkdown(entry: SdlcEntry): string {
  return joinFrontmatter({
    id: entry.id,
    title: entry.title,
    type: entry.type,
    package: PKG,
    version: '1.2.0',
    status: 'approved',
    scope: 'organization',
    domain: 'software-engineering',
    language: 'agnostic',
    authority: entry.authority,
    ...(entry.related?.length ? { related: entry.related } : {}),
    provenance: [
      {
        kind: 'repository_documentation',
        note: 'Bound to ATF Work Engine + independent review + supervisor; I47 Package 02',
        verified: true,
      },
    ],
    sources: [],
  }, `${entry.body.trim()}\n`);
}

export function softwareDevelopmentLifecycleFiles(): Array<{ relativePath: string; markdown: string }> {
  return ENTRIES.map((entry) => ({
    relativePath: `entries/${fileName(entry.id)}`,
    markdown: sdlcEntryMarkdown(entry),
  }));
}

export function buildSoftwareDevelopmentLifecycleManifest(): KnowledgePackageManifest {
  const files = softwareDevelopmentLifecycleFiles();
  const inventory: KnowledgePackageInventoryItem[] = ENTRIES.map((entry, index) => ({
    id: entry.id,
    relativePath: files[index]!.relativePath,
    knowledgeType: entry.type,
    title: entry.title,
    contentHash: sha256(files[index]!.markdown),
  }));

  return {
    schema: KNOWLEDGE_PACKAGE_SCHEMA,
    schemaVersion: KNOWLEDGE_PACKAGE_SCHEMA_VERSION,
    id: 'kpkg.software-development-lifecycle',
    slug: PKG,
    name: 'Software Development Lifecycle',
    description: 'Governed, agent-executable SDLC procedures for ATF software work, bound to the Work Engine, Independent Review, and Development Supervisor.',
    version: '1.2.0',
    scope: 'global_shared',
    owner: 'MMG',
    authority: 'mandatory',
    domains: ['software-engineering', 'sdlc'],
    languages: ['agnostic', 'typescript'],
    dependencies: [
      {
        packageId: 'kpkg.implementation-standards',
        versionRange: '>=1.0.0',
        reason: 'Implementation standards (Package 04) bind SDLC quality gates.',
      },
      {
        packageId: 'kpkg.engineering-patterns',
        versionRange: '>=1.0.0',
        reason: 'Engineering patterns (Package 05) referenced during implementation and learning.',
      },
      {
        packageId: 'kpkg.business-domain-glossary',
        versionRange: '>=1.0.0',
        optional: true,
        reason: 'Shared MMG terms when working in MMG libraries.',
      },
      {
        packageId: 'kpkg.software-engineering-glossary',
        versionRange: '>=1.0.0',
        optional: true,
        reason: 'SE glossary when Package 03 is present (also pulled via standards/patterns).',
      },
      {
        packageId: 'kpkg.engineering-decisions-lessons',
        versionRange: '>=1.0.0',
        optional: true,
        reason: 'Decisions/lessons pack when Package 06 is installed.',
      },
    ],
    inventory,
    access: { installScope: 'organization' },
    updatePolicy: 'manual',
    validationStatus: 'valid',
    contentRoot: 'entries',
    contextSeedId: 'kpkg-software-development-lifecycle',
    changelog: [
      '1.0.0 — Initial SDLC stages, risk tiers, interrogation, iteration returns.',
      '1.1.0 — E5–E15: quality-gate review dimensions, ticket fields, dependency graph, repo context, runtime verification, finding classes, CI/CD binding.',
      '1.2.0 — E16 Work Engine operations map; E17 policy-driven HITL / permission separation.',
    ],
    createdAt: NOW,
    updatedAt: NOW,
  };
}
