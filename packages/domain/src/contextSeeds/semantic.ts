import { tokenize } from '../search/semantic.js';
import type { SeedEmbeddingConfig, SeedPassage, SeedSemanticIndexData } from './types.js';

export const DEFAULT_LOCAL_EMBEDDING_CONFIG: SeedEmbeddingConfig = {
  providerId: 'local-tfidf-v1',
  modelVersion: '1.0.0',
};

export interface LocalEmbeddingProvider {
  readonly config: SeedEmbeddingConfig;
  embedTexts(texts: readonly string[]): Promise<number[][]>;
}

export type SemanticScoreHit = {
  passageId: string;
  score: number;
};

export function embeddingConfigMatches(a: SeedEmbeddingConfig | undefined, b: SeedEmbeddingConfig | undefined): boolean {
  const left = a ?? DEFAULT_LOCAL_EMBEDDING_CONFIG;
  const right = b ?? DEFAULT_LOCAL_EMBEDDING_CONFIG;
  return left.providerId === right.providerId && left.modelVersion === right.modelVersion;
}

/**
 * Build a versioned, serialisable sparse semantic index from passages.
 * Reuses existing IDF/TF-IDF logic from `packages/domain/src/search/semantic.ts`
 * so zero paid embedding APIs are required.
 */
export function buildSeedSemanticIndex(
  passages: readonly SeedPassage[],
  config: SeedEmbeddingConfig = DEFAULT_LOCAL_EMBEDDING_CONFIG,
): SeedSemanticIndexData {
  const df = new Map<string, number>();
  const passageTokens = new Map<string, string[]>();
  for (const passage of passages) {
    const body = passage.contextHeader
      ? `${passage.contextHeader}\n${passage.heading}\n${passage.text}`
      : `${passage.domain} ${passage.heading} ${passage.text}`;
    const tokens = tokenize(body);
    passageTokens.set(passage.id, tokens);
    for (const term of new Set(tokens)) {
      df.set(term, (df.get(term) ?? 0) + 1);
    }
  }
  const n = Math.max(1, passages.length);
  const idfMap = new Map<string, number>();
  for (const [term, count] of df) {
    idfMap.set(term, Number((Math.log((1 + n) / (1 + count)) + 1).toFixed(6)));
  }

  const vectors: SeedSemanticIndexData['vectors'] = [];
  for (const passage of passages) {
    const tokens = passageTokens.get(passage.id) ?? [];
    const tf = new Map<string, number>();
    for (const token of tokens) tf.set(token, (tf.get(token) ?? 0) + 1);
    const total = tokens.length || 1;
    const entries: Array<[string, number]> = [];
    let sumSq = 0;
    for (const [term, count] of tf) {
      const weight = (count / total) * (idfMap.get(term) ?? 1);
      if (weight <= 0) continue;
      const rounded = Number(weight.toFixed(6));
      entries.push([term, rounded]);
      sumSq += rounded * rounded;
    }
    vectors.push({
      passageId: passage.id,
      norm: Number((Math.sqrt(sumSq) || 1).toFixed(6)),
      entries,
    });
  }

  return {
    embeddingConfig: config,
    idf: [...idfMap.entries()],
    vectors,
  };
}

export function searchSemanticPassages(input: {
  query: string;
  semantic: SeedSemanticIndexData;
  allowedPassageIds?: ReadonlySet<string>;
  limit?: number;
}): SemanticScoreHit[] {
  const qTokens = tokenize(input.query);
  if (!qTokens.length) return [];
  const idfMap = new Map(input.semantic.idf);
  const qTf = new Map<string, number>();
  for (const token of qTokens) qTf.set(token, (qTf.get(token) ?? 0) + 1);
  const total = qTokens.length || 1;
  const qVec = new Map<string, number>();
  let qSumSq = 0;
  for (const [term, count] of qTf) {
    const idf = idfMap.get(term) ?? Math.log(2) + 1;
    const weight = (count / total) * idf;
    qVec.set(term, weight);
    qSumSq += weight * weight;
  }
  const qNorm = Math.sqrt(qSumSq) || 1;

  const hits: SemanticScoreHit[] = [];
  for (const vec of input.semantic.vectors) {
    if (input.allowedPassageIds && !input.allowedPassageIds.has(vec.passageId)) continue;
    let dot = 0;
    for (const [term, val] of vec.entries) {
      const qVal = qVec.get(term);
      if (qVal !== undefined) dot += val * qVal;
    }
    if (dot <= 0) continue;
    const score = dot / (qNorm * (vec.norm || 1));
    hits.push({ passageId: vec.passageId, score: Number(score.toFixed(6)) });
  }
  hits.sort((a, b) => b.score - a.score || a.passageId.localeCompare(b.passageId));
  return hits.slice(0, input.limit ?? 50);
}
