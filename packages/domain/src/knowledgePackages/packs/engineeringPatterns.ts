/**
 * Package 05 — Engineering Patterns for ATF Iteration 47.
 * Advisory reusable structures. Depends on the SE glossary for shared terminology.
 */

import { joinFrontmatter } from '../../wiki/frontmatter.js';
import { sha256 } from '../../wiki/paths.js';
import type { KnowledgePackageInventoryItem, KnowledgePackageManifest } from '../types.js';
import { KNOWLEDGE_PACKAGE_SCHEMA, KNOWLEDGE_PACKAGE_SCHEMA_VERSION } from '../types.js';

const NOW = '2026-11-24T00:00:00.000Z';
const PKG = 'engineering-patterns';

export type EngineeringPattern = {
  id: string;
  title: string;
  family:
    | 'architecture'
    | 'object_design'
    | 'reliability'
    | 'data'
    | 'api'
    | 'concurrency'
    | 'testing'
    | 'security'
    | 'agentic'
    | 'ui'
    | 'evolution'
    | 'anti_pattern';
  kind?: 'pattern' | 'anti_pattern';
  summary: string;
  when: string;
  whenNot: string;
  structure: string;
  consequences: string;
  alternatives?: string[];
  references?: string[];
  example?: string;
  relatedGlossary: string[];
  relatedStandards?: string[];
  relatedPatterns?: string[];
  bccNote?: string;
};

export const ENGINEERING_PATTERNS: EngineeringPattern[] = [
  {
    id: 'eng.pattern.ports-and-adapters',
    title: 'Ports and adapters (hexagonal)',
    family: 'architecture',
    summary:
      'Keep domain logic free of frameworks by defining ports (interfaces) inward and adapters (implementations) at the edges.',
    when: 'Domain rules must outlive UI, IPC, or storage choices; multiple drivers or driven technologies are expected.',
    whenNot: 'Trivial scripts, throwaway prototypes, or code with no durable domain invariants.',
    structure:
      'Domain owns port interfaces. Driving adapters call inward. Driven adapters implement ports. Composition root wires adapters once.',
    consequences:
      'Higher initial ceremony; clearer ownership tests; domain package stays free of Electron/React/Node filesystem APIs.',
    relatedGlossary: [
      'eng.glossary.ports-and-adapters',
      'eng.glossary.architectural-boundaries',
      'eng.glossary.dependency-inversion',
    ],
    relatedStandards: ['eng.standard.hierarchy'],
    bccNote: 'packages/domain must not import Electron, React, or desktop-only filesystem APIs.',
  },
  {
    id: 'eng.pattern.repository',
    title: 'Repository over durable records',
    family: 'architecture',
    summary:
      'Expose collection-oriented read/write operations for an aggregate while hiding storage layout and serialisation.',
    when: 'Canonical records live on disk or behind a store; callers need identity, list, and upsert without path math.',
    whenNot: 'One-off file copies, generated caches, or streaming pipelines with no aggregate identity.',
    structure:
      'Repository interface in domain language; filesystem/JSON adapters implement it; callers never build absolute paths to entity files.',
    consequences: 'Swap storage without rewriting use cases; keep validation at the write boundary.',
    relatedGlossary: ['eng.glossary.modules', 'eng.glossary.schema-migration', 'eng.glossary.data-provenance'],
    relatedPatterns: ['eng.pattern.ports-and-adapters'],
  },
  {
    id: 'eng.pattern.cqrs-read-model',
    title: 'CQRS-lite read models',
    family: 'data',
    summary:
      'Separate write commands that mutate canonical state from read models optimised for queries when shapes diverge.',
    when: 'Dashboards, indexes, or search views would force awkward shapes into the write model.',
    whenNot: 'CRUD screens where one JSON document already serves both read and write.',
    structure:
      'Commands update canonical files; projections rebuild disposable indexes; never treat a cache as source of truth.',
    consequences: 'Eventual consistency between write and read; rebuildable indexes; clearer ownership of each shape.',
    relatedGlossary: ['eng.glossary.cqrs', 'eng.glossary.event-sourcing', 'eng.glossary.consistency'],
  },
  {
    id: 'eng.pattern.outbox',
    title: 'Transactional outbox',
    family: 'reliability',
    summary:
      'Persist an outbound intent with the domain write, then publish asynchronously so messages are not lost on crash.',
    when: 'A local write must eventually notify another system and exactly-once delivery cannot be assumed at the wire.',
    whenNot: 'In-process UI updates, or calls that must complete synchronously inside the same user gesture.',
    structure:
      'Write aggregate + outbox row atomically; publisher drains outbox with idempotent keys; consumers dedupe.',
    consequences: 'At-least-once delivery; consumers must be idempotent; monitoring of lag is required.',
    relatedGlossary: ['eng.glossary.idempotency', 'eng.glossary.event-driven-architecture', 'eng.glossary.transactions'],
    relatedPatterns: ['eng.pattern.idempotent-receiver'],
  },
  {
    id: 'eng.pattern.idempotent-receiver',
    title: 'Idempotent receiver',
    family: 'reliability',
    summary:
      'Make handlers safe under duplicate delivery by keying effects on a stable idempotency token.',
    when: 'Retries, at-least-once queues, or user double-clicks can replay the same logical request.',
    whenNot: 'Pure reads with no side effects, or operations that intentionally accumulate each call.',
    structure:
      'Client supplies idempotency key; server stores outcome by key; replays return the first result without redoing effects.',
    consequences: 'Requires durable key store; keys need TTL or scope rules; poorly chosen keys hide bugs.',
    relatedGlossary: ['eng.glossary.idempotency', 'eng.glossary.retries'],
  },
  {
    id: 'eng.pattern.circuit-breaker',
    title: 'Circuit breaker',
    family: 'reliability',
    summary:
      'Stop calling a failing dependency after a threshold, then probe for recovery so failures do not cascade.',
    when: 'Remote or expensive dependencies can fail open-loop and starve the caller of threads or budget.',
    whenNot: 'Local in-memory calls, or failures that must always surface immediately without shedding.',
    structure:
      'Closed → open after error budget; open fails fast; half-open allows probe; success closes the circuit.',
    consequences: 'Temporary unavailability by design; needs clear fallback; mis-tuned thresholds flap.',
    relatedGlossary: ['eng.glossary.circuit-breakers', 'eng.glossary.fault-tolerance', 'eng.glossary.bulkheads'],
    relatedPatterns: ['eng.pattern.bulkhead', 'eng.pattern.retry-with-backoff'],
  },
  {
    id: 'eng.pattern.bulkhead',
    title: 'Bulkhead isolation',
    family: 'reliability',
    summary:
      'Partition resources (pools, queues, budgets) so overload or failure in one area cannot exhaust another.',
    when: 'Shared executors or API budgets serve multiple workloads with different criticality.',
    whenNot: 'Single-tenant tools with one workload, or where isolation cost exceeds benefit.',
    structure:
      'Separate pools/queues per bulkhead; enforce limits independently; fail the noisy neighbour first.',
    consequences: 'Lower utilisation; clearer capacity planning; requires explicit classification of work.',
    relatedGlossary: ['eng.glossary.bulkheads', 'eng.glossary.backpressure', 'eng.glossary.rate-limiting'],
  },
  {
    id: 'eng.pattern.retry-with-backoff',
    title: 'Retry with jittered backoff',
    family: 'reliability',
    summary:
      'Retry transient failures with exponential backoff and jitter; never retry non-idempotent side effects blindly.',
    when: 'Network blips, lock contention, or rate limits are expected and the operation is idempotent or safely replayable.',
    whenNot: 'Permanent validation errors, auth failures, or non-idempotent payments without outbox/idempotency keys.',
    structure:
      'Classify errors; cap attempts; exponential delay + jitter; honour cancellation and deadlines.',
    consequences: 'Amplifies load if misused; needs budgets; pair with circuit breakers for systemic outages.',
    relatedGlossary: ['eng.glossary.retries', 'eng.glossary.timeouts', 'eng.glossary.cancellation'],
    relatedPatterns: ['eng.pattern.idempotent-receiver', 'eng.pattern.circuit-breaker'],
  },
  {
    id: 'eng.pattern.anti-corruption-layer',
    title: 'Anti-corruption layer',
    family: 'architecture',
    summary:
      'Translate an external model into the local ubiquitous language so foreign terms do not leak into the core.',
    when: 'Integrating a vendor API, legacy schema, or another business glossary that uses conflicting names.',
    whenNot: 'Internal modules that already share the same bounded context and vocabulary.',
    structure:
      'Adapter maps inbound/outbound DTOs to domain types; forbid raw vendor types past the boundary.',
    consequences: 'Mapping cost; protects domain clarity; catches semantic drift early.',
    relatedGlossary: [
      'eng.glossary.bounded-contexts',
      'eng.glossary.domain-driven-design',
      'eng.glossary.architectural-boundaries',
    ],
    relatedPatterns: ['eng.pattern.ports-and-adapters'],
  },
  {
    id: 'eng.pattern.strangler-fig',
    title: 'Strangler fig migration',
    family: 'architecture',
    summary:
      'Incrementally replace a legacy path by routing slices of behaviour to the new implementation until the old one is gone.',
    when: 'Big-bang rewrites are too risky; behaviour can be carved by route, entity, or use case.',
    whenNot: 'Greenfield systems, or changes that cannot be isolated behind a stable façade.',
    structure:
      'Façade routes old vs new; migrate slice by slice; delete dead legacy only after evidence.',
    consequences: 'Temporary dual maintenance; needs feature flags or routing rules; measure parity.',
    relatedGlossary: ['eng.glossary.migration-strategy', 'eng.glossary.legacy-code', 'eng.glossary.refactoring'],
  },
  {
    id: 'eng.pattern.feature-flag',
    title: 'Feature flag',
    family: 'api',
    summary:
      'Gate incomplete or risky behaviour behind an explicit configuration switch with a removal plan.',
    when: 'Shipping dark, canary, or kill-switch behaviour without branching the whole release train.',
    whenNot: 'Permanent architecture forks, secrets, or authorisation — flags are not access control.',
    structure:
      'Named flag; default safe; evaluate at a clear boundary; track owners and expiry; remove promptly.',
    consequences: 'Combinatorial test load; stale flags become debt; never use flags to bypass HITL.',
    relatedGlossary: ['eng.glossary.release-management', 'eng.glossary.deprecation'],
  },
  {
    id: 'eng.pattern.contract-test',
    title: 'Consumer-driven contract test',
    family: 'testing',
    summary:
      'Lock the agreed request/response shape between producer and consumer so either side can evolve safely.',
    when: 'IPC, HTTP, or schema boundaries are shared across packages or processes.',
    whenNot: 'Private helpers with a single caller inside one module.',
    structure:
      'Consumer publishes expectations; producer verifies them in CI; breakages fail before runtime.',
    consequences: 'Requires shared fixtures; slow feedback if contracts are vague; pairs with semantic versioning.',
    relatedGlossary: ['eng.glossary.contract-testing', 'eng.glossary.api-contracts', 'eng.glossary.semantic-versioning'],
  },
  {
    id: 'eng.pattern.test-double-ladder',
    title: 'Test double ladder',
    family: 'testing',
    summary:
      'Prefer fakes and stubs over mocks; reserve mocks for interaction-critical seams; keep unit tests deterministic.',
    when: 'Isolating domain logic from IO while still proving behaviour.',
    whenNot: 'End-to-end confidence that must exercise real adapters (use fewer, slower tests there).',
    structure:
      'Unit: fakes/stubs; seam tests: narrow mocks; integration: real adapters against fixtures.',
    consequences: 'Clearer failures; less brittle verify-call tests; still need a thin integration slice.',
    relatedGlossary: [
      'eng.glossary.test-doubles',
      'eng.glossary.mocks',
      'eng.glossary.fakes',
      'eng.glossary.stubs',
      'eng.glossary.unit-testing',
    ],
  },
  {
    id: 'eng.pattern.least-privilege-boundary',
    title: 'Least-privilege boundary',
    family: 'security',
    summary:
      'Grant the minimum capability needed at each boundary; expand only with explicit policy and evidence.',
    when: 'Preload bridges, agent tools, or service accounts can reach privileged operations.',
    whenNot: 'Fully trusted single-user scripts with no network or shared library risk (still prefer narrow APIs).',
    structure:
      'Typed capability surface; deny by default; audit expansions; never infer authority from “installed package”.',
    consequences: 'More API design work; safer defaults; blocks accidental privilege escalation.',
    relatedGlossary: [
      'eng.glossary.least-privilege',
      'eng.glossary.authorisation',
      'eng.glossary.security-boundaries',
    ],
    bccNote: 'Renderer uses typed preload only; knowledge-package install never grants standing authority.',
  },
  {
    id: 'eng.pattern.prepare-then-approve',
    title: 'Prepare then approve (HITL)',
    family: 'agentic',
    summary:
      'Agents prepare proposals and evidence; humans (or policy) approve consequential external actions.',
    when: 'Publish, send, deploy, delete, pay, or privilege changes leave the local library.',
    whenNot: 'Pure local analysis, lint, or draft generation with no external effect.',
    structure:
      'Preparation verbs only in agent tools; approval path separate; automation origin cannot backfill human approval.',
    consequences: 'Slower loops; auditable trail; prevents silent external side effects.',
    relatedGlossary: [
      'eng.glossary.approval-gates',
      'eng.glossary.independent-verification',
      'eng.glossary.agent-orchestration',
    ],
    relatedStandards: ['eng.standard.hierarchy'],
    bccNote: 'Work Engine + HITL; marketing publish only through marketingPublishingService.',
  },
  {
    id: 'eng.pattern.context-seed-retrieval',
    title: 'Context Seed retrieval',
    family: 'agentic',
    summary:
      'Retrieve curated library_dir corpora through Context Seeds instead of inventing a parallel RAG/wiki store.',
    when: 'Assistants need glossary, standards, patterns, or decisions during engineering work.',
    whenNot: 'Executable skills (Skills Bank) or operational task state (Work Engine / tasks).',
    structure:
      'Install pack under knowledge-foundations/; register seed; search via existing Context Seed pipeline.',
    consequences: 'Discovery stays opt-in; no second memory product; provenance follows seed config.',
    relatedGlossary: [
      'eng.glossary.retrieval-augmented-generation',
      'eng.glossary.context-engineering',
      'eng.glossary.provenance',
    ],
    bccNote: 'Knowledge packages register via upsertKnowledgePackageSeed; do not invent a parallel RAG.',
  },
  {
    id: 'eng.pattern.modal-backdrop-dismiss',
    title: 'Press-and-release backdrop dismiss',
    family: 'ui',
    summary:
      'Dismiss overlays only when both mousedown and click land on the backdrop; never onClick={onClose} alone.',
    when: 'Any modal, dialog, drawer, or palette that can be dismissed from outside.',
    whenNot: 'Non-dismissible blocking dialogs that require an explicit button.',
    structure:
      'Use ModalBackdrop; allowBackdropDismiss=false while dirty; optional onBlockedDismiss flash.',
    consequences: 'Text selection that ends outside no longer destroys unsaved edits.',
    relatedGlossary: ['eng.glossary.invariants'],
    bccNote: 'Required by repository custom instructions for modal dismissal UX.',
  },
  {
    id: 'eng.pattern.atomic-canonical-write',
    title: 'Atomic canonical write',
    family: 'data',
    summary:
      'Write temp then replace so readers never observe half-written canonical JSON/Markdown.',
    when: 'Persisting library records, manifests, or install stores on disk.',
    whenNot: 'Append-only logs that tolerate partial lines with explicit recovery.',
    structure: 'Serialise → write *.tmp → rename/replace; validate against schema before commit.',
    consequences: 'Slightly more IO; prevents torn reads; pairs with content-hash conflict detection.',
    relatedGlossary: ['eng.glossary.transactions', 'eng.glossary.data-provenance', 'eng.glossary.schema-migration'],
  },
  // Object & component design (H3)
  {
    id: 'eng.pattern.strategy',
    title: 'Strategy',
    family: 'object_design',
    summary: 'Encapsulate interchangeable algorithms behind a small contract so callers select behaviour without branching trees.',
    when: 'Multiple genuine runtime variants exist (e.g., provider adapters, scoring policies, export formats).',
    whenNot: 'Only one implementation exists or a simple conditional with two short branches is clearer.',
    structure: 'Small function or interface contract + concrete strategies registered in a table or passed by caller.',
    consequences: 'Eliminates open-ended switch statements; adds indirection if overused for trivial cases.',
    alternatives: ['Plain function parameter', 'Small discriminated union switch'],
    references: ['Gamma et al. (1994), "Design Patterns: Elements of Reusable Object-Oriented Software", Addison-Wesley.'],
    relatedGlossary: ['eng.glossary.polymorphism', 'eng.glossary.interfaces', 'eng.glossary.composition'],
  },
  {
    id: 'eng.pattern.adapter',
    title: 'Adapter',
    family: 'object_design',
    summary: 'Wrap an incompatible external API behind the domain interface expected by internal callers.',
    when: 'Integrating third-party SDKs, platform APIs, or legacy modules without leaking their types inward.',
    whenNot: 'Internal modules you already own and can refactor directly to share a clean contract.',
    structure: 'Thin wrapper translating domain inputs/outputs and error semantics to/from the external API.',
    consequences: 'Isolates churn and enables deterministic fakes in tests; adds one translation layer.',
    references: ['Gamma et al. (1994), "Design Patterns: Elements of Reusable Object-Oriented Software", Addison-Wesley.'],
    relatedGlossary: ['eng.glossary.ports-and-adapters', 'eng.glossary.encapsulation'],
    relatedPatterns: ['eng.pattern.ports-and-adapters', 'eng.pattern.anti-corruption-layer'],
  },
  {
    id: 'eng.pattern.facade',
    title: 'Facade',
    family: 'object_design',
    summary: 'Provide a concise, task-oriented entry point over a complex subsystem so callers avoid wiring internals.',
    when: 'Callers repeat the same multi-step coordination across several lower-level modules.',
    whenNot: 'Subsystem already has one clean service boundary; adding another pass-through layer adds noise.',
    structure: 'Single cohesive module orchestrating internal collaborators while keeping advanced internals private.',
    consequences: 'Simplifies callers and narrows blast radius; must not grow into a God Object.',
    references: ['Gamma et al. (1994), "Design Patterns: Elements of Reusable Object-Oriented Software", Addison-Wesley.'],
    relatedGlossary: ['eng.glossary.abstraction', 'eng.glossary.cohesion', 'eng.glossary.coupling'],
    relatedPatterns: ['eng.antipattern.god-object'],
  },
  {
    id: 'eng.pattern.dependency-injection',
    title: 'Dependency Injection & Composition Root',
    family: 'object_design',
    summary: 'Pass collaborators into modules from a single composition root rather than hard-coding concrete singletons.',
    when: 'Domain logic needs deterministic tests, swappable storage/providers, or environment-specific wiring.',
    whenNot: 'Pure utility functions with no external collaborators or side effects.',
    structure: 'Constructor or parameter injection of narrow interfaces; one startup module assembles concrete dependencies.',
    consequences: 'Deterministic testing without monkey-patching; avoid heavyweight DI containers when plain arguments suffice.',
    references: ['Martin (2017), "Clean Architecture", Pearson.'],
    relatedGlossary: ['eng.glossary.dependency-injection', 'eng.glossary.dependency-inversion', 'eng.glossary.test-doubles'],
    relatedPatterns: ['eng.pattern.ports-and-adapters', 'eng.pattern.test-double-ladder'],
  },
  // Architecture & Data (H3)
  {
    id: 'eng.pattern.modular-monolith',
    title: 'Modular Monolith',
    family: 'architecture',
    summary: 'Deploy as a single process while enforcing strict internal module boundaries and explicit service contracts.',
    when: 'One team or local-first product needs fast refactoring, atomic transactions, and simple operations.',
    whenNot: 'Independent scaling or organisational isolation genuinely demands network boundaries between services.',
    structure: 'Domain packages with enforced import boundaries; cross-module calls go through public contracts only.',
    consequences: 'Zero distributed-systems tax while preserving clean modularity; requires boundary tests to prevent erosion.',
    references: ['Evans (2003), "Domain-Driven Design", Addison-Wesley.', 'Fowler (2002), "Patterns of Enterprise Application Architecture", Addison-Wesley.'],
    relatedGlossary: ['eng.glossary.monoliths', 'eng.glossary.bounded-contexts', 'eng.glossary.architectural-boundaries'],
    relatedPatterns: ['eng.pattern.ports-and-adapters', 'eng.antipattern.distributed-monolith'],
  },
  {
    id: 'eng.pattern.cache-aside',
    title: 'Cache-Aside (Disposable Index)',
    family: 'data',
    summary: 'Read from a disposable cache on hit; on miss load from canonical storage and repopulate the cache.',
    when: 'Canonical files or upstream data are expensive to parse repeatedly, and cached projections can be rebuilt safely.',
    whenNot: 'Data must never be stale even briefly or write volume dwarfs read volume.',
    structure: 'Canonical files remain source of truth; cache keys include content hashes or versions; cache can be deleted and rebuilt.',
    consequences: 'Fast reads with zero risk of losing canonical state; requires explicit invalidation on writes.',
    relatedGlossary: ['eng.glossary.caching', 'eng.glossary.consistency'],
    relatedPatterns: ['eng.pattern.cqrs-read-model', 'eng.pattern.atomic-canonical-write'],
  },
  {
    id: 'eng.pattern.optimistic-concurrency',
    title: 'Optimistic Concurrency Control',
    family: 'data',
    summary: 'Detect concurrent edits using a version number or content hash at write time instead of holding long locks.',
    when: 'Multiple editors (UI + external editor + agents) may touch the same file or record infrequently.',
    whenNot: 'High-contention counters where constant retries would waste work.',
    structure: 'Carry expected hash/version with the update; refuse and surface conflict if disk state changed since read.',
    consequences: 'Prevents silent overwrites without lock contention; callers must handle conflict resolution cleanly.',
    relatedGlossary: ['eng.glossary.optimistic-concurrency', 'eng.glossary.race-conditions'],
    relatedPatterns: ['eng.pattern.atomic-canonical-write'],
  },
  // Concurrency & Reliability (H3)
  {
    id: 'eng.pattern.timeout-cancellation',
    title: 'Bounded Timeout & Cancellation Token',
    family: 'concurrency',
    summary: 'Attach an explicit deadline and AbortSignal/cancellation token to every network, subprocess, or long async operation.',
    when: 'Calling external HTTP APIs, model providers, RSS feeds, or spawning child processes.',
    whenNot: 'Pure synchronous in-memory computations that finish in microseconds.',
    structure: 'Pass AbortSignal down the call stack; clear timers in finally blocks; propagate structured cancellation errors.',
    consequences: 'Prevents hung workers and leaked handles; requires disciplined cleanup in finally blocks.',
    relatedGlossary: ['eng.glossary.timeouts', 'eng.glossary.cancellation', 'eng.glossary.asynchrony'],
    relatedPatterns: ['eng.pattern.circuit-breaker', 'eng.pattern.retry-with-backoff'],
  },
  {
    id: 'eng.pattern.worker-pool-backpressure',
    title: 'Bounded Worker Pool & Backpressure',
    family: 'concurrency',
    summary: 'Cap concurrent background work and queue or shed excess tasks so spikes cannot exhaust memory or rate limits.',
    when: 'Fetching many feeds, thumbnails, or indexing batches concurrently.',
    whenNot: 'Single sequential operations where concurrency is already 1.',
    structure: 'Fixed concurrency limit + bounded queue + explicit rejection or coalescing when saturated.',
    consequences: 'Predictable memory and latency under load; queued items wait longer during bursts.',
    relatedGlossary: ['eng.glossary.backpressure', 'eng.glossary.producer-consumer-systems', 'eng.glossary.rate-limiting'],
    relatedPatterns: ['eng.pattern.bulkhead'],
  },
  // UI & Evolution & Agentic (H3)
  {
    id: 'eng.pattern.state-machine-ui',
    title: 'Explicit State Machine & Unidirectional Data Flow',
    family: 'ui',
    summary: 'Model multi-step UI or workflow lifecycles as explicit discriminated states and valid transitions.',
    when: 'Forms, modals, approval flows, or workflows have mutually exclusive phases (idle/loading/dirty/saving/error).',
    whenNot: 'Independent boolean toggles with no impossible combinations.',
    structure: 'Discriminated union state + pure transition reducer; invalid transitions are unrepresentable or rejected.',
    consequences: 'Eliminates impossible UI states; small upfront modelling cost.',
    relatedGlossary: ['eng.glossary.state', 'eng.glossary.invariants'],
  },
  {
    id: 'eng.pattern.expand-migrate-contract',
    title: 'Expand–Migrate–Contract',
    family: 'evolution',
    summary: 'Evolve schemas or contracts safely in three backward-compatible phases: add new field, backfill/migrate readers, then retire old field.',
    when: 'Changing persisted JSON/Markdown schemas, IPC contracts, or public APIs with existing user libraries.',
    whenNot: 'Private internal data structures with no persisted files or external callers.',
    structure: 'Phase 1: accept old + new. Phase 2: migrate existing records idempotently with backup. Phase 3: remove deprecated path after verification.',
    consequences: 'Zero-downtime, reversible upgrades; temporarily maintains compatibility glue.',
    relatedGlossary: ['eng.glossary.schema-migration', 'eng.glossary.backward-compatibility', 'eng.glossary.migration-strategy'],
    relatedPatterns: ['eng.pattern.strangler-fig'],
  },
  {
    id: 'eng.pattern.planner-executor-verifier',
    title: 'Planner–Executor–Verifier (Independent Review)',
    family: 'agentic',
    summary: 'Separate task decomposition, implementation execution, and independent verification so the author does not self-certify risky changes.',
    when: 'Moderate, major, or critical software changes executed by AI coding agents.',
    whenNot: 'Trivial one-line typo fixes where deterministic automated checks already cover the risk.',
    structure: 'Planner produces spec/tickets; executor implements in isolated worktree; independent verifier checks spec, standards, and real test evidence.',
    consequences: 'Higher token/time cost; catches scope creep, unverified claims, and silent standard violations.',
    relatedGlossary: ['eng.glossary.independent-verification', 'eng.glossary.agent-orchestration', 'eng.glossary.sandboxed-execution'],
    relatedPatterns: ['eng.pattern.prepare-then-approve', 'eng.antipattern.unverified-ai-code'],
  },
  // Anti-patterns (H8)
  {
    id: 'eng.antipattern.god-object',
    title: 'Anti-pattern: God Object',
    family: 'anti_pattern',
    kind: 'anti_pattern',
    summary: 'A single class or module accumulates unrelated state and orchestration responsibilities, becoming fragile and impossible to test cleanly.',
    when: 'Identify when one file owns multiple unrelated domains, imports half the repository, and changes for every feature.',
    whenNot: 'Misleading diagnosis when a thin composition root or IPC registration table merely wires separate cohesive services.',
    structure: 'Remediation: extract cohesive domain modules behind explicit contracts incrementally (Branch by Abstraction / Facade) without big-bang rewrites.',
    consequences: 'Causes merge conflicts, hidden coupling, and slow tests.',
    relatedGlossary: ['eng.glossary.cohesion', 'eng.glossary.coupling', 'eng.glossary.code-smells'],
    relatedPatterns: ['eng.pattern.facade', 'eng.pattern.ports-and-adapters'],
  },
  {
    id: 'eng.antipattern.circular-dependencies',
    title: 'Anti-pattern: Circular Dependencies',
    family: 'anti_pattern',
    kind: 'anti_pattern',
    summary: 'Two or more modules import each other directly or transitively, breaking layering, initialisation order, and independent testing.',
    when: 'Identify via import graph cycles, undefined runtime exports, or domain packages pulling from UI/main shells.',
    whenNot: 'Type-only mutual references inside a single tightly cohesive data model module.',
    structure: 'Remediation: extract shared types/contracts into a lower-level leaf module or invert one direction via a port interface.',
    consequences: 'Breaks build determinism, architecture conformance, and safe refactoring.',
    relatedGlossary: ['eng.glossary.coupling', 'eng.glossary.architectural-boundaries'],
    relatedPatterns: ['eng.pattern.ports-and-adapters'],
  },
  {
    id: 'eng.antipattern.overengineering',
    title: 'Anti-pattern: Overengineering & Cargo-Cult Design Patterns',
    family: 'anti_pattern',
    kind: 'anti_pattern',
    summary: 'Introducing speculative abstraction layers, frameworks, or enterprise patterns where a plain function or module satisfies all real requirements.',
    when: 'Identify when abstractions have only one implementation, indirection obscures control flow, or patterns are chosen by keyword match instead of forces.',
    whenNot: 'Misleading diagnosis when a genuine security, persistence, or multi-business isolation boundary requires explicit ports.',
    structure: 'Remediation: evaluate the simplest adequate solution first (H5); inline speculative wrappers; introduce patterns only when concrete forces justify their cost.',
    consequences: 'Slower onboarding, brittle code, and higher maintenance cost for zero user value.',
    relatedGlossary: ['eng.glossary.abstraction', 'eng.glossary.technical-debt', 'eng.glossary.refactoring'],
  },
  {
    id: 'eng.antipattern.premature-optimisation',
    title: 'Anti-pattern: Premature Optimisation',
    family: 'anti_pattern',
    kind: 'anti_pattern',
    summary: 'Complicating code with custom caches, bit-tricks, or micro-optimisations before profiling confirms an actual bottleneck.',
    when: 'Identify when complex performance code has no benchmark, no measured latency problem, and hurts correctness or clarity.',
    whenNot: 'Choosing sound algorithmic complexity (O(n) vs O(n^2)) or bounded resource limits at design time — that is basic engineering, not premature optimisation.',
    structure: 'Remediation: write clear, bounded code first; measure with real workloads; optimise only proven hotspots with regression benchmarks.',
    consequences: 'Adds subtle bugs and stale-cache failures while optimising non-bottlenecks.',
    relatedGlossary: ['eng.glossary.complexity', 'eng.glossary.caching'],
  },
  {
    id: 'eng.antipattern.distributed-monolith',
    title: 'Anti-pattern: Distributed Monolith',
    family: 'anti_pattern',
    kind: 'anti_pattern',
    summary: 'Splitting a tightly coupled system across network services so deployments must still be synchronised while incurring network latency and partial failures.',
    when: 'Identify when services share databases, require lockstep releases, or fail cascaded across synchronous RPC chains.',
    whenNot: 'Genuine bounded contexts with independent data ownership and asynchronous contracts.',
    structure: 'Remediation: consolidate tightly coupled capabilities into a Modular Monolith with clear internal contracts.',
    consequences: 'Combines the worst operational cost of microservices with the coupling of a monolith.',
    relatedGlossary: ['eng.glossary.microservices', 'eng.glossary.monoliths', 'eng.glossary.bounded-contexts'],
    relatedPatterns: ['eng.pattern.modular-monolith'],
  },
  {
    id: 'eng.antipattern.shared-mutable-global-state',
    title: 'Anti-pattern: Shared Mutable Global State',
    family: 'anti_pattern',
    kind: 'anti_pattern',
    summary: 'Hidden module-level mutable singletons cause order-dependent tests, cross-library leakage, and race conditions.',
    when: 'Identify when tests pollute each other or switching business libraries leaks prior state into the next operation.',
    whenNot: 'Immutable constants, pure lookup tables, or explicitly scoped process-level caches keyed by libraryId.',
    structure: 'Remediation: pass state/libraryRoot explicitly or scope caches strictly by libraryId with deterministic reset.',
    consequences: 'Flaky tests and dangerous cross-business data leakage.',
    relatedGlossary: ['eng.glossary.state', 'eng.glossary.side-effects', 'eng.glossary.immutability'],
  },
  {
    id: 'eng.antipattern.silent-error-suppression',
    title: 'Anti-pattern: Silent Error Suppression',
    family: 'anti_pattern',
    kind: 'anti_pattern',
    summary: 'Swallowing exceptions in empty catch blocks hides corruption, permission failures, and broken integrations.',
    when: 'Identify catch blocks that return empty success without logging, surfacing diagnostics, or distinguishing expected misses from failures.',
    whenNot: 'Intentional fallback for an expected ENOENT on an optional cache file, explicitly checked by error code.',
    structure: 'Remediation: propagate structured errors with diagnostic context and user-safe messages; only ignore narrow, documented error codes.',
    consequences: 'Turns loud bugs into silent data loss and hours of blind debugging.',
    relatedGlossary: ['eng.glossary.observability', 'eng.glossary.logging'],
    relatedStandards: ['eng.standard.error-handling'],
  },
  {
    id: 'eng.antipattern.excessive-mocking',
    title: 'Anti-pattern: Excessive Mocking',
    family: 'anti_pattern',
    kind: 'anti_pattern',
    summary: 'Mocking every internal collaborator couples tests to implementation details and lets broken integrations pass.',
    when: 'Identify tests that assert private call sequences while passing even when real parsers, schemas, or contracts break.',
    whenNot: 'Replacing non-deterministic external network/paid-AI boundaries with deterministic fakes.',
    structure: 'Remediation: test real domain logic and temporary filesystem fixtures; substitute only external network/paid-AI boundaries.',
    consequences: 'False confidence and painful refactoring whenever internal structure improves.',
    relatedGlossary: ['eng.glossary.mocks', 'eng.glossary.fakes', 'eng.glossary.test-doubles'],
    relatedPatterns: ['eng.pattern.test-double-ladder'],
  },
  {
    id: 'eng.antipattern.unbounded-agent-autonomy',
    title: 'Anti-pattern: Unbounded Agent Autonomy',
    family: 'anti_pattern',
    kind: 'anti_pattern',
    summary: 'Allowing AI agents to publish externally, mutate protected branches, waive security rules, or execute unbounded loops without gates.',
    when: 'Identify agent tools with publish/delete/approve verbs, missing iteration/cost limits, or direct writes to canonical/production targets.',
    whenNot: 'Read-only discovery, drafting proposals, or isolated worktree execution under bounded budgets.',
    structure: 'Remediation: enforce preparation-only agent tools, HITL approval gates for external/consequential actions, and explicit retry/budget caps.',
    consequences: 'Irreversible external side effects, runaway spend, and security boundary violations.',
    relatedGlossary: ['eng.glossary.approval-gates', 'eng.glossary.least-privilege', 'eng.glossary.prompt-injection'],
    relatedPatterns: ['eng.pattern.prepare-then-approve', 'eng.pattern.least-privilege-boundary'],
  },
  {
    id: 'eng.antipattern.unverified-ai-code',
    title: 'Anti-pattern: Unverified AI-Generated Code',
    family: 'anti_pattern',
    kind: 'anti_pattern',
    summary: 'Accepting agent claims that code works or tests passed without executing real builds, tests, and independent review.',
    when: 'Identify merged diffs backed only by textual assertions, skipped tests, or self-approval by the implementing agent.',
    whenNot: 'Changes verified by real deterministic test runs, typechecks, builds, and policy-appropriate independent review.',
    structure: 'Remediation: require executed test evidence, build verification, and independent review findings before approval.',
    consequences: 'Regressions, broken builds, and hallucinated API usage reaching main branches.',
    relatedGlossary: ['eng.glossary.independent-verification', 'eng.glossary.regression-testing'],
    relatedPatterns: ['eng.pattern.planner-executor-verifier'],
  },
  // —— Classic GoF & Modern Programming Design Patterns (bringing Package 05 to 58 entries) ——
  {
    id: 'eng.pattern.factory-method',
    title: 'Factory Method & Abstract Factory',
    family: 'object_design',
    summary: 'Encapsulate object creation behind a dedicated factory boundary so callers depend on interfaces rather than concrete constructors.',
    when: 'Creation logic varies by environment, provider, file format, or tenant, or requires multi-step validation before returning an instance.',
    whenNot: 'A single concrete class with a trivial constructor where `new Foo()` is already clear and stable.',
    structure: 'Define a creation interface or factory function that returns the domain port; concrete factories select and wire the implementation.',
    consequences: 'Decouples callers from concrete implementations and simplifies testing, at the cost of an extra creation indirection.',
    relatedGlossary: ['eng.glossary.abstraction', 'eng.glossary.coupling'],
    relatedPatterns: ['eng.pattern.dependency-injection', 'eng.pattern.strategy'],
  },
  {
    id: 'eng.pattern.builder',
    title: 'Builder',
    family: 'object_design',
    summary: 'Construct complex, multi-part, or heavily validated objects step by step with readable named configuration.',
    when: 'An object has many optional fields, invariants across combinations of fields, or needs readable test-fixture construction.',
    whenNot: 'Simple data records where a typed object literal or small factory function is already unambiguous.',
    structure: 'Separate construction steps (fluent setters or staged builder methods) from the final immutable `build()` step that validates invariants.',
    consequences: 'Prevents telescoping constructors and invalid half-built states; adds boilerplate if overused on small structs.',
    relatedGlossary: ['eng.glossary.abstraction', 'eng.glossary.cohesion'],
    relatedPatterns: ['eng.pattern.factory-method'],
  },
  {
    id: 'eng.pattern.decorator',
    title: 'Decorator',
    family: 'object_design',
    summary: 'Wrap an object implementing an interface to layer cross-cutting behaviour (logging, caching, metrics, retries) without modifying the core class.',
    when: 'Multiple orthogonal behaviours need to be combined flexibly around a port or service without subclass explosion.',
    whenNot: 'Behaviour is intrinsic to the core domain logic or only one fixed implementation exists.',
    structure: 'Decorator implements the same interface as the wrapped target, delegates calls to it, and runs pre/post logic around the delegation.',
    consequences: 'Keeps core logic clean and composable; deep decorator stacks can make stack traces harder to follow if undocumented.',
    relatedGlossary: ['eng.glossary.modularity', 'eng.glossary.coupling'],
    relatedPatterns: ['eng.pattern.ports-and-adapters', 'eng.pattern.adapter'],
  },
  {
    id: 'eng.pattern.proxy',
    title: 'Proxy (Protection, Virtual & Remote)',
    family: 'object_design',
    summary: 'Provide a surrogate standing in for another object to enforce access control, lazy initialisation, or remote IPC/network boundaries.',
    when: 'You need pre-call authorisation checks, deferred expensive resource loading, or transparent IPC/remote forwarding.',
    whenNot: 'Direct access has no policy, lifecycle, or transport boundary to enforce.',
    structure: 'Proxy exposes the same contract as the real subject, enforces policy or lazy init, and forwards permitted calls to the real subject.',
    consequences: 'Centralises boundary enforcement cleanly; hidden remote calls behind a local-looking proxy can surprise callers if latency/errors are masked.',
    relatedGlossary: ['eng.glossary.least-privilege', 'eng.glossary.abstraction'],
    relatedPatterns: ['eng.pattern.least-privilege-boundary', 'eng.pattern.decorator'],
  },
  {
    id: 'eng.pattern.composite',
    title: 'Composite',
    family: 'object_design',
    summary: 'Compose objects into tree structures so callers can treat individual leaf items and nested containers uniformly.',
    when: 'Modelling recursive hierarchies such as file/folder trees, wiki sections, UI component trees, or nested permission/query expressions.',
    whenNot: 'Flat collections or graphs with arbitrary cycles where tree assumptions break down.',
    structure: 'Define a shared component interface implemented by both Leaf nodes and Composite containers that hold child components.',
    consequences: 'Simplifies recursive traversal and rendering; can make it harder to restrict which child types belong in which container.',
    relatedGlossary: ['eng.glossary.abstraction', 'eng.glossary.modularity'],
    relatedPatterns: ['eng.pattern.facade'],
  },
  {
    id: 'eng.pattern.observer-event-bus',
    title: 'Observer & Domain Event Bus (Pub-Sub)',
    family: 'object_design',
    summary: 'Notify one or more decoupled subscribers when state changes occur without the publisher knowing concrete consumers.',
    when: 'UI views, caches, audit logs, or secondary workflows must react to state transitions without tight coupling to the emitter.',
    whenNot: 'A single direct synchronous call is clearer, or strict transactional ordering between caller and callee is required.',
    structure: 'Publisher emits typed immutable event records; subscribers register handlers and unsubscribe cleanly on teardown to avoid leaks.',
    consequences: 'Reduces direct coupling between modules; overused event chains obscure control flow and must never authorise privileged actions.',
    relatedGlossary: ['eng.glossary.coupling', 'eng.glossary.modularity'],
    relatedPatterns: ['eng.pattern.transactional-outbox', 'eng.pattern.explicit-state-machine'],
  },
  {
    id: 'eng.pattern.command',
    title: 'Command',
    family: 'object_design',
    summary: 'Encapsulate a requested operation and its parameters as a first-class object to support queuing, auditing, retries, or undo/redo.',
    when: 'Actions must be logged, queued for background execution, delayed for human approval (HITL), or undone in an editor.',
    whenNot: 'Simple direct function calls with no need for queuing, history, or deferred execution.',
    structure: 'Represent each operation as a serialisable command payload plus a pure handler/executor (and optional inverse command for undo).',
    consequences: 'Enables audit trails, undo stacks, and approval queues cleanly; increases class/type count for trivial operations.',
    relatedGlossary: ['eng.glossary.idempotency', 'eng.glossary.modularity'],
    relatedPatterns: ['eng.pattern.prepare-then-approve', 'eng.pattern.transactional-outbox'],
  },
  {
    id: 'eng.pattern.chain-of-responsibility',
    title: 'Chain of Responsibility (Middleware Pipeline)',
    family: 'object_design',
    summary: 'Pass a request sequentially through an ordered pipeline of focused handlers (auth, validation, rate-limit, logging, execution).',
    when: 'Requests require composable pre-processing, policy checks, or fallback resolution where steps may short-circuit cleanly.',
    whenNot: 'Only one fixed handler exists or ordering dependencies between steps are fragile and implicit.',
    structure: 'Each handler inspects the context, either short-circuits with a typed result or delegates to `next(ctx)`.',
    consequences: 'Keeps cross-cutting concerns small and testable in isolation; pipeline order must be explicit and covered by tests.',
    relatedGlossary: ['eng.glossary.cohesion', 'eng.glossary.modularity'],
    relatedPatterns: ['eng.pattern.decorator', 'eng.pattern.least-privilege-boundary'],
  },
  {
    id: 'eng.pattern.template-method',
    title: 'Template Method',
    family: 'object_design',
    summary: 'Define the invariant skeleton of an algorithm in one place while delegating specific varying steps to hooks or injected callbacks.',
    when: 'Multiple workflows share the exact same lifecycle (validate → prepare → execute → audit) with small domain-specific variations.',
    whenNot: 'Variants diverge significantly in overall flow — prefer composition with Strategy instead of rigid inheritance.',
    structure: 'An orchestrator function executes fixed stages and invokes typed step callbacks or overridable hooks for variable steps.',
    consequences: 'Eliminates duplicated orchestration logic and guarantees invariants; inheritance-based versions can become rigid compared to callback injection.',
    relatedGlossary: ['eng.glossary.cohesion', 'eng.glossary.abstraction'],
    relatedPatterns: ['eng.pattern.strategy'],
  },
  {
    id: 'eng.pattern.iterator-streaming',
    title: 'Iterator & Bounded Async Streaming',
    family: 'concurrency',
    summary: 'Traverse large datasets, files, or paginated APIs incrementally without loading the entire collection into memory at once.',
    when: 'Reading large archives, logs, search indexes, or remote paginated feeds where unbounded arrays would cause memory spikes.',
    whenNot: 'Small in-memory collections where a simple array is faster, simpler, and easier to inspect.',
    structure: 'Expose a pull-based iterator or `AsyncIterable` yielding bounded chunks, paired with cancellation/abort support.',
    consequences: 'Keeps memory usage flat and supports natural backpressure; callers cannot random-access or know total length up front.',
    relatedGlossary: ['eng.glossary.backpressure', 'eng.glossary.concurrency'],
    relatedPatterns: ['eng.pattern.bounded-worker-pool', 'eng.pattern.bounded-timeout'],
  },
  {
    id: 'eng.pattern.result-either',
    title: 'Typed Result / Either Error Handling',
    family: 'object_design',
    summary: 'Return explicit discriminated unions (`{ ok: true; value } | { ok: false; error }`) for expected domain and I/O failures instead of throwing untyped exceptions.',
    when: 'Crossing IPC boundaries, validating input, parsing external files, or handling expected business failures that callers must address.',
    whenNot: 'Truly unrecoverable programmer bugs or invariant assertions where crashing fast is safer.',
    structure: 'Define a discriminated `Result<T, E>` union; callers narrow on `ok` before reading `value` and handle `error` explicitly.',
    consequences: 'Makes failure paths visible in TypeScript types and eliminates silent exception swallowing; requires disciplined propagation.',
    relatedGlossary: ['eng.glossary.abstraction', 'eng.glossary.observability'],
    relatedPatterns: ['eng.antipattern.silent-error-suppression'],
  },
  {
    id: 'eng.pattern.specification',
    title: 'Specification',
    family: 'object_design',
    summary: 'Encapsulate reusable business rules and eligibility predicates as composable, testable domain objects or functions.',
    when: 'Complex filtering, eligibility, policy, or validation rules are reused across UI, API, and background jobs.',
    whenNot: 'A single trivial boolean check used in only one place.',
    structure: 'Express each rule as a pure `isSatisfiedBy(candidate)` predicate with optional human-readable failure reason and `and`/`or`/`not` combinators.',
    consequences: 'Keeps domain rules DRY, self-documenting, and unit-testable without database or UI setup.',
    relatedGlossary: ['eng.glossary.cohesion', 'eng.glossary.modularity'],
    relatedPatterns: ['eng.pattern.strategy'],
  },
  {
    id: 'eng.pattern.unit-of-work',
    title: 'Unit of Work',
    family: 'data',
    summary: 'Track a set of related entity mutations and commit them together as one coherent, atomic persistence operation.',
    when: 'A single business action updates multiple records or files that must not be left half-written on failure.',
    whenNot: 'Single-record atomic writes where a direct repository write already guarantees consistency.',
    structure: 'Stage changes in memory, validate all invariants and schemas, then flush atomically (temp-then-rename or DB transaction).',
    consequences: 'Prevents partial-write corruption; requires clear boundaries so units of work do not stay open across user pauses.',
    relatedGlossary: ['eng.glossary.atomic-write', 'eng.glossary.idempotency'],
    relatedPatterns: ['eng.pattern.atomic-canonical-write', 'eng.pattern.repository-durable-records'],
  },
  {
    id: 'eng.pattern.saga-process-manager',
    title: 'Saga / Process Manager',
    family: 'reliability',
    summary: 'Coordinate long-running multi-step workflows across independent services using explicit durable state and compensating actions on failure.',
    when: 'A workflow spans external APIs, human approvals, or multiple systems where a single ACID transaction is impossible.',
    whenNot: 'Local in-process operations that can complete in a single atomic write or transaction.',
    structure: 'Persist step state durably, advance one idempotent step at a time, and run explicit compensating actions if a downstream step fails.',
    consequences: 'Provides crash recovery and auditability for multi-step jobs; adds design complexity for compensation paths.',
    relatedGlossary: ['eng.glossary.idempotency', 'eng.glossary.state-machine'],
    relatedPatterns: ['eng.pattern.transactional-outbox', 'eng.pattern.explicit-state-machine'],
  },
  {
    id: 'eng.pattern.rate-limiter-token-bucket',
    title: 'Rate Limiter & Token Bucket',
    family: 'reliability',
    summary: 'Control request throughput using a bounded token bucket or sliding window to respect upstream quotas and prevent self-inflicted overload.',
    when: 'Calling third-party APIs, LLM providers, or shared scrapers with per-minute quotas or burst limits.',
    whenNot: 'Purely local, cheap in-memory operations with no shared quota or contention.',
    structure: 'Refill tokens at a fixed rate up to a burst cap; callers acquire a token before dispatching or back off cleanly when empty.',
    consequences: 'Prevents 429 storms and runaway costs; must be paired with bounded queues so waiting callers do not pile up indefinitely.',
    relatedGlossary: ['eng.glossary.backpressure', 'eng.glossary.observability'],
    relatedPatterns: ['eng.pattern.retry-jittered-backoff', 'eng.pattern.bounded-worker-pool'],
  },
  {
    id: 'eng.pattern.dead-letter-queue',
    title: 'Dead-Letter Queue (DLQ)',
    family: 'reliability',
    summary: 'Quarantine poison messages or repeatedly failing jobs into an inspectable side queue so healthy work continues unobstructed.',
    when: 'Background queues, webhooks, or ingestion pipelines encounter malformed payloads or permanent downstream rejections.',
    whenNot: 'Interactive user requests where an immediate typed error response is expected.',
    structure: 'After N bounded retries, move the failed payload with error context and attempt count to a durable DLQ for human/ops triage and replay.',
    consequences: 'Stops infinite retry loops from starving workers; requires monitoring and a replay mechanism so quarantined items are not forgotten.',
    relatedGlossary: ['eng.glossary.observability', 'eng.glossary.idempotency'],
    relatedPatterns: ['eng.pattern.retry-jittered-backoff', 'eng.pattern.idempotent-receiver'],
  },
  {
    id: 'eng.pattern.bff-typed-ipc-gateway',
    title: 'Backend for Frontend (BFF) / Typed IPC Gateway',
    family: 'api',
    summary: 'Expose a narrow, strongly typed gateway tailored to each client surface (desktop renderer, phone web client) rather than leaking internal services directly.',
    when: 'A renderer or mobile client needs curated views and safe actions without direct filesystem, credential, or unrestricted backend access.',
    whenNot: 'Internal library-to-library calls inside the same trusted process layer.',
    structure: 'Define explicit typed contracts and per-surface access policies at the preload/HTTP boundary; translate domain results into safe DTOs.',
    consequences: 'Enforces least-privilege separation and prevents over-fetching; requires keeping shared contracts in sync with handlers.',
    relatedGlossary: ['eng.glossary.least-privilege', 'eng.glossary.abstraction'],
    relatedPatterns: ['eng.pattern.facade', 'eng.pattern.least-privilege-boundary'],
  },
  {
    id: 'eng.pattern.golden-master-characterization',
    title: 'Golden Master / Characterization Testing',
    family: 'testing',
    summary: 'Capture deterministic snapshots of current observable behaviour before refactoring complex or legacy modules so unintended regressions surface immediately.',
    when: 'Refactoring parsers, formatters, layout engines, or legacy business logic that lacks fine-grained unit tests.',
    whenNot: 'Brand-new features where explicit behaviour-driven specifications are cleaner than brittle full-output snapshots.',
    structure: 'Feed representative inputs through the existing code, freeze verified outputs as fixtures, refactor safely, then replace coarse snapshots with targeted tests.',
    consequences: 'Provides a fast safety net for risky refactors; overly broad snapshots become noisy if timestamps or nondeterministic IDs are not normalised.',
    relatedGlossary: ['eng.glossary.regression-testing', 'eng.glossary.independent-verification'],
    relatedPatterns: ['eng.pattern.test-double-ladder', 'eng.pattern.strangler-fig'],
  },
];

function fileName(id: string): string {
  return `${id.replace(/^eng\.(pattern|antipattern)\./, '$1-')}.md`;
}

export function patternEntryMarkdown(pattern: EngineeringPattern): string {
  const relations = [
    ...pattern.relatedGlossary.map((id) => ({ type: 'requires' as const, id })),
    ...(pattern.relatedStandards ?? []).map((id) => ({ type: 'constrains' as const, id })),
    ...(pattern.relatedPatterns ?? []).map((id) => ({ type: 'related_to' as const, id })),
  ];
  const isAnti = pattern.kind === 'anti_pattern' || pattern.family === 'anti_pattern';
  const body = [
    `# ${pattern.title}`,
    '',
    pattern.summary,
    '',
    isAnti ? '## How to identify it' : '## When to use',
    '',
    pattern.when,
    '',
    isAnti ? '## When the diagnosis may be misleading' : '## When not to use',
    '',
    pattern.whenNot,
    '',
    isAnti ? '## Appropriate remediation' : '## Structure',
    '',
    pattern.structure,
    '',
    '## Consequences',
    '',
    pattern.consequences,
    '',
    ...(pattern.alternatives?.length ? ['## Alternatives', '', ...pattern.alternatives.map((a) => `- ${a}`), ''] : []),
    ...(pattern.references?.length ? ['## References', '', ...pattern.references.map((r) => `- ${r}`), ''] : []),
    ...(pattern.bccNote ? ['## ATF binding', '', pattern.bccNote, ''] : []),
    '## Authority',
    '',
    'Advisory. Patterns guide design; standards and procedures bind when marked mandatory.',
    '',
  ].join('\n');

  return joinFrontmatter(
    {
      id: pattern.id,
      title: pattern.title,
      type: 'pattern',
      package: PKG,
      version: '1.0.0',
      status: 'approved',
      scope: 'organization',
      domain: 'software-engineering',
      language: 'agnostic',
      authority: 'advisory',
      family: pattern.family,
      related: [...pattern.relatedGlossary, ...(pattern.relatedStandards ?? []), ...(pattern.relatedPatterns ?? [])],
      relations,
      provenance: [
        {
          kind: 'technical_reference',
          note: 'I47 Package 05 — Engineering Patterns for engineers and coding agents',
          verified: true,
        },
      ],
      sources: [],
    },
    body,
  );
}

export function engineeringPatternsFiles(): Array<{ relativePath: string; markdown: string }> {
  return ENGINEERING_PATTERNS.map((pattern) => ({
    relativePath: `entries/${fileName(pattern.id)}`,
    markdown: patternEntryMarkdown(pattern),
  }));
}

export function buildEngineeringPatternsManifest(): KnowledgePackageManifest {
  const files = engineeringPatternsFiles();
  const inventory: KnowledgePackageInventoryItem[] = ENGINEERING_PATTERNS.map((pattern, index) => ({
    id: pattern.id,
    relativePath: files[index]!.relativePath,
    knowledgeType: 'pattern',
    title: pattern.title,
    contentHash: sha256(files[index]!.markdown),
  }));

  return {
    schema: KNOWLEDGE_PACKAGE_SCHEMA,
    schemaVersion: KNOWLEDGE_PACKAGE_SCHEMA_VERSION,
    id: 'kpkg.engineering-patterns',
    slug: PKG,
    name: 'Engineering Patterns',
    description:
      'Reusable software engineering patterns for ATF work. Advisory authority; depends on the Software Engineering Glossary for shared terms.',
    version: '1.0.0',
    scope: 'global_shared',
    owner: 'MMG',
    authority: 'advisory',
    domains: ['software-engineering', 'patterns'],
    languages: ['agnostic'],
    dependencies: [
      {
        packageId: 'kpkg.software-engineering-glossary',
        versionRange: '>=1.0.0',
        reason: 'Shared SE terminology (Package 03).',
      },
    ],
    inventory,
    access: { installScope: 'organization' },
    updatePolicy: 'manual',
    validationStatus: 'valid',
    contentRoot: 'entries',
    contextSeedId: 'kpkg-engineering-patterns',
    changelog: ['1.0.0 — Initial patterns across architecture, reliability, testing, security, agentic, and UI (I47 Package 05).'],
    createdAt: NOW,
    updatedAt: NOW,
  };
}
