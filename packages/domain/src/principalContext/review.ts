/**
 * Owner Review Queue, claim-level review history, temporal conflict detection,
 * and controlled agent update proposals (Part H & Part K3).
 */

import { joinFrontmatter, splitFrontmatter } from '../wiki/frontmatter.js';
import { newId } from '../wiki/paths.js';
import type {
  ClaimReviewDecision,
  EvidenceBasis,
  OwnerReviewStore,
  PrincipalNote,
  PrincipalUpdateProposal,
  ReviewState,
  TemporalConflictRecord,
} from './types.js';

export type ReviewQueueItem = {
  docId: string;
  relativePath: string;
  title: string;
  category: string;
  basis: EvidenceBasis;
  review: ReviewState;
  sensitivity: PrincipalNote['sensitivity'];
  priorityFromQueueNote: boolean;
  sections: Array<{ id: string; heading: string; epistemicHint: EvidenceBasis }>;
  decisionCount: number;
  lastDecision?: ClaimReviewDecision;
};

export function createEmptyReviewStore(vaultId: string, now = new Date().toISOString()): OwnerReviewStore {
  return {
    vaultId,
    decisions: [],
    conflicts: [],
    proposals: [],
    updatedAt: now,
  };
}

/**
 * Build an actionable Owner Review Queue from `90-Review/Owner-Review-Queue.md`
 * (when present) plus all notes with `review: owner-review-required` or unresolved claims.
 */
export function buildOwnerReviewQueue(
  notes: readonly PrincipalNote[],
  store: OwnerReviewStore,
): ReviewQueueItem[] {
  const queueNote = notes.find(
    (n) =>
      /90-review\/owner-review-queue\.md$/i.test(n.relativePath) ||
      n.frontmatter.category.toLowerCase() === 'review',
  );
  const priorityDocIds = new Set<string>(
    (queueNote?.links ?? []).map((l) => l.resolvedDocId).filter((id): id is string => Boolean(id)),
  );

  const items: ReviewQueueItem[] = [];
  for (const note of notes) {
    if (note.docId === queueNote?.docId) continue;
    const decisions = store.decisions.filter((d) => d.docId === note.docId);
    const lastDecision = decisions[decisions.length - 1];
    const effectiveReview = lastDecision && !lastDecision.claimRef ? lastDecision.newState : note.frontmatter.review;
    const isPriority = priorityDocIds.has(note.docId);
    if (effectiveReview === 'owner-review-required' || effectiveReview === 'unresolved' || isPriority) {
      items.push({
        docId: note.docId,
        relativePath: note.relativePath,
        title: note.frontmatter.title,
        category: note.frontmatter.category,
        basis: note.frontmatter.basis,
        review: effectiveReview,
        sensitivity: note.sensitivity,
        priorityFromQueueNote: isPriority,
        sections: note.sections.map((s) => ({ id: s.id, heading: s.heading, epistemicHint: s.epistemicHint })),
        decisionCount: decisions.length,
        lastDecision,
      });
    }
  }

  items.sort((a, b) => {
    if (a.priorityFromQueueNote !== b.priorityFromQueueNote) return a.priorityFromQueueNote ? -1 : 1;
    if (a.sensitivity === 'highly-sensitive' && b.sensitivity !== 'highly-sensitive') return -1;
    if (b.sensitivity === 'highly-sensitive' && a.sensitivity !== 'highly-sensitive') return 1;
    return a.relativePath.localeCompare(b.relativePath);
  });
  return items;
}

/**
 * Record an owner review decision at either note level or specific claim/section level.
 * Never silently erases historical decisions; preserves full audit trail.
 * When reviewing at note level (no `claimRef`), returns updated Markdown with updated `review` frontmatter.
 */
export function recordOwnerReviewDecision(
  store: OwnerReviewStore,
  note: PrincipalNote,
  input: {
    newState: ReviewState;
    newBasis?: EvidenceBasis;
    claimRef?: string;
    claimExcerpt?: string;
    revisedText?: string;
    clarification?: string;
    reason: string;
    reviewer: string;
    now?: string;
  },
): { store: OwnerReviewStore; decision: ClaimReviewDecision; updatedMarkdown?: string } {
  const now = input.now ?? new Date().toISOString();
  const decision: ClaimReviewDecision = {
    decisionId: newId('pcrev'),
    vaultId: store.vaultId,
    docId: note.docId,
    relativePath: note.relativePath,
    claimRef: input.claimRef,
    claimExcerpt: input.claimExcerpt,
    previousState: note.frontmatter.review,
    newState: input.newState,
    previousBasis: note.frontmatter.basis,
    newBasis: input.newBasis,
    revisedText: input.revisedText,
    clarification: input.clarification,
    reason: input.reason,
    reviewer: input.reviewer,
    decidedAt: now,
  };

  let updatedMarkdown: string | undefined;
  if (!input.claimRef) {
    const { data, body } = splitFrontmatter(note.rawMarkdown);
    const nextData: Record<string, unknown> = {
      ...data,
      review: input.newState,
      updated: now.slice(0, 10),
    };
    if (input.newBasis) nextData.basis = input.newBasis;
    let nextBody = body;
    if (input.clarification && input.clarification.trim()) {
      nextBody = `${body.trimEnd()}\n\n## Owner Clarification (${now.slice(0, 10)})\n\n${input.clarification.trim()}\n`;
    }
    updatedMarkdown = joinFrontmatter(nextData, nextBody);
  }

  return {
    store: {
      ...store,
      decisions: [...store.decisions, decision],
      updatedAt: now,
    },
    decision,
    updatedMarkdown,
  };
}

/**
 * Detect potential temporal conflicts when a current explicit principal instruction
 * contradicts an older note (e.g. changing communication style, horizon, or preference).
 * Never rewrites the older note autonomously; flags it for owner review while ensuring
 * the current explicit instruction takes precedence.
 */
export function detectTemporalConflicts(
  vaultId: string,
  notes: readonly PrincipalNote[],
  currentExplicitInstruction: string,
  now = new Date().toISOString(),
): TemporalConflictRecord[] {
  const trimmed = currentExplicitInstruction.trim();
  if (!trimmed) return [];

  const lower = trimmed.toLowerCase();
  const overrideSignals =
    /\b(actually|instead|from now on|ignore|override|no longer|prefer not to|don't|do not|skip|brief|short|concise|stop|changed my mind|unlike before)\b/i.test(
      lower,
    );
  if (!overrideSignals) return [];

  const conflicts: TemporalConflictRecord[] = [];
  const topicMatchers: Array<{ re: RegExp; categoryHints: string[]; summary: string }> = [
    {
      re: /\b(brief|short|concise|tldr|summary only|bullet|no deep dive|skip the nuance|communication)\b/i,
      categoryHints: ['collaboration', 'communication'],
      summary: 'Communication depth / style preference',
    },
    {
      re: /\b(challenge|pushback|critical|agree with me|don't push back|no critique)\b/i,
      categoryHints: ['collaboration'],
      summary: 'Critical dialogue / challenge preference',
    },
    {
      re: /\b(short[- ]term|quick win|fast cash|ignore long[- ]horizon|status)\b/i,
      categoryHints: ['values'],
      summary: 'Long-horizon / values preference',
    },
    {
      re: /\b(jev|decision|intuition|gut feel)\b/i,
      categoryHints: ['collaboration', 'judgment'],
      summary: 'Decision-making / JEV preference',
    },
    {
      re: /\b(budget|resource|scope|commit|explore|focus)\b/i,
      categoryHints: ['tensions', 'practical'],
      summary: 'Resource / exploration-commitment preference',
    },
  ];

  for (const matcher of topicMatchers) {
    if (!matcher.re.test(lower)) continue;
    for (const note of notes) {
      const haystack = `${note.relativePath} ${note.frontmatter.category} ${note.frontmatter.title}`.toLowerCase();
      if (matcher.categoryHints.some((h) => haystack.includes(h))) {
        conflicts.push({
          conflictId: newId('pcconf'),
          vaultId,
          docId: note.docId,
          relativePath: note.relativePath,
          olderStatement: `${note.frontmatter.title} (${matcher.summary}, updated ${note.frontmatter.updated ?? 'unknown'})`,
          currentInstruction: trimmed,
          detectedAt: now,
          status: 'open',
        });
      }
    }
  }

  // Deduplicate by docId
  const seen = new Set<string>();
  return conflicts.filter((c) => {
    if (seen.has(c.docId)) return false;
    seen.add(c.docId);
    return true;
  });
}

/**
 * Controlled enrichment: agents may PROPOSE updates, clarifications, or superseding statements,
 * but never directly rewrite canonical personal-context notes without owner approval.
 */
export function addPrincipalUpdateProposal(
  store: OwnerReviewStore,
  input: {
    kind: PrincipalUpdateProposal['kind'];
    targetPath?: string;
    proposedTitle: string;
    proposedContent: string;
    rationale: string;
    proposedBy: string;
    now?: string;
  },
): { store: OwnerReviewStore; proposal: PrincipalUpdateProposal } {
  const now = input.now ?? new Date().toISOString();
  const proposal: PrincipalUpdateProposal = {
    proposalId: newId('pcprop'),
    vaultId: store.vaultId,
    kind: input.kind,
    targetPath: input.targetPath,
    proposedTitle: input.proposedTitle,
    proposedContent: input.proposedContent,
    rationale: input.rationale,
    proposedBy: input.proposedBy,
    proposedAt: now,
    status: 'pending-owner-review',
  };
  return {
    store: {
      ...store,
      proposals: [...store.proposals, proposal],
      updatedAt: now,
    },
    proposal,
  };
}

export function decidePrincipalUpdateProposal(
  store: OwnerReviewStore,
  proposalId: string,
  decision: 'approved' | 'rejected',
  reviewer: string,
  reviewNote?: string,
  now = new Date().toISOString(),
): OwnerReviewStore {
  return {
    ...store,
    proposals: store.proposals.map((p) =>
      p.proposalId === proposalId
        ? { ...p, status: decision, reviewedAt: now, reviewedBy: reviewer, reviewNote }
        : p,
    ),
    updatedAt: now,
  };
}
