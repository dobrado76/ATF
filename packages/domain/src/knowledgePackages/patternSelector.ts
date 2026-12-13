/**
 * H4 / H5 / H8 — Pattern selection and simplicity-first evaluation.
 * Never recommends a sophisticated pattern solely because a keyword appeared.
 * Explicitly evaluates whether a plain function, module, or simple conditional is sufficient.
 */

import { ENGINEERING_PATTERNS, type EngineeringPattern } from './packs/engineeringPatterns.js';

export type PatternSelectionInput = {
  problem: string;
  constraints?: string[];
  existingArchitecture?: string;
  language?: string;
  scale?: 'small' | 'moderate' | 'large';
  reliability?: 'standard' | 'high' | 'critical';
  deploymentEnvironment?: 'local_desktop' | 'single_service' | 'distributed';
  complexityTolerance?: 'low' | 'medium' | 'high';
};

export type PatternCandidate = {
  patternId: string;
  title: string;
  family: EngineeringPattern['family'];
  suitabilityScore: number;
  suitabilityReasons: string[];
  unsuitabilityReasons: string[];
  alternatives: string[];
  relatedStandards: string[];
  risks: string[];
};

export type PatternRecommendationResult = {
  simplestAdequateSolution: {
    recommended: boolean;
    summary: string;
    rationale: string;
  };
  candidates: PatternCandidate[];
  rejectedComplexPatterns: Array<{ patternId: string; title: string; reason: string }>;
  antiPatternsToWatch: Array<{ patternId: string; title: string; reason: string }>;
  relevantStandards: string[];
  risks: string[];
  authority: 'advisory';
};

const SIMPLE_PROBLEM_SIGNALS = [
  /\b(simple|trivial|small|one-off|utility|helper|format|parse|sort|filter|rename|typo|single field|two cases|static)\b/i,
  /\b(crud|plain function|pure function|local helper|small script|one screen)\b/i,
];

const COMPLEX_PATTERN_IDS = new Set([
  'eng.pattern.cqrs-read-model',
  'eng.pattern.outbox',
  'eng.pattern.circuit-breaker',
  'eng.pattern.bulkhead',
  'eng.pattern.strangler-fig',
  'eng.pattern.planner-executor-verifier',
  'eng.pattern.worker-pool-backpressure',
]);

type ForceRule = {
  patternId: string;
  signals: RegExp[];
  forceLabel: string;
  unsuitableWhen?: (input: PatternSelectionInput) => string | null;
};

const FORCE_RULES: ForceRule[] = [
  {
    patternId: 'eng.pattern.circuit-breaker',
    signals: [/circuit breaker/i, /cascading failure/i, /upstream (down|failing|unresponsive|outage)/i, /remote service.*(fail|timeout|outage)/i],
    forceLabel: 'Protecting callers from repeated calls to a failing remote dependency.',
    unsuitableWhen: (i) =>
      i.deploymentEnvironment === 'local_desktop' && !/remote|http|api|network|upstream|feed|provider/i.test(i.problem)
        ? 'Local in-process calls do not suffer network outages; use normal error handling.'
        : null,
  },
  {
    patternId: 'eng.pattern.retry-with-backoff',
    signals: [/retry/i, /transient/i, /rate limit/i, /429|503|network flake|intermittent/i],
    forceLabel: 'Handling transient network or provider failures without hammering upstream.',
  },
  {
    patternId: 'eng.pattern.timeout-cancellation',
    signals: [/timeout/i, /cancel/i, /abort/i, /hang/i, /slow (http|api|feed|request|subprocess)/i],
    forceLabel: 'Bounding wall-clock time and releasing resources on slow I/O.',
  },
  {
    patternId: 'eng.pattern.idempotent-receiver',
    signals: [/idempoten/i, /duplicate (request|delivery|webhook|message|import)/i, /at-least-once/i],
    forceLabel: 'Preventing duplicate side effects across retries or repeated imports.',
  },
  {
    patternId: 'eng.pattern.outbox',
    signals: [/outbox/i, /dual write/i, /publish.*after.*write/i, /crash between.*save.*(send|publish)/i],
    forceLabel: 'Coordinating durable local write with asynchronous outbound delivery.',
    unsuitableWhen: (i) =>
      i.scale === 'small' && i.complexityTolerance === 'low'
        ? 'Adds outbox worker machinery; confirm asynchronous delivery is actually required.'
        : null,
  },
  {
    patternId: 'eng.pattern.ports-and-adapters',
    signals: [/port.*adapter|hexagonal/i, /decouple.*(domain|ui|electron|storage|framework)/i, /swap.*(provider|storage|adapter)/i],
    forceLabel: 'Keeping pure domain logic decoupled from shell, UI, and external I/O.',
  },
  {
    patternId: 'eng.pattern.modular-monolith',
    signals: [/monolith/i, /microservice/i, /module boundar/i, /service boundar/i, /architecture/i],
    forceLabel: 'Enforcing module boundaries without distributed-systems operational overhead.',
  },
  {
    patternId: 'eng.pattern.atomic-canonical-write',
    signals: [/atomic/i, /corrupt/i, /half-written|torn read/i, /persist.*(json|markdown|file|manifest)/i],
    forceLabel: 'Preventing partial/corrupt canonical files on crash or concurrent access.',
  },
  {
    patternId: 'eng.pattern.optimistic-concurrency',
    signals: [/concurrent edit/i, /external editor/i, /overwrite/i, /conflict detection/i, /stale write/i],
    forceLabel: 'Detecting external edits with content hashes instead of holding locks.',
  },
  {
    patternId: 'eng.pattern.expand-migrate-contract',
    signals: [/migrat/i, /schema (change|upgrade|evolution)/i, /backward compat/i, /legacy format/i],
    forceLabel: 'Evolving persisted schemas safely with backward compatibility and rollback.',
  },
  {
    patternId: 'eng.pattern.cache-aside',
    signals: [/cache/i, /disposable index/i, /rebuildable/i, /slow (read|parse|thumbnail)/i],
    forceLabel: 'Speeding up reads with a rebuildable cache while keeping canonical files authoritative.',
  },
  {
    patternId: 'eng.pattern.worker-pool-backpressure',
    signals: [/concurrency limit/i, /worker pool/i, /backpressure/i, /batch (fetch|download|index)/i, /rate/i],
    forceLabel: 'Capping concurrent background operations to protect memory and rate limits.',
  },
  {
    patternId: 'eng.pattern.strategy',
    signals: [/multiple (algorithms|providers|formats|strategies|policies)/i, /interchangeable/i, /pluggable/i],
    forceLabel: 'Swapping genuine runtime algorithm variants cleanly behind a narrow contract.',
  },
  {
    patternId: 'eng.pattern.adapter',
    signals: [/third-party|external sdk|incompatible api|wrap.*api/i],
    forceLabel: 'Isolating external API churn behind a domain-owned interface.',
  },
  {
    patternId: 'eng.pattern.state-machine-ui',
    signals: [/state machine/i, /multi-step (ui|form|flow|workflow)/i, /impossible state/i, /modal.*(dirty|state)/i],
    forceLabel: 'Eliminating impossible UI or workflow state combinations.',
  },
  {
    patternId: 'eng.pattern.modal-backdrop-dismiss',
    signals: [/modal/i, /dialog/i, /backdrop/i, /drag.*outside/i, /unsaved edit/i],
    forceLabel: 'Preventing accidental dialog dismissal when dragging text selection outside.',
  },
  {
    patternId: 'eng.pattern.prepare-then-approve',
    signals: [/publish/i, /external action/i, /hitl/i, /approval/i, /agent.*(send|deploy|delete)/i],
    forceLabel: 'Separating agent preparation from human-approved external execution.',
  },
  {
    patternId: 'eng.pattern.planner-executor-verifier',
    signals: [/independent review/i, /agent.*(workflow|implement|verify)/i, /sdlc/i],
    forceLabel: 'Preventing self-certification by separating planning, execution, and verification.',
  },
  {
    patternId: 'eng.pattern.context-seed-retrieval',
    signals: [/context/i, /rag/i, /retriev/i, /prompt (size|budget|injection)/i, /knowledge/i],
    forceLabel: 'Retrieving concise, cited knowledge on demand without bloating prompts.',
  },
  {
    patternId: 'eng.pattern.least-privilege-boundary',
    signals: [/permission/i, /rbac/i, /isolation/i, /multi-business/i, /sandbox/i, /security/i],
    forceLabel: 'Restricting access to the minimum scope required by role and library.',
  },
];

function isSimpleProblem(input: PatternSelectionInput): boolean {
  const text = `${input.problem} ${(input.constraints ?? []).join(' ')}`;
  const simpleMatches = SIMPLE_PROBLEM_SIGNALS.filter((re) => re.test(text)).length;
  const highReliability = input.reliability === 'high' || input.reliability === 'critical';
  const distributed = input.deploymentEnvironment === 'distributed';
  const large = input.scale === 'large';
  if (highReliability || distributed || large) return false;
  if (input.complexityTolerance === 'low' && simpleMatches >= 1) return true;
  if (simpleMatches >= 1 && text.length < 180) return true;
  return false;
}

/**
 * H4 + H5 — Recommend candidate patterns with explicit simplicity preference.
 */
export function recommendEngineeringPatterns(
  input: PatternSelectionInput,
  catalog: readonly EngineeringPattern[] = ENGINEERING_PATTERNS,
): PatternRecommendationResult {
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const combined = `${input.problem}\n${(input.constraints ?? []).join('\n')}\n${input.existingArchitecture ?? ''}`;
  const simple = isSimpleProblem(input);

  const candidates: PatternCandidate[] = [];
  const rejectedComplexPatterns: Array<{ patternId: string; title: string; reason: string }> = [];

  for (const rule of FORCE_RULES) {
    const pattern = byId.get(rule.patternId);
    if (!pattern) continue;
    const hits = rule.signals.filter((re) => re.test(combined));
    if (hits.length === 0) continue;

    const unsuitableReasons: string[] = [];
    const customUnsuitable = rule.unsuitableWhen?.(input);
    if (customUnsuitable) unsuitableReasons.push(customUnsuitable);

    if (simple && COMPLEX_PATTERN_IDS.has(pattern.id)) {
      rejectedComplexPatterns.push({
        patternId: pattern.id,
        title: pattern.title,
        reason: `Overkill for a small/low-complexity problem (${pattern.whenNot}). Prefer a plain function or cohesive module first.`,
      });
      continue;
    }

    if (input.complexityTolerance === 'low' && COMPLEX_PATTERN_IDS.has(pattern.id) && hits.length < 2) {
      unsuitableReasons.push('Low complexity tolerance: verify concrete forces exist before adding this pattern.');
    }

    const suitabilityScore = Math.min(100, 45 + hits.length * 20 - unsuitableReasons.length * 25);
    candidates.push({
      patternId: pattern.id,
      title: pattern.title,
      family: pattern.family,
      suitabilityScore: Math.max(10, suitabilityScore),
      suitabilityReasons: [rule.forceLabel, `When to use: ${pattern.when}`],
      unsuitabilityReasons: [
        ...unsuitableReasons,
        `Avoid when: ${pattern.whenNot}`,
      ],
      alternatives: pattern.alternatives?.length
        ? pattern.alternatives
        : ['Plain cohesive function/module when only one concrete implementation exists'],
      relatedStandards: pattern.relatedStandards ?? [],
      risks: [pattern.consequences],
    });
  }

  candidates.sort((a, b) => b.suitabilityScore - a.suitabilityScore);

  const recommendSimple = simple || candidates.length === 0 || (input.complexityTolerance === 'low' && candidates[0]!.suitabilityScore < 65);
  const simplestAdequateSolution = recommendSimple
    ? {
        recommended: true,
        summary: 'Use a small, well-typed pure function or cohesive module with direct unit tests — no extra architectural pattern needed.',
        rationale:
          candidates.length === 0
            ? 'No distributed, concurrency, or multi-variant structural forces justify extra indirection.'
            : 'The problem scope and complexity tolerance favour direct, readable code over pattern ceremony (H5 simplicity preference).',
      }
    : {
        recommended: false,
        summary: 'A plain function alone is unlikely to satisfy the stated reliability, isolation, or evolution forces; start with the top-ranked candidate below and keep it minimal.',
        rationale: `Detected ${candidates.length} concrete structural force(s) matching established patterns.`,
      };

  const antiPatternsToWatch: Array<{ patternId: string; title: string; reason: string }> = [];
  if (simple) {
    const over = byId.get('eng.antipattern.overengineering');
    if (over) {
      antiPatternsToWatch.push({
        patternId: over.id,
        title: over.title,
        reason: 'Small scoped problems are prone to speculative abstraction layers.',
      });
    }
  }
  if (/microservice/i.test(combined)) {
    const dist = byId.get('eng.antipattern.distributed-monolith');
    if (dist) {
      antiPatternsToWatch.push({
        patternId: dist.id,
        title: dist.title,
        reason: 'Splitting coupled modules across network boundaries creates a distributed monolith.',
      });
    }
  }
  if (/agent|tool|autonom/i.test(combined)) {
    const unb = byId.get('eng.antipattern.unbounded-agent-autonomy');
    if (unb) {
      antiPatternsToWatch.push({
        patternId: unb.id,
        title: unb.title,
        reason: 'Agentic changes must keep preparation verbs and human approval gates.',
      });
    }
  }
  if (/catch|error|fallback/i.test(combined)) {
    const silent = byId.get('eng.antipattern.silent-error-suppression');
    if (silent) {
      antiPatternsToWatch.push({
        patternId: silent.id,
        title: silent.title,
        reason: 'Ensure failure paths surface diagnostics instead of swallowing errors.',
      });
    }
  }

  const relevantStandards = [...new Set(candidates.flatMap((c) => c.relatedStandards))];
  const risks = [
    ...(recommendSimple ? ['Adding unnecessary pattern layers would raise maintenance cost without solving a real force.'] : []),
    ...candidates.slice(0, 3).flatMap((c) => c.risks),
  ];

  return {
    simplestAdequateSolution,
    candidates: recommendSimple ? candidates.slice(0, 2) : candidates.slice(0, 5),
    rejectedComplexPatterns,
    antiPatternsToWatch,
    relevantStandards,
    risks,
    authority: 'advisory',
  };
}
