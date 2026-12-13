import type { PreferenceCandidate, PreferenceCategory } from './types.js';

export type DecisionLike = {
  id: string;
  problem: string;
  options: readonly string[];
  criteria: readonly string[];
  recommendation: string;
  outcome?: string;
  uncertainties?: readonly string[];
  updatedAt?: string;
  createdAt?: string;
};

export type RejectionLike = {
  id: string;
  fingerprint?: string;
  title?: string;
  rejectionReason?: string;
  state: string;
  updatedAt?: string;
};

export type MemoryLike = {
  id: string;
  text: string;
  status?: string;
  sourceRef?: string;
  updatedAt?: string;
};

const PERSONAL_NOISE = /\b(my (?:wife|husband|kids?|children|birthday|address|phone|ssn|passport)|i live at|credit card)\b/i;
const TEMPORARY = /\b(this (?:time|once|week|sprint)|for now|temporarily|just today|one-off)\b/i;

/**
 * Derive preference *candidates* from durable signals.
 * A single decision never becomes a universal policy by itself.
 */
export function derivePreferenceCandidates(input: {
  decisions?: readonly DecisionLike[];
  planningRejections?: readonly RejectionLike[];
  productRejections?: readonly RejectionLike[];
  memories?: readonly MemoryLike[];
  orgBriefSnippet?: string;
  now: string;
}): PreferenceCandidate[] {
  const out: PreferenceCandidate[] = [];
  const push = (candidate: PreferenceCandidate) => {
    if (PERSONAL_NOISE.test(candidate.statement)) return;
    if (candidate.statement.trim().length < 20) return;
    out.push(candidate);
  };

  // Explicit criteria across 2+ decisions → durable inferred preference.
  const criterionCounts = new Map<string, { count: number; refs: string[]; sample: string }>();
  for (const decision of input.decisions ?? []) {
    for (const criterion of decision.criteria) {
      const key = criterion.toLowerCase().replace(/\s+/g, ' ').trim();
      if (key.length < 12 || TEMPORARY.test(criterion)) continue;
      const row = criterionCounts.get(key) ?? { count: 0, refs: [], sample: criterion.trim() };
      row.count += 1;
      row.refs.push(`workforce/decisions/${decision.id}.json`);
      criterionCounts.set(key, row);
    }
    if (/\b(local[- ]first|on[- ]prem|self[- ]host|no cloud|privacy|open source|cost|cheap|budget)\b/i.test(`${decision.problem} ${decision.recommendation}`)) {
      if (!TEMPORARY.test(decision.recommendation)) {
        push({
          statement: `Decision tendency: ${decision.recommendation.slice(0, 160)}`,
          classification: 'inferred',
          category: categorise(`${decision.problem} ${decision.recommendation}`),
          sourceKind: 'decision',
          strength: 'weak',
          confidence: { level: 'low', provenance: 'decision', note: 'Single decision — hypothesis only until confirmed or repeated.' },
          evidence: [{ kind: 'decision', ref: `workforce/decisions/${decision.id}.json`, note: decision.problem.slice(0, 120), at: decision.updatedAt ?? decision.createdAt ?? input.now }],
        });
      }
    }
  }
  for (const [, row] of criterionCounts) {
    if (row.count < 2) continue;
    push({
      statement: `Recurring decision criterion: ${row.sample}`,
      classification: 'inferred',
      category: categorise(row.sample),
      sourceKind: 'decision',
      strength: row.count >= 3 ? 'moderate' : 'weak',
      confidence: {
        level: row.count >= 3 ? 'medium' : 'low',
        provenance: 'decision',
        note: `Seen in ${row.count} decisions — still inferred until confirmed.`,
      },
      evidence: row.refs.slice(0, 5).map((ref) => ({ kind: 'decision', ref, at: input.now })),
    });
  }

  for (const rejection of [...(input.planningRejections ?? []), ...(input.productRejections ?? [])]) {
    if (rejection.state !== 'rejected' || !rejection.rejectionReason?.trim()) continue;
    if (TEMPORARY.test(rejection.rejectionReason)) continue;
    push({
      statement: `Negative preference from rejection: ${rejection.rejectionReason.trim().slice(0, 200)}`,
      classification: 'inferred',
      category: 'negative',
      sourceKind: rejection.id.startsWith('pe-') || /product/i.test(rejection.id) ? 'product_rejection' : 'planning_rejection',
      strength: 'moderate',
      confidence: { level: 'medium', provenance: 'rejection', note: 'Do not quietly reintroduce this class of proposal.' },
      evidence: [{
        kind: 'rejection',
        ref: rejection.fingerprint ? `fingerprint:${rejection.fingerprint}` : rejection.id,
        note: rejection.title,
        at: rejection.updatedAt ?? input.now,
      }],
      shareWithEmployees: false,
    });
  }

  for (const memory of input.memories ?? []) {
    if (memory.status && !['validated', 'promoted', 'active'].includes(memory.status)) continue;
    if (PERSONAL_NOISE.test(memory.text) || memory.text.length < 24) continue;
    if (!/\b(prefer|always|never|must|avoid|priority|local[- ]first|budget)\b/i.test(memory.text)) continue;
    push({
      statement: memory.text.slice(0, 220),
      classification: 'inferred',
      category: categorise(memory.text),
      sourceKind: 'operational_memory',
      strength: 'weak',
      confidence: { level: 'low', provenance: 'pattern', note: 'From operational memory — confirm before treating as policy.' },
      evidence: [{ kind: 'memory', ref: memory.sourceRef ?? memory.id, at: memory.updatedAt ?? input.now }],
    });
  }

  if (input.orgBriefSnippet?.trim()) {
    const snippet = input.orgBriefSnippet.trim().slice(0, 240);
    if (/\b(prefer|priority|principle|local|privacy|cost|quality)\b/i.test(snippet)) {
      push({
        statement: `Organisation brief signal: ${snippet}`,
        classification: 'inferred',
        category: 'strategy',
        sourceKind: 'org_brief',
        strength: 'moderate',
        confidence: { level: 'medium', provenance: 'author', note: 'Derived from org-brief.md — still confirm for preference registry.' },
        evidence: [{ kind: 'org_brief', ref: 'workforce/org-brief.md', at: input.now }],
        shareWithEmployees: true,
      });
    }
  }

  return out.slice(0, 40);
}

export function categorise(text: string): PreferenceCategory {
  if (/\b(privacy|secret|pii|personal data)\b/i.test(text)) return 'privacy';
  if (/\b(cost|budget|cheap|expensive|subscription|price)\b/i.test(text)) return 'cost';
  if (/\b(risk|safe|cautious|aggressive)\b/i.test(text)) return 'risk';
  if (/\b(automat|manual|hands[- ]off)\b/i.test(text)) return 'automation';
  if (/\b(ui|ux|simple|complex|clutter)\b/i.test(text)) return 'user_experience';
  if (/\b(architect|local[- ]first|cloud|api|schema)\b/i.test(text)) return 'architecture';
  if (/\b(never|avoid|do not|don't)\b/i.test(text)) return 'negative';
  if (/\b(strateg|mission|priority|objective)\b/i.test(text)) return 'strategy';
  if (/\b(communicat|tone|brief|verbose)\b/i.test(text)) return 'communication';
  if (/\b(workflow|process|review|approval)\b/i.test(text)) return 'workflow';
  if (/\b(typescript|python|electron|git|test)\b/i.test(text)) return 'technical';
  return 'other';
}
