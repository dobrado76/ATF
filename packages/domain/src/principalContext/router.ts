/**
 * Selective, task-aware, permission-enforced Context Router & Context Preview
 * for Principal Context Vaults (Part F & Part I5).
 *
 * Key guarantees:
 * 1. Backend access filtering runs BEFORE scoring or snippet extraction.
 * 2. Routine technical / support tasks abstain (`shouldUsePersonalContext: false`)
 *    instead of injecting personal philosophy or lived-experience reflections.
 * 3. Highly sensitive notes (e.g. `08-Personal-Experience/It-Is-Hard-to-Be-Me.md`)
 *    are only eligible when BOTH task-relevant (`personal-reflection` or explicit consent)
 *    AND authorised by the vault's access policy.
 * 4. Preserves epistemic labels (`explicit-statement` vs `interpretive-synthesis` vs `mixed`)
 *    and enforces temporal override precedence when `currentExplicitInstruction` is supplied.
 */

import { tokenize } from '../search/semantic.js';
import { filterAuthorisedNotes } from './access.js';
import { detectTemporalConflicts } from './review.js';
import type {
  ContextPreviewResult,
  ContextRouteRequest,
  EvidenceBasis,
  OwnerReviewStore,
  PrincipalAccessPolicy,
  PrincipalCallerContext,
  PrincipalNote,
  RetrievalTaskCategory,
  SelectedContextExcerpt,
} from './types.js';

const AUTHORITY_NOTICE =
  'Principal Context informs how authorised advisers understand and collaborate with the principal. ' +
  'Organisational Context Seeds, live permissions, policies, current explicit user instructions, source code, and tests remain authoritative.';

const TECHNICAL_EXECUTION_RE =
  /\b(typescript|compile error|compiler|build fail|failing build|syntax error|eslint|prettier|format code|database migration|sql migration|unit test|jest|vitest|stack trace|npm install|webpack|vite|dockerfile|css bug|null pointer|typecheck|fix the .* build|fix this .* error|refactor function)\b/i;

const ROUTINE_SUPPORT_RE =
  /\b(customer support|support ticket|password reset|billing inquiry|refund request|shipping status|marketing blast|newsletter copy|invoice lookup|onboarding email)\b/i;

const PERSONAL_REFLECTION_RE =
  /\b(personal experience|hard to be me|lived experience|intellectual isolation|feeling misunderstood|feeling alone|cost of continuous complexity|emotional weight|articulate this difficult personal|reflect on my own experience|personal reflection)\b/i;

const STRATEGIC_ADVICE_RE =
  /\b(worth pursuing|business opportunity|strategic|strategy|long[- ]term|long horizon|stewardship|should i pursue|direction|mission|vision|decision|jev|evaluate whether|new venture|new project|prioritise|prioritize|trade[- ]?off)\b/i;

const IDEA_EXPLORATION_RE =
  /\b(architecture|architectural|challenge my|challenge assumptions|critical dialogue|review this proposal|systems architecture|conceptual unity|creative|imagination|explore|breakthrough|interdisciplinary|rigor|engineering proposal|design review)\b/i;

const COMMUNICATION_RE =
  /\b(explain .* to the team|communicate|communication|present to|articulate .* concept|tone|corrections|collaboration contract|feedback style|how should i explain)\b/i;

const RESOURCE_PLANNING_RE =
  /\b(finite resources|resource economics|budget|time|attention|information overload|capacity|sustainability|practical constraints|bandwidth|overcommitted|workload)\b/i;

const RESEARCH_DISCUSSION_RE =
  /\b(research|scientific rigor|intellectual humility|hypothesis|epistemic|evidence status|falsifiable|methodology|curiosity)\b/i;

const CATEGORY_AFFINITY: Record<RetrievalTaskCategory, string[]> = {
  'strategic-advice': [
    'long-horizon',
    'vision-versus-finite-resources',
    'success-beyond-status',
    'decision-making-and-jev',
    'meaning-purpose',
    'values',
    'tensions',
    'practical-constraints',
  ],
  'idea-exploration': [
    'critical-dialogue',
    'systems-architecture',
    'scientific-rigor',
    'collaboration-contract',
    'pragmatic-engineering',
    'exploration-versus-commitment',
    'interdisciplinary',
    'curiosity',
    'creative-imagination',
  ],
  communication: [
    'communication-style',
    'interdisciplinary',
    'systems-architecture',
    'collaboration-contract',
    'breadth-versus-cohesion',
    'presence-depth',
  ],
  'resource-planning': [
    'practical-constraints',
    'vision-versus-finite-resources',
    'time-attention',
    'recurring-tensions',
    'autonomy-and-authority',
    'exploration-versus-commitment',
  ],
  'research-discussion': [
    'scientific-rigor',
    'curiosity',
    'interdisciplinary',
    'systems-architecture',
    'evidence-status',
    'evolution-and-revisability',
  ],
  'personal-reflection': [
    'it-is-hard-to-be-me',
    'personal-experience',
    'connection-and-intellectual-companionship',
    'connection-as-a-three-dimensional-value',
    'presence-depth',
    'recurring-tensions',
  ],
  'technical-execution': [],
  'routine-support': [],
};

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

export function classifyTaskForPrincipalContext(taskObjective: string): {
  category: RetrievalTaskCategory;
  shouldUsePersonalContext: boolean;
  allowHighlySensitiveForTask: boolean;
  abstainReason?: string;
} {
  const q = taskObjective.trim();
  if (!q) {
    return {
      category: 'routine-support',
      shouldUsePersonalContext: false,
      allowHighlySensitiveForTask: false,
      abstainReason: 'No task objective provided; skipping personal context retrieval.',
    };
  }

  // Personal reflection check first when explicitly personal/lived-experience focused.
  if (PERSONAL_REFLECTION_RE.test(q)) {
    return {
      category: 'personal-reflection',
      shouldUsePersonalContext: true,
      allowHighlySensitiveForTask: true,
    };
  }

  // Negative gating: routine technical execution or support should NOT pull personal philosophy.
  if (TECHNICAL_EXECUTION_RE.test(q) && !IDEA_EXPLORATION_RE.test(q) && !STRATEGIC_ADVICE_RE.test(q)) {
    return {
      category: 'technical-execution',
      shouldUsePersonalContext: false,
      allowHighlySensitiveForTask: false,
      abstainReason:
        'Routine technical execution task detected. Rely on source code, tests, compiler output, and repository documentation rather than personal context.',
    };
  }

  if (ROUTINE_SUPPORT_RE.test(q)) {
    return {
      category: 'routine-support',
      shouldUsePersonalContext: false,
      allowHighlySensitiveForTask: false,
      abstainReason:
        'Routine operational/customer-support task detected. Personal principal context is not appropriate for ordinary support or external messaging.',
    };
  }

  if (IDEA_EXPLORATION_RE.test(q)) {
    return {
      category: 'idea-exploration',
      shouldUsePersonalContext: true,
      allowHighlySensitiveForTask: false,
    };
  }

  if (COMMUNICATION_RE.test(q)) {
    return {
      category: 'communication',
      shouldUsePersonalContext: true,
      allowHighlySensitiveForTask: false,
    };
  }

  if (RESOURCE_PLANNING_RE.test(q)) {
    return {
      category: 'resource-planning',
      shouldUsePersonalContext: true,
      allowHighlySensitiveForTask: false,
    };
  }

  if (STRATEGIC_ADVICE_RE.test(q)) {
    return {
      category: 'strategic-advice',
      shouldUsePersonalContext: true,
      allowHighlySensitiveForTask: false,
    };
  }

  if (RESEARCH_DISCUSSION_RE.test(q)) {
    return {
      category: 'research-discussion',
      shouldUsePersonalContext: true,
      allowHighlySensitiveForTask: false,
    };
  }

  // Default: abstain unless the query actually matches substantive principal context tokens.
  return {
    category: 'strategic-advice',
    shouldUsePersonalContext: true,
    allowHighlySensitiveForTask: false,
  };
}

function buildEpistemicWarning(note: PrincipalNote): string | undefined {
  const parts: string[] = [];
  if (note.frontmatter.review === 'owner-review-required') {
    parts.push('Status is owner-review-required (not yet owner-confirmed).');
  }
  if (note.frontmatter.basis === 'interpretive-synthesis') {
    parts.push('Interpretive synthesis — treat as a working hypothesis, not an established personal fact.');
  } else if (note.frontmatter.basis === 'mixed') {
    parts.push(
      'Mixed evidence — distinguish direct principal statements from editorial interpretations or assistant-authored metaphors.',
    );
  } else if (note.frontmatter.basis === 'recurring-observation') {
    parts.push('Recurring observation inferred across prior interactions — remain open to owner correction.');
  } else if (note.frontmatter.basis === 'curated-synthesis') {
    parts.push('Curated editorial synthesis — verify against current explicit owner instructions.');
  }
  return parts.length > 0 ? parts.join(' ') : undefined;
}

function selectBoundedExcerpt(
  note: PrincipalNote,
  queryTokens: ReadonlySet<string>,
  maxChars = 900,
): { sectionHeading?: string; excerpt: string } {
  if (note.sections.length === 0) {
    const text = note.body.trim();
    return { excerpt: text.length > maxChars ? `${text.slice(0, maxChars - 1).trimEnd()}…` : text };
  }

  // Score sections to pick the most relevant bounded excerpt (preferring explicit-statement sections on ties).
  let best = note.sections[0]!;
  let bestScore = -1;
  for (const sec of note.sections) {
    if (/^related notes$/i.test(sec.heading)) continue;
    const secTokens = tokenize(`${sec.heading} ${sec.text}`);
    let hits = 0;
    for (const tok of secTokens) {
      if (queryTokens.has(tok)) hits += 1;
    }
    const basisBonus = sec.epistemicHint === 'explicit-statement' ? 0.5 : 0;
    const score = hits + basisBonus;
    if (score > bestScore) {
      bestScore = score;
      best = sec;
    }
  }

  // For mixed sensitive notes like It-Is-Hard-to-Be-Me.md, also preserve epistemic boundary section if space allows.
  let combined = `### ${best.heading}\n${best.text.trim()}`;
  const confirmedSection = note.sections.find(
    (s) => s.id !== best.id && /what the user actually confirmed|source and evidence limits/i.test(s.heading),
  );
  if (confirmedSection && combined.length + confirmedSection.text.length < maxChars + 250) {
    combined = `${combined}\n\n### ${confirmedSection.heading}\n${confirmedSection.text.trim()}`;
  }

  if (combined.length > maxChars) {
    combined = `${combined.slice(0, maxChars - 1).trimEnd()}…`;
  }
  return { sectionHeading: best.heading, excerpt: combined };
}

/**
 * Route and preview selective Principal Context for a given task and caller.
 * Enforces permissions BEFORE any scoring or excerpt extraction.
 */
export function routePrincipalContext(input: {
  vaultId: string;
  policy: PrincipalAccessPolicy;
  notes: readonly PrincipalNote[];
  reviewStore?: OwnerReviewStore;
  request: ContextRouteRequest;
}): ContextPreviewResult {
  const { vaultId, policy, notes, request } = input;
  const classification = classifyTaskForPrincipalContext(request.taskObjective);
  const allowHighlySensitiveForTask =
    classification.allowHighlySensitiveForTask || Boolean(request.includeSensitiveIfRelevant);

  // Detect temporal conflicts if the caller supplied a current explicit instruction.
  const temporalConflicts = request.currentExplicitInstruction
    ? detectTemporalConflicts(vaultId, notes, request.currentExplicitInstruction)
    : [];
  const conflictByDocId = new Map(temporalConflicts.map((c) => [c.docId, c]));

  // Abstain immediately on routine technical/support tasks unless explicitly overridden via categoryFilter.
  if (!classification.shouldUsePersonalContext && (!request.categoryFilter || request.categoryFilter.length === 0)) {
    return {
      vaultId,
      businessLibraryId: policy.businessLibraryId,
      taskCategory: classification.category,
      shouldUsePersonalContext: false,
      abstainReason: classification.abstainReason,
      authorityNotice: AUTHORITY_NOTICE,
      policyEpoch: policy.policyEpoch,
      selected: [],
      excludedCount: notes.length,
      deniedCount: 0,
      totalEstimatedTokens: 0,
      temporalConflicts,
    };
  }

  // Backend permission enforcement BEFORE retrieval.
  const { permitted, denied } = filterAuthorisedNotes(policy, notes, request.caller, {
    allowHighlySensitiveForTask,
  });

  // Never retrieve administrative/index/review meta-files as agent personality context unless explicitly filtered.
  const hasExplicitCategoryFilter = Boolean(request.categoryFilter && request.categoryFilter.length > 0);
  const candidates = permitted.filter((note) => {
    if (note.frontmatter.review === 'rejected') return false;
    if (!hasExplicitCategoryFilter) {
      if (note.fileName.toLowerCase() === 'readme.md') return false;
      if (/^(00-start|90-review)\//i.test(note.relativePath)) return false;
      if (note.frontmatter.category.toLowerCase() === 'governance') return false;
    } else {
      const wanted = request.categoryFilter!.map((c) => c.toLowerCase());
      if (!wanted.includes(note.frontmatter.category.toLowerCase())) return false;
    }
    if (request.requiredBasis && request.requiredBasis.length > 0) {
      if (!request.requiredBasis.includes(note.frontmatter.basis)) return false;
    }
    // Extra safeguard: never select highly-sensitive notes unless task is personal-reflection or explicitly consented.
    if (note.sensitivity === 'highly-sensitive' && !allowHighlySensitiveForTask && !request.caller.explicitSensitiveConsent) {
      return false;
    }
    return true;
  });

  const queryTokens = new Set(tokenize(request.taskObjective));
  const affinities = CATEGORY_AFFINITY[classification.category] ?? [];

  const scored: Array<{ note: PrincipalNote; score: number; reason: string }> = [];
  for (const note of candidates) {
    const pathAndTitle = `${note.relativePath} ${note.frontmatter.title} ${note.frontmatter.category} ${note.frontmatter.tags.join(' ')}`.toLowerCase();
    let score = 0;
    const reasons: string[] = [];

    for (let idx = 0; idx < affinities.length; idx += 1) {
      const aff = affinities[idx]!;
      if (pathAndTitle.includes(aff)) {
        const weight = idx < 4 ? 5.6 - idx * 0.15 : 3.2;
        score += weight;
        reasons.push(`matches ${classification.category} affinity (${aff})`);
        break;
      }
    }

    const titleTokens = new Set(tokenize(`${note.frontmatter.title} ${note.frontmatter.tags.join(' ')}`));
    let titleHits = 0;
    for (const tok of queryTokens) {
      if (titleTokens.has(tok)) titleHits += 1;
    }
    if (titleHits > 0) {
      score += titleHits * 2.5;
      reasons.push(`title/tag overlap (${titleHits} term${titleHits === 1 ? '' : 's'})`);
    }

    const bodyTokens = new Set(tokenize(note.body));
    let bodyHits = 0;
    for (const tok of queryTokens) {
      if (bodyTokens.has(tok)) bodyHits += 1;
    }
    if (bodyHits > 0) {
      score += Math.min(bodyHits, 6) * 0.7;
      reasons.push(`content relevance (${bodyHits} term${bodyHits === 1 ? '' : 's'})`);
    }

    // Prefer explicit statements slightly over purely interpretive synthesis on ties.
    if (note.frontmatter.basis === 'explicit-statement') score += 0.6;
    else if (note.frontmatter.basis === 'recurring-observation') score += 0.3;

    // Demote superseded notes slightly if a temporal conflict applies.
    if (note.frontmatter.review === 'superseded' || conflictByDocId.has(note.docId)) {
      score -= 0.5;
    }

    if (score >= 2.0) {
      scored.push({
        note,
        score: Number(score.toFixed(2)),
        reason: reasons.join('; ') || `Relevant to ${classification.category}`,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.note.relativePath.localeCompare(b.note.relativePath));

  const maxNotes = Math.max(1, Math.min(request.maxNotes ?? 4, 8));
  const maxTokens = Math.max(200, Math.min(request.maxTokens ?? 1200, 4000));
  const selected: SelectedContextExcerpt[] = [];
  let totalTokens = 0;

  for (const item of scored) {
    if (selected.length >= maxNotes) break;
    const { sectionHeading, excerpt } = selectBoundedExcerpt(item.note, queryTokens, 850);
    const est = estimateTokens(excerpt);
    if (selected.length > 0 && totalTokens + est > maxTokens) break;

    const conflict = conflictByDocId.get(item.note.docId);
    selected.push({
      docId: item.note.docId,
      relativePath: item.note.relativePath,
      title: item.note.frontmatter.title,
      category: item.note.frontmatter.category,
      basis: item.note.frontmatter.basis,
      review: item.note.frontmatter.review,
      sensitivity: item.note.sensitivity,
      updated: item.note.frontmatter.updated,
      sectionHeading,
      excerpt,
      estimatedTokens: est,
      relevanceScore: item.score,
      selectionReason: item.reason,
      epistemicWarning: buildEpistemicWarning(item.note),
      supersededConflict: conflict
        ? {
            conflictId: conflict.conflictId,
            currentInstruction: conflict.currentInstruction,
            note: 'Current explicit principal instruction takes precedence over this earlier note; flagged for review.',
          }
        : undefined,
    });
    totalTokens += est;
  }

  return {
    vaultId,
    businessLibraryId: policy.businessLibraryId,
    taskCategory: classification.category,
    shouldUsePersonalContext: selected.length > 0,
    abstainReason:
      selected.length === 0
        ? denied.length > 0 && permitted.length === 0
          ? 'Caller is not authorised to retrieve personal context from this vault.'
          : 'No sufficiently relevant personal-context notes matched this task.'
        : undefined,
    authorityNotice: AUTHORITY_NOTICE,
    policyEpoch: policy.policyEpoch,
    selected,
    excludedCount: Math.max(0, permitted.length - selected.length),
    deniedCount: denied.length,
    totalEstimatedTokens: totalTokens,
    temporalConflicts,
  };
}

export type PrincipalSearchResultItem = {
  docId: string;
  relativePath: string;
  title: string;
  category: string;
  basis: EvidenceBasis;
  review: PrincipalNote['frontmatter']['review'];
  access: PrincipalNote['frontmatter']['access'];
  sensitivity: PrincipalNote['sensitivity'];
  tags: string[];
  score: number;
  snippet: string;
};

/**
 * Permission-filtered search across Principal Context notes.
 * Unauthorised notes are stripped BEFORE scoring so snippets can never leak.
 */
export function searchPrincipalNotes(input: {
  policy: PrincipalAccessPolicy;
  notes: readonly PrincipalNote[];
  caller: PrincipalCallerContext;
  query?: string;
  category?: string;
  basis?: EvidenceBasis;
  review?: PrincipalNote['frontmatter']['review'];
  tag?: string;
  limit?: number;
}): { results: PrincipalSearchResultItem[]; deniedCount: number } {
  const { permitted, denied } = filterAuthorisedNotes(input.policy, input.notes, input.caller, {
    allowHighlySensitiveForTask: Boolean(input.caller.explicitSensitiveConsent),
  });

  const q = (input.query ?? '').trim();
  const qLower = q.toLowerCase();
  const qTokens = new Set(tokenize(q));
  const items: PrincipalSearchResultItem[] = [];

  for (const note of permitted) {
    if (input.category && note.frontmatter.category.toLowerCase() !== input.category.toLowerCase()) continue;
    if (input.basis && note.frontmatter.basis !== input.basis) continue;
    if (input.review && note.frontmatter.review !== input.review) continue;
    if (input.tag && !note.frontmatter.tags.some((t) => t.toLowerCase() === input.tag!.toLowerCase())) continue;

    let score = 1;
    if (q) {
      const titleLower = note.frontmatter.title.toLowerCase();
      const bodyLower = note.body.toLowerCase();
      const phraseHit = titleLower.includes(qLower) || bodyLower.includes(qLower);
      const noteTokens = new Set(tokenize(`${note.frontmatter.title} ${note.frontmatter.tags.join(' ')} ${note.body}`));
      let tokenHits = 0;
      for (const tok of qTokens) {
        if (noteTokens.has(tok)) tokenHits += 1;
      }
      if (!phraseHit && tokenHits === 0) continue;
      score = (phraseHit ? 5 : 0) + tokenHits * 1.5;
    }

    const snippetSource = note.body.replace(/\s+/g, ' ').trim();
    let snippet = snippetSource.slice(0, 220);
    if (qLower) {
      const idx = snippetSource.toLowerCase().indexOf(qLower);
      if (idx >= 0) {
        const start = Math.max(0, idx - 70);
        snippet = `${start > 0 ? '…' : ''}${snippetSource.slice(start, start + 220)}`;
      }
    }
    if (snippet.length >= 220) snippet = `${snippet.trimEnd()}…`;

    items.push({
      docId: note.docId,
      relativePath: note.relativePath,
      title: note.frontmatter.title,
      category: note.frontmatter.category,
      basis: note.frontmatter.basis,
      review: note.frontmatter.review,
      access: note.frontmatter.access,
      sensitivity: note.sensitivity,
      tags: note.frontmatter.tags,
      score: Number(score.toFixed(2)),
      snippet,
    });
  }

  items.sort((a, b) => b.score - a.score || a.relativePath.localeCompare(b.relativePath));
  return {
    results: items.slice(0, input.limit ?? 50),
    deniedCount: denied.length,
  };
}
