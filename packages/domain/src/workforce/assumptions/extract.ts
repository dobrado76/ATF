import type { AssumptionCandidate, AssumptionDomain, AssumptionSubjectRef } from './types.js';

const TRIVIAL = /^(we can|it will|this is|ok|yes|no|maybe)\b/i;
const MAX_FROM_TEXT = 8;

type ExtractContext = {
  domain?: AssumptionDomain;
  subjects?: AssumptionSubjectRef[];
  dependents?: AssumptionSubjectRef[];
  proposingEmployeeId?: string;
  now?: string;
};

/**
 * Extract only materially relevant assumptions from prose.
 * Distinguishes explicit source wording ("the brief assumes") from inferred hedges ("we believe").
 */
export function extractAssumptionsFromText(text: string, ctx: ExtractContext = {}): AssumptionCandidate[] {
  const body = text.replace(/\r\n/g, '\n').trim();
  if (!body) return [];
  const out: AssumptionCandidate[] = [];
  const seen = new Set<string>();

  const push = (statement: string, origin: AssumptionCandidate['origin'], impact: AssumptionCandidate['impactIfIncorrect'] = 'medium') => {
    const cleaned = statement.replace(/\s+/g, ' ').trim().replace(/^[-*•]\s*/, '');
    if (cleaned.length < 24 || cleaned.length > 400) return;
    if (TRIVIAL.test(cleaned)) return;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push({
      statement: cleaned.charAt(0).toUpperCase() + cleaned.slice(1),
      origin,
      domain: ctx.domain ?? 'other',
      impactIfIncorrect: impact,
      confidence: { level: origin === 'source' ? 'medium' : 'low', provenance: 'author', note: origin === 'inferred' ? 'Inferred by the author — not a source claim.' : 'Stated in source text.' },
      validationMethod: 'Gather evidence that would confirm or refute this claim.',
      reviewTriggers: ['on_evidence_change', 'on_decision_review'],
      ...(ctx.subjects ? { subjects: ctx.subjects } : {}),
      ...(ctx.dependents ? { dependents: ctx.dependents } : {}),
      ...(ctx.proposingEmployeeId ? { proposingEmployeeId: ctx.proposingEmployeeId } : {}),
    });
  };

  // Explicit source assumptions
  const sourcePatterns = [
    /\b(?:the (?:brief|spec(?:ification)?|document|source|paper|api(?: documentation)?) (?:assumes?|presumes?|requires?))\s+([^.\n]{20,200})/gi,
    /\b(?:(?:API|api) documentation assumes?)\s+([^.\n]{20,200})/gi,
    /\b(?:according to [^,]{3,40},\s*)([^.\n]{20,200})/gi,
    /\b(?:given that|provided that)\s+([^.\n]{20,200})/gi,
    /\b(?:that assumes?|architecture (?:that )?assumes?)\s+([^.\n]{20,200})/gi,
  ];
  for (const pattern of sourcePatterns) {
    for (const match of body.matchAll(pattern)) push(match[1] ?? match[0]!, 'source', 'high');
  }

  // Author-inferred / hedged assumptions
  const inferredPatterns = [
    /\b(?:we (?:assume|believe|expect|presume)|assuming that|it is assumed that|our assumption is that)\s+([^.\n]{20,200})/gi,
    /\b(?:uncertain(?:ty)? (?:about|whether)|unresolved (?:whether|if)|open question[: ]+)\s*([^.\n]{20,200})/gi,
    /\b(?:if)\s+([^.\n]{15,120})\s+(?:then|we can|this will)\b/gi,
  ];
  for (const pattern of inferredPatterns) {
    for (const match of body.matchAll(pattern)) push(match[1] ?? match[0]!, 'inferred', /critical|block|depend|api|security|budget|cli|cursor/i.test(match[0]!) ? 'high' : 'medium');
  }

  return out.slice(0, MAX_FROM_TEXT);
}

/** Promote Decision Journal uncertainty strings into assumption candidates. */
export function extractAssumptionsFromDecision(input: {
  decisionId: string;
  problem: string;
  uncertainties: readonly string[];
  evidence?: readonly string[];
  employeeId?: string;
  now: string;
}): AssumptionCandidate[] {
  const subjects: AssumptionSubjectRef[] = [{ kind: 'decision', id: input.decisionId, title: input.problem.slice(0, 80) }];
  const fromText = extractAssumptionsFromText([input.problem, ...input.uncertainties].join('\n'), {
    domain: 'decision',
    subjects,
    dependents: subjects,
    proposingEmployeeId: input.employeeId,
  });
  const fromList = input.uncertainties
    .map((item) => item.trim())
    .filter((item) => item.length >= 16)
    .slice(0, 6)
    .map((statement): AssumptionCandidate => ({
      statement,
      origin: 'manual',
      domain: 'decision',
      impactIfIncorrect: 'high',
      confidence: { level: 'unknown', provenance: 'author', note: 'Recorded as a decision uncertainty — not a probability.' },
      validationMethod: 'Resolve with evidence before treating the decision as settled.',
      reviewTriggers: ['on_evidence_change', 'on_decision_review'],
      subjects,
      dependents: subjects,
      evidence: (input.evidence ?? []).slice(0, 4).map((ref) => ({ kind: 'decision_evidence', ref, polarity: 'supporting' as const, at: input.now })),
      ...(input.employeeId ? { proposingEmployeeId: input.employeeId } : {}),
    }));
  const seen = new Set(fromText.map((item) => item.statement.toLowerCase()));
  return [...fromText, ...fromList.filter((item) => !seen.has(item.statement.toLowerCase()))].slice(0, MAX_FROM_TEXT);
}

/** Critical assumptions for a Work Specification from its request/objective/requirements. */
export function extractAssumptionsFromWork(input: {
  workSpecId: string;
  title: string;
  request: string;
  objective: string;
  requirements?: readonly string[];
  workKind?: string;
  proposingEmployeeId?: string;
  now: string;
}): AssumptionCandidate[] {
  const subjects: AssumptionSubjectRef[] = [{ kind: 'work_spec', id: input.workSpecId, title: input.title }];
  const domain: AssumptionDomain = input.workKind === 'software' || input.workKind === 'operations' ? 'technical'
    : input.workKind === 'research' ? 'research'
      : input.workKind === 'marketing' ? 'market'
        : 'other';
  const blob = [input.request, input.objective, ...(input.requirements ?? [])].join('\n');
  const extracted = extractAssumptionsFromText(blob, {
    domain,
    subjects,
    dependents: subjects,
    proposingEmployeeId: input.proposingEmployeeId,
  });
  // Software work without explicit hedges still carries a material environment assumption when APIs/tools are named.
  if (input.workKind === 'software' && /\b(api|sdk|library|provider|cursor|cli)\b/i.test(blob) && extracted.length < 2) {
    extracted.push({
      statement: 'Required external tools and APIs named in the request remain available and behave as documented.',
      origin: 'inferred',
      domain: 'technical',
      impactIfIncorrect: 'high',
      confidence: { level: 'low', provenance: 'author', note: 'Inferred from named tools — not verified.' },
      validationMethod: 'Confirm tool/API availability with a Health Check or a dry-run before consequential steps.',
      reviewTriggers: ['on_evidence_change', 'on_work_start'],
      subjects,
      dependents: subjects,
      ...(input.proposingEmployeeId ? { proposingEmployeeId: input.proposingEmployeeId } : {}),
    });
  }
  return extracted.slice(0, MAX_FROM_TEXT);
}
