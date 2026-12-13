import { tokenize } from '../search/semantic.js';
import type { RerankerMode, SeedPassage } from './types.js';

export type HybridCandidate = {
  passage: SeedPassage;
  lexicalScore: number;
  semanticScore: number;
  graphScore: number;
  rrfScore: number;
  rerankScore?: number;
  finalScore: number;
  exactMatch: boolean;
  selectionReason: string;
};

/**
 * Reciprocal Rank Fusion across lexical, semantic, and graph hit lists,
 * with optional lightweight reranking (skipped when exact lookup suffices).
 */
export function fuseHybridCandidates(input: {
  query: string;
  passagesById: ReadonlyMap<string, SeedPassage>;
  lexicalHits: ReadonlyArray<{ passageId: string; score: number; exactMatch: boolean }>;
  semanticHits: ReadonlyArray<{ passageId: string; score: number }>;
  graphScores: ReadonlyMap<string, number>;
  rerankerMode?: RerankerMode;
  skipRerankOnExact?: boolean;
}): { candidates: HybridCandidate[]; usedReranker: RerankerMode } {
  const k = 60;
  const lexRank = new Map<string, number>();
  const lexScore = new Map<string, number>();
  const exactIds = new Set<string>();
  input.lexicalHits.forEach((hit, idx) => {
    lexRank.set(hit.passageId, idx + 1);
    lexScore.set(hit.passageId, hit.score);
    if (hit.exactMatch) exactIds.add(hit.passageId);
  });

  const semRank = new Map<string, number>();
  const semScore = new Map<string, number>();
  input.semanticHits.forEach((hit, idx) => {
    semRank.set(hit.passageId, idx + 1);
    semScore.set(hit.passageId, hit.score);
  });

  const graphSorted = [...input.graphScores.entries()].sort((a, b) => b[1] - a[1]);
  const graphRank = new Map<string, number>();
  graphSorted.forEach(([id], idx) => graphRank.set(id, idx + 1));

  const allIds = new Set<string>([
    ...lexRank.keys(),
    ...semRank.keys(),
    ...graphRank.keys(),
  ]);

  const topExactHit = input.lexicalHits[0]?.exactMatch === true && input.lexicalHits[0]!.score >= 8;
  const requestedReranker = input.rerankerMode ?? 'term_overlap';
  const usedReranker: RerankerMode = (input.skipRerankOnExact && topExactHit) ? 'none' : requestedReranker;
  const qTokens = tokenize(input.query);
  const qLower = input.query.toLowerCase();

  const candidates: HybridCandidate[] = [];
  for (const id of allIds) {
    const passage = input.passagesById.get(id);
    if (!passage) continue;
    const lr = lexRank.get(id);
    const sr = semRank.get(id);
    const gr = graphRank.get(id);

    const rrf = (lr ? 1.2 / (k + lr) : 0)
      + (sr ? 1.0 / (k + sr) : 0)
      + (gr ? 1.1 / (k + gr) : 0)
      + (exactIds.has(id) ? 0.025 : 0);

    let rerankScore: number | undefined;
    if (usedReranker === 'term_overlap' || usedReranker === 'local_cross') {
      const hay = `${passage.heading} ${passage.text}`.toLowerCase();
      const matched = qTokens.filter((token) => hay.includes(token)).length;
      const coverage = qTokens.length ? matched / qTokens.length : 0;
      const phraseBonus = qLower.length >= 4 && hay.includes(qLower) ? 0.35 : 0;
      const headingBonus = qTokens.some((token) => passage.heading.toLowerCase().includes(token)) ? 0.15 : 0;
      rerankScore = Number((coverage * 0.5 + phraseBonus + headingBonus).toFixed(6));
    }

    const finalScore = Number((rrf + (rerankScore ?? 0) * 0.02).toFixed(6));
    const reasons: string[] = [];
    if (exactIds.has(id)) reasons.push('exact-id/phrase');
    if (lr) reasons.push(`lexical#${lr}`);
    if (sr) reasons.push(`semantic#${sr}`);
    if (gr) reasons.push(`graph#${gr}`);
    if (rerankScore !== undefined) reasons.push(`rerank:${usedReranker}`);

    candidates.push({
      passage,
      lexicalScore: lexScore.get(id) ?? 0,
      semanticScore: semScore.get(id) ?? 0,
      graphScore: input.graphScores.get(id) ?? 0,
      rrfScore: Number(rrf.toFixed(6)),
      ...(rerankScore !== undefined ? { rerankScore } : {}),
      finalScore,
      exactMatch: exactIds.has(id),
      selectionReason: reasons.join(', '),
    });
  }

  candidates.sort((a, b) => b.finalScore - a.finalScore || a.passage.id.localeCompare(b.passage.id));
  return { candidates, usedReranker };
}
