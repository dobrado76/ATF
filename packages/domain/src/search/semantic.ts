export interface SemanticDoc {
  id: string;
  text: string;
}

export interface SemanticHit {
  id: string;
  score: number;
}

const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'with', 'is', 'are',
  'be', 'as', 'at', 'by', 'it', 'this', 'that', 'from', 'into',
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

function termFrequencies(tokens: string[]): Map<string, number> {
  const tf = new Map<string, number>();
  for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
  return tf;
}

/**
 * A tiny, deterministic, dependency-free semantic index using TF-IDF vectors and cosine
 * similarity. This is an offline "embeddings" substitute: no network, no model download, and it
 * ranks conceptually related documents above pure substring matches. A pluggable real embedding
 * provider can replace `rank` later without changing callers.
 */
export class SemanticModel {
  private readonly idf = new Map<string, number>();
  private readonly vectors = new Map<string, Map<string, number>>();
  private readonly norms = new Map<string, number>();

  constructor(docs: SemanticDoc[]) {
    const df = new Map<string, number>();
    const docTokens = new Map<string, string[]>();
    for (const doc of docs) {
      const tokens = tokenize(doc.text);
      docTokens.set(doc.id, tokens);
      for (const term of new Set(tokens)) df.set(term, (df.get(term) ?? 0) + 1);
    }
    const n = Math.max(1, docs.length);
    for (const [term, count] of df) {
      this.idf.set(term, Math.log((1 + n) / (1 + count)) + 1);
    }
    for (const [id, tokens] of docTokens) {
      const vec = this.vectorize(tokens);
      this.vectors.set(id, vec);
      let sumSq = 0;
      for (const v of vec.values()) sumSq += v * v;
      this.norms.set(id, Math.sqrt(sumSq) || 1);
    }
  }

  private vectorize(tokens: string[]): Map<string, number> {
    const tf = termFrequencies(tokens);
    const total = tokens.length || 1;
    const vec = new Map<string, number>();
    for (const [term, count] of tf) {
      const idf = this.idf.get(term) ?? Math.log(2) + 1;
      vec.set(term, (count / total) * idf);
    }
    return vec;
  }

  rank(query: string, limit = 20): SemanticHit[] {
    const qVec = this.vectorize(tokenize(query));
    let qNorm = 0;
    for (const v of qVec.values()) qNorm += v * v;
    qNorm = Math.sqrt(qNorm) || 1;

    const hits: SemanticHit[] = [];
    for (const [id, vec] of this.vectors) {
      let dot = 0;
      // iterate the smaller vector for efficiency
      const [small, large] = qVec.size < vec.size ? [qVec, vec] : [vec, qVec];
      for (const [term, value] of small) {
        const other = large.get(term);
        if (other !== undefined) dot += value * other;
      }
      if (dot <= 0) continue;
      const score = dot / (qNorm * (this.norms.get(id) ?? 1));
      hits.push({ id, score: Number(score.toFixed(6)) });
    }
    hits.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
    return hits.slice(0, limit);
  }
}

export function semanticSearch(query: string, docs: SemanticDoc[], limit = 20): SemanticHit[] {
  return new SemanticModel(docs).rank(query, limit);
}
