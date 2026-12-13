/**
 * Package 03 — Software Engineering Glossary for ATF Iteration 47.
 * Language-neutral primary glossary for capable engineers and AI coding agents.
 * Not a beginner tutorial. Prefer standard SE meanings; do not invent claims.
 */

import { joinFrontmatter } from '../../wiki/frontmatter.js';
import { sha256 } from '../../wiki/paths.js';
import type { KnowledgePackageInventoryItem, KnowledgePackageManifest } from '../types.js';
import { KNOWLEDGE_PACKAGE_SCHEMA, KNOWLEDGE_PACKAGE_SCHEMA_VERSION } from '../types.js';

const NOW = '2026-11-24T00:00:00.000Z';
const PKG = 'software-engineering-glossary';

export type SeGlossaryTerm = {
  id: string;
  term: string;
  category: string;
  aliases?: string[];
  acronym?: string;
  definition: string;
  purpose?: string;
  appropriate?: string;
  inappropriate?: string;
  misconceptions?: string;
  related?: string[];
  patterns?: string;
  example?: string;
  /** ATF mapping only when the product actually binds the concept (Work Engine / HITL / Context Seeds). */
  bccNote?: string;
};

export const SE_GLOSSARY_TERMS: SeGlossaryTerm[] = [
  // —— Category index ——
  {
    id: 'eng.glossary.index',
    term: 'Software engineering glossary — category index',
    category: 'index',
    definition:
      'Index of language-neutral software engineering terms for capable engineers and AI coding agents. Entries use ids eng.glossary.<slug>. Categories: Foundations, OO/FP, Architecture, Data, APIs, Concurrency, Testing, Reliability, Security, Maintenance, AI-assisted development.',
    purpose: 'Orient agents and humans to the package layout without substituting for individual entries.',
    related: [
      'eng.glossary.disambiguation',
      'eng.glossary.algorithms',
      'eng.glossary.composition',
      'eng.glossary.architectural-boundaries',
      'eng.glossary.transactions',
      'eng.glossary.api-contracts',
      'eng.glossary.processes',
      'eng.glossary.unit-testing',
      'eng.glossary.fault-tolerance',
      'eng.glossary.threat-modelling',
      'eng.glossary.refactoring',
      'eng.glossary.agent-orchestration',
    ],
  },
  {
    id: 'eng.glossary.disambiguation',
    term: 'Commonly conflated concepts',
    category: 'index',
    definition:
      'Reference for concept pairs that must not be treated as synonyms. Definitions vary by context; use the linked entries for established technical meanings. This package does not invent authoritative sources.',
    purpose: 'Prevent agents from collapsing distinct engineering concepts.',
    appropriate: 'When writing specs, reviews, or standards that name these ideas.',
    inappropriate: 'Using this list as a substitute for reading the individual entries.',
    misconceptions: 'Shared casual language does not make the pairs equivalent.',
    related: [
      'eng.glossary.asynchrony',
      'eng.glossary.parallelism',
      'eng.glossary.authentication',
      'eng.glossary.authorisation',
      'eng.glossary.idempotency',
      'eng.glossary.unit-testing',
      'eng.glossary.integration-testing',
      'eng.glossary.architectural-boundaries',
      'eng.glossary.observability',
      'eng.glossary.logging',
    ],
    example:
      'Do not conflate: concurrency/asynchrony vs parallelism; authentication vs authorisation; idempotency vs exactly-once execution; unit vs integration tests; architecture vs implementation detail; observability vs logging; standards vs design preferences.',
  },

  // —— Foundations ——
  {
    id: 'eng.glossary.algorithms',
    term: 'Algorithms',
    category: 'foundations',
    definition:
      'Finite, well-defined procedures that transform inputs into outputs under stated resource and correctness constraints.',
    purpose: 'Make behaviour predictable, analysable, and comparable across implementations.',
    appropriate: 'When correctness, complexity bounds, or reproducibility matter more than ad-hoc heuristics.',
    inappropriate: 'As a substitute for domain modelling, or when an existing library already implements a proven algorithm.',
    misconceptions: '“Algorithm” does not mean “AI model”; a sorting routine and a neural net are both algorithms, but engineering obligations differ.',
    related: ['eng.glossary.complexity', 'eng.glossary.data-structures', 'eng.glossary.invariants'],
    example: 'Binary search over a sorted array: O(log n) comparisons, requires the sorted invariant.',
  },
  {
    id: 'eng.glossary.data-structures',
    term: 'Data structures',
    category: 'foundations',
    definition:
      'Organised representations of data that enable specific access, update, and traversal operations with known cost profiles.',
    purpose: 'Match access patterns to representation so algorithms stay efficient and clear.',
    appropriate: 'Choosing structures from workload shape (lookup, ordered scan, graph walk, queueing).',
    inappropriate: 'Defaulting every collection to a mutable array or map without considering access cost or concurrency.',
    related: ['eng.glossary.algorithms', 'eng.glossary.immutability', 'eng.glossary.state'],
    example: 'An adjacency list for sparse graphs; a B-tree or LSM for disk-backed keyed stores.',
  },
  {
    id: 'eng.glossary.abstraction',
    term: 'Abstraction',
    category: 'foundations',
    definition:
      'Selective omission of detail so a client depends on a stable concept rather than on concrete representation or mechanism.',
    purpose: 'Localise change and communicate intent at the right level.',
    appropriate: 'When many clients share a concept and the hidden detail can change without breaking contracts.',
    inappropriate: 'Leaky abstractions that force clients to know the implementation, or towers of wrappers with no behavioural gain.',
    misconceptions: 'Abstraction is not “more interfaces”; it is a deliberate information boundary.',
    related: ['eng.glossary.encapsulation', 'eng.glossary.modularity', 'eng.glossary.interfaces'],
  },
  {
    id: 'eng.glossary.encapsulation',
    term: 'Encapsulation',
    category: 'foundations',
    definition:
      'Bundling state with the operations that maintain its invariants, and restricting external access to those operations.',
    purpose: 'Protect invariants and make illegal states hard to represent from outside.',
    appropriate: 'For mutable state with non-trivial consistency rules.',
    inappropriate: 'Blind getters/setters that expose every field without preserving invariants.',
    related: ['eng.glossary.abstraction', 'eng.glossary.invariants', 'eng.glossary.modularity'],
  },
  {
    id: 'eng.glossary.modularity',
    term: 'Modularity',
    category: 'foundations',
    definition:
      'Decomposition into cohesive units with explicit interfaces so parts can be understood, replaced, and tested independently.',
    purpose: 'Contain change and enable parallel work.',
    related: ['eng.glossary.cohesion', 'eng.glossary.coupling', 'eng.glossary.modules'],
    patterns: 'Package by feature or bounded context; keep module APIs smaller than internal graphs.',
  },
  {
    id: 'eng.glossary.coupling',
    term: 'Coupling',
    category: 'foundations',
    definition:
      'Degree to which one module depends on the knowledge or presence of another. Higher coupling raises the blast radius of change.',
    purpose: 'Measure and deliberately reduce unnecessary dependencies.',
    appropriate: 'Tight coupling inside a cohesive module; loose coupling across architectural boundaries.',
    inappropriate: 'Shared mutable globals, circular imports, and “convenience” imports across domains.',
    related: ['eng.glossary.cohesion', 'eng.glossary.modularity', 'eng.glossary.dependency-inversion'],
  },
  {
    id: 'eng.glossary.cohesion',
    term: 'Cohesion',
    category: 'foundations',
    definition:
      'Degree to which elements of a module belong together because they serve one purpose or maintain one set of invariants.',
    purpose: 'Keep related behaviour collocated so modules remain intelligible.',
    misconceptions: 'High cohesion is not “one giant file”; it is one reason to change.',
    related: ['eng.glossary.coupling', 'eng.glossary.modularity', 'eng.glossary.solid-principles'],
  },
  {
    id: 'eng.glossary.complexity',
    term: 'Complexity',
    category: 'foundations',
    definition:
      'Cost of understanding, changing, or correctly operating a system. Includes algorithmic resource cost and essential vs accidental design complexity.',
    purpose: 'Prefer designs that minimise accidental complexity while meeting real constraints.',
    appropriate: 'Track both asymptotic cost (time/space) and cognitive/operational load.',
    inappropriate: 'Optimising micro-performance while ignoring tangled control flow or unclear ownership.',
    related: ['eng.glossary.algorithms', 'eng.glossary.coupling', 'eng.glossary.technical-debt'],
  },
  {
    id: 'eng.glossary.state',
    term: 'State',
    category: 'foundations',
    definition:
      'Data that persists across operations and influences subsequent behaviour. Includes in-memory, durable, and distributed replicas.',
    purpose: 'Make ownership, lifetime, and consistency of state explicit.',
    appropriate: 'Minimise and localise mutable state; prefer derived views when possible.',
    inappropriate: 'Implicit shared state across threads or services without concurrency control.',
    related: ['eng.glossary.immutability', 'eng.glossary.side-effects', 'eng.glossary.consistency'],
  },
  {
    id: 'eng.glossary.invariants',
    term: 'Invariants',
    category: 'foundations',
    definition:
      'Properties that must hold at defined program points (often after construction and between public operations).',
    purpose: 'Anchor correctness arguments and guide encapsulation.',
    related: ['eng.glossary.preconditions', 'eng.glossary.postconditions', 'eng.glossary.encapsulation'],
    example: 'A binary search tree’s in-order traversal is sorted; a ledger’s sum of debits equals credits.',
  },
  {
    id: 'eng.glossary.preconditions',
    term: 'Preconditions',
    category: 'foundations',
    definition:
      'Conditions the caller must satisfy before an operation is entitled to succeed or to preserve postconditions.',
    purpose: 'Allocate responsibility between caller and callee.',
    appropriate: 'Document and enforce at API boundaries; fail fast when violated.',
    related: ['eng.glossary.postconditions', 'eng.glossary.invariants', 'eng.glossary.api-contracts'],
  },
  {
    id: 'eng.glossary.postconditions',
    term: 'Postconditions',
    category: 'foundations',
    definition:
      'Guarantees an operation makes about state and return values when it completes successfully under its preconditions.',
    purpose: 'Specify observable outcomes without prescribing internal steps.',
    related: ['eng.glossary.preconditions', 'eng.glossary.invariants', 'eng.glossary.api-contracts'],
  },
  {
    id: 'eng.glossary.side-effects',
    term: 'Side effects',
    category: 'foundations',
    definition:
      'Observable interactions beyond returning a value: mutating state, I/O, scheduling, or signalling other components.',
    purpose: 'Isolate and name effects so purity, testing, and reasoning stay tractable.',
    appropriate: 'Push effects to edges; keep core logic free of hidden I/O where feasible.',
    inappropriate: 'Hidden network or disk writes inside supposedly pure helpers.',
    related: ['eng.glossary.pure-functions', 'eng.glossary.referential-transparency', 'eng.glossary.immutability'],
  },
  {
    id: 'eng.glossary.immutability',
    term: 'Immutability',
    category: 'foundations',
    definition:
      'Values that cannot change after creation. Updates produce new values (or structurally shared copies) rather than in-place mutation.',
    purpose: 'Simplify reasoning, sharing, and concurrent reads.',
    appropriate: 'Shared configuration, event payloads, value objects, and caches of derived facts.',
    inappropriate: 'Blindly copying huge mutable graphs when a controlled mutable region is clearer and faster.',
    related: ['eng.glossary.state', 'eng.glossary.referential-transparency', 'eng.glossary.pure-functions'],
  },
  {
    id: 'eng.glossary.referential-transparency',
    term: 'Referential transparency',
    category: 'foundations',
    definition:
      'An expression can be replaced by its value without changing program behaviour. Implies determinism and absence of relevant side effects.',
    purpose: 'Enable equational reasoning, caching, and safe parallel evaluation.',
    related: ['eng.glossary.pure-functions', 'eng.glossary.side-effects', 'eng.glossary.immutability'],
    misconceptions: 'Logging or reading the clock usually breaks referential transparency even if the “business” return value looks pure.',
  },

  // —— OO / FP ——
  {
    id: 'eng.glossary.composition',
    term: 'Composition',
    category: 'oo-fp',
    definition:
      'Building behaviour by combining smaller units (objects, functions, or modules) rather than by extending a deep hierarchy.',
    purpose: 'Favour flexible assembly over brittle inheritance trees.',
    appropriate: 'Default design choice for reuse and variation.',
    inappropriate: 'Forced inheritance solely to share a few utilities.',
    related: ['eng.glossary.inheritance', 'eng.glossary.higher-order-functions', 'eng.glossary.modularity'],
    patterns: 'Decorator, strategy via injection, pipeline of pure functions.',
  },
  {
    id: 'eng.glossary.inheritance',
    term: 'Inheritance',
    category: 'oo-fp',
    definition:
      'Type and/or implementation reuse where a subtype acquires interface and/or behaviour from a parent type.',
    purpose: 'Express true “is-a” specialisation with substitutability.',
    appropriate: 'When Liskov substitution holds and the hierarchy is shallow and stable.',
    inappropriate: 'Code reuse without behavioural substitutability; deep fragile base classes.',
    misconceptions: 'Inheritance is not the primary reuse tool; composition usually is.',
    related: ['eng.glossary.polymorphism', 'eng.glossary.composition', 'eng.glossary.solid-principles'],
  },
  {
    id: 'eng.glossary.polymorphism',
    term: 'Polymorphism',
    category: 'oo-fp',
    definition:
      'Same client code operating on values of different concrete types via a shared interface, subtype relation, or parametric type.',
    purpose: 'Open systems to new variants without rewriting callers.',
    related: ['eng.glossary.interfaces', 'eng.glossary.inheritance', 'eng.glossary.dependency-inversion'],
  },
  {
    id: 'eng.glossary.interfaces',
    term: 'Interfaces',
    category: 'oo-fp',
    definition:
      'Contracts describing operations (and sometimes properties) a type must provide, independent of a single concrete implementation.',
    purpose: 'Decouple clients from implementations and enable testing with substitutes.',
    appropriate: 'At module and architectural boundaries; keep them role-focused.',
    inappropriate: 'One mega-interface for every method a class happens to have.',
    related: ['eng.glossary.polymorphism', 'eng.glossary.dependency-inversion', 'eng.glossary.api-contracts'],
  },
  {
    id: 'eng.glossary.higher-order-functions',
    term: 'Higher-order functions',
    category: 'oo-fp',
    aliases: ['HOF'],
    definition:
      'Functions that take functions as arguments or return functions as results.',
    purpose: 'Abstract control flow and policy (map, filter, retry, middleware) without duplication.',
    related: ['eng.glossary.pure-functions', 'eng.glossary.closures', 'eng.glossary.composition'],
    example: 'A `withRetry(fn, policy)` wrapper; `array.map(transform)`.',
  },
  {
    id: 'eng.glossary.pure-functions',
    term: 'Pure functions',
    category: 'oo-fp',
    definition:
      'Functions whose output depends only on inputs and that perform no observable side effects.',
    purpose: 'Maximise testability and referential transparency in the core of a system.',
    appropriate: 'Domain calculations, transforms, validators, pure reducers.',
    inappropriate: 'Pretending I/O-bound handlers are pure.',
    related: ['eng.glossary.referential-transparency', 'eng.glossary.side-effects', 'eng.glossary.immutability'],
  },
  {
    id: 'eng.glossary.closures',
    term: 'Closures',
    category: 'oo-fp',
    definition:
      'Functions that capture bindings from their defining environment and may use them later when invoked.',
    purpose: 'Carry context without exposing mutable globals; enable partial application and callbacks.',
    misconceptions: 'Closures capturing mutable variables can create subtle races or stale captures.',
    related: ['eng.glossary.higher-order-functions', 'eng.glossary.state'],
  },
  {
    id: 'eng.glossary.dependency-inversion',
    term: 'Dependency inversion',
    category: 'oo-fp',
    acronym: 'DIP',
    definition:
      'High-level policy depends on abstractions; low-level details depend on the same abstractions—not on the high-level module itself.',
    purpose: 'Keep domain logic free of infrastructure types.',
    related: ['eng.glossary.dependency-injection', 'eng.glossary.interfaces', 'eng.glossary.ports-and-adapters'],
    patterns: 'Hexagonal / ports-and-adapters; repository interfaces owned by the domain.',
  },
  {
    id: 'eng.glossary.dependency-injection',
    term: 'Dependency injection',
    category: 'oo-fp',
    acronym: 'DI',
    definition:
      'Supplying a component’s dependencies from the outside (constructor, parameter, or container) rather than constructing them internally.',
    purpose: 'Make dependencies explicit and replaceable in tests and alternate deployments.',
    appropriate: 'At composition roots and service wiring.',
    inappropriate: 'Service-locator sprawl that hides the real dependency graph.',
    related: ['eng.glossary.dependency-inversion', 'eng.glossary.test-doubles'],
  },
  {
    id: 'eng.glossary.solid-principles',
    term: 'SOLID principles',
    category: 'oo-fp',
    acronym: 'SOLID',
    aliases: ['SOLID'],
    definition:
      'Five OO design heuristics: Single Responsibility, Open–Closed, Liskov Substitution, Interface Segregation, Dependency Inversion. Advisory guides, not laws.',
    purpose: 'Reduce fragility and improve substitutability in object-oriented designs.',
    appropriate: 'As a review vocabulary when change cost is high.',
    inappropriate: 'Cargo-cult interfaces and class explosions “for SOLID”.',
    misconceptions: 'SOLID does not require every function to live in its own class.',
    related: [
      'eng.glossary.dependency-inversion',
      'eng.glossary.interfaces',
      'eng.glossary.cohesion',
      'eng.glossary.inheritance',
    ],
  },

  // —— Architecture ——
  {
    id: 'eng.glossary.architectural-boundaries',
    term: 'Architectural boundaries',
    category: 'architecture',
    definition:
      'Deliberate cuts where dependency direction, ownership, and allowed communication are constrained—often enforced by packaging, CI, or runtime gates.',
    purpose: 'Preserve replaceability and prevent domain leakage.',
    appropriate: 'Between UI, domain, and infrastructure; between bounded contexts; at process edges.',
    related: ['eng.glossary.modules', 'eng.glossary.layers', 'eng.glossary.ports-and-adapters', 'eng.glossary.coupling'],
  },
  {
    id: 'eng.glossary.modules',
    term: 'Modules',
    category: 'architecture',
    definition:
      'Named units of deployment or compilation with an explicit public surface and a private interior.',
    purpose: 'Scale understanding and ownership beyond individual files.',
    related: ['eng.glossary.modularity', 'eng.glossary.service-boundaries', 'eng.glossary.cohesion'],
  },
  {
    id: 'eng.glossary.layers',
    term: 'Layers',
    category: 'architecture',
    definition:
      'Horizontal stratification (e.g. presentation → application → domain → infrastructure) with dependencies typically pointing inward or downward.',
    purpose: 'Separate concerns by technical role.',
    appropriate: 'When technical roles are stable and domain logic must stay insulated from frameworks.',
    inappropriate: 'Anemic “layer cake” where every change touches all layers with no domain payoff.',
    related: ['eng.glossary.architectural-boundaries', 'eng.glossary.ports-and-adapters'],
  },
  {
    id: 'eng.glossary.ports-and-adapters',
    term: 'Ports and adapters',
    category: 'architecture',
    aliases: ['Hexagonal architecture', 'Hexagonal'],
    definition:
      'Architecture style where the application core exposes ports (interfaces); adapters implement those ports for UI, DB, messaging, and other technologies.',
    purpose: 'Keep the domain independent of delivery and persistence mechanisms.',
    related: ['eng.glossary.dependency-inversion', 'eng.glossary.architectural-boundaries', 'eng.glossary.domain-driven-design'],
    patterns: 'Driving adapters call inward; driven adapters are called outward via ports.',
  },
  {
    id: 'eng.glossary.domain-driven-design',
    term: 'Domain-driven design',
    category: 'architecture',
    acronym: 'DDD',
    aliases: ['DDD'],
    definition:
      'Modelling approach that aligns software structure with a rigorously refined domain model and ubiquitous language, organised via bounded contexts.',
    purpose: 'Make complex business rules explicit and evolvable.',
    appropriate: 'Complex domains with evolving rules and multiple stakeholder languages.',
    inappropriate: 'CRUD apps with little domain behaviour—ceremony without model payoff.',
    related: ['eng.glossary.bounded-contexts', 'eng.glossary.ports-and-adapters'],
  },
  {
    id: 'eng.glossary.bounded-contexts',
    term: 'Bounded contexts',
    category: 'architecture',
    definition:
      'Explicit linguistic and model boundaries inside which a term has one meaning and a model is consistent; integration across contexts is deliberate.',
    purpose: 'Prevent “one true model” collisions in large systems.',
    related: ['eng.glossary.domain-driven-design', 'eng.glossary.service-boundaries'],
    example: '“Customer” in billing vs support may be different models with an anti-corruption layer between them.',
  },
  {
    id: 'eng.glossary.service-boundaries',
    term: 'Service boundaries',
    category: 'architecture',
    definition:
      'Cuts that define ownership of data and behaviour for a deployable or logical service, including which APIs and events cross the cut.',
    purpose: 'Align autonomy, failure isolation, and team ownership.',
    related: ['eng.glossary.microservices', 'eng.glossary.monoliths', 'eng.glossary.bounded-contexts'],
  },
  {
    id: 'eng.glossary.monoliths',
    term: 'Monoliths',
    category: 'architecture',
    definition:
      'A system deployed as a single unit (or few units) that may still be modular internally. Not synonymous with “unstructured”.',
    purpose: 'Simplify transactions, tracing, and operations when scale-out of many services is unnecessary.',
    appropriate: 'Early products, strong modularity needs without independent deploy pressure.',
    inappropriate: 'Assuming a monolith forbids modular boundaries—or that splitting always improves delivery.',
    related: ['eng.glossary.microservices', 'eng.glossary.modules', 'eng.glossary.modularity'],
  },
  {
    id: 'eng.glossary.microservices',
    term: 'Microservices',
    category: 'architecture',
    definition:
      'Architecture of independently deployable services with separate data ownership, communicating over the network via APIs or events.',
    purpose: 'Independent scale, deploy, and failure isolation at the cost of distributed-systems complexity.',
    appropriate: 'When team autonomy and independent release trains outweigh operational overhead.',
    inappropriate: 'As a default for small teams or unclear boundaries (distributed monolith).',
    related: ['eng.glossary.service-boundaries', 'eng.glossary.monoliths', 'eng.glossary.event-driven-architecture'],
  },
  {
    id: 'eng.glossary.event-driven-architecture',
    term: 'Event-driven architecture',
    category: 'architecture',
    acronym: 'EDA',
    aliases: ['EDA'],
    definition:
      'Style where components react to events (facts that something happened) rather than only to synchronous request/response calls.',
    purpose: 'Decouple producers from consumers in time and topology.',
    appropriate: 'Integration, notifications, and workflows that tolerate eventual consistency.',
    inappropriate: 'Replacing all queries with event soup; expecting events alone to provide strong consistency.',
    related: ['eng.glossary.cqrs', 'eng.glossary.event-sourcing', 'eng.glossary.idempotency'],
  },
  {
    id: 'eng.glossary.cqrs',
    term: 'CQRS',
    category: 'architecture',
    acronym: 'CQRS',
    aliases: ['Command Query Responsibility Segregation'],
    definition:
      'Segregation of command (write) models from query (read) models, often with different schemas and consistency expectations.',
    purpose: 'Scale and shape reads independently of transactional writes.',
    appropriate: 'When read and write patterns diverge sharply.',
    inappropriate: 'As ceremony for simple CRUD with one model that already fits.',
    related: ['eng.glossary.event-sourcing', 'eng.glossary.event-driven-architecture', 'eng.glossary.consistency'],
  },
  {
    id: 'eng.glossary.event-sourcing',
    term: 'Event sourcing',
    category: 'architecture',
    definition:
      'Persisting state as a sequence of immutable domain events; current state is a projection/fold over that history.',
    purpose: 'Auditability, temporal queries, and rebuildable read models.',
    appropriate: 'Domains where history is the product (ledgers, workflows with strong audit).',
    inappropriate: 'Everywhere by default; snapshotting, versioning, and PII retention become hard.',
    misconceptions: 'Event sourcing is not required for event-driven integration.',
    related: ['eng.glossary.cqrs', 'eng.glossary.event-driven-architecture', 'eng.glossary.data-provenance'],
  },

  // —— Data ——
  {
    id: 'eng.glossary.transactions',
    term: 'Transactions',
    category: 'data',
    definition:
      'Units of work that group reads/writes so they succeed or fail together under a concurrency and durability policy.',
    purpose: 'Preserve consistency across multiple operations.',
    related: ['eng.glossary.acid', 'eng.glossary.isolation-levels', 'eng.glossary.idempotency'],
  },
  {
    id: 'eng.glossary.acid',
    term: 'ACID',
    category: 'data',
    acronym: 'ACID',
    definition:
      'Transactional properties: Atomicity, Consistency (integrity rules), Isolation, Durability. Exact guarantees depend on the engine and isolation level.',
    purpose: 'Name the classic relational transaction contract.',
    misconceptions: '“Consistency” in ACID is integrity-constraint consistency, not CAP “consistency”.',
    related: ['eng.glossary.transactions', 'eng.glossary.isolation-levels', 'eng.glossary.consistency'],
  },
  {
    id: 'eng.glossary.isolation-levels',
    term: 'Isolation levels',
    category: 'data',
    definition:
      'Policies controlling which concurrent effects a transaction may observe (e.g. read uncommitted, read committed, repeatable read, serializable), trading anomalies for throughput.',
    purpose: 'Choose anomaly tolerance explicitly rather than accidentally.',
    related: ['eng.glossary.transactions', 'eng.glossary.acid', 'eng.glossary.optimistic-concurrency'],
    example: 'Read committed allows non-repeatable reads; serializable aims to prevent them at higher cost.',
  },
  {
    id: 'eng.glossary.schema-migration',
    term: 'Schema migration',
    category: 'data',
    definition:
      'Versioned, repeatable changes to stored data shape (and often data itself) applied in a controlled order across environments.',
    purpose: 'Evolve durable models without irreversible downtime or silent corruption.',
    appropriate: 'Expand/contract migrations; backward-compatible steps for online systems.',
    inappropriate: 'Rewrite-in-place of production schemas without rollback or dual-write plans.',
    related: ['eng.glossary.backward-compatibility', 'eng.glossary.migration-strategy', 'eng.glossary.rollback'],
  },
  {
    id: 'eng.glossary.referential-integrity',
    term: 'Referential integrity',
    category: 'data',
    definition:
      'Guarantee that references (foreign keys, pointers) point to existing entities, or are explicitly null/tombstoned per rules.',
    purpose: 'Prevent dangling relationships in structured stores.',
    related: ['eng.glossary.acid', 'eng.glossary.schema-migration'],
  },
  {
    id: 'eng.glossary.indexing',
    term: 'Indexing',
    category: 'data',
    definition:
      'Auxiliary structures that accelerate lookup and ordering at the cost of storage and write amplification.',
    purpose: 'Match query predicates and sort orders to physical access paths.',
    appropriate: 'Selective indexes on hot access paths; measure before adding.',
    inappropriate: 'Indexing every column “just in case”.',
    related: ['eng.glossary.data-structures', 'eng.glossary.caching'],
  },
  {
    id: 'eng.glossary.caching',
    term: 'Caching',
    category: 'data',
    definition:
      'Storing computed or fetched results closer to the consumer to reduce latency or load, accepting a freshness policy.',
    purpose: 'Trade staleness and invalidation complexity for performance.',
    appropriate: 'Read-heavy, slowly changing, or expensive-to-recompute data with clear TTLs or invalidation.',
    inappropriate: 'Caching authoritative writes without a coherence strategy.',
    related: ['eng.glossary.consistency', 'eng.glossary.idempotency'],
  },
  {
    id: 'eng.glossary.consistency',
    term: 'Consistency',
    category: 'data',
    definition:
      'Agreement among replicas or between reads and prior writes under a stated model (strong, causal, eventual, etc.). Distinct from ACID integrity “consistency”.',
    purpose: 'Make freshness and ordering guarantees explicit in distributed data.',
    misconceptions: 'Eventual consistency is not “no consistency”; it is a defined convergence property.',
    related: ['eng.glossary.acid', 'eng.glossary.caching', 'eng.glossary.optimistic-concurrency'],
  },
  {
    id: 'eng.glossary.optimistic-concurrency',
    term: 'Optimistic concurrency',
    category: 'data',
    definition:
      'Concurrency control that allows concurrent edits and detects conflicts at commit time (versions, ETags, compare-and-swap) rather than locking for the whole edit.',
    purpose: 'High throughput when conflicts are rare.',
    appropriate: 'Collaborative documents, HTTP resources with ETags, aggregate version fields.',
    inappropriate: 'Hot rows with frequent conflicts—pessimistic locking or serialisation may win.',
    related: ['eng.glossary.isolation-levels', 'eng.glossary.idempotency', 'eng.glossary.transactions'],
  },
  {
    id: 'eng.glossary.idempotency',
    term: 'Idempotency',
    category: 'data',
    definition:
      'Performing an operation multiple times yields the same durable effect as performing it once (under a defined key or request identity).',
    purpose: 'Make retries and at-least-once delivery safe.',
    appropriate: 'Payment captures, provisioning, message consumers, HTTP PUT/DELETE semantics where specified.',
    misconceptions:
      'Idempotency is not exactly-once execution. At-least-once delivery plus idempotent handlers approximates once-effect; true exactly-once across distributed systems is a stronger, often unavailable guarantee.',
    related: ['eng.glossary.retries', 'eng.glossary.event-driven-architecture', 'eng.glossary.transactions'],
    example: 'Idempotency-Key on a charge API; consumer dedupe table keyed by event id.',
  },
  {
    id: 'eng.glossary.data-provenance',
    term: 'Data provenance',
    category: 'data',
    definition:
      'Recorded origin and transformation history of data—where it came from, who/what altered it, and under which process.',
    purpose: 'Support audit, debugging, compliance, and trust in derived artefacts.',
    related: ['eng.glossary.event-sourcing', 'eng.glossary.logging', 'eng.glossary.provenance'],
  },

  // —— APIs ——
  {
    id: 'eng.glossary.api-contracts',
    term: 'API contracts',
    category: 'apis',
    definition:
      'Agreed syntax and semantics of an interface: types, errors, auth, idempotency, and compatibility rules. May be formal (OpenAPI, protobuf) or documented conventions.',
    purpose: 'Enable independent evolution of client and server.',
    related: ['eng.glossary.backward-compatibility', 'eng.glossary.semantic-versioning', 'eng.glossary.preconditions'],
  },
  {
    id: 'eng.glossary.backward-compatibility',
    term: 'Backward compatibility',
    category: 'apis',
    definition:
      'Newer providers remain usable by older clients (or vice versa, forward compatibility) without forced simultaneous upgrades.',
    purpose: 'Decouple release schedules across boundaries.',
    appropriate: 'Additive fields, optional parameters, tolerant readers.',
    inappropriate: 'Renaming/removing fields in a minor release without a deprecation window.',
    related: ['eng.glossary.semantic-versioning', 'eng.glossary.api-evolution', 'eng.glossary.deprecation'],
  },
  {
    id: 'eng.glossary.semantic-versioning',
    term: 'Semantic versioning',
    category: 'apis',
    acronym: 'SemVer',
    aliases: ['SemVer'],
    definition:
      'Versioning scheme MAJOR.MINOR.PATCH where MAJOR signals breaking changes, MINOR compatible feature additions, PATCH compatible fixes—for APIs that commit to that contract.',
    purpose: 'Communicate compatibility expectations to consumers.',
    misconceptions: 'SemVer only works if the project actually enforces the compatibility promise.',
    related: ['eng.glossary.backward-compatibility', 'eng.glossary.api-evolution', 'eng.glossary.deprecation'],
  },
  {
    id: 'eng.glossary.authentication',
    term: 'Authentication',
    category: 'apis',
    aliases: ['AuthN'],
    definition:
      'Verifying an identity claim (who or what is calling)—credentials, tokens, certificates, or federated assertions.',
    purpose: 'Establish a principal before authorisation decisions.',
    related: ['eng.glossary.authorisation', 'eng.glossary.secret-management', 'eng.glossary.least-privilege'],
  },
  {
    id: 'eng.glossary.authorisation',
    term: 'Authorisation',
    category: 'apis',
    aliases: ['Authorization', 'AuthZ'],
    definition:
      'Deciding whether an authenticated (or anonymous) principal may perform an action on a resource under policy.',
    purpose: 'Enforce least privilege at API and domain boundaries.',
    misconceptions: 'Authentication alone is not authorisation.',
    related: ['eng.glossary.authentication', 'eng.glossary.least-privilege', 'eng.glossary.security-boundaries'],
  },
  {
    id: 'eng.glossary.pagination',
    term: 'Pagination',
    category: 'apis',
    definition:
      'Returning large collections in pages or cursors so clients can traverse results without unbounded payloads.',
    purpose: 'Bound latency, memory, and abuse surface.',
    appropriate: 'Cursor/keyset pagination for stable large sets; offset only when datasets are small/stable.',
    related: ['eng.glossary.rate-limiting', 'eng.glossary.api-contracts'],
  },
  {
    id: 'eng.glossary.rate-limiting',
    term: 'Rate limiting',
    category: 'apis',
    definition:
      'Restricting how often a client may call an API (by IP, key, tenant, or user) to protect capacity and fairness.',
    purpose: 'Preserve availability under burst or abuse.',
    related: ['eng.glossary.backpressure', 'eng.glossary.retries', 'eng.glossary.bulkheads'],
  },
  {
    id: 'eng.glossary.retries',
    term: 'Retries',
    category: 'apis',
    definition:
      'Re-attempting a failed operation under a policy (budget, backoff, jitter, idempotency requirements).',
    purpose: 'Survive transient faults without amplifying outages.',
    appropriate: 'Idempotent or safely replayable calls with exponential backoff and caps.',
    inappropriate: 'Blind retries on non-idempotent POSTs; retry storms without jitter.',
    related: ['eng.glossary.idempotency', 'eng.glossary.timeouts', 'eng.glossary.circuit-breakers'],
  },
  {
    id: 'eng.glossary.timeouts',
    term: 'Timeouts',
    category: 'apis',
    definition:
      'Upper bounds on waiting for a response or lock, after which the caller abandons or fails the attempt.',
    purpose: 'Bound tail latency and free resources under dependency failure.',
    related: ['eng.glossary.retries', 'eng.glossary.cancellation', 'eng.glossary.circuit-breakers'],
  },
  {
    id: 'eng.glossary.distributed-tracing',
    term: 'Distributed tracing',
    category: 'apis',
    definition:
      'Propagating correlation identifiers across process boundaries so a request’s path can be reconstructed as a trace of spans.',
    purpose: 'Diagnose latency and failures in multi-service calls.',
    related: ['eng.glossary.tracing', 'eng.glossary.observability', 'eng.glossary.logging'],
  },

  // —— Concurrency ——
  {
    id: 'eng.glossary.processes',
    term: 'Processes',
    category: 'concurrency',
    definition:
      'Isolated execution environments with separate address spaces (OS processes), communicating via IPC, files, or network.',
    purpose: 'Fault and memory isolation at coarser grain than threads.',
    related: ['eng.glossary.threads', 'eng.glossary.actor-systems'],
  },
  {
    id: 'eng.glossary.threads',
    term: 'Threads',
    category: 'concurrency',
    definition:
      'Concurrent execution contexts sharing a process address space, requiring synchronisation for shared mutable state.',
    purpose: 'Overlap computation and I/O within one process.',
    related: ['eng.glossary.tasks', 'eng.glossary.locks', 'eng.glossary.race-conditions'],
  },
  {
    id: 'eng.glossary.tasks',
    term: 'Tasks',
    category: 'concurrency',
    definition:
      'Units of asynchronous or parallel work scheduled by a runtime (thread-pool jobs, promises/futures, green threads)—lighter-weight than OS processes.',
    purpose: 'Express concurrent work without managing OS threads directly.',
    related: ['eng.glossary.asynchrony', 'eng.glossary.threads', 'eng.glossary.cancellation'],
  },
  {
    id: 'eng.glossary.asynchrony',
    term: 'Asynchrony',
    category: 'concurrency',
    definition:
      'Initiating work that completes later, freeing the caller to proceed; completion is observed via callbacks, promises, polls, or events.',
    purpose: 'Hide latency of I/O without blocking every caller thread.',
    misconceptions:
      'Asynchrony is not the same as parallelism. Concurrent interleaving can occur on one core; parallelism means simultaneous execution on multiple cores/processors.',
    related: ['eng.glossary.parallelism', 'eng.glossary.tasks', 'eng.glossary.cancellation', 'eng.glossary.backpressure'],
  },
  {
    id: 'eng.glossary.parallelism',
    term: 'Parallelism',
    category: 'concurrency',
    definition:
      'Simultaneous execution of multiple computations on distinct hardware resources (cores, processors, machines).',
    purpose: 'Reduce wall-clock time for CPU-bound or partitionable work.',
    misconceptions:
      'Do not conflate with concurrency or asynchrony. A system can be concurrent without parallel hardware utilisation, and parallel without an async API.',
    related: ['eng.glossary.asynchrony', 'eng.glossary.tasks', 'eng.glossary.processes'],
  },
  {
    id: 'eng.glossary.race-conditions',
    term: 'Race conditions',
    category: 'concurrency',
    definition:
      'Bugs where outcome depends on uncontrolled interleaving of concurrent operations on shared state.',
    purpose: 'Recognise when synchronisation or immutability is required.',
    related: ['eng.glossary.locks', 'eng.glossary.immutability', 'eng.glossary.deadlocks'],
    example: 'Check-then-act on a shared flag without atomicity.',
  },
  {
    id: 'eng.glossary.deadlocks',
    term: 'Deadlocks',
    category: 'concurrency',
    definition:
      'Permanent wait cycles where each party holds a resource another needs. Classic conditions: mutual exclusion, hold-and-wait, no preemption, circular wait.',
    purpose: 'Design lock ordering, timeouts, or lock-free approaches to avoid stuck systems.',
    related: ['eng.glossary.locks', 'eng.glossary.timeouts', 'eng.glossary.race-conditions'],
  },
  {
    id: 'eng.glossary.locks',
    term: 'Locks',
    category: 'concurrency',
    definition:
      'Mutual-exclusion mechanisms that serialise access to critical sections (mutexes, read/write locks, distributed locks with weaker guarantees).',
    purpose: 'Protect shared mutable state.',
    appropriate: 'Short critical sections with clear ordering.',
    inappropriate: 'Long I/O under locks; poorly scoped distributed locks treated as perfect mutexes.',
    related: ['eng.glossary.deadlocks', 'eng.glossary.optimistic-concurrency'],
  },
  {
    id: 'eng.glossary.actor-systems',
    term: 'Actor systems',
    category: 'concurrency',
    definition:
      'Concurrency model where actors encapsulate state, process messages sequentially per actor, and communicate only by asynchronous messaging.',
    purpose: 'Avoid shared-memory races by construction at the actor boundary.',
    related: ['eng.glossary.processes', 'eng.glossary.event-driven-architecture', 'eng.glossary.backpressure'],
  },
  {
    id: 'eng.glossary.cancellation',
    term: 'Cancellation',
    category: 'concurrency',
    definition:
      'Cooperative or preemptive stopping of in-flight work when a deadline, user action, or failure makes continuation useless.',
    purpose: 'Free resources and bound wasted work.',
    appropriate: 'Propagate cancellation tokens/contexts through async graphs.',
    inappropriate: 'Abandoning work without releasing locks or cleaning partial side effects.',
    related: ['eng.glossary.timeouts', 'eng.glossary.tasks', 'eng.glossary.asynchrony'],
  },
  {
    id: 'eng.glossary.backpressure',
    term: 'Backpressure',
    category: 'concurrency',
    definition:
      'Feedback from a slower consumer that limits or slows producers so queues do not grow without bound.',
    purpose: 'Preserve stability under load.',
    related: ['eng.glossary.producer-consumer-systems', 'eng.glossary.rate-limiting', 'eng.glossary.bulkheads'],
    patterns: 'Bounded queues, reactive streams request(n), HTTP 429 / load shedding.',
  },
  {
    id: 'eng.glossary.producer-consumer-systems',
    term: 'Producer-consumer systems',
    category: 'concurrency',
    definition:
      'Pipelines where producers enqueue work and consumers process it, often via queues or topics, decoupling rates and lifetimes.',
    purpose: 'Smooth bursts and isolate failure domains.',
    related: ['eng.glossary.backpressure', 'eng.glossary.idempotency', 'eng.glossary.event-driven-architecture'],
  },

  // —— Testing ——
  {
    id: 'eng.glossary.unit-testing',
    term: 'Unit testing',
    category: 'testing',
    definition:
      'Tests that verify a small unit (function, class, module) in isolation from slow or non-deterministic externals.',
    purpose: 'Fast feedback on local logic and regressions.',
    appropriate: 'Pure logic, reducers, parsers, policy decisions.',
    inappropriate: 'As the only tests for wiring, migrations, or real integrations.',
    related: ['eng.glossary.test-doubles', 'eng.glossary.integration-testing', 'eng.glossary.pure-functions'],
  },
  {
    id: 'eng.glossary.integration-testing',
    term: 'Integration testing',
    category: 'testing',
    definition:
      'Tests that verify multiple real components together (e.g. app + database, or adjacent modules) without necessarily exercising the full production stack.',
    purpose: 'Catch contract and wiring failures unit tests miss.',
    related: ['eng.glossary.contract-testing', 'eng.glossary.end-to-end-testing', 'eng.glossary.unit-testing'],
  },
  {
    id: 'eng.glossary.contract-testing',
    term: 'Contract testing',
    category: 'testing',
    definition:
      'Tests that assert a provider and consumer agree on an interface (schemas, payloads, status codes) without always running a full end-to-end environment.',
    purpose: 'Safe independent deploy of services that share APIs.',
    related: ['eng.glossary.api-contracts', 'eng.glossary.integration-testing', 'eng.glossary.backward-compatibility'],
  },
  {
    id: 'eng.glossary.end-to-end-testing',
    term: 'End-to-end testing',
    category: 'testing',
    aliases: ['E2E testing'],
    definition:
      'Tests that exercise a system through its external interfaces (UI, public API) approximating real user or client journeys.',
    purpose: 'Validate critical paths in a production-like composition.',
    appropriate: 'Few high-value journeys; keep them stable and owned.',
    inappropriate: 'Exhaustive coverage via E2E alone—slow and brittle.',
    related: ['eng.glossary.integration-testing', 'eng.glossary.regression-testing'],
  },
  {
    id: 'eng.glossary.regression-testing',
    term: 'Regression testing',
    category: 'testing',
    definition:
      'Re-running checks to ensure previously working behaviour still holds after change.',
    purpose: 'Protect against unintended breakage.',
    related: ['eng.glossary.characterisation-testing', 'eng.glossary.test-coverage'],
  },
  {
    id: 'eng.glossary.test-doubles',
    term: 'Test doubles',
    category: 'testing',
    definition:
      'Umbrella for substitutes used in tests in place of real dependencies: mocks, fakes, stubs, spies, and dummies.',
    purpose: 'Isolate the subject under test and control collaborator behaviour.',
    related: ['eng.glossary.mocks', 'eng.glossary.fakes', 'eng.glossary.stubs'],
  },
  {
    id: 'eng.glossary.mocks',
    term: 'Mocks',
    category: 'testing',
    definition:
      'Test doubles that verify interactions (which calls, with what arguments) in addition to optionally returning values.',
    purpose: 'Assert collaboration protocols when outcomes alone are insufficient.',
    inappropriate: 'Over-mocking until tests mirror implementation and resist refactoring.',
    related: ['eng.glossary.stubs', 'eng.glossary.fakes', 'eng.glossary.test-doubles'],
  },
  {
    id: 'eng.glossary.fakes',
    term: 'Fakes',
    category: 'testing',
    definition:
      'Working lightweight implementations of a dependency (e.g. in-memory repository) suitable for tests.',
    purpose: 'Exercise realistic behaviour without production infrastructure.',
    related: ['eng.glossary.stubs', 'eng.glossary.mocks', 'eng.glossary.test-doubles'],
  },
  {
    id: 'eng.glossary.stubs',
    term: 'Stubs',
    category: 'testing',
    definition:
      'Test doubles that provide canned responses without asserting how they were called.',
    purpose: 'Supply inputs needed to reach the code path under test.',
    related: ['eng.glossary.mocks', 'eng.glossary.fakes', 'eng.glossary.test-doubles'],
  },
  {
    id: 'eng.glossary.property-based-testing',
    term: 'Property-based testing',
    category: 'testing',
    aliases: ['PBT', 'Generative testing'],
    definition:
      'Generating many inputs to check universal properties (invariants, round-trips, idempotence) rather than single examples.',
    purpose: 'Find edge cases humans miss.',
    related: ['eng.glossary.invariants', 'eng.glossary.unit-testing'],
    example: 'For all lists xs, sort(sort(xs)) === sort(xs).',
  },
  {
    id: 'eng.glossary.mutation-testing',
    term: 'Mutation testing',
    category: 'testing',
    definition:
      'Seeding small artificial faults in code and checking whether the suite fails—measuring whether tests would catch real bugs.',
    purpose: 'Assess test suite efficacy beyond line coverage.',
    related: ['eng.glossary.test-coverage', 'eng.glossary.unit-testing'],
  },
  {
    id: 'eng.glossary.characterisation-testing',
    term: 'Characterisation testing',
    category: 'testing',
    aliases: ['Golden master testing'],
    definition:
      'Capturing observed behaviour of legacy or unclear code as tests so refactoring can proceed without claiming the behaviour is ideal.',
    purpose: 'Lock current behaviour before intentional change.',
    related: ['eng.glossary.legacy-code', 'eng.glossary.refactoring', 'eng.glossary.regression-testing'],
  },

  // —— Reliability ——
  {
    id: 'eng.glossary.fault-tolerance',
    term: 'Fault tolerance',
    category: 'reliability',
    definition:
      'Continued correct service (possibly degraded) in the presence of faults—component failures, corrupt inputs, or dependency outages.',
    purpose: 'Meet availability and correctness goals under partial failure.',
    related: ['eng.glossary.resilience', 'eng.glossary.graceful-degradation', 'eng.glossary.recovery'],
  },
  {
    id: 'eng.glossary.resilience',
    term: 'Resilience',
    category: 'reliability',
    definition:
      'Ability to absorb stress and recover: detect, contain, restore, and learn from incidents—not merely survive a single fault class.',
    purpose: 'Design for recovery as first-class behaviour.',
    related: ['eng.glossary.fault-tolerance', 'eng.glossary.observability', 'eng.glossary.circuit-breakers'],
  },
  {
    id: 'eng.glossary.observability',
    term: 'Observability',
    category: 'reliability',
    definition:
      'Capability to infer internal state from external outputs—typically logs, metrics, and traces—so novel failures can be diagnosed.',
    purpose: 'Debug production systems without redeploying guesswork.',
    related: ['eng.glossary.logging', 'eng.glossary.metrics', 'eng.glossary.tracing'],
  },
  {
    id: 'eng.glossary.logging',
    term: 'Logging',
    category: 'reliability',
    definition:
      'Append-only records of discrete events with context (severity, timestamps, correlation ids) for audit and diagnosis.',
    purpose: 'Explain what happened in a specific instance.',
    appropriate: 'Structured logs with stable fields; sample or rate-limit high-volume paths.',
    inappropriate: 'Logging secrets or unbounded payloads.',
    related: ['eng.glossary.observability', 'eng.glossary.tracing', 'eng.glossary.data-minimisation'],
  },
  {
    id: 'eng.glossary.metrics',
    term: 'Metrics',
    category: 'reliability',
    definition:
      'Aggregated numeric measurements over time (counters, gauges, histograms) used for SLO alerting and capacity insight.',
    purpose: 'Detect symptoms quickly at fleet scale.',
    related: ['eng.glossary.observability', 'eng.glossary.logging', 'eng.glossary.tracing'],
  },
  {
    id: 'eng.glossary.tracing',
    term: 'Tracing',
    category: 'reliability',
    definition:
      'Recording causal chains of work (spans) for individual requests or workflows across components.',
    purpose: 'Locate latency and error hotspots in distributed execution.',
    related: ['eng.glossary.distributed-tracing', 'eng.glossary.observability', 'eng.glossary.logging'],
  },
  {
    id: 'eng.glossary.graceful-degradation',
    term: 'Graceful degradation',
    category: 'reliability',
    definition:
      'Shedding or simplifying non-critical functionality under stress so core promises remain intact.',
    purpose: 'Prefer useful partial service over total outage.',
    related: ['eng.glossary.fault-tolerance', 'eng.glossary.circuit-breakers', 'eng.glossary.bulkheads'],
  },
  {
    id: 'eng.glossary.circuit-breakers',
    term: 'Circuit breakers',
    category: 'reliability',
    definition:
      'Runtime pattern that stops calling a failing dependency after an error threshold, then probes for recovery, preventing cascade overload.',
    purpose: 'Fail fast and give dependencies time to recover.',
    related: ['eng.glossary.retries', 'eng.glossary.timeouts', 'eng.glossary.bulkheads'],
  },
  {
    id: 'eng.glossary.bulkheads',
    term: 'Bulkheads',
    category: 'reliability',
    definition:
      'Isolation of resources (thread pools, connections, queues, clusters) so failure or overload in one partition cannot exhaust the whole system.',
    purpose: 'Contain blast radius.',
    related: ['eng.glossary.circuit-breakers', 'eng.glossary.backpressure', 'eng.glossary.fault-tolerance'],
  },
  {
    id: 'eng.glossary.recovery',
    term: 'Recovery',
    category: 'reliability',
    definition:
      'Procedures and automation that restore service after failure: restart, failover, rebuild from backups or event logs, and verify health.',
    purpose: 'Minimise mean time to recovery (MTTR).',
    related: ['eng.glossary.rollback', 'eng.glossary.fault-tolerance', 'eng.glossary.resilience'],
  },
  {
    id: 'eng.glossary.rollback',
    term: 'Rollback',
    category: 'reliability',
    definition:
      'Reverting a deployment, migration, or transaction to a prior known-good state when forward progress is unsafe.',
    purpose: 'Limit damage from bad releases or failed changes.',
    appropriate: 'When reverse path is tested; prefer expand/contract when rollback of data is hard.',
    related: ['eng.glossary.recovery', 'eng.glossary.schema-migration', 'eng.glossary.release-management'],
  },

  // —— Security ——
  {
    id: 'eng.glossary.threat-modelling',
    term: 'Threat modelling',
    category: 'security',
    definition:
      'Structured identification of assets, attackers, entry points, and mitigations (e.g. STRIDE) before and during design.',
    purpose: 'Prioritise security work against realistic abuse cases.',
    related: ['eng.glossary.defence-in-depth', 'eng.glossary.security-boundaries', 'eng.glossary.least-privilege'],
  },
  {
    id: 'eng.glossary.least-privilege',
    term: 'Least privilege',
    category: 'security',
    definition:
      'Granting only the permissions required for a principal’s legitimate function—no more, for no longer than needed.',
    purpose: 'Limit damage from compromise or bugs.',
    related: ['eng.glossary.authorisation', 'eng.glossary.privilege-escalation', 'eng.glossary.secret-management'],
  },
  {
    id: 'eng.glossary.defence-in-depth',
    term: 'Defence in depth',
    category: 'security',
    aliases: ['Defense in depth'],
    definition:
      'Layered controls so failure of one control (network, app, data, identity) does not yield total compromise.',
    purpose: 'Avoid single points of security failure.',
    related: ['eng.glossary.security-boundaries', 'eng.glossary.threat-modelling', 'eng.glossary.input-validation'],
  },
  {
    id: 'eng.glossary.secret-management',
    term: 'Secret management',
    category: 'security',
    definition:
      'Lifecycle control of credentials and keys: generation, storage, distribution, rotation, revocation, and audit—never hard-coded in source.',
    purpose: 'Reduce credential leakage and enable rotation.',
    related: ['eng.glossary.least-privilege', 'eng.glossary.supply-chain-security', 'eng.glossary.authentication'],
  },
  {
    id: 'eng.glossary.input-validation',
    term: 'Input validation',
    category: 'security',
    definition:
      'Checking untrusted input against expected type, size, encoding, and business rules before use.',
    purpose: 'Reject malformed or malicious payloads at the boundary.',
    misconceptions: 'Validation alone does not replace output encoding for injection sinks.',
    related: ['eng.glossary.output-encoding', 'eng.glossary.api-contracts', 'eng.glossary.defence-in-depth'],
  },
  {
    id: 'eng.glossary.output-encoding',
    term: 'Output encoding',
    category: 'security',
    definition:
      'Context-appropriate encoding/escaping of data before insertion into HTML, SQL, shells, or other interpreters.',
    purpose: 'Prevent injection when untrusted data is rendered or executed in a new context.',
    related: ['eng.glossary.input-validation', 'eng.glossary.defence-in-depth'],
  },
  {
    id: 'eng.glossary.supply-chain-security',
    term: 'Supply-chain security',
    category: 'security',
    definition:
      'Controls over third-party code, builds, and artefacts: dependency pinning, provenance, SBOMs, signed releases, and build isolation.',
    purpose: 'Reduce risk from compromised packages or build systems.',
    related: ['eng.glossary.dependency-management', 'eng.glossary.secret-management', 'eng.glossary.provenance'],
  },
  {
    id: 'eng.glossary.security-boundaries',
    term: 'Security boundaries',
    category: 'security',
    definition:
      'Trust frontiers where identity, integrity, and confidentiality assumptions change (process, host, network, tenant, privilege level).',
    purpose: 'Place authentication, authorisation, and validation where trust drops.',
    related: ['eng.glossary.defence-in-depth', 'eng.glossary.architectural-boundaries', 'eng.glossary.authorisation'],
  },
  {
    id: 'eng.glossary.privilege-escalation',
    term: 'Privilege escalation',
    category: 'security',
    definition:
      'Obtaining rights beyond those initially granted—vertical (higher role) or horizontal (another peer’s resources)—via bugs or misconfiguration.',
    purpose: 'Threat class to design against with least privilege and boundary checks.',
    related: ['eng.glossary.least-privilege', 'eng.glossary.authorisation', 'eng.glossary.threat-modelling'],
  },
  {
    id: 'eng.glossary.data-minimisation',
    term: 'Data minimisation',
    category: 'security',
    aliases: ['Data minimization'],
    definition:
      'Collecting, retaining, logging, and exposing only the data required for a stated purpose—and deleting it when no longer needed.',
    purpose: 'Reduce privacy blast radius and compliance burden.',
    related: ['eng.glossary.logging', 'eng.glossary.secret-management', 'eng.glossary.threat-modelling'],
  },

  // —— Maintenance ——
  {
    id: 'eng.glossary.refactoring',
    term: 'Refactoring',
    category: 'maintenance',
    definition:
      'Restructuring code to improve design without intentionally changing observable behaviour, supported by tests.',
    purpose: 'Reduce accidental complexity and enable safer feature work.',
    related: ['eng.glossary.code-smells', 'eng.glossary.characterisation-testing', 'eng.glossary.technical-debt'],
  },
  {
    id: 'eng.glossary.technical-debt',
    term: 'Technical debt',
    category: 'maintenance',
    definition:
      'Deferred design or quality work that trades short-term delivery for future cost—interest paid as slower change and higher defect risk.',
    purpose: 'Make trade-offs explicit and schedule repayment.',
    misconceptions: 'Not every inconvenience is debt; undocumented gambling without a repayment plan is just risk.',
    related: ['eng.glossary.refactoring', 'eng.glossary.code-smells', 'eng.glossary.documentation-debt'],
  },
  {
    id: 'eng.glossary.code-smells',
    term: 'Code smells',
    category: 'maintenance',
    definition:
      'Surface indications of deeper design problems (long methods, feature envy, shotgun surgery)—heuristics, not proof of bugs.',
    purpose: 'Guide refactoring attention.',
    related: ['eng.glossary.refactoring', 'eng.glossary.technical-debt'],
  },
  {
    id: 'eng.glossary.legacy-code',
    term: 'Legacy code',
    category: 'maintenance',
    definition:
      'In common engineering usage: valuable production code that is hard to change safely—often characterised by weak tests or lost knowledge—not merely “old” code.',
    purpose: 'Approach with characterisation tests, seams, and incremental strangling.',
    related: ['eng.glossary.characterisation-testing', 'eng.glossary.refactoring', 'eng.glossary.test-coverage'],
  },
  {
    id: 'eng.glossary.dependency-management',
    term: 'Dependency management',
    category: 'maintenance',
    definition:
      'Selecting, versioning, updating, and auditing third-party and internal packages, including lockfiles and compatibility policy.',
    purpose: 'Keep builds reproducible and vulnerabilities bounded.',
    related: ['eng.glossary.supply-chain-security', 'eng.glossary.semantic-versioning', 'eng.glossary.api-evolution'],
  },
  {
    id: 'eng.glossary.api-evolution',
    term: 'API evolution',
    category: 'maintenance',
    definition:
      'Planned change of published interfaces over time—additive growth, deprecation, and eventual breaking major versions.',
    purpose: 'Ship improvements without surprising consumers.',
    related: ['eng.glossary.backward-compatibility', 'eng.glossary.deprecation', 'eng.glossary.semantic-versioning'],
  },
  {
    id: 'eng.glossary.deprecation',
    term: 'Deprecation',
    category: 'maintenance',
    definition:
      'Formal notice that an API, feature, or dependency is discouraged and will be removed after a documented window.',
    purpose: 'Give consumers time to migrate.',
    related: ['eng.glossary.api-evolution', 'eng.glossary.backward-compatibility', 'eng.glossary.migration-strategy'],
  },
  {
    id: 'eng.glossary.code-ownership',
    term: 'Code ownership',
    category: 'maintenance',
    definition:
      'Clear responsibility for quality, review, and operational readiness of a module or service—individual, pair, or collective—with escalation paths.',
    purpose: 'Prevent orphaned critical code.',
    related: ['eng.glossary.modules', 'eng.glossary.service-boundaries'],
  },
  {
    id: 'eng.glossary.migration-strategy',
    term: 'Migration strategy',
    category: 'maintenance',
    definition:
      'Plan for moving users, data, or call sites from one implementation to another (expand/contract, strangler, dual-run, feature flags).',
    purpose: 'Change systems under continuous operation.',
    related: ['eng.glossary.schema-migration', 'eng.glossary.deprecation', 'eng.glossary.rollback'],
  },
  {
    id: 'eng.glossary.documentation-debt',
    term: 'Documentation debt',
    category: 'maintenance',
    definition:
      'Missing, stale, or misleading docs that force tribal knowledge and slow onboarding and incident response.',
    purpose: 'Treat docs as part of the product surface for operators and agents.',
    related: ['eng.glossary.technical-debt', 'eng.glossary.code-ownership'],
  },
  {
    id: 'eng.glossary.test-coverage',
    term: 'Test coverage',
    category: 'maintenance',
    definition:
      'Measurement of which code paths or behaviours tests exercise. Coverage is necessary but not sufficient evidence of quality.',
    purpose: 'Find untested regions; pair with mutation testing and risk-based review.',
    misconceptions: '100% line coverage does not mean correctness.',
    related: ['eng.glossary.mutation-testing', 'eng.glossary.unit-testing', 'eng.glossary.regression-testing'],
  },
  {
    id: 'eng.glossary.release-management',
    term: 'Release management',
    category: 'maintenance',
    definition:
      'Coordinated build, validation, deployment, and communication of software versions—including rollback criteria and change windows.',
    purpose: 'Deliver change safely and predictably.',
    related: ['eng.glossary.rollback', 'eng.glossary.semantic-versioning', 'eng.glossary.recovery'],
  },

  // —— AI-assisted ——
  {
    id: 'eng.glossary.agent-orchestration',
    term: 'Agent orchestration',
    category: 'ai-assisted',
    definition:
      'Coordinating one or more AI agents, tools, and human gates into a controlled workflow with explicit state, handoffs, and stop conditions.',
    purpose: 'Produce reliable multi-step outcomes rather than one-shot chat replies.',
    appropriate: 'Bounded tasks with clear success criteria and audit trails.',
    inappropriate: 'Unattended agents with publish/delete/pay powers and no approval path.',
    related: ['eng.glossary.tool-use', 'eng.glossary.approval-gates', 'eng.glossary.agent-memory'],
    bccNote:
      'In ATF, executable multi-step software work is bound to the Work Engine (work specifications, steps, evidence)—not a parallel agent workflow engine.',
  },
  {
    id: 'eng.glossary.tool-use',
    term: 'Tool use',
    category: 'ai-assisted',
    definition:
      'An agent invoking external capabilities (file I/O, search, compilers, APIs) through declared tools with structured arguments and results.',
    purpose: 'Ground model output in real system actions and observations.',
    appropriate: 'Preparation and inspection verbs with typed contracts.',
    inappropriate: 'Tools that silently publish, send, deploy, delete, or approve without HITL policy.',
    related: ['eng.glossary.agent-orchestration', 'eng.glossary.sandboxed-execution', 'eng.glossary.approval-gates'],
    bccNote:
      'ATF agent tooling follows preparation-oriented verbs; consequential external actions require HITL / approval paths.',
  },
  {
    id: 'eng.glossary.retrieval-augmented-generation',
    term: 'Retrieval-augmented generation',
    category: 'ai-assisted',
    acronym: 'RAG',
    aliases: ['RAG'],
    definition:
      'Fetching relevant documents or records into the model context before generation so answers cite or condition on retrieved evidence.',
    purpose: 'Reduce hallucination on corpus-specific facts.',
    appropriate: 'When a searchable knowledge base exists and citations matter.',
    inappropriate: 'Treating retrieved snippets as authorised actions.',
    related: ['eng.glossary.context-engineering', 'eng.glossary.provenance', 'eng.glossary.evaluation'],
  },
  {
    id: 'eng.glossary.context-engineering',
    term: 'Context engineering',
    category: 'ai-assisted',
    definition:
      'Deliberate selection, structuring, and budgeting of what enters a model’s context window—instructions, retrieved facts, code, and history.',
    purpose: 'Maximise signal under token and attention limits.',
    related: ['eng.glossary.retrieval-augmented-generation', 'eng.glossary.prompt-injection', 'eng.glossary.agent-memory'],
    bccNote:
      'ATF Context Seeds and knowledge packages are curated context sources for assistants; they do not by themselves grant write or publish authority.',
  },
  {
    id: 'eng.glossary.prompt-injection',
    term: 'Prompt injection',
    category: 'ai-assisted',
    definition:
      'Attack or accident where untrusted content (docs, web pages, tickets) steers the model to ignore policies or exfiltrate data by appearing as instructions.',
    purpose: 'Threat class requiring isolation of untrusted text from control plane instructions.',
    appropriate: 'Treat retrieved and user-supplied text as data; enforce tool allowlists and approval gates.',
    related: ['eng.glossary.context-engineering', 'eng.glossary.sandboxed-execution', 'eng.glossary.approval-gates'],
  },
  {
    id: 'eng.glossary.approval-gates',
    term: 'Approval gates',
    category: 'ai-assisted',
    definition:
      'Mandatory human (or policy) checkpoints before consequential actions—merge, publish, spend, delete, privilege change.',
    purpose: 'Keep models in an advisory or preparatory role until authorised.',
    related: ['eng.glossary.independent-verification', 'eng.glossary.agent-orchestration', 'eng.glossary.tool-use'],
    bccNote:
      'ATF uses HITL for consequential external actions; events and notices describe what happened and never authorise an action by themselves.',
  },
  {
    id: 'eng.glossary.independent-verification',
    term: 'Independent verification',
    category: 'ai-assisted',
    definition:
      'Checking an agent’s claim or artefact with a separate process, tool, or reviewer that does not share the same failure mode.',
    purpose: 'Catch hallucinated tests, false “green” claims, and subtle regressions.',
    related: ['eng.glossary.evaluation', 'eng.glossary.approval-gates', 'eng.glossary.mutation-testing'],
    bccNote:
      'ATF SDLC binds review to Independent Verification levels; agents must not self-certify consequential merges.',
  },
  {
    id: 'eng.glossary.sandboxed-execution',
    term: 'Sandboxed execution',
    category: 'ai-assisted',
    definition:
      'Running untrusted or agent-generated code in an isolated environment with limited filesystem, network, and secret access.',
    purpose: 'Contain blast radius of tool use and generated programs.',
    related: ['eng.glossary.tool-use', 'eng.glossary.least-privilege', 'eng.glossary.prompt-injection'],
  },
  {
    id: 'eng.glossary.model-routing',
    term: 'Model routing',
    category: 'ai-assisted',
    definition:
      'Selecting which model (or configuration) handles a request based on task class, cost, latency, sensitivity, or quality needs.',
    purpose: 'Match capability and risk to the cheapest adequate model.',
    related: ['eng.glossary.evaluation', 'eng.glossary.agent-orchestration'],
  },
  {
    id: 'eng.glossary.evaluation',
    term: 'Evaluation',
    category: 'ai-assisted',
    aliases: ['Evals'],
    definition:
      'Systematic measurement of model/agent quality via golden sets, rubrics, pairwise judges, or production outcome metrics—preferably offline and deterministic where possible.',
    purpose: 'Detect regressions when prompts, tools, or models change.',
    related: ['eng.glossary.independent-verification', 'eng.glossary.provenance'],
  },
  {
    id: 'eng.glossary.provenance',
    term: 'Provenance',
    category: 'ai-assisted',
    definition:
      'Traceable origin of artefacts and claims: which model/tool/version produced them, from which inputs, under which approvals.',
    purpose: 'Support audit, debugging, and authorship transparency.',
    related: ['eng.glossary.data-provenance', 'eng.glossary.evaluation', 'eng.glossary.approval-gates'],
    bccNote:
      'Knowledge entries in ATF packages record provenance metadata (kind, note, verified); AI/import outputs become proposals for review rather than silent canonical identity.',
  },
  {
    id: 'eng.glossary.agent-memory',
    term: 'Agent memory',
    category: 'ai-assisted',
    definition:
      'Persisted state across turns or sessions—scratchpads, retrieved notes, or durable stores—distinct from the ephemeral context window.',
    purpose: 'Carry goals and facts forward without stuffing entire histories into every prompt.',
    appropriate: 'Explicit, inspectable stores with retention and redaction policy.',
    inappropriate: 'Invisible memory that silently changes behaviour without audit.',
    related: ['eng.glossary.context-engineering', 'eng.glossary.agent-orchestration', 'eng.glossary.provenance'],
  },
];

function slugFile(term: SeGlossaryTerm): string {
  return `${term.id.replace(/^eng\.glossary\./, '')}.md`;
}

function section(title: string, body: string | undefined): string[] {
  if (!body) return [];
  return [`## ${title}`, '', body, ''];
}

export function seGlossaryEntryMarkdown(term: SeGlossaryTerm): string {
  const related = (term.related ?? []).map((id) => ({ type: 'related_to', id }));
  const body = [
    `# ${term.term}`,
    '',
    term.definition,
    '',
    ...section('Purpose', term.purpose),
    ...section('Appropriate usage', term.appropriate),
    ...section('Inappropriate usage', term.inappropriate),
    ...section('Misconceptions', term.misconceptions),
    ...section('Patterns', term.patterns),
    ...section('Example', term.example),
    ...section('ATF note', term.bccNote),
    ...(term.related?.length
      ? [
          '## Related',
          '',
          ...term.related.map((id) => `- [[${id}]]`),
          '',
        ]
      : []),
    '## Category',
    '',
    term.category,
    '',
  ].join('\n');

  return joinFrontmatter(
    {
      id: term.id,
      title: term.term,
      type: 'glossary',
      package: PKG,
      version: '1.0.0',
      status: 'approved',
      scope: 'organization',
      domain: 'software-engineering',
      language: 'agnostic',
      authority: 'advisory',
      category: term.category,
      ...(term.acronym ? { acronym: term.acronym } : {}),
      ...(term.aliases?.length ? { aliases: term.aliases } : {}),
      ...(term.related?.length ? { related: term.related } : {}),
      ...(related.length ? { relations: related } : {}),
      provenance: [
        {
          kind: 'technical_reference',
          note: 'I47 Package 03 — language-neutral SE glossary for engineers and coding agents',
          verified: true,
        },
      ],
      sources: [],
    },
    body,
  );
}

export function softwareEngineeringGlossaryFiles(): Array<{ relativePath: string; markdown: string }> {
  return SE_GLOSSARY_TERMS.map((term) => ({
    relativePath: `entries/${slugFile(term)}`,
    markdown: seGlossaryEntryMarkdown(term),
  }));
}

export function buildSoftwareEngineeringGlossaryManifest(): KnowledgePackageManifest {
  const files = softwareEngineeringGlossaryFiles();
  const inventory: KnowledgePackageInventoryItem[] = SE_GLOSSARY_TERMS.map((term, index) => ({
    id: term.id,
    relativePath: files[index]!.relativePath,
    knowledgeType: 'glossary',
    title: term.term,
    contentHash: sha256(files[index]!.markdown),
  }));

  return {
    schema: KNOWLEDGE_PACKAGE_SCHEMA,
    schemaVersion: KNOWLEDGE_PACKAGE_SCHEMA_VERSION,
    id: 'kpkg.software-engineering-glossary',
    slug: PKG,
    name: 'Software Engineering Glossary',
    description:
      'Language-neutral software engineering glossary for capable engineers and AI coding agents. Standard SE meanings; advisory authority.',
    version: '1.0.0',
    scope: 'global_shared',
    owner: 'MMG',
    authority: 'advisory',
    domains: ['software-engineering'],
    languages: ['agnostic'],
    dependencies: [],
    inventory,
    access: { installScope: 'organization' },
    updatePolicy: 'manual',
    validationStatus: 'valid',
    contentRoot: 'entries',
    contextSeedId: 'kpkg-software-engineering-glossary',
    changelog: ['1.0.0 — Initial SE glossary across foundations through AI-assisted development (I47 Package 03).'],
    createdAt: NOW,
    updatedAt: NOW,
  };
}
